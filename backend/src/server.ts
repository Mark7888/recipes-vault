import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { initAdminAuth } from './services/admin-auth.service.js';
import { ensureImagesDir } from './services/image-storage.service.js';
import { startUserCleanupWorker, stopUserCleanupWorker } from './workers/user-cleanup.worker.js';

export { logger, prisma };

async function main() {
  await initAdminAuth();
  await ensureImagesDir();
  startUserCleanupWorker();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    // The port comes from the bound socket rather than the config: nothing read
    // from the environment is logged, as some of it is secret.
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : undefined;
    logger.info({ port }, 'RecipeVault backend listening');
  });

  process.on('SIGTERM', async () => {
    logger.info('SIGTERM received, shutting down gracefully');
    stopUserCleanupWorker();
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  });

  process.on('SIGINT', async () => {
    stopUserCleanupWorker();
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
