import axios from 'axios';
import { useAuthStore } from '../store/authStore';

export const apiClient = axios.create({
  baseURL: '/api',
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * The refresh in flight, if any. When the access token expires, every request
 * on the page fails with a 401 at about the same moment; they all wait on this
 * one refresh instead of each starting its own (and, if it fails, each logging
 * out and redirecting on its own).
 */
let pendingRefresh: Promise<string> | null = null;

function refreshAccessToken(): Promise<string> {
  pendingRefresh ??= axios
    .post('/api/auth/refresh', {}, { withCredentials: true })
    .then(({ data }) => {
      useAuthStore.getState().setToken(data.accessToken);
      return data.accessToken as string;
    })
    .catch((err: unknown) => {
      useAuthStore.getState().logout();
      window.location.href = '/login';
      throw err;
    })
    .finally(() => {
      pendingRefresh = null;
    });
  return pendingRefresh;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry && !original.url?.startsWith('/auth/')) {
      original._retry = true;
      try {
        const accessToken = await refreshAccessToken();
        original.headers.Authorization = `Bearer ${accessToken}`;
        return apiClient(original);
      } catch {
        // Signed out and on the way to the login page; the request fails as is.
      }
    }
    return Promise.reject(error);
  }
);
