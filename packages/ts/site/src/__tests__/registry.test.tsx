import { describe, expect, it } from 'vitest';
import { createRegistry } from '../registry';
import { Cards, Hero, registry } from './fixtures';

describe('createRegistry', () => {
  it('looks blocks up by type and lists them in order', () => {
    expect(registry.get('Hero')).toBe(Hero);
    expect(registry.get('Cards')).toBe(Cards);
    expect(registry.get('Nope')).toBeUndefined();
    expect(registry.has('Hero')).toBe(true);
    expect(registry.has('Nope')).toBe(false);
    expect(registry.list().map((b) => b.type)).toEqual(['Hero', 'Cards']);
  });

  it('rejects duplicate types', () => {
    expect(() => createRegistry([Hero, Hero])).toThrow(/duplicate block type "Hero"/);
  });

  it('rejects invalid type names', () => {
    expect(() => createRegistry([{ ...Hero, type: 'hero' }])).toThrow(/invalid block type/);
    expect(() => createRegistry([{ ...Hero, type: 'My-Hero' }])).toThrow(/invalid block type/);
  });
});
