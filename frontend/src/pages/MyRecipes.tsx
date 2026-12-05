import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, Field, Flex, Grid, Heading, HStack, Input, NativeSelect, Spinner, Text } from '@chakra-ui/react';
import { Link } from 'react-router-dom';
import { useRecipes, useRecipeSites } from '../hooks/useRecipes';
import { RecipeCard } from '../components/recipe/RecipeCard';
import { TagInput } from '../components/recipe/TagInput';
import { ChevronDownIcon } from '../components/ui/icons';
import { RECIPE_ORIGIN_FILTERS, RECIPE_ORIGIN_FILTER_LABELS, type RecipeOriginFilter } from '../utils/origin';
import { RECIPE_SORTS, readRecipeFilters, writeRecipeFilters, type RecipeFilters } from '../utils/recipe-filters';
import { useSearchParamsState } from '../hooks/useHistoryNavigation';
import type { RecipeSort } from '../api/recipes.api';

const SORT_LABELS: Record<RecipeSort, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  'title-asc': 'Title (A–Z)',
  'title-desc': 'Title (Z–A)',
  'prep-time': 'Prep time (shortest)',
};

export default function MyRecipes() {
  // In the URL, so that Back from a recipe returns to the same filtered list.
  const [filters, setFilters] = useSearchParamsState(readRecipeFilters, writeRecipeFilters);
  const { search, tags: filterTags, site: filterSite, origin: filterOrigin, sort } = filters;
  const setFilter = <K extends keyof RecipeFilters>(key: K, value: RecipeFilters[K]) => setFilters({ ...filters, [key]: value });
  const [showMoreFilters, setShowMoreFilters] = useState(() => Boolean(filterSite || filterOrigin));
  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useRecipes({
    search: search || undefined,
    tags: filterTags.length ? filterTags : undefined,
    site: filterSite || undefined,
    origin: filterOrigin || undefined,
    sort,
  });
  const { data: sites } = useRecipeSites();
  const recipes = useMemo(() => data?.pages.flatMap((p) => p.items) ?? [], [data]);

  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const extraFilterCount = (filterSite ? 1 : 0) + (filterOrigin ? 1 : 0);
  const hasAnyFilter = Boolean(search) || filterTags.length > 0 || extraFilterCount > 0;

  return (
    <Box py={4}>
      <HStack justify="space-between" mb={6}>
        <Heading size="lg">My Recipes</Heading>
        <Link to="/recipes/add">
          <Button colorPalette="green">+ Add Recipe</Button>
        </Link>
      </HStack>

      <Flex gap={4} mb={showMoreFilters ? 3 : 6} direction={{ base: 'column', md: 'row' }} align={{ md: 'flex-start' }}>
        <Input
          placeholder="Search recipes..."
          value={search}
          onChange={(e) => setFilter('search', e.target.value)}
          w="full"
          maxW={{ md: '400px' }}
        />
        <Box w="full" maxW={{ md: '400px' }}>
          <TagInput value={filterTags} onChange={(tags) => setFilter('tags', tags)} placeholder="Filter by tag..." />
        </Box>
        <NativeSelect.Root size="md" w={{ base: 'full', md: '200px' }} flexShrink={0}>
          <NativeSelect.Field value={sort} onChange={(e) => setFilter('sort', e.target.value as RecipeSort)}>
            {RECIPE_SORTS.map((opt) => (
              <option key={opt} value={opt}>{SORT_LABELS[opt]}</option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
        <Button variant="outline" onClick={() => setShowMoreFilters((v) => !v)} flexShrink={0}>
          More filters{extraFilterCount > 0 ? ` (${extraFilterCount})` : ''}{' '}
          <ChevronDownIcon size={14} style={{ display: 'inline', transform: showMoreFilters ? 'rotate(180deg)' : undefined, transition: 'transform 0.15s' }} />
        </Button>
      </Flex>

      {showMoreFilters && (
        <Box borderWidth="1px" borderRadius="md" p={4} mb={6} bg="bg.subtle">
          <Flex gap={4} direction={{ base: 'column', md: 'row' }} align={{ md: 'flex-end' }}>
            <Field.Root w="full" maxW={{ md: '300px' }}>
              <Field.Label fontSize="sm">Site</Field.Label>
              <NativeSelect.Root size="sm" bg="bg.panel">
                <NativeSelect.Field
                  value={filterSite}
                  onChange={(e) => setFilter('site', e.target.value)}
                >
                  <option value="">All sites</option>
                  {sites?.map((site) => (
                    <option key={site} value={site}>{site}</option>
                  ))}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </Field.Root>
            <Field.Root w="full" maxW={{ md: '300px' }}>
              <Field.Label fontSize="sm">Origin</Field.Label>
              <NativeSelect.Root size="sm" bg="bg.panel">
                <NativeSelect.Field
                  value={filterOrigin}
                  onChange={(e) => setFilter('origin', e.target.value as RecipeOriginFilter | '')}
                >
                  <option value="">Any origin</option>
                  {RECIPE_ORIGIN_FILTERS.map((opt) => (
                    <option key={opt} value={opt}>{RECIPE_ORIGIN_FILTER_LABELS[opt]}</option>
                  ))}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </Field.Root>
            {extraFilterCount > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setFilters({ ...filters, site: '', origin: '' })}>
                Clear
              </Button>
            )}
          </Flex>
        </Box>
      )}

      {isLoading ? (
        <Box textAlign="center" py={12}><Spinner size="xl" /></Box>
      ) : recipes.length > 0 ? (
        <>
          <Grid
            templateColumns={{ base: 'repeat(auto-fill, minmax(150px, 1fr))', md: 'repeat(auto-fill, minmax(240px, 1fr))' }}
            gap={{ base: 3, md: 4 }}
          >
            {recipes.map((recipe) => (
              <RecipeCard key={recipe.id} recipe={recipe} />
            ))}
          </Grid>
          <Box ref={sentinelRef} h="1px" />
          {isFetchingNextPage && (
            <Box textAlign="center" py={6}><Spinner /></Box>
          )}
          {!hasNextPage && !isFetchingNextPage && recipes.length > 0 && (
            <Text color="fg.subtle" fontSize="sm" textAlign="center" py={6}>
              That's all your recipes.
            </Text>
          )}
        </>
      ) : (
        <Box textAlign="center" py={12}>
          <Text color="fg.muted">
            {hasAnyFilter ? 'No recipes match your search.' : 'No recipes yet. Add your first recipe!'}
          </Text>
          {!hasAnyFilter && (
            <Link to="/recipes/add">
              <Button colorPalette="green" mt={4}>Add Recipe</Button>
            </Link>
          )}
        </Box>
      )}
    </Box>
  );
}
