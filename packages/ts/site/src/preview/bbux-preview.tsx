import {
  Component,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { BlockPositionProvider, blockPositions } from '../block-position';
import type { BlockRegistry } from '../registry';
import type { Block } from '../types';
import {
  DEFAULT_PREVIEW_COLOR,
  DEFAULT_PREVIEW_FOREGROUND,
  blockElement, createOverlay, measureBlock } from './overlay';
import { getSiteCatchAll, getSitePages, getSiteRegion, getSiteRegions } from '../site';
import { setRegionPreview } from './region-store';
import {
  PREVIEW_SOURCE,
  postToEditor,
  type DropIndicator,
  type PreviewMessage,
  type PreviewTheme,
  readEditorMessage,
  serializeBlocks,
  serializeRegistry,
} from './protocol';

/** Minimum gap between `hover` messages while the mouse moves (ms). */
const HOVER_THROTTLE_MS = 50;

export interface PreviewState {
  /** The blocks the editor last sent, or null until its first `render`. */
  blocks: Block[] | null;
  selectedId: string | null;
  hoverId: string | null;
  /** Where a dragged/inserted block will land, or null when nothing is moving. */
  dropIndicator: DropIndicator | null;
  /** The site-wide region the editor is editing (its blocks are `blocks`), or
   *  null when it is editing this page. */
  region: string | null;
  /** A region (not the one being edited) under the mouse, outlined as "click to edit". */
  regionHover: string | null;
}

/**
 * Preview mode's wiring: posts `ready` (path + serialised registry, plus the
 * site's pages from `configureSite`, the page's `defaultBlocks` when set, and
 * `catchAll: true` when the site has a catch-all route) once
 * mounted, keeps the blocks/selection/hover the editor sends, reports clicks
 * (`select`, id null off any block), `Escape` (`escape`) and mouse moves (`hover`, throttled) on blocks, follows
 * `scrollTo`, and draws the hover/selected outlines and the drop line. Also
 * announces the site's regions, reports clicks on a region the editor isn't
 * editing (`regionClick`) and hands region drafts to `<BbuxRegion>`. Use only when
 * `isPreviewMode()` is true; `<BbuxPage>` does this for you.
 */
export function useBbuxPreview(
  path: string,
  registry: BlockRegistry,
  {
    color,
    defaultBlocks,
    catchAll = false,
  }: { color?: string; defaultBlocks?: readonly Block[]; catchAll?: boolean } = {},
): PreviewState {
  const [state, setState] = useState<PreviewState>({
    blocks: null,
    selectedId: null,
    hoverId: null,
    dropIndicator: null,
    region: null,
    regionHover: null,
  });
  const regionRef = useRef<string | null>(null);
  regionRef.current = state.region;
  const [editorTheme, setEditorTheme] = useState<PreviewTheme | null>(null);
  const outlineColor = color ?? editorTheme?.color ?? DEFAULT_PREVIEW_COLOR;
  const outlineForeground = color
    ? DEFAULT_PREVIEW_FOREGROUND
    : (editorTheme?.foreground ?? DEFAULT_PREVIEW_FOREGROUND);

  // Read at announce time, so an inline array doesn't re-announce every render.
  const defaultBlocksRef = useRef(defaultBlocks);
  defaultBlocksRef.current = defaultBlocks;

  // editor → preview, then announce ourselves.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const msg = readEditorMessage(event);
      if (!msg) return;
      if (msg.type === 'render') {
        const region = msg.region ?? null;
        setState((s) => ({
          blocks: msg.blocks,
          selectedId: msg.selectedId ?? null,
          hoverId: msg.hoverId ?? null,
          dropIndicator: msg.dropIndicator ?? null,
          region,
          regionHover: s.regionHover === region ? null : s.regionHover,
        }));
        setRegionPreview(region, region ? msg.blocks : null);
        const theme = msg.theme;
        if (theme) {
          setEditorTheme((t) =>
            t?.color === theme.color && t.foreground === theme.foreground ? t : theme,
          );
        }
      } else {
        scrollToBlock(msg.id);
      }
    };
    window.addEventListener('message', onMessage);
    const ready: PreviewMessage = {
      source: PREVIEW_SOURCE,
      type: 'ready',
      path,
      registry: serializeRegistry(registry),
    };
    const sitePages = getSitePages();
    if (sitePages) ready.sitePages = sitePages;
    if (defaultBlocksRef.current) ready.defaultBlocks = serializeBlocks(defaultBlocksRef.current);
    if (catchAll || getSiteCatchAll()) ready.catchAll = true;
    const regions = getSiteRegions();
    if (regions.length > 0) {
      ready.regions = regions.map((r) => ({
        name: r.name,
        label: r.label,
        registry: serializeRegistry(r.registry),
        defaultBlocks: serializeBlocks(r.defaultBlocks),
      }));
    }
    postToEditor(ready);
    return () => {
      window.removeEventListener('message', onMessage);
      setRegionPreview(null, null);
    };
  }, [path, registry, catchAll]);

  // Clicks select a block (and never navigate); mouse moves report hover.
  useEffect(() => {
    let lastHover: string | null = null;
    let lastSent = 0;
    let pending: ReturnType<typeof setTimeout> | null = null;
    let latest: string | null = null;

    const sendHover = () => {
      pending = null;
      lastSent = Date.now();
      if (latest === lastHover) return;
      lastHover = latest;
      setState((s) => (s.hoverId === latest ? s : { ...s, hoverId: latest }));
      postToEditor({ source: PREVIEW_SOURCE, type: 'hover', id: latest });
    };
    const queueHover = (id: string | null) => {
      latest = id;
      if (pending) return;
      const wait = HOVER_THROTTLE_MS - (Date.now() - lastSent);
      if (wait <= 0) sendHover();
      else pending = setTimeout(sendHover, wait);
    };

    const setRegionHover = (name: string | null) =>
      setState((s) => (s.regionHover === name ? s : { ...s, regionHover: name }));

    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const region = otherRegionOf(target, regionRef.current);
      if (region) {
        event.preventDefault();
        postToEditor({ source: PREVIEW_SOURCE, type: 'regionClick', name: region });
        return;
      }
      const id = blockIdOf(target);
      if (id) event.preventDefault();
      else if (target?.closest('a[href]')) {
        // Keep the preview on this page (site header/footer links).
        event.preventDefault();
      }
      setState((s) => (s.selectedId === id ? s : { ...s, selectedId: id }));
      postToEditor({ source: PREVIEW_SOURCE, type: 'select', id });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || isEditable(event.target)) return;
      postToEditor({ source: PREVIEW_SOURCE, type: 'escape' });
    };
    const onMove = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const region = otherRegionOf(target, regionRef.current);
      setRegionHover(region);
      queueHover(region ? null : blockIdOf(target));
    };
    const onLeave = () => {
      setRegionHover(null);
      queueHover(null);
    };

    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousemove', onMove, { capture: true, passive: true });
    document.documentElement.addEventListener('mouseleave', onLeave);
    return () => {
      if (pending) clearTimeout(pending);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousemove', onMove, { capture: true });
      document.documentElement.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  // The overlay layer lives for as long as preview mode is mounted.
  const overlay = useRef<ReturnType<typeof createOverlay> | null>(null);
  useLayoutEffect(() => {
    overlay.current = createOverlay(outlineColor, outlineForeground);
    return () => {
      overlay.current?.destroy();
      overlay.current = null;
    };
  }, [outlineColor, outlineForeground]);
  useLayoutEffect(() => {
    const blockRegistry = state.region
      ? (getSiteRegion(state.region)?.registry ?? registry)
      : registry;
    const labelOf = (id: string | null) => {
      if (!id) return null;
      const block = state.blocks?.find((b) => b.id === id);
      if (!block) return null;
      return { id, label: blockRegistry.get(block.type)?.label ?? block.type };
    };
    const regionHover = state.regionHover
      ? {
          id: '',
          region: state.regionHover,
          label: `${getSiteRegion(state.regionHover)?.label ?? state.regionHover}: click to edit`,
        }
      : null;
    overlay.current?.update({
      selected: labelOf(state.selectedId),
      hover: regionHover ?? labelOf(state.hoverId),
      drop: state.dropIndicator,
    });
  }, [state, registry, outlineColor, outlineForeground]);

  return state;
}

