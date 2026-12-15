import 'dotenv/config';

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variable d'environnement manquante : ${name} (voir .env.example)`);
  }
  return value;
}

const env = process.env.NODE_ENV ?? 'development';
const jwtSecret = required('JWT_SECRET');
// En production, un secret court ou laissé à sa valeur d'exemple rendrait les jetons falsifiables.
if (env === 'production' && (jwtSecret.length < 32 || jwtSecret.startsWith('remplace-moi'))) {
  throw new Error('JWT_SECRET doit contenir au moins 32 caractères aléatoires en production (ex. : openssl rand -hex 32).');
}

export const config = Object.freeze({
  env,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '1h',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  // Fuseau du collège : la recherche par date et par heure se fait en heure locale.
  appTimezone: process.env.APP_TIMEZONE ?? 'America/Toronto',
  co2KgPerPassengerKm: Number(process.env.CO2_KG_PER_PASSENGER_KM ?? 0.192),
  loginMaxAttempts: Number(process.env.LOGIN_MAX_ATTEMPTS ?? 5),
});
