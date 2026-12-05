import { Box, Flex, HStack, Text, Button, IconButton, Popover, Portal, Badge } from '@chakra-ui/react';
import { TabLink } from './TabLink';
import { useAuthStore } from '../../store/authStore';
import { SettingsPanel } from '../user/SettingsPanel';
import { PreferencesPanel } from '../user/PreferencesPanel';
import { SettingsIcon } from '../ui/icons';
import { useShoppingRemainingCount } from '../../hooks/useShoppingList';

const desktopLinkStyle: React.CSSProperties = {
  color: 'white',
  fontWeight: '500',
  textDecoration: 'none',
};

export function NavBar() {
  const { user } = useAuthStore();
  const shoppingCount = useShoppingRemainingCount();

  return (
    <Box as="header" bg="green.700" color="white" px={4} py={3} shadow="md" hideBelow="md">
      <Flex align="center" justify="space-between" maxW="1200px" mx="auto">
        <TabLink to="/recipes" style={{ textDecoration: 'none' }}>
          <Text fontSize="xl" fontWeight="bold" color="white">
            RecipeVault
          </Text>
        </TabLink>

        {/* Desktop nav; mobile uses the fixed BottomNav instead */}
        <HStack gap={4} hideBelow="md">
          <TabLink to="/recipes" style={desktopLinkStyle}>My Recipes</TabLink>
          <TabLink to="/collections" style={desktopLinkStyle}>Collections</TabLink>
          <TabLink to="/shopping" style={desktopLinkStyle}>
            <HStack gap={1.5} as="span">
              Shopping
              {shoppingCount > 0 && (
                <Badge
                  size="sm"
                  variant="solid"
                  colorPalette="orange"
                  borderRadius="full"
                  aria-label={`${shoppingCount} items left to buy`}
                >
                  {shoppingCount > 99 ? '99+' : shoppingCount}
                </Badge>
              )}
            </HStack>
          </TabLink>
          <TabLink to="/recipes/add" style={desktopLinkStyle}>+ Add Recipe</TabLink>
          <Popover.Root positioning={{ placement: 'bottom-end' }}>
            <Popover.Trigger asChild>
              <IconButton
                aria-label="Preferences"
                size="sm"
                variant="outline"
                colorPalette="gray"
                color="white"
                borderColor="whiteAlpha.600"
                _hover={{ bg: 'green.600' }}
              >
                <SettingsIcon size={16} />
              </IconButton>
            </Popover.Trigger>
            <Portal>
              <Popover.Positioner>
                <Popover.Content w="300px" maxW="90vw">
                  <Popover.Arrow />
                  <Popover.Body>
                    <PreferencesPanel />
                  </Popover.Body>
                </Popover.Content>
              </Popover.Positioner>
            </Portal>
          </Popover.Root>
          <Popover.Root positioning={{ placement: 'bottom-end' }}>
            <Popover.Trigger asChild>
              <Button size="sm" variant="outline" colorPalette="gray" color="white" borderColor="whiteAlpha.600" _hover={{ bg: 'green.600' }}>
                {user?.username}
              </Button>
            </Popover.Trigger>
            <Portal>
              <Popover.Positioner>
                <Popover.Content w="340px" maxW="90vw">
                  <Popover.Arrow />
                  <Popover.Body>
                    <SettingsPanel />
                  </Popover.Body>
                </Popover.Content>
              </Popover.Positioner>
            </Portal>
          </Popover.Root>
        </HStack>
      </Flex>
    </Box>
  );
}
