import { createApp } from './app.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { pool } from './db/pool.js';
import { runScheduledJobs } from './services/schedulerService.js';

const JOBS_INTERVAL_MS = 5 * 60 * 1000;

const server = createApp().listen(config.port, () => {
  logger.info(`API CovoitCampus 360 à l'écoute sur le port ${config.port} (docs : /api/docs)`);
});

// Tâches planifiées : rappels 1 h avant le départ et fin automatique des trajets.
async function jobs() {
  try {
    const result = await runScheduledJobs();
    if (result.reminders || result.completedTrips) logger.info(result, 'Tâches planifiées exécutées');
  } catch (error) {
    logger.error(error, 'Échec des tâches planifiées');
  }
}
const jobsTimer = setInterval(jobs, JOBS_INTERVAL_MS);
setTimeout(jobs, 5_000);

function shutdown(signal) {
  logger.info({ signal }, 'Arrêt en cours');
  clearInterval(jobsTimer);
  server.close(() => pool.end().then(() => process.exit(0)));
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
