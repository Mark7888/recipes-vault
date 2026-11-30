import axios from 'axios';

const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

export interface AdminUser {
  id: string;
  username: string;
  status: 'ACTIVE' | 'PENDING_DELETION';
  /** Access to the AI recipe assistant; off unless an admin turns it on. */
  aiEnabled: boolean;
  createdAt: string;
}

export interface AdminInvite {
  id: string;
  token: string;
  description: string;
  used: boolean;
  usedBy: { username: string } | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface AdminPasswordReset {
  id: string;
  token: string;
  user: { username: string };
  used: boolean;
  revokedAt: string | null;
  createdAt: string;
  expiresAt: string;
}

export type AiTask = 'chat' | 'recipe' | 'capture' | 'rework';

export interface AiModelOption {
  id: string;
  name: string;
  created: number | null;
  contextLength: number | null;
  /** USD per million tokens; null when unknown or variable. */
  promptPrice: number | null;
  completionPrice: number | null;
  images: boolean;
  structuredOutput: boolean;
  /** False for the default model when OpenRouter's list does not have it. */
  listed: boolean;
}

export interface AiModelSettings {
  mode: 'single' | 'advanced';
  /** null = the server's default model. */
  single: string | null;
  tasks: Record<AiTask, string | null>;
}

export interface AiModelsView {
  configured: boolean;
  defaultModel: string;
  patterns: string[];
  catalog: { loaded: boolean; fetchedAt: string | null; error: string | null };
  tasks: { key: AiTask; images: boolean; structuredOutput: boolean }[];
  models: AiModelOption[];
  settings: AiModelSettings;
  effective: Record<AiTask, { model: string; picked: string | null; unavailable: boolean }>;
}

export const adminApi = {
  login: (username: string, password: string) =>
    axios.post('/api/admin/login', { username, password }).then(r => r.data as { token: string }),

  getUsers: (token: string) =>
    axios.get('/api/admin/users', auth(token)).then(r => r.data as AdminUser[]),

  deleteUser: (token: string, userId: string) =>
    axios.delete(`/api/admin/users/${userId}`, auth(token)).then(r => r.data as { status: string }),

  setUserAiAccess: (token: string, userId: string, enabled: boolean) =>
    axios.patch(`/api/admin/users/${userId}/ai-access`, { enabled }, auth(token)).then(r => r.data as AdminUser),

  getAiModels: (token: string) =>
    axios.get('/api/admin/ai/models', auth(token)).then(r => r.data as AiModelsView),

  saveAiModels: (token: string, settings: AiModelSettings) =>
    axios.put('/api/admin/ai/models', settings, auth(token)).then(r => r.data as AiModelsView),

  refreshAiModels: (token: string) =>
    axios.post('/api/admin/ai/models/refresh', {}, auth(token)).then(r => r.data as AiModelsView),

  getInvites: (token: string) =>
    axios.get('/api/admin/invites', auth(token)).then(r => r.data as AdminInvite[]),

  createInvite: (token: string, description?: string) =>
    axios.post('/api/admin/invites', { description }, auth(token)).then(r => r.data as { token: string }),

  revokeInvite: (token: string, inviteId: string) =>
    axios.delete(`/api/admin/invites/${inviteId}`, auth(token)).then(r => r.data as AdminInvite),

  createPasswordReset: (token: string, userId: string) =>
    axios.post('/api/admin/password-resets', { userId }, auth(token)).then(r => r.data as { token: string }),

  getPasswordResets: (token: string) =>
    axios.get('/api/admin/password-resets', auth(token)).then(r => r.data as AdminPasswordReset[]),

  revokePasswordReset: (token: string, resetId: string) =>
    axios.delete(`/api/admin/password-resets/${resetId}`, auth(token)).then(r => r.data as AdminPasswordReset),
};
