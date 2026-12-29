import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RelativeTime } from './relative-time';

afterEach(() => vi.useRealTimers());

it('counts up without a new value, and dashes what it cannot read', () => {
  vi.useFakeTimers({ now: new Date('2026-12-01T00:10:00Z') });
  render(<RelativeTime value="2026-12-01T00:08:00Z" />);
  expect(screen.getByText('2 minutes ago')).toBeTruthy();
  act(() => vi.advanceTimersByTime(60_000));
  expect(screen.getByText('3 minutes ago')).toBeTruthy();
  render(<RelativeTime value="soon" />);
  expect(screen.getByText('—')).toBeTruthy();
});
