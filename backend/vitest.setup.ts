// config/env.ts validates process.env at import time and exits on a missing
// value, and almost every module reaches it. Unit tests need none of these to
// be real: Prisma is mocked wherever it is touched, and nothing connects out.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET ??= 'test-secret-that-is-at-least-32-characters-long';
process.env.ADMIN_USERNAME ??= 'admin';
process.env.ADMIN_PASSWORD ??= 'admin-password';
// Tests that need the AI configured set it themselves.
delete process.env.OPENROUTER_API_KEY;
delete process.env.PUBLIC_BASE_URL;
