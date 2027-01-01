import { X } from 'lucide-react';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from './cn';
import { IconRow } from './icon-action';
import { Kbd } from './kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

// Centralised modal manager. Modals are right-docked, full-height FLOATING
// panels (a side popout). Opening another doesn't add another backdrop — there
// is ONE overlay; the panels STACK: the active panel sits on the right, the
// ones behind it scale down and shift left (a peeked card stack). At most 3
// are shown (active + 2 behind); deeper ones stay mounted but hidden.
//
//   const { openModal, closeModal } = useModals();
//   const id = openModal(({ close }) => (
//     <ModalPanel title="New thing" onClose={close} footer={…}>…</ModalPanel>
//   ));
//   // …later: closeModal(id);

export interface ModalApi {
  id: string;
  close: () => void;
}

export type ModalContent = ReactNode | ((api: ModalApi) => ReactNode);

export interface ModalOptions {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  // When false, ESC / overlay click won't close it (caller closes by id).
  dismissable?: boolean;
  onClose?: () => void;
}

interface ModalEntry {
  id: string;
  content: ModalContent;
  opts: ModalOptions;
}

interface ModalContextValue {
  openModal: (content: ModalContent, opts?: ModalOptions) => string;
  closeModal: (id: string) => void;
  closeActive: () => void;
  closeAll: () => void;
  openIds: ReadonlyArray<string>;
  activeId: string | null;
}

const ModalContext = createContext<ModalContextValue | null>(null);

const SIZE_CLASS: Record<NonNullable<ModalOptions['size']>, string> = {
  sm: 'w-[360px]',
  md: 'w-[440px]',
  lg: 'w-[560px]',
  xl: 'w-[720px]',
};

// On a phone a panel is a sheet: the full width, up from the bottom edge.
const PHONE_SHEET =
  'max-md:top-8 max-md:right-0 max-md:bottom-0 max-md:w-full max-md:max-w-none max-md:rounded-b-none max-md:border-x-0 max-md:border-b-0';

// On a phone a footer's buttons stack at full width, the main one (last) on top.
const PHONE_FOOTER =
  'max-md:px-4 max-md:pb-[max(1rem,env(safe-area-inset-bottom))] max-md:[&>div]:flex-col-reverse max-md:[&>div]:items-stretch max-md:[&>div>*]:ml-0 max-md:[&>div>a]:h-11 max-md:[&>div>button]:h-11';

// How far each panel behind the active is shifted/shrunk. Only the first two
// behind the active are shown; the rest are hidden.
const MAX_VISIBLE = 3;
const SHIFT_PX = 28;
const SCALE_STEP = 0.05;
const OPACITY_STEP = 0.25;

// Enter/exit pose: a panel animates between this (slightly larger, pushed in
// from the right, transparent) and its resting transform. Same pose both ways,
// so closing reverses the open. EXIT_MS must exceed the .bbux__modal-panel transition
// duration (220ms) so the panel is removed only after it has slid out.
const ENTER_SHIFT_PX = 64;
const ENTER_SCALE = 1.04;
const EXIT_MS = 240;

// Panel/overlay transition timing and the overlay backdrop (dim + blur). Injected once at runtime (below) rather than
// shipped as a CSS file, so consumers need NO `import '.../modal.css'` for the
// modal to animate — the package is self-contained. `!important` re-asserts the
// transition over any global "disable all transitions" reset the host app has
// (an inline style prop can't carry !important, which is why this is a sheet).
const MODAL_STYLE_ID = 'bbux-ui-modal-styles';
const MODAL_CSS = `
.bbux__modal-panel{transition-property:transform,opacity!important;transition-duration:220ms!important;transition-timing-function:cubic-bezier(0.32,0.72,0,1)!important;}
.bbux__modal-overlay{background-color:rgb(0 0 0/0.3);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);transition-property:opacity!important;transition-duration:220ms!important;transition-timing-function:cubic-bezier(0.32,0.72,0,1)!important;}
`;

// Inject the modal stylesheet into <head> exactly once, the first time a
// provider mounts. Guarded by id so multiple providers / HMR don't duplicate it.
function useInjectModalStyles() {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (document.getElementById(MODAL_STYLE_ID)) return;
    const el = document.createElement('style');
    el.id = MODAL_STYLE_ID;
    el.textContent = MODAL_CSS;
    document.head.appendChild(el);
  }, []);
}

