import { env } from './config/env.js';
import { createApplication } from './app/create-app.js';
import { prisma } from './infrastructure/database/prisma.js';
import { logger } from './infrastructure/logging/logger.js';
import { startBackgroundJobs } from './jobs/background-jobs.js';

const { app } = createApplication();
const stopJobs = startBackgroundJobs(prisma);
const server = app.listen(env.PORT, () => logger.info({ port: env.PORT }, 'AutoDrive backend started'));

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down');
  stopJobs();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

