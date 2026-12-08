import { describe, expect, it } from 'vitest';
import { defaultCountLabel, filteredEmptyTitle } from '../EntitySchemaTable';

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

describe('filteredEmptyTitle', () => {
  it('uses the plural noun when given', () => {
    expect(filteredEmptyTitle('Article', 'articles')).toBe('No articles match your filters');
    expect(filteredEmptyTitle('Recently deleted', 'categories')).toBe(
      'No categories match your filters',
    );
  });
  it('pluralises a singular title otherwise', () => {
    expect(filteredEmptyTitle('Article')).toBe('No articles match your filters');
    expect(filteredEmptyTitle('Logs')).toBe('No logs match your filters');
  });
});
