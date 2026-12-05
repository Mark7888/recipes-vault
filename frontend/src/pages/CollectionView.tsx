import { useMemo, useState } from 'react';
import {
  Badge, Box, Button, Flex, Grid, Heading, HStack, Input, Spinner, Text, VStack,
} from '@chakra-ui/react';
import { useParams, Link } from 'react-router-dom';
import {
  useCollection, useRemoveRecipeFromCollection, useAcceptTransfer, useRejectTransfer,
} from '../hooks/useCollections';
import { useAuthStore } from '../store/authStore';
import { RecipeCard } from '../components/recipe/RecipeCard';
import { ShareCollectionPanel } from '../components/collection/ShareCollectionPanel';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useSearchParamsState } from '../hooks/useHistoryNavigation';
import type { NavState } from '../utils/navigation';

const ADDERS_VISIBLE_LIMIT = 8;

interface CollectionFilters {
  search: string;
  /** The member whose additions are shown, or null for everyone's. */
  addedBy: string | null;
}

// Kept in the URL (`?q=…&by=…`) so that Back from a recipe returns to the
// same filtered collection.
function readFilters(params: URLSearchParams): CollectionFilters {
  return { search: params.get('q') ?? '', addedBy: params.get('by') || null };
}

function writeFilters({ search, addedBy }: CollectionFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (search) params.set('q', search);
  if (addedBy) params.set('by', addedBy);
  return params;
}

