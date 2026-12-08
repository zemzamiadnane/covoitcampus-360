-- CovoitCampus 360 — schéma initial (toutes les tables du modèle préliminaire)
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE users (
  id               SERIAL PRIMARY KEY,
  email            CITEXT       NOT NULL UNIQUE,
  password_hash    TEXT         NOT NULL,
  first_name       VARCHAR(50)  NOT NULL,
  last_name        VARCHAR(50)  NOT NULL,
  phone            VARCHAR(20),
  pref_non_smoker  BOOLEAN      NOT NULL DEFAULT TRUE,
  pref_luggage     BOOLEAN      NOT NULL DEFAULT FALSE,
  pref_pets        BOOLEAN      NOT NULL DEFAULT FALSE,
  is_suspended     BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE user_roles (
  user_id  INT  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role     TEXT NOT NULL CHECK (role IN ('PASSENGER', 'DRIVER', 'ADMIN')),
  PRIMARY KEY (user_id, role)
);

-- Un conducteur déclare un seul véhicule (simplification documentée dans l'ADR 0001).
CREATE TABLE vehicles (
  id               SERIAL PRIMARY KEY,
  owner_id         INT          NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  make             VARCHAR(40)  NOT NULL,
  model            VARCHAR(40)  NOT NULL,
  color            VARCHAR(30)  NOT NULL,
  plate            VARCHAR(10)  NOT NULL,
  seats            SMALLINT     NOT NULL CHECK (seats BETWEEN 1 AND 7),
  smoking_allowed  BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Zones prédéfinies : coordonnées de centre fictives, aucune adresse réelle.
CREATE TABLE zones (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(60)   NOT NULL UNIQUE,
  center_lat  NUMERIC(8, 5) NOT NULL,
  center_lng  NUMERIC(8, 5) NOT NULL
);

CREATE TABLE recurring_schedules (
  id              SERIAL PRIMARY KEY,
  driver_id       INT          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin_zone_id  INT          NOT NULL REFERENCES zones(id),
  dest_zone_id    INT          NOT NULL REFERENCES zones(id),
  days_of_week    SMALLINT[]   NOT NULL,
  depart_time     TIME         NOT NULL,
  until_date      DATE         NOT NULL,
  seats_offered   SMALLINT     NOT NULL CHECK (seats_offered BETWEEN 1 AND 7),
  contribution    NUMERIC(6, 2) NOT NULL DEFAULT 0,
  meeting_point   VARCHAR(200) NOT NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK (origin_zone_id <> dest_zone_id)
);

CREATE TABLE trips (
  id               SERIAL PRIMARY KEY,
  driver_id        INT           NOT NULL REFERENCES users(id),
  vehicle_id       INT           NOT NULL REFERENCES vehicles(id),
  origin_zone_id   INT           NOT NULL REFERENCES zones(id),
  dest_zone_id     INT           NOT NULL REFERENCES zones(id),
  meeting_point    VARCHAR(200)  NOT NULL,
  depart_at        TIMESTAMPTZ   NOT NULL,
  seats_offered    SMALLINT      NOT NULL CHECK (seats_offered BETWEEN 1 AND 7),
  seats_available  SMALLINT      NOT NULL,
  contribution     NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (contribution BETWEEN 0 AND 50),
  distance_km      NUMERIC(6, 1) NOT NULL CHECK (distance_km >= 0),
  notes            VARCHAR(500),
  status           TEXT          NOT NULL DEFAULT 'PUBLISHED'
                   CHECK (status IN ('PUBLISHED', 'FULL', 'CANCELLED', 'COMPLETED')),
  schedule_id      INT           REFERENCES recurring_schedules(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CHECK (seats_available >= 0 AND seats_available <= seats_offered),
  CHECK (origin_zone_id <> dest_zone_id)
);

CREATE INDEX trips_search_idx ON trips (origin_zone_id, dest_zone_id, depart_at);
CREATE INDEX trips_driver_idx ON trips (driver_id, depart_at);

CREATE TABLE bookings (
  id                 SERIAL PRIMARY KEY,
  trip_id            INT          NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  passenger_id       INT          NOT NULL REFERENCES users(id),
  status             TEXT         NOT NULL DEFAULT 'REQUESTED'
                     CHECK (status IN ('REQUESTED', 'ACCEPTED', 'CONFIRMED', 'COMPLETED',
                                       'REFUSED', 'CANCELLED', 'NO_SHOW')),
  late_cancellation  BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Une seule réservation active par (trajet, passager).
CREATE UNIQUE INDEX bookings_one_active_idx ON bookings (trip_id, passenger_id)
  WHERE status IN ('REQUESTED', 'ACCEPTED', 'CONFIRMED');
CREATE INDEX bookings_passenger_idx ON bookings (passenger_id);

CREATE TABLE booking_history (
  id           SERIAL PRIMARY KEY,
  booking_id   INT          NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  from_status  TEXT,
  to_status    TEXT         NOT NULL,
  actor_id     INT          REFERENCES users(id),
  at           TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE ratings (
  id          SERIAL PRIMARY KEY,
  trip_id     INT          NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  author_id   INT          NOT NULL REFERENCES users(id),
  target_id   INT          NOT NULL REFERENCES users(id),
  score       SMALLINT     NOT NULL CHECK (score BETWEEN 1 AND 5),
  comment     VARCHAR(500),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (trip_id, author_id, target_id),
  CHECK (author_id <> target_id)
);

CREATE TABLE reports (
  id           SERIAL PRIMARY KEY,
  reporter_id  INT          NOT NULL REFERENCES users(id),
  target_id    INT          NOT NULL REFERENCES users(id),
  trip_id      INT          REFERENCES trips(id) ON DELETE SET NULL,
  reason       VARCHAR(500) NOT NULL,
  status       TEXT         NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED', 'DISMISSED')),
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id          SERIAL PRIMARY KEY,
  user_id     INT          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT         NOT NULL,
  payload     JSONB        NOT NULL DEFAULT '{}'::jsonb,
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, read_at);

CREATE TABLE audit_events (
  id         SERIAL PRIMARY KEY,
  actor_id   INT          REFERENCES users(id),
  action     TEXT         NOT NULL,
  entity     TEXT         NOT NULL,
  entity_id  INT,
  details    JSONB        NOT NULL DEFAULT '{}'::jsonb,
  at         TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_at_idx ON audit_events (at DESC);
