import { describe, expect, it } from 'vitest';
import { readRecipeFilters, writeRecipeFilters, type RecipeFilters } from './recipe-filters';

describe('recipe list filters in the URL', () => {
  it('reads an empty query as no filters, newest first', () => {
    expect(readRecipeFilters(new URLSearchParams())).toEqual({
      search: '', tags: [], site: '', origin: '', sort: 'newest',
    });
  });

  it('round-trips every filter, tags with commas and spaces included', () => {
    const filters: RecipeFilters = {
      search: 'red soup',
      tags: ['quick, easy', 'vegan'],
      site: 'example.com',
      origin: 'AI_PARSED',
      sort: 'title-asc',
    };
    const url = writeRecipeFilters(filters).toString();
    expect(readRecipeFilters(new URLSearchParams(url))).toEqual(filters);
  });

  it('leaves defaults out of the URL', () => {
    expect(writeRecipeFilters({ search: '', tags: [], site: '', origin: '', sort: 'newest' }).toString()).toBe('');
  });

  it('drops an origin or sort the app does not know', () => {
    const filters = readRecipeFilters(new URLSearchParams('origin=SCANNED&sort=random'));
    expect(filters.origin).toBe('');
    expect(filters.sort).toBe('newest');
  });

  it('ignores empty and repeated tags', () => {
    expect(readRecipeFilters(new URLSearchParams('tag=&tag=vegan&tag=vegan')).tags).toEqual(['vegan']);
  });
});
