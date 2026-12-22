import { describe, expect, it } from 'vitest';
import { dayKey, pad2, parseDayKey } from '../date-field';

describe('day keys', () => {
  it('round-trips day keys and rejects junk', () => {
    const day = new Date(2027, 0, 3);
    expect(dayKey(day)).toBe('2027-01-03');
    expect(parseDayKey('2027-01-03')?.getTime()).toBe(day.getTime());
    expect(parseDayKey('soon')).toBeNull();
    expect(parseDayKey(null)).toBeNull();
  });

  it('pads to two digits', () => {
    expect(pad2(7)).toBe('07');
    expect(pad2(12)).toBe('12');
  });
});