function otherRegionOf(target: Element | null, editing: string | null): string | null {
  const name = target?.closest('[data-bbux-region]')?.getAttribute('data-bbux-region') ?? null;
  return name && name !== editing && getSiteRegion(name) ? name : null;
}

function blockIdOf(target: Element | null): string | null {
  return target?.closest('[data-bbux-block-id]')?.getAttribute('data-bbux-block-id') ?? null;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function scrollToBlock(id: string) {
  const el = blockElement(id);
  const rect = el && measureBlock(el);
  if (!rect) return;
  const top = rect.top + window.scrollY - Math.max(0, (window.innerHeight - rect.height) / 4);
  window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

/** Render the editor's blocks with ids for the overlays, placeholders and error boundaries. */
export function renderPreviewBlocks(blocks: readonly Block[], registry: BlockRegistry): ReactNode[] {
  // Hidden blocks render as placeholders here but don't count as neighbours.
  const positions = blockPositions(blocks, registry);
  return blocks.map((block, i) => {
    const def = registry.get(block.type);
    const label = def?.label ?? block.type;
    let content: ReactNode;
    if (!def) {
      content = <Placeholder title={`${block.type} isn't in this site's code`} />;
    } else if (block.hidden) {
      content = <Placeholder title={label} detail="Hidden on this page" striped />;
    } else {
      const Block = def.component;
      content = (
        <BlockBoundary id={block.id} label={label} block={block}>
          <BlockPositionProvider value={positions[i]!}>
            <Block {...def.defaults} {...block.props} />
          </BlockPositionProvider>
        </BlockBoundary>
      );
    }
    return (
      // display: contents → no box of its own, so the site's layout is unchanged.
      <div key={block.id} data-bbux-block-id={block.id} style={{ display: 'contents' }}>
        {content}
      </div>
    );
  });
}

function Placeholder({ title, detail, striped }: { title: string; detail?: string; striped?: boolean }) {
  return (
    <div
      data-bbux-placeholder=""
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        minHeight: 96,
        padding: 16,
        boxSizing: 'border-box',
        textAlign: 'center',
        font: '13px/1.4 Inter, system-ui, sans-serif',
        color: '#475569',
        borderTop: '1px dashed #cbd5e1',
        borderBottom: '1px dashed #cbd5e1',
        background: striped
          ? 'repeating-linear-gradient(135deg, #f1f5f9 0 10px, #e2e8f0 10px 20px)'
          : '#f8fafc',
      }}
    >
      <span style={{ fontWeight: 600, color: '#0f172a' }}>{title}</span>
      {detail ? <span style={{ fontSize: 12 }}>{detail}</span> : null}
    </div>
  );
}

interface BoundaryProps {
  id: string;
  label: string;
  /** Identity changes on every editor `render`, which retries a failed block. */
  block: Block;
  children: ReactNode;
}

class BlockBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, _info: ErrorInfo) {
    const message = error instanceof Error ? error.message : String(error);
    postToEditor({ source: PREVIEW_SOURCE, type: 'error', id: this.props.id, message });
  }

  componentDidUpdate(prev: BoundaryProps) {
    if (this.state.failed && prev.block !== this.props.block) this.setState({ failed: false });
  }

  render() {
    if (this.state.failed) {
      return <Placeholder title={`${this.props.label} couldn't be shown`} detail="Its content is safe." />;
    }
    return this.props.children;
  }
}
