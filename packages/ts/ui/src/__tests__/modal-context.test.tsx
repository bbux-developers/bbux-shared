import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModalPanel, ModalProvider, useModals } from '../modal-context';
import { TooltipProvider } from '../tooltip';

type Api = ReturnType<typeof useModals>;

function Harness({ onApi, onKey }: { onApi: (api: Api) => void; onKey?: (key: string) => void }) {
  const api = useModals();
  const { activeId } = api;
  onApi(api);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (!activeId) onKey?.(e.key);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [activeId, onKey]);
  return <span data-testid="active">{activeId ?? 'none'}</span>;
}

function Panel({ close }: { close: () => void }) {
  return (
    <ModalPanel title="Panel" onClose={close}>
      <input
        data-testid="handles-escape"
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.preventDefault();
        }}
      />
      <span data-testid="panel-body">body</span>
    </ModalPanel>
  );
}

function setup(onKey?: (key: string) => void) {
  let api: Api | undefined;
  render(
    <TooltipProvider>
      <ModalProvider>
        <Harness onApi={(a) => (api = a)} onKey={onKey} />
      </ModalProvider>
    </TooltipProvider>,
  );
  act(() => {
    api?.openModal(({ close }) => <Panel close={close} />);
  });
  return () => api as Api;
}

afterEach(() => {
  cleanup();
});

describe('a closing panel', () => {
  it("can't take the keyboard back from the one opened after it", async () => {
    const api = setup();
    const closing = screen.getByTestId('panel-body').closest('[role=dialog]');
    act(() => {
      api().openModal(<input data-testid="next" />);
    });
    expect(closing?.hasAttribute('inert')).toBe(false);
    act(() => {
      api().closeModal(api().openIds[0]);
    });
    expect(closing?.hasAttribute('inert')).toBe(true);
    expect(screen.getByTestId('next').closest('[inert]')).toBeNull();
    await waitFor(() => expect(screen.queryByTestId('panel-body')).toBeNull());
  });
});

describe('ModalProvider Escape', () => {
  it('leaves the panel open when something inside already handled the Escape', async () => {
    setup();
    fireEvent.keyDown(screen.getByTestId('handles-escape'), { key: 'Escape' });
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.getByTestId('panel-body')).toBeInTheDocument();
  });

  it('closes the panel on an unhandled Escape', async () => {
    setup();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('panel-body')).toBeNull());
  });
});

describe('ModalProvider activeId', () => {
  it('is cleared, and listeners gated on it re-armed, before the next task after closing outside an event', async () => {
    const keys: string[] = [];
    const api = setup((key) => keys.push(key));
    expect(screen.getByTestId('active')).not.toHaveTextContent('none');

    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const previous = env.IS_REACT_ACT_ENVIRONMENT;
    env.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      await Promise.resolve().then(() => api().closeActive());
      await Promise.resolve();
      expect(screen.getByTestId('active')).toHaveTextContent('none');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' }));
      expect(keys).toEqual(['n']);
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = previous;
    }
  });

  it('leaves no timer behind when its host goes away while a panel is closing', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const api = setup();
    act(() => api().closeAll());
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    cleanup();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});