interface ModalStackState {
  stack: ModalEntry[];
  exiting: ReadonlySet<string>;
}

// The stack lives in an external store read through useSyncExternalStore: its
// updates render synchronously, so `activeId` (and any effect keyed on it) has
// caught up before the next event even when a modal is closed from async code.
function createModalStore() {
  let state: ModalStackState = { stack: [], exiting: new Set() };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(next: ModalStackState) {
      state = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function ModalProvider({ children }: { children: ReactNode }) {
  useInjectModalStyles();
  const [store] = useState(createModalStore);
  const { stack, exiting } = useSyncExternalStore(store.subscribe, store.get, store.get);
  // Ids past their enter transition (a fresh panel renders once in the enter
  // pose, then is promoted on the next frame so the transition plays).
  const [entered, setEntered] = useState<ReadonlySet<string>>(() => new Set());
  const seq = useRef(0);
  const exitTimers = useRef(new Set<number>());
  useEffect(() => {
    const timers = exitTimers.current;
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  // Begin a panel's exit; it's actually removed once the slide-out finishes.
  const closeModal = useCallback(
    (id: string) => {
      const current = store.get();
      const entry = current.stack.find((m) => m.id === id);
      if (!entry || current.exiting.has(id)) return;
      store.set({ stack: current.stack, exiting: new Set(current.exiting).add(id) });
      entry.opts.onClose?.();
      const timer = window.setTimeout(() => {
        exitTimers.current.delete(timer);
        const latest = store.get();
        const exitingNow = new Set(latest.exiting);
        exitingNow.delete(id);
        store.set({ stack: latest.stack.filter((m) => m.id !== id), exiting: exitingNow });
        setEntered((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, EXIT_MS);
      exitTimers.current.add(timer);
    },
    [store],
  );

  const openModal = useCallback(
    (content: ModalContent, opts: ModalOptions = {}) => {
      seq.current += 1;
      const id = `modal-${seq.current}`;
      const current = store.get();
      store.set({ ...current, stack: [...current.stack, { id, content, opts }] });
      return id;
    },
    [store],
  );

  const closeActive = useCallback(() => {
    const { stack: all, exiting: closing } = store.get();
    const live = all.filter((m) => !closing.has(m.id));
    const top = live[live.length - 1];
    if (top) closeModal(top.id);
  }, [store, closeModal]);

  const closeAll = useCallback(() => {
    for (const m of store.get().stack) closeModal(m.id);
  }, [store, closeModal]);

  // Promote freshly opened panels to "entered" on the next frame so the enter
  // transition plays from the enter pose to the resting transform.
  useEffect(() => {
    const pending = stack
      .filter((m) => !entered.has(m.id) && !exiting.has(m.id))
      .map((m) => m.id);
    if (pending.length === 0) return;
    const raf = requestAnimationFrame(() => {
      setEntered((prev) => {
        const next = new Set(prev);
        for (const id of pending) next.add(id);
        return next;
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [stack, exiting, entered]);

  // ESC closes the active (topmost live) modal when dismissable, unless
  // something inside (an open dropdown, a field) already handled it.
  useEffect(() => {
    if (stack.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const current = store.get();
      const live = current.stack.filter((m) => !current.exiting.has(m.id));
      const top = live[live.length - 1];
      if (top && top.opts.dismissable !== false) {
        e.preventDefault();
        closeModal(top.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store, stack.length, closeModal]);

  // Lock body scroll while any modal is open.
  useEffect(() => {
    if (stack.length === 0) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [stack.length]);

  // Live = panels not currently exiting. Depth/active/the public API all key
  // off live so a closing panel is treated as already gone.
  const live = stack.filter((m) => !exiting.has(m.id));
  const depthOf = new Map<string, number>();
  live.forEach((m, i) => {
    depthOf.set(m.id, live.length - 1 - i);
  });
  const overlayTop = live[live.length - 1];

  const value = useMemo<ModalContextValue>(() => {
    const liveIds = stack.filter((m) => !exiting.has(m.id)).map((m) => m.id);
    return {
      openModal,
      closeModal,
      closeActive,
      closeAll,
      openIds: liveIds,
      activeId: liveIds.length ? liveIds[liveIds.length - 1] : null,
    };
  }, [openModal, closeModal, closeActive, closeAll, stack, exiting]);

  return (
    <ModalContext.Provider value={value}>
      {children}
      {stack.length > 0 &&
        createPortal(
          <div className="fixed inset-0 z-50">
            {/* Single overlay — never compounds, no matter how many are open.
                Fades out once the last live panel begins closing. */}
            <button
              type="button"
              aria-hidden
              tabIndex={-1}
              className="bbux__modal-overlay absolute inset-0 cursor-default"
              style={{ opacity: live.length > 0 ? 1 : 0 }}
              onClick={() => {
                if (overlayTop && overlayTop.opts.dismissable !== false) closeModal(overlayTop.id);
              }}
            />
            {stack.map((m) => {
              const isExiting = exiting.has(m.id);
              const isEntered = entered.has(m.id);
              const depth = depthOf.get(m.id) ?? 0;
              // poseOut = the enter-from / exit-to pose (entering or leaving).
              const poseOut = isExiting || !isEntered;
              const active = !poseOut && depth === 0;
              const hidden = !poseOut && depth >= MAX_VISIBLE;
              return (
                <div
                  key={m.id}
                  role="dialog"
                  aria-modal={active}
                  aria-hidden={!active}
                  inert={isExiting}
                  data-depth={depth}
                  className={cn(
                    'bbux__modal-panel fixed top-4 right-4 bottom-4 flex max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-xl',
                    hidden && 'hidden',
                    !active && 'pointer-events-none select-none',
                    SIZE_CLASS[m.opts.size ?? 'md'],
                    m.opts.className,
                    PHONE_SHEET,
                  )}
                  style={{
                    zIndex: poseOut ? 60 : 50 - depth,
                    transformOrigin: 'center',
                    transform: poseOut
                      ? `translateX(${ENTER_SHIFT_PX}px) scale(${ENTER_SCALE})`
                      : `translateX(${-depth * SHIFT_PX}px) scale(${1 - depth * SCALE_STEP})`,
                    opacity: poseOut ? 0 : Math.max(0, 1 - depth * OPACITY_STEP),
                  }}
                >
                  {typeof m.content === 'function'
                    ? m.content({ id: m.id, close: () => closeModal(m.id) })
                    : m.content}
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </ModalContext.Provider>
  );
}

// ModalPanel — the standard panel chrome: a header (close X + title + optional
// actions), a scrollable body, and an optional footer. Fills the panel height.
export function ModalPanel({
  title,
  onClose,
  actions,
  footer,
  bodyClassName,
  children,
}: {
  title: ReactNode;
  onClose: () => void;
  actions?: ReactNode;
  footer?: ReactNode;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-border px-5 py-4">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="text-text-muted transition-colors hover:text-text max-md:-m-3 max-md:p-3"
            >
              <X className="size-5" />
            </button>
          </TooltipTrigger>
          <TooltipContent className="inline-flex items-center gap-1">
            Close <Kbd>esc</Kbd>
          </TooltipContent>
        </Tooltip>
        <h2 className="text-base font-semibold text-text">{title}</h2>
        {actions ? <IconRow className="ml-auto">{actions}</IconRow> : null}
      </div>
      <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-4 max-md:px-4', bodyClassName)}>
        {children}
      </div>
      {footer ? <div className={cn('border-t border-border px-5 py-4', PHONE_FOOTER)}>{footer}</div> : null}
    </div>
  );
}

// useModals returns the modal manager. openModal() returns the new modal's
// id; closeModal(id) dismisses it. Destructure what you need:
//   const { openModal, closeModal, closeActive } = useModals();
export function useModals(): ModalContextValue {
  const ctx = useContext(ModalContext);
  if (!ctx) throw new Error('useModals must be used within <ModalProvider>');
  return ctx;
}

export function useActiveModalId(): string | null {
  return useContext(ModalContext)?.activeId ?? null;
}

/** A ref for the field to focus again when the panel stacked on top of `modalId` closes. */
export function useReturnFocus<T extends HTMLElement>(modalId: string) {
  const { activeId } = useModals();
  const field = useRef<T>(null);
  const wasCovered = useRef(false);
  useEffect(() => {
    if (activeId !== modalId) {
      wasCovered.current = activeId !== null;
      return;
    }
    if (wasCovered.current) field.current?.focus();
    wasCovered.current = false;
  }, [activeId, modalId]);
  return field;
}
