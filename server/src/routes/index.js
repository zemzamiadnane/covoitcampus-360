import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  bookingActionSchema,
  createTripSchema,
  idParamSchema,
  loginSchema,
  pageQuerySchema,
  periodQuerySchema,
  ratingSchema,
  recurringTripSchema,
  reportActionSchema,
  reportListQuerySchema,
  reportSchema,
  profileSchema,
  registerSchema,
  searchTripsSchema,
  vehicleSchema,
} from '../schemas.js';
import * as authService from '../services/authService.js';
import * as userService from '../services/userService.js';
import * as tripService from '../services/tripService.js';
import * as bookingService from '../services/bookingService.js';
import * as notificationService from '../services/notificationService.js';
import { listAuditEvents } from '../services/auditService.js';
import * as adminService from '../services/adminService.js';
import * as ratingService from '../services/ratingService.js';
import * as reportService from '../services/reportService.js';

/** Express 4 ne transmet pas les rejets de promesse : on les envoie au gestionnaire d'erreurs. */
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function buildApiRouter() {
  const api = Router();

  // Protection contre la force brute : 5 échecs par 15 minutes et par adresse IP.
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.loginMaxAttempts,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) =>
      res.status(429).json({
        error: { code: 'TOO_MANY_ATTEMPTS', message: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.' },
      }),
  });

  // --- Authentification (F-01) ---
  api.post('/auth/register', validate(registerSchema), handle(async (req, res) => {
    res.status(201).json(await authService.register(req.valid.body));
  }));
  api.post('/auth/login', loginLimiter, validate(loginSchema), handle(async (req, res) => {
    res.json(await authService.login(req.valid.body));
  }));

  // --- Zones prédéfinies ---
  api.get('/zones', handle(async (_req, res) => {
    res.json(await tripService.listZones());
  }));

  // Tout ce qui suit exige d'être connecté.
  api.use(authenticate);

  // --- Profil et véhicule (F-02) ---
  api.get('/me', handle(async (req, res) => {
    res.json(await userService.getMe(req.user.id));
  }));
  api.put('/me', validate(profileSchema), handle(async (req, res) => {
    res.json(await userService.updateProfile(req.user.id, req.valid.body));
  }));
  api.put('/me/vehicle', validate(vehicleSchema), handle(async (req, res) => {
    res.json(await userService.upsertVehicle(req.user.id, req.valid.body));
  }));

  // --- Notifications simulées (F-10) ---
  api.get('/me/notifications', handle(async (req, res) => {
    res.json(await notificationService.listNotifications(req.user.id));
  }));
  api.post('/me/notifications/read', handle(async (req, res) => {
    await notificationService.markAllRead(req.user.id);
    res.status(204).end();
  }));

  // --- Trajets et recherche (F-03, F-04, F-08) ---
  api.get('/trips', validate(searchTripsSchema, 'query'), handle(async (req, res) => {
    res.json(await tripService.searchTrips(req.user, req.valid.query));
  }));
  api.get('/trips/mine', requireRole('DRIVER'), handle(async (req, res) => {
    res.json(await tripService.listMyTrips(req.user));
  }));
  api.get('/trips/:id', validate(idParamSchema, 'params'), handle(async (req, res) => {
    res.json(await tripService.getTrip(req.valid.params.id, req.user));
  }));
  api.post('/trips', requireRole('DRIVER'), validate(createTripSchema), handle(async (req, res) => {
    res.status(201).json(await tripService.createTrip(req.user, req.valid.body));
  }));
  api.post('/trips/recurring', requireRole('DRIVER'), validate(recurringTripSchema), handle(async (req, res) => {
    res.status(201).json(await tripService.createRecurringTrips(req.user, req.valid.body));
  }));

  api.patch('/trips/:id/cancel', requireRole('DRIVER'), validate(idParamSchema, 'params'), handle(async (req, res) => {
    res.json(await tripService.cancelTrip(req.user, req.valid.params.id));
  }));

  // --- Réservations (F-05, F-06, F-07) ---
  api.post('/trips/:id/bookings', requireRole('PASSENGER'), validate(idParamSchema, 'params'), handle(async (req, res) => {
    res.status(201).json(await bookingService.requestBooking(req.user, req.valid.params.id));
  }));
  api.get('/trips/:id/bookings', validate(idParamSchema, 'params'), handle(async (req, res) => {
    res.json(await bookingService.listTripBookings(req.user, req.valid.params.id));
  }));
  api.get('/me/bookings', handle(async (req, res) => {
    res.json(await bookingService.listMyBookings(req.user));
  }));
  api.get('/bookings/:id', validate(idParamSchema, 'params'), handle(async (req, res) => {
    res.json(await bookingService.getBooking(req.user, req.valid.params.id));
  }));
  api.patch('/bookings/:id/:action', validate(bookingActionSchema, 'params'), handle(async (req, res) => {
    const { id, action } = req.valid.params;
    res.json(await bookingService.transitionBooking(req.user, id, action));
  }));

  // --- Administration (F-12) ---
  api.get('/admin/audit', requireRole('ADMIN'), validate(pageQuerySchema, 'query'), handle(async (req, res) => {
    res.json(await listAuditEvents(req.valid.query));
  }));

  // --- Évaluations et signalements (F-11, US-09, US-10) ---
  api.post('/bookings/:id/rating', validate(idParamSchema, 'params'), validate(ratingSchema), handle(async (req, res) => {
    res.status(201).json(await ratingService.rateBooking(req.user, req.valid.params.id, req.valid.body));
  }));
  api.post('/bookings/:id/report', validate(idParamSchema, 'params'), validate(reportSchema), handle(async (req, res) => {
    res.status(201).json(await reportService.createReport(req.user, req.valid.params.id, req.valid.body));
  }));
  api.get('/users/:id/ratings', validate(idParamSchema, 'params'), handle(async (req, res) => {
    res.json(await ratingService.getUserRatings(req.valid.params.id));
  }));
  api.get('/admin/reports', requireRole('ADMIN'), validate(reportListQuerySchema, 'query'), handle(async (req, res) => {
    res.json(await reportService.listReports(req.valid.query));
  }));
  api.patch('/admin/reports/:id/:action', requireRole('ADMIN'), validate(reportActionSchema, 'params'), handle(async (req, res) => {
    res.json(await reportService.resolveReport(req.user, req.valid.params.id, req.valid.params.action));
  }));
  api.patch('/admin/users/:id/reactivate', requireRole('ADMIN'), validate(idParamSchema, 'params'), handle(async (req, res) => {
    res.json(await reportService.reactivateUser(req.user, req.valid.params.id));
  }));

  // --- Tableau de bord et export (F-09, US-07, US-15) ---
  api.get('/admin/dashboard', requireRole('ADMIN'), validate(periodQuerySchema, 'query'), handle(async (req, res) => {
    res.json(await adminService.getDashboard(req.valid.query));
  }));
  api.get('/admin/trips', requireRole('ADMIN'), validate(periodQuerySchema, 'query'), handle(async (req, res) => {
    res.json(await adminService.listTrips(req.valid.query));
  }));
  api.get('/admin/trips.csv', requireRole('ADMIN'), validate(periodQuerySchema, 'query'), handle(async (req, res) => {
    const { filename, body } = await adminService.exportTripsCsv(req.valid.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(body);
  }));

  return api;
}
