import { useState } from 'react';
import { Box, Button, Heading, Input, VStack, Text, Container } from '@chakra-ui/react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../api/auth.api';
import { useAuthStore } from '../store/authStore';
import { PasswordInput } from '../components/ui/PasswordInput';
import { getErrorMessage } from '../utils/errors';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { user, setAuth } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // Back from the app can land here after signing in; there is nothing to do
  // on this page then. With a redirect the form stays: the server sends here
  // when its session is gone, which a stale stored user does not know yet.
  if (user && !searchParams.get('redirect')) return <Navigate to="/recipes" replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await authApi.login(username, password);
      setAuth(data.user, data.accessToken);
      const redirect = searchParams.get('redirect');
      // Only same-site paths: "//host" and "/\host" are protocol-relative URLs
      // that browsers would follow off to another site.
      if (redirect && /^\/(?![/\\])/.test(redirect)) {
        // Full navigation: the redirect target is the capture catch-all route,
        // not an in-app SPA route, so it needs a real request (with the fresh
        // refresh-token cookie) rather than client-side routing.
        // Replaced, like the in-app case, so Back does not return to the form.
        window.location.replace(redirect);
      } else {
        navigate('/recipes', { replace: true });
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Login failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box minH="100vh" bg="bg.subtle" display="flex" alignItems="center" justifyContent="center">
      <Container maxW="sm">
        <Box bg="bg.panel" p={8} borderRadius="xl" shadow="md">
          <VStack gap={6}>
            <Heading size="lg" color="green.fg">RecipeVault</Heading>
            <form onSubmit={handleSubmit} style={{ width: '100%' }}>
              <VStack gap={4}>
                <Box w="full">
                  <Text mb={1} fontWeight="medium" fontSize="sm">Username</Text>
                  <Input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username"
                    required
                  />
                </Box>
                <Box w="full">
                  <Text mb={1} fontWeight="medium" fontSize="sm">Password</Text>
                  <PasswordInput
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                  />
                </Box>
                {error && (
                  <Box w="full" p={3} bg="bg.error" borderRadius="md" borderWidth="1px" borderColor="border.error">
                    <Text color="fg.error" fontSize="sm">{error}</Text>
                  </Box>
                )}
                <Button type="submit" colorPalette="green" w="full" loading={loading}>
                  Sign In
                </Button>
              </VStack>
            </form>
          </VStack>
        </Box>
        <Text fontSize="sm" color="fg.muted" textAlign="center">
          Forgot your password? Ask the admin to generate a reset link.
        </Text>
      </Container>
    </Box>
  );
}
