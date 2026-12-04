// Selection overlays for preview mode, drawn over the site's own DOM.
//
// Layout stays pixel-identical: each block is wrapped in a `display: contents`
// element carrying `data-bbux-block-id` (it generates no box, so the block's
// own elements lay out exactly as without it), and the outlines live in ONE
// `position: fixed; pointer-events: none` layer appended to <body>, outside
// the site's React tree, so no transformed/overflow-hidden ancestor of the
// site can clip or offset it. A block's box is the union of its children's
// client rects, re-measured on scroll, resize, image loads and size changes.

export interface OverlayTarget {
  id: string;
  label: string;
}

export interface OverlayDrop {
  /** Draw the line just above this block; null → after the last block of `region` (the page when absent). */
  beforeId: string | null;
  label: string;
  region?: string;
}

export interface OverlayState {
  selected: OverlayTarget | null;
  hover: OverlayTarget | null;
  /** The insertion line while a block is dragged/inserted; null → none. */
  drop?: OverlayDrop | null;
}

export const DEFAULT_PREVIEW_COLOR = '#2563eb';
export const DEFAULT_PREVIEW_FOREGROUND = '#fff';

export function blockElement(id: string): Element | null {
  return document.querySelector(`[data-bbux-block-id="${cssEscape(id)}"]`);
}

export interface BlockRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** The union of a (display: contents) block wrapper's rendered boxes. */
export function measureBlock(el: Element): BlockRect | null {
  let top = Infinity;
  let left = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const visit = (node: Element) => {
    for (const child of Array.from(node.children)) {
      const r = child.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        // No box of its own (display: contents / empty): look inside.
        visit(child);
        continue;
      }
      top = Math.min(top, r.top);
      left = Math.min(left, r.left);
      right = Math.max(right, r.right);
      bottom = Math.max(bottom, r.bottom);
    }
  };
  visit(el);
  if (top === Infinity) return null;
  return { top, left, width: right - left, height: bottom - top };
}

function cssEscape(value: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value.replace(/["\\]/g, '\\$&');
}

/** Create the overlay layer; returns `update` and `destroy`. */
export function regionElement(name: string): Element | null {
  return document.querySelector(`[data-bbux-region="${cssEscape(name)}"]`);
}

export function createOverlay(color: string, foreground: string = DEFAULT_PREVIEW_FOREGROUND) {
  const layer = document.createElement('div');
  layer.setAttribute('data-bbux-overlay', '');
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, {
    position: 'fixed',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '2147483647',
    overflow: 'hidden',
  });
  const hoverBox = makeBox(color, foreground, 'dashed', 'hover');
  const selectedBox = makeBox(color, foreground, 'solid', 'selected');
  const dropLine = makeDropLine(color, foreground);
  layer.append(hoverBox.box, selectedBox.box, dropLine.box);
  document.body.appendChild(layer);

  let state: OverlayState = { selected: null, hover: null, drop: null };

  const draw = () => {
    place(selectedBox, state.selected);
    // No dashed outline on top of the selected block.
    place(hoverBox, state.hover && state.hover.id !== state.selected?.id ? state.hover : null);
    placeDrop(dropLine, state.drop ?? null);
  };

  let frame = 0;
  const schedule = () => {
    if (typeof requestAnimationFrame !== 'function') return draw();
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  };

  const opts = { capture: true, passive: true } as const;
  window.addEventListener('scroll', schedule, opts);
  window.addEventListener('resize', schedule, opts);
  document.addEventListener('load', schedule, opts); // images/fonts inside blocks
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  resize?.observe(document.body);

  return {
    update(next: OverlayState) {
      state = next;
      draw();
    },
    remeasure: schedule,
    destroy() {
      if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, opts);
      window.removeEventListener('resize', schedule, opts);
      document.removeEventListener('load', schedule, opts);
      resize?.disconnect();
      layer.remove();
    },
  };
}

interface Box {
  box: HTMLDivElement;
  tag: HTMLSpanElement;
}

function makeBox(color: string, foreground: string, style: 'dashed' | 'solid', kind: string): Box {
  const box = document.createElement('div');
  box.setAttribute('data-bbux-overlay-box', kind);
  Object.assign(box.style, {
    position: 'absolute',
    display: 'none',
    boxSizing: 'border-box',
    border: `2px ${style} ${color}`,
  });
  const tag = document.createElement('span');
  Object.assign(tag.style, {
    position: 'absolute',
    left: '-2px',
    height: '20px',
    padding: '0 8px',
    background: color,
    color: foreground,
    font: '600 11px/20px Inter, system-ui, sans-serif',
    whiteSpace: 'nowrap',
    borderRadius: '4px 4px 0 0',
  });
  box.appendChild(tag);
  return { box, tag };
}

function place({ box, tag }: Box, target: OverlayTarget | null) {
  const el = target ? blockElement(target.id) : null;
  const rect = el ? measureBlock(el) : null;
  if (!target || !rect) {
    box.style.display = 'none';
    return;
  }
  Object.assign(box.style, {
    display: 'block',
    top: `${rect.top}px`,
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
  tag.textContent = target.label;
  // Above the block, or just inside its top edge when it touches the viewport top.
  const outside = rect.top >= 22;
  tag.style.top = outside ? '-22px' : '0';
  tag.style.borderRadius = outside ? '4px 4px 0 0' : '0 0 4px 0';
}

const DROP_LINE_PX = 3;

function makeDropLine(color: string, foreground: string): Box {
  const box = document.createElement('div');
  box.setAttribute('data-bbux-overlay-box', 'drop');
  Object.assign(box.style, {
    position: 'absolute',
    display: 'none',
    height: `${DROP_LINE_PX}px`,
    background: color,
    borderRadius: `${DROP_LINE_PX}px`,
  });
  const tag = document.createElement('span');
  Object.assign(tag.style, {
    position: 'absolute',
    left: '0',
    height: '20px',
    padding: '0 8px',
    background: color,
    color: foreground,
    font: '600 11px/20px Inter, system-ui, sans-serif',
    whiteSpace: 'nowrap',
    borderRadius: '4px',
  });
  box.appendChild(tag);
  return { box, tag };
}

/** The last block (in document order) of a region, or of the page outside every region, that has a rendered box. */
function lastBlockRect(region: string | undefined): BlockRect | null {
  const scope = region ? regionElement(region) : document;
  if (!scope) return null;
  const all = Array.from(scope.querySelectorAll('[data-bbux-block-id]')).filter(
    (el) => !!region || !el.closest('[data-bbux-region]'),
  );
  for (let i = all.length - 1; i >= 0; i--) {
    const rect = measureBlock(all[i]!);
    if (rect) return rect;
  }
  return null;
}

function placeDrop({ box, tag }: Box, drop: OverlayDrop | null) {
  let rect: BlockRect | null = null;
  let y = 0;
  if (drop) {
    if (drop.beforeId !== null) {
      const el = blockElement(drop.beforeId);
      rect = el ? measureBlock(el) : null;
      y = rect ? rect.top : 0;
    } else {
      rect = lastBlockRect(drop.region);
      y = rect ? rect.top + rect.height : 0;
    }
  }
  if (!drop || !rect) {
    box.style.display = 'none';
    return;
  }
  Object.assign(box.style, {
    display: 'block',
    top: `${y - Math.floor(DROP_LINE_PX / 2)}px`,
    left: `${rect.left}px`,
    width: `${rect.width}px`,
  });
  tag.textContent = drop.label;
  // Tag sits on top of the line, or just below it near the viewport top.
  tag.style.top = y >= 24 ? '-22px' : `${DROP_LINE_PX + 2}px`;
}
