import { Box, Heading, HStack } from '@chakra-ui/react';
import { PreferencesPanel } from '../components/user/PreferencesPanel';
import { BackButton } from '../components/ui/BackButton';

export default function SettingsPreferences() {
  return (
    <Box maxW="400px" mx="auto" py={{ base: 2, md: 8 }}>
      <HStack justify="space-between" mb={6}>
        <Heading size="lg">Preferences</Heading>
        <BackButton parent="/settings" />
      </HStack>
      <PreferencesPanel />
    </Box>
  );
}
