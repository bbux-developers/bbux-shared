import { useEffect, useRef, useState } from 'react';
import { useActiveModalId } from './modal-context';

export function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  return (
    t instanceof HTMLInputElement ||
    t instanceof HTMLTextAreaElement ||
    t instanceof HTMLSelectElement ||
    t.isContentEditable ||
    !!t.closest?.('[cmdk-root]')
  );
}

export type ShortcutHandler = (() => void) | false | null | undefined;

function pick(bindings: Record<string, ShortcutHandler>, e: KeyboardEvent): ShortcutHandler {
  const k = e.key.toLowerCase();
  const shifted = `shift+${k}`;
  if (e.shiftKey && shifted in bindings) return bindings[shifted];
  return bindings[k];
}

function overlayOpen(): boolean {
  return !!document.querySelector('[data-radix-popper-content-wrapper]');
}

export function usePageShortcuts(bindings: Record<string, ShortcutHandler>) {
  const activeId = useActiveModalId();
  const ref = useRef(bindings);
  ref.current = bindings;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (activeId || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTyping(e) || overlayOpen()) return;
      const fn = pick(ref.current, e);
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeId]);
}

export interface KeyShortcutOptions {
  modalId?: string;
  anyModal?: boolean;
  whileTyping?: boolean;
  whileOverlay?: boolean;
}

function combo(e: KeyboardEvent, shift: boolean): string {
  return `${e.metaKey || e.ctrlKey ? 'mod+' : ''}${e.altKey ? 'alt+' : ''}${shift ? 'shift+' : ''}${e.key.toLowerCase()}`;
}

function pickCombo(bindings: Record<string, ShortcutHandler>, e: KeyboardEvent): ShortcutHandler {
  const exact = combo(e, e.shiftKey);
  if (exact in bindings) return bindings[exact];
  return e.shiftKey ? bindings[combo(e, false)] : undefined;
}

export function useKeyShortcuts(
  bindings: Record<string, ShortcutHandler>,
  { modalId, anyModal = false, whileTyping = false, whileOverlay = false }: KeyShortcutOptions = {},
) {
  const activeId = useActiveModalId();
  const ref = useRef(bindings);
  ref.current = bindings;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (!anyModal && (activeId ?? undefined) !== modalId) return;
      if (!whileTyping && isTyping(e)) return;
      if (!whileOverlay && overlayOpen()) return;
      const fn = pickCombo(ref.current, e);
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeId, modalId, anyModal, whileTyping, whileOverlay]);
}

export function usePanelShortcuts(modalId: string, bindings: Record<string, ShortcutHandler>) {
  const activeId = useActiveModalId();
  const ref = useRef(bindings);
  ref.current = bindings;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (activeId !== modalId || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTyping(e) || overlayOpen()) return;
      const fn = ref.current[e.key.toLowerCase()];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeId, modalId]);
}

export function useRowChords(
  actions: Record<string, ((index: number) => void) | false>,
  modalId?: string,
) {
  const activeId = useActiveModalId();
  const [armed, setArmed] = useState<string | null>(null);
  const ref = useRef(actions);
  ref.current = actions;
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(null), 3000);
    return () => window.clearTimeout(t);
  }, [armed]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((activeId && activeId !== modalId) || isTyping(e)) return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && ref.current[k]) {
        e.preventDefault();
        setArmed(k);
        return;
      }
      if (!armed) return;
      if ((e.metaKey || e.ctrlKey) && /^[a-z]$/.test(k)) {
        setArmed(null);
        return;
      }
      if (e.key === 'Escape') {
        setArmed(null);
        return;
      }
      if (!/^[1-9]$/.test(e.key)) return;
      e.preventDefault();
      const fn = ref.current[armed];
      setArmed(null);
      if (fn) fn(Number(e.key) - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeId, armed, modalId]);
  return armed;
}

export function useSubmitShortcut(onSubmit: () => void, enabled = true, modalId?: string) {
  const activeId = useActiveModalId();
  const scoped = modalId === undefined || activeId === modalId;
  useEffect(() => {
    if (!enabled || !scoped) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        onSubmit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
}
