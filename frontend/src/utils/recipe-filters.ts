import type { RecipeSort } from '../api/recipes.api';
import { RECIPE_ORIGIN_FILTERS, type RecipeOriginFilter } from './origin';

export const RECIPE_SORTS = ['newest', 'oldest', 'title-asc', 'title-desc', 'prep-time'] as const satisfies readonly RecipeSort[];

export interface RecipeFilters {
  search: string;
  tags: string[];
  site: string;
  origin: RecipeOriginFilter | '';
  sort: RecipeSort;
}

const DEFAULT_SORT: RecipeSort = 'newest';

/**
 * The recipe list's filters as kept in its URL (`?q=…&tag=…&tag=…&site=…&origin=…&sort=…`).
 * The URL may have been edited or bookmarked from an older version, so an
 * unknown origin or sort falls back to none rather than reaching the API.
 */
export function readRecipeFilters(params: URLSearchParams): RecipeFilters {
  const origin = params.get('origin') ?? '';
  const sort = params.get('sort') ?? '';
  return {
    search: params.get('q') ?? '',
    tags: [...new Set(params.getAll('tag').filter(Boolean))],
    site: params.get('site') ?? '',
    origin: (RECIPE_ORIGIN_FILTERS as readonly string[]).includes(origin) ? (origin as RecipeOriginFilter) : '',
    sort: (RECIPE_SORTS as readonly string[]).includes(sort) ? (sort as RecipeSort) : DEFAULT_SORT,
  };
}

/** The reverse of `readRecipeFilters`; filters left at their default are omitted. */
export function writeRecipeFilters(filters: RecipeFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.search) params.set('q', filters.search);
  for (const tag of filters.tags) params.append('tag', tag);
  if (filters.site) params.set('site', filters.site);
  if (filters.origin) params.set('origin', filters.origin);
  if (filters.sort !== DEFAULT_SORT) params.set('sort', filters.sort);
  return params;
}
