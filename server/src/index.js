import { createApp } from './app.js';
import { config } from './config.js';
import { logger } from './logger.js';
import { pool } from './db/pool.js';

const server = createApp().listen(config.port, () => {
  logger.info(`API CovoitCampus 360 à l'écoute sur le port ${config.port} (docs : /api/docs)`);
});

function shutdown(signal) {
  logger.info({ signal }, 'Arrêt en cours');
  server.close(() => pool.end().then(() => process.exit(0)));
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