export default function CollectionView() {
  const { id } = useParams<{ id: string }>();
  const { data: collection, isLoading } = useCollection(id!);
  const { user } = useAuthStore();
  const removeRecipe = useRemoveRecipeFromCollection();
  const acceptTransfer = useAcceptTransfer();
  const rejectTransfer = useRejectTransfer();
  const [filters, setFilters] = useSearchParamsState(readFilters, writeFilters);
  const { search, addedBy: adderFilter } = filters;
  const setSearch = (value: string) => setFilters({ ...filters, search: value });
  const setAdderFilter = (value: string | null) => setFilters({ ...filters, addedBy: value });
  const [showAllAdders, setShowAllAdders] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);

  const adders = useMemo(() => {
    const map = new Map<string, string>();
    collection?.recipes?.forEach((rc) => {
      if (rc.addedBy) map.set(rc.addedBy.id, rc.addedBy.username);
    });
    return Array.from(map.entries()).map(([uid, username]) => ({ id: uid, username }));
  }, [collection?.recipes]);

  if (isLoading) return <Box p={8} textAlign="center"><Spinner size="xl" /></Box>;
  if (!collection) {
    return (
      <Box p={4} bg="bg.error" borderRadius="md" borderWidth="1px" borderColor="border.error">
        <Text color="fg.error">Collection not found.</Text>
      </Box>
    );
  }

  const myMembership = collection.members.find((m) => m.userId === user?.id);
  const isOwner = myMembership?.role === 'OWNER';
  const isBook = collection.isDefault;
  const bookOwner = isBook ? collection.members.find((m) => m.role === 'OWNER')?.user.username : undefined;
  const incomingTransfer = collection.pendingTransfer?.toUser.id === user?.id ? collection.pendingTransfer : undefined;

  const handleReject = async () => {
    await rejectTransfer.mutateAsync(id!);
    setConfirmReject(false);
  };

  const filteredRecipes = (collection.recipes ?? []).filter((rc) => {
    const matchesSearch = !search || rc.recipe?.title.toLowerCase().includes(search.toLowerCase());
    const matchesAdder = !adderFilter || rc.addedById === adderFilter;
    return matchesSearch && matchesAdder;
  });

  return (
    <Box py={4}>
      <Flex justify="space-between" mb={6} align="start" direction={{ base: 'column', sm: 'row' }} gap={3}>
        <VStack align="start" gap={1}>
          <HStack gap={2}>
            <Heading size="lg">{collection.name}</Heading>
            {collection.pendingTransfer && (
              <Badge colorPalette="orange" size="sm">Transfer pending</Badge>
            )}
          </HStack>
          <Text fontSize="sm" color="fg.muted">{collection.members.length} members</Text>
          {isBook && (
            <Text fontSize="sm" color="fg.muted">
              Every recipe {isOwner ? 'you add' : `${bookOwner ?? 'the owner'} adds`} shows up here automatically.
            </Text>
          )}
        </VStack>
        <HStack gap={2} align="start" flexWrap="wrap">
          {isOwner && (
            <ShareCollectionPanel
              collectionId={id!}
              members={collection.members}
              currentUserId={user!.id}
              viewerOnly={isBook}
            />
          )}
          <Link to={`/collections/${id}/edit`} state={{ fromParent: true } satisfies NavState}>
            <Button size="sm" colorPalette="green" variant="outline">Manage Collection</Button>
          </Link>
        </HStack>
      </Flex>

      {incomingTransfer && (
        <HStack
          w="full"
          justify="space-between"
          p={3}
          mb={6}
          bg="bg.warning"
          borderRadius="md"
          borderWidth="1px"
          borderColor="border.warning"
          flexWrap="wrap"
          gap={2}
        >
          <Text color="fg.warning" fontSize="sm">
            {incomingTransfer.fromUser.username} wants to transfer ownership of this collection to you.
          </Text>
          <HStack gap={2} flexShrink={0}>
            <Button
              size="xs"
              colorPalette="green"
              loading={acceptTransfer.isPending}
              onClick={() => acceptTransfer.mutate(id!)}
            >
              Accept
            </Button>
            <Button
              size="xs"
              variant="outline"
              colorPalette="red"
              onClick={() => setConfirmReject(true)}
            >
              Reject
            </Button>
          </HStack>
        </HStack>
      )}
      <ConfirmDialog
        open={confirmReject}
        title="Reject transfer?"
        message={`You'll decline ownership of "${collection.name}". ${incomingTransfer?.fromUser.username ?? 'The current owner'} will remain the Owner.`}
        confirmLabel="Reject"
        loading={rejectTransfer.isPending}
        onConfirm={handleReject}
        onCancel={() => setConfirmReject(false)}
      />

      {/* Search + adder filter */}
      <VStack align="start" gap={3} mb={6}>
        <Input
          placeholder="Search recipes…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          w="full"
          maxW="400px"
        />
        {adders.length > 1 && (
          <HStack gap={2} flexWrap="wrap">
            <Text fontSize="sm" color="fg.muted">Added by:</Text>
            <Badge
              cursor="pointer"
              colorPalette={adderFilter === null ? 'green' : 'gray'}
              variant={adderFilter === null ? 'solid' : 'outline'}
              onClick={() => setAdderFilter(null)}
            >
              All
            </Badge>
            {(showAllAdders ? adders : adders.slice(0, ADDERS_VISIBLE_LIMIT)).map((a) => (
              <Badge
                key={a.id}
                cursor="pointer"
                colorPalette={adderFilter === a.id ? 'green' : 'gray'}
                variant={adderFilter === a.id ? 'solid' : 'outline'}
                onClick={() => setAdderFilter(adderFilter === a.id ? null : a.id)}
              >
                {a.username}
              </Badge>
            ))}
            {!showAllAdders && adders.length > ADDERS_VISIBLE_LIMIT && (
              <Badge cursor="pointer" colorPalette="gray" variant="subtle" onClick={() => setShowAllAdders(true)}>
                +{adders.length - ADDERS_VISIBLE_LIMIT} more
              </Badge>
            )}
          </HStack>
        )}
      </VStack>

      {filteredRecipes.length > 0 ? (
        <Grid
          templateColumns={{ base: 'repeat(auto-fill, minmax(150px, 1fr))', md: 'repeat(auto-fill, minmax(240px, 1fr))' }}
          gap={{ base: 3, md: 4 }}
        >
          {filteredRecipes.map((rc) => {
            if (!rc.recipe) return null;
            // Nothing was put in a book by hand, so nothing can be taken out.
            const canRemove = !isBook && (isOwner || rc.addedById === user?.id);
            return (
              <RecipeCard
                key={rc.id}
                recipe={rc.recipe}
                addedBy={rc.addedBy?.username ?? '—'}
                onRemove={canRemove ? () => removeRecipe.mutate({ id: id!, recipeId: rc.recipeId }) : undefined}
                isRemoving={removeRecipe.isPending && (removeRecipe.variables as { recipeId: string })?.recipeId === rc.recipeId}
              />
            );
          })}
        </Grid>
      ) : (
        <Box textAlign="center" py={12}>
          <Text color="fg.muted">
            {search || adderFilter
              ? 'No recipes match your filters.'
              : isBook
                ? `No recipes yet — the first one ${isOwner ? 'you capture' : `${bookOwner ?? 'the owner'} captures`} shows up here.`
                : 'No recipes in this collection yet.'}
          </Text>
        </Box>
      )}
    </Box>
  );
}
