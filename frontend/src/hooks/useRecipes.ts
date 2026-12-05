import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { recipesApi, type RecipeListParams } from '../api/recipes.api';
import { collectionsApi } from '../api/collections.api';
import { collectionKeys } from './useCollections';

const PAGE_SIZE = 24;

export const recipeKeys = {
  all: ['recipes'] as const,
  list: (params?: RecipeListParams) => ['recipes', 'list', params] as const,
  sites: () => ['recipes', 'sites'] as const,
  detail: (id: string) => ['recipes', 'detail', id] as const,
  images: (id: string) => ['recipes', 'images', id] as const,
  collections: (id: string) => ['recipes', 'collections', id] as const,
  shared: (token: string) => ['recipes', 'shared', token] as const,
};

export function useRecipes(params?: Omit<RecipeListParams, 'limit' | 'offset'>) {
  return useInfiniteQuery({
    queryKey: recipeKeys.list(params),
    queryFn: ({ pageParam }) => recipesApi.list({ ...params, limit: PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => (lastPage.hasMore ? pages.length * PAGE_SIZE : undefined),
    // Back from a recipe should find every page already loaded, or the list
    // is too short to scroll back to where it was. The default five minutes
    // is less than it takes to cook from one.
    gcTime: 1000 * 60 * 60,
  });
}

export function useRecipeSites() {
  return useQuery({
    queryKey: recipeKeys.sites(),
    queryFn: () => recipesApi.listSites(),
  });
}

export function useRecipe(id: string) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: recipeKeys.detail(id),
    queryFn: async () => {
      const wasDownloading = qc.getQueryData<{ imagesDownloading?: boolean }>(recipeKeys.detail(id))?.imagesDownloading;
      const recipe = await recipesApi.get(id);
      // The last images land between two polls: once the server says it is
      // done, fetch the image list one final time so none are left out.
      if (wasDownloading && !recipe.imagesDownloading) {
        qc.invalidateQueries({ queryKey: recipeKeys.images(id) });
      }
      return recipe;
    },
    enabled: !!id,
    // A fresh capture keeps pulling images in after it opens; watch until it is done.
    refetchInterval: (query) => (query.state.data?.imagesDownloading ? 2000 : false),
  });
}

export function useSharedRecipe(token: string) {
  return useQuery({
    queryKey: recipeKeys.shared(token),
    queryFn: () => recipesApi.getShared(token),
    enabled: !!token,
    retry: false,
  });
}

export function useRecipeImages(id: string, opts: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: recipeKeys.images(id),
    queryFn: () => recipesApi.listImages(id),
    enabled: !!id,
    refetchInterval: opts.poll ? 2000 : false,
  });
}

export function useUpdateRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof recipesApi.patch>[1] }) =>
      recipesApi.patch(id, data),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: recipeKeys.detail(id) });
      qc.invalidateQueries({ queryKey: recipeKeys.all });
    },
  });
}

export function useDeleteRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => recipesApi.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: recipeKeys.all });
    },
  });
}

export function useCreateRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (title?: string) => recipesApi.create(title),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: recipeKeys.all });
    },
  });
}

export function useDuplicateRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => recipesApi.duplicate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: recipeKeys.all });
    },
  });
}

export function useCaptureRecipe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (url: string) => recipesApi.capture(url),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: recipeKeys.all });
    },
  });
}

export function useSetRecipeTags() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, tags }: { id: string; tags: string[] }) => recipesApi.setTags(id, tags),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: recipeKeys.detail(id) });
    },
  });
}

export function useRecipeCollections(recipeId: string) {
  return useQuery({
    queryKey: recipeKeys.collections(recipeId),
    queryFn: () => recipesApi.getCollections(recipeId),
    enabled: !!recipeId,
  });
}

export function useToggleRecipeInCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ collectionId, recipeId, inCollection }: { collectionId: string; recipeId: string; inCollection: boolean }) =>
      inCollection
        ? collectionsApi.removeRecipe(collectionId, recipeId)
        : collectionsApi.addRecipe(collectionId, recipeId),
    onSuccess: (_data, { recipeId }) => {
      qc.invalidateQueries({ queryKey: recipeKeys.collections(recipeId) });
      qc.invalidateQueries({ queryKey: collectionKeys.all });
    },
  });
}

export function useUploadRecipeImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => recipesApi.uploadImage(id, file),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: recipeKeys.images(id) });
      qc.invalidateQueries({ queryKey: recipeKeys.detail(id) });
    },
  });
}

export function useDeleteRecipeImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, imageId }: { id: string; imageId: string }) => recipesApi.deleteImage(id, imageId),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: recipeKeys.images(id) });
      qc.invalidateQueries({ queryKey: recipeKeys.detail(id) });
    },
  });
}

export function useReorderImages() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, imageIds }: { id: string; imageIds: string[] }) => recipesApi.reorderImages(id, imageIds),
    onMutate: async ({ id, imageIds }) => {
      await qc.cancelQueries({ queryKey: recipeKeys.images(id) });
      const previous = qc.getQueryData(recipeKeys.images(id));
      qc.setQueryData(recipeKeys.images(id), (old: { id: string }[] | undefined) =>
        old ? imageIds.map((imgId) => old.find((img) => img.id === imgId)!) : old
      );
      return { previous };
    },
    onError: (_err, { id }, context) => {
      if (context?.previous) qc.setQueryData(recipeKeys.images(id), context.previous);
    },
    onSettled: (_, __, { id }) => {
      qc.invalidateQueries({ queryKey: recipeKeys.images(id) });
    },
  });
}

export function useSetCoverImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, imageId }: { id: string; imageId: string }) => recipesApi.setCoverImage(id, imageId),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: recipeKeys.detail(id) });
    },
  });
}
