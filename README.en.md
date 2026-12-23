# CovoitCampus 360

[![CI](https://github.com/zemzamiadnane/covoitcampus-360/actions/workflows/ci.yml/badge.svg)](https://github.com/zemzamiadnane/covoitcampus-360/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.0.0-2f6f4f)
![Node](https://img.shields.io/badge/node-22-339933)
![License](https://img.shields.io/badge/license-MIT-blue)

*[Version française](README.md)*

A carpooling web platform for a college community: drivers publish trips, passengers search and book a seat, and contact details stay private until the driver accepts. An admin dashboard tracks seat occupancy and CO2 savings, and handles moderation.

Capstone project (Projet intégrateur 1, 420-6A2-UC). The user interface is in French.

**Version 1.0.0**: accounts and roles, vehicles, one-time and **recurring** trips, search by zone and time, bookings with no overbooking, cancellations, in-app notifications and reminders, **ratings**, **reports and account suspension**, admin dashboard with CO2 savings, CSV export and audit log.

## Screenshots

| Trip search | Trip details (passenger view) |
| --- | --- |
| ![Trip search](docs/captures/01-recherche.png) | ![Trip details, contact details hidden before acceptance](docs/captures/02-detail-trajet-passager.png) |
| **My bookings and rating** | **Publishing a recurring trip** |
| ![My bookings with the rating form](docs/captures/03-mes-reservations.png) | ![Publish form with the recurring trip option](docs/captures/04-publier-recurrent.png) |
| **Trip details (driver view)** | **Admin dashboard** |
| ![Trip details as seen by its driver](docs/captures/05-detail-trajet-conducteur.png) | ![Dashboard with indicators and CO2 savings](docs/captures/06-tableau-de-bord.png) |

## Technical highlights

- **No overbooking**: a seat is taken when the driver accepts, inside a transaction that locks the trip row (`SELECT … FOR UPDATE`). A test fires 20 simultaneous acceptances for the last seat: exactly one succeeds.
- **Privacy by design**: a single function (`serializeTrip`) decides which fields each role can see; phone number, licence plate and meeting point stay hidden until acceptance.
- **Booking state machine** (7 statuses), written as a pure module and unit-tested without a database.
- **Time zones**: timestamps stored in UTC; filters and recurring trips computed in local time (`America/Toronto`), including across daylight saving changes.
- **Quality**: 137 automated tests, an end-to-end Playwright journey, a performance benchmark (56 ms at the 99th percentile on 1,000 trips) and a three-job GitHub Actions pipeline.

## Tech stack

| Layer | Technology |
| --- | --- |
| Client | React 18, Vite, React Router, served by nginx |
| API | Node.js 22, Express 4, Zod validation, JWT and bcrypt, pino logs |
| Database | PostgreSQL 16, versioned SQL migrations |
| Tests | `node:test`, Supertest, Playwright, autocannon |
| Delivery | Docker Compose, GitHub Actions |

## Getting started

Requirement: Docker Desktop.

```bash
cp .env.example .env          # then set POSTGRES_PASSWORD and JWT_SECRET (e.g. openssl rand -hex 32)
docker compose up --build
```

Open <http://localhost:8080> for the app and <http://localhost:4000/api/docs> for the API documentation. On first start, the API runs the migrations and loads demo data. To start again from an empty database: `docker compose down -v`, then `docker compose up --build`.

## Demo accounts

Password for every account: `Demo1234!` (all data is fictional).

| Email | Role |
| --- | --- |
| `julie.admin@covoit.test` | Admin |
| `marc.conducteur@covoit.test` | Driver |
| `nadia.conductrice@covoit.test` | Driver |
| `sarah.passagere@covoit.test` | Passenger |
| `karim.passager@covoit.test` | Passenger |

## Tests

```bash
cd server
npm run lint
npm run test:unit            # no database needed
```

Integration and performance tests need a dedicated test database; see `docs/plan-de-tests.md` (in French) for the full commands and the traceability matrix.

## Project structure

```text
client/                 React application
server/src/domain/      Pure business rules (state machine, privacy, recurrence, indicators)
server/src/services/    Use cases with database access and transactions
server/src/routes/      REST routes, roles and validation
server/src/db/          SQL migrations and demo data
server/test/            Unit and integration tests
e2e/                    End-to-end test (Playwright)
docs/                   Architecture decisions, test plan, security, user guide (in French)
```

## License

Released under the MIT License: see [LICENSE](LICENSE).

## Author

**Adnane Zemzami**, computer science technology student (DEC en techniques de l'informatique).
