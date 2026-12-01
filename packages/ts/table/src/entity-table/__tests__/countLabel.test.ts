import { describe, expect, it } from 'vitest';
import { defaultCountLabel } from '../EntitySchemaTable';

describe('defaultCountLabel', () => {
  it('pluralises a singular title', () => {
    expect(defaultCountLabel('User', 1)).toBe('1 user');
    expect(defaultCountLabel('User', 2)).toBe('2 users');
    expect(defaultCountLabel('App', 1234)).toBe('1,234 apps');
  });
  it('leaves an already plural title alone', () => {
    expect(defaultCountLabel('Logs', 3)).toBe('3 logs');
  });
});
