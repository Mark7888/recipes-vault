import { Box, Heading, HStack } from '@chakra-ui/react';
import { ApiKeysPanel } from '../components/user/ApiKeysPanel';
import { BackButton } from '../components/ui/BackButton';

export default function SettingsApiKeys() {
  return (
    <Box maxW="560px" mx="auto" py={{ base: 2, md: 8 }}>
      <HStack justify="space-between" mb={6}>
        <Heading size="lg">API keys</Heading>
        <BackButton parent="/settings" />
      </HStack>
      <ApiKeysPanel />
    </Box>
  );
}
