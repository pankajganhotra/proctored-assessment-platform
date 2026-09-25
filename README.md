# Examly: Proctored Assessment Platform

An online assessment platform. Admins build assessments, configure proctoring rules and assign them
to candidates. Candidates take them in the browser with a server-driven timer, autosave, resume after
refresh and basic browser-level proctoring. Admins review submissions, grade written answers and
inspect a proctoring timeline for every attempt.

| Layer    | Stack                                                                 |
| -------- | --------------------------------------------------------------------- |
| Backend  | NestJS 11, TypeScript, Mongoose 8, Passport JWT, class-validator      |
| Database | MongoDB 7                                                             |
| Frontend | React 19, Vite 6, TypeScript, React Router 7, TanStack Query 5        |
| Tests    | Jest + Supertest + mongodb-memory-server (API), Vitest (client logic) |
| Tooling  | Docker Compose, Swagger / OpenAPI                                     |

---

## Contents

- [Features](#features)
- [Quick start with Docker](#quick-start-with-docker)
- [Local development setup](#local-development-setup)
- [Environment variables](#environment-variables)
- [Database setup and seed data](#database-setup-and-seed-data)
- [Sample login credentials](#sample-login-credentials)
- [Running tests](#running-tests)
- [API documentation](#api-documentation)
- [Architecture](#architecture)
- [Data model](#data-model)
- [How the hard parts work](#how-the-hard-parts-work)
- [Assumptions and known limitations](#assumptions-and-known-limitations)
- [Project structure](#project-structure)

---

## Features

**Admin**

- Create, edit and delete draft assessments: title, description, instructions, duration
- Questions: single choice, multiple choice and short answer, with marks, negative marks, reordering
  and a reference answer for graders
- Proctoring rules per assessment: which events to track, violation limit (auto-submit), fullscreen requirement
- Negative marking toggle
- Publish (locks content) and archive (stops new attempts)
- Assign to candidates with an optional deadline; unassign candidates who have not started
- Submissions table with live status, score, violations and timing
- Attempt review: every answer against the key, manual grading of short answers, proctoring timeline

**Candidate**

- Dashboard of assigned assessments with status and score
- Instructions and rules screen before starting
- Timer driven by the server clock, auto-submit at zero
- Autosave on every change, with retry when offline
- Resume after refresh or crash, including edits that had not reached the server yet
- Submit confirmation showing unanswered questions; duplicate submits are rejected
- Result screen with score breakdown

**Proctoring events captured:** tab switch, window blur, fullscreen exit, copy, paste, right click.

**Good-to-haves implemented:** auto-submit on timer expiry, configurable violation limit (auto-submit),
negative marking, unit and e2e tests, Docker setup. Also manual grading of short answers, assignment deadlines,
and a background sweeper that closes abandoned attempts.

---

## Quick start with Docker

Requires Docker with Compose v2.

```bash
docker compose up -d --build

# Load demo data (resets the database). The API container runs in production mode,
# where seeding is refused, so override NODE_ENV for this one command.
docker compose exec -e NODE_ENV=development api node dist/scripts/seed.js
```

| Service    | URL                             |
| ---------- | ------------------------------- |
| Web app    | http://localhost:8080           |
| API        | http://localhost:8080/api       |
| Swagger UI | http://localhost:8080/api/docs  |
| MongoDB    | mongodb://localhost:27017       |

The web container serves the built app through nginx and proxies `/api` to the API container.
Stop with `docker compose down` (add `-v` to delete the database volume).

---

## Local development setup

Requires Node.js 20+ (developed on 22) and MongoDB 7 (local install or the compose service).

```bash
# 1. MongoDB only, via Docker
docker compose up -d mongo

# 2. API
cd backend
cp .env.example .env
npm install
npm run seed          # reset the database and load demo data
npm run start:dev     # http://localhost:4000/api, Swagger at /api/docs

# 3. Web app (second terminal)
cd frontend
cp .env.example .env
npm install
npm run dev           # http://localhost:5173
```

In development Vite proxies `/api` to `http://localhost:4000`, so there is no CORS setup to do.

---

## Environment variables

### Backend (`backend/.env`)

| Variable                        | Default                                        | Description                                                              |
| ------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------ |
| `NODE_ENV`                      | `development`                                  | `development`, `production` or `test`                                    |
| `PORT`                          | `4000`                                         | HTTP port                                                                |
| `MONGODB_URI`                   | required                                       | e.g. `mongodb://localhost:27017/assessment_platform`                     |
| `JWT_SECRET`                    | required                                       | At least 16 characters                                                   |
| `JWT_EXPIRES_IN`                | `8h`                                           | Access token lifetime                                                    |
| `CORS_ORIGIN`                   | `http://localhost:5173`                        | Comma separated list of allowed origins                                  |
| `SUBMISSION_GRACE_SECONDS`      | `5`                                            | Network grace after the deadline for in-flight saves                     |
| `EXPIRY_SWEEP_INTERVAL_SECONDS` | `15`                                           | How often expired attempts are auto-submitted in the background. 0 = off |

Variables are validated at startup; the API refuses to boot with a missing or invalid value.

### Frontend (`frontend/.env`)

| Variable              | Default                 | Description                                                  |
| --------------------- | ----------------------- | ------------------------------------------------------------ |
| `VITE_API_URL`        | `/api`                  | API base URL used by the browser                             |
| `VITE_API_PROXY_TARGET` | `http://localhost:4000` | Dev server proxy target for `/api` (read by `vite.config.ts`) |

---

## Database setup and seed data

No manual database setup is needed. Collections and indexes (including the unique constraints the
business rules rely on) are created by Mongoose on startup.

`npm run seed` (or the Docker command above) **drops the configured database** and loads:

- 1 admin and 3 candidates
- **JavaScript Fundamentals**: published, 20 minutes, 6 questions of all three types, negative marking,
  all proctoring events tracked, violation limit 5, fullscreen required. Assigned to all three candidates.
- **Quick Timer Demo**: published, 2 minutes, no fullscreen, no violation limit. Useful for watching
  the auto-submit. Assigned to candidates 1 and 2.
- **REST API Design (draft)**: an unpublished draft for trying the editor.

The seed goes through the same services as the API, so seeded data passes the same validation.
It refuses to run when `NODE_ENV=production`.

---

## Sample login credentials

| Role      | Email                    | Password        |
| --------- | ------------------------ | --------------- |
| Admin     | `admin@example.com`      | `Admin@123`     |
| Candidate | `candidate1@example.com` | `Candidate@123` |
| Candidate | `candidate2@example.com` | `Candidate@123` |
| Candidate | `candidate3@example.com` | `Candidate@123` |

New candidates can also sign up from the login page. Admin accounts can only be created by an admin
(`POST /api/admin/users`) or by the seed.

---

## Running tests

```bash
cd backend
npm test            # unit tests: scoring, question rules, roles guard, start eligibility
npm run test:e2e    # API tests against an in-memory MongoDB (downloads a mongod binary on first run)

cd ../frontend
npm test            # autosave queue, event batcher, server clock
```

The e2e suite boots the real Nest application and covers: authentication and role checks, admin
ownership, publish locking, the complete attempt flow with scoring and grading, concurrent start and
concurrent submit, candidates accessing each other's attempts, timer expiry on read and in the
background sweep, the violation limit, and input validation.

---

## API documentation

- Swagger UI: `/api/docs` (use **Authorize** with the `accessToken` from `POST /api/auth/login`)
- OpenAPI JSON: `/api/docs-json` (importable into Postman or Insomnia)

All endpoints are under `/api`. Every route requires a bearer token except health, login and register.

| Method | Path                                                       | Role      | Purpose                                            |
| ------ | ---------------------------------------------------------- | --------- | -------------------------------------------------- |
| POST   | `/auth/register`                                           | public    | Create a candidate account                         |
| POST   | `/auth/login`                                              | public    | Get an access token                                |
| GET    | `/auth/me`                                                 | any       | Current user                                       |
| GET    | `/admin/users?role=candidate&search=`                      | admin     | List users                                         |
| POST   | `/admin/users`                                             | admin     | Create an admin or candidate                       |
| POST   | `/admin/assessments`                                       | admin     | Create a draft                                     |
| GET    | `/admin/assessments?status=`                               | admin     | List own assessments                               |
| GET    | `/admin/assessments/:id`                                   | admin     | Detail with questions and answer key               |
| PATCH  | `/admin/assessments/:id`                                   | admin     | Update draft settings                              |
| DELETE | `/admin/assessments/:id`                                   | admin     | Delete draft                                       |
| POST   | `/admin/assessments/:id/publish`                           | admin     | Publish (locks content)                            |
| POST   | `/admin/assessments/:id/archive`                           | admin     | Archive                                            |
| POST   | `/admin/assessments/:id/questions`                         | admin     | Add question                                       |
| PUT    | `/admin/assessments/:id/questions/:questionId`             | admin     | Replace question                                   |
| DELETE | `/admin/assessments/:id/questions/:questionId`             | admin     | Delete question                                    |
| PUT    | `/admin/assessments/:id/questions-order`                   | admin     | Reorder questions                                  |
| POST   | `/admin/assessments/:id/assignments`                       | admin     | Assign to candidates (idempotent)                  |
| GET    | `/admin/assessments/:id/assignments`                       | admin     | Assigned candidates with attempt summary           |
| DELETE | `/admin/assessments/:id/assignments/:assignmentId`         | admin     | Unassign (only before start)                       |
| GET    | `/admin/attempts/:attemptId`                               | admin     | Submission detail                                  |
| PUT    | `/admin/attempts/:attemptId/questions/:questionId/grade`   | admin     | Grade a short answer                               |
| GET    | `/admin/attempts/:attemptId/events`                        | admin     | Proctoring timeline                                |
| GET    | `/candidate/assignments`                                   | candidate | Own assignments                                    |
| POST   | `/candidate/assignments/:assignmentId/start`               | candidate | Start or resume (idempotent)                       |
| GET    | `/candidate/attempts/:attemptId`                           | candidate | Attempt state, answers and server time             |
| PUT    | `/candidate/attempts/:attemptId/answers/:questionId`       | candidate | Autosave one answer                                |
| POST   | `/candidate/attempts/:attemptId/events`                    | candidate | Report proctoring events (batched)                 |
| POST   | `/candidate/attempts/:attemptId/submit`                    | candidate | Submit (second call returns 409)                   |
| GET    | `/health`                                                  | public    | Liveness and database status                       |

Errors always have the same shape:

```json
{
  "statusCode": 409,
  "error": "Conflict",
  "message": "This attempt has already been submitted",
  "path": "/api/candidate/attempts/66f.../submit",
  "timestamp": "2026-09-25T08:26:34.196Z"
}
```

---

## Architecture

```
 Browser (React SPA)                               NestJS API                          MongoDB
┌────────────────────────────┐   /api (JSON)   ┌──────────────────────────────┐   ┌────────────────┐
│ Admin screens              │ ──────────────▶ │ Global guards                │   │ users          │
│ Candidate attempt runner   │                 │  Throttler → JWT → Roles     │   │ assessments    │
│  ├ AutosaveQueue           │                 │ ValidationPipe (whitelist)   │   │ questions      │
│  ├ EventBatcher            │                 │ Exception filter (one shape) │──▶│ assignments    │
│  ├ server clock offset     │ ◀────────────── │ Modules                      │   │ attempts       │
│  └ useProctoring hooks     │                 │  auth · users · assessments  │   │ proctoring-    │
│ TanStack Query cache       │                 │  assignments · attempts      │   │   events       │
└────────────────────────────┘                 │  proctoring · health         │   └────────────────┘
                                               │ AttemptExpiryService (sweep) │
                                               └──────────────────────────────┘
```

**Backend.** Feature modules, each with its own schemas, DTOs, service and controllers. Controllers
stay thin; services own the rules. Cross-cutting concerns are global: a throttler, a JWT guard (routes
opt out with `@Public()`), a roles guard (`@Roles()`), a whitelisting validation pipe, and an
exception filter that maps HTTP, Mongoose validation, cast and duplicate-key errors to one JSON shape.
Services return explicit response DTOs instead of raw documents, so fields like `passwordHash`,
`correctOptionIds` and `referenceAnswer` cannot leak by accident. Configuration is validated with Joi at boot.

**Frontend.** Pages per role, guarded routes, and a thin API layer. Server state lives in TanStack
Query. The attempt runner is built on three framework-free pieces (`AutosaveQueue`, `EventBatcher`,
clock helpers) that are unit tested, plus a `useProctoring` hook that attaches browser listeners.

**Authorization model.**

- Roles are enforced by guards on every controller.
- Ownership is enforced in the query itself: admins only see assessments they created
  (`{ _id, createdBy }`), candidates only see their own assignments and attempts (`{ _id, candidate }`).
  Someone else's resource returns 404, not 403, so ids cannot be probed.
- The JWT only carries the user id and role; the user is reloaded on each request so deleted accounts
  or role changes take effect immediately.

---

## Data model

```
users           { name, email (unique), passwordHash (hidden), role }
assessments     { title, description, instructions, durationMinutes, status, negativeMarking,
                  proctoring { trackedEvents[], maxViolations, requireFullscreen },
                  createdBy → users, questionCount, totalMarks, publishedAt }
questions       { assessment → assessments, type, prompt, options[{ _id, text }],
                  correctOptionIds (hidden), referenceAnswer (hidden), marks, negativeMarks, order }
assignments     { assessment, candidate, assignedBy, dueAt }            unique (assessment, candidate)
attempts        { assignment (unique), assessment, candidate, status, startedAt, expiresAt,
                  submittedAt, submitReason, answers: Map<questionId, { selectedOptionIds, text, seq, savedAt }>,
                  violationCount, result { score, maxScore, counts, questions[] } }
proctoringevents{ attempt, assessment, candidate, type, occurredAt, receivedAt, countsAsViolation, details }
```

Design choices:

- **Questions are a separate collection**, not embedded: they are edited one at a time, the answer key
  must be excluded by default (`select: false`), and scoring loads them with the key explicitly.
  `questionCount` and `totalMarks` are denormalised onto the assessment for cheap listings.
- **Answers are embedded in the attempt as a map keyed by question id.** The set is bounded by the
  question count, is always read together with the attempt, and a single answer can be written
  atomically with `$set: { "answers.<id>": ... }`.
- **Proctoring events are a separate collection.** They are unbounded, append-only and only needed for
  the admin timeline, so they do not bloat the attempt document.
- **Indexes** back every hot query: `assignments(assessment, candidate)` unique, `attempts(assignment)`
  unique, `attempts(status, expiresAt)` for the sweeper, `questions(assessment, order)`,
  `proctoringevents(attempt, occurredAt)`, `assessments(createdBy, status, updatedAt)`.

---

## How the hard parts work

### Server-driven timer

- `expiresAt` is computed on the server when the attempt starts: `min(startedAt + duration, assignment.dueAt)`.
- Every attempt response includes `serverTime`. The client measures its clock offset against the
  midpoint of the request and counts down against server time, so a wrong or changed local clock
  does not change the deadline. Autosave and event responses keep refining the offset.
- The client submits when the countdown hits zero. The server does not depend on that:
  - answer saves are rejected after `expiresAt` + a small grace period (default 5s, for in-flight requests);
  - reading an expired attempt closes it;
  - a background sweep closes attempts whose deadline passed, e.g. when the candidate closed the tab.

### Autosave and resume

- Each change is queued per question. Clicks are sent after ~150ms, typing after an 800ms pause.
- Only one request per question is in flight; edits made meanwhile go out right after it returns.
- Each save carries a sequence number that only increases. The server applies a save only if its
  sequence is newer than the stored one (a single conditional update), so retries and out-of-order
  delivery can never overwrite a newer answer with an older one.
- Unsent edits are mirrored to `localStorage`. After a refresh the attempt is loaded from the server,
  local drafts with a newer sequence are merged in and resent.
- Network and 5xx failures retry with backoff while the header shows "Offline, retrying…". Closing the
  tab with unsaved edits triggers the browser's leave-page warning.

### Duplicate submissions

- Submitting is one conditional update: `{ _id, status: "in_progress" } → status: "submitted"`. Only one
  caller can win it, whether the trigger is the submit button, the timer, the violation limit or the
  sweeper. Everyone else gets `409 Conflict`. The e2e suite fires five concurrent submits and expects
  exactly one 200.
- Starting is idempotent too: a unique index on `attempts.assignment` means concurrent starts create
  one attempt, and the losers return the winner's attempt.
- Scoring runs after the status flip, so the answers it reads are frozen. If the process dies between
  the flip and scoring, the sweeper finds submitted attempts without a result and scores them.

### Scoring

- Objective questions are all-or-nothing: the selected options must exactly match the key. A partial
  selection on a multiple choice question is wrong.
- With negative marking on, a wrong answer subtracts that question's `negativeMarks`. Unanswered
  questions never lose marks. The total never goes below zero.
- Short answers are marked "needs review" and score zero until an admin grades them; the total is
  recalculated after each grade (with an optimistic concurrency check).

### Proctoring

- The client listens for `visibilitychange` (tab switch), window `blur`, `fullscreenchange`, `copy`,
  `cut`, `paste` and `contextmenu`. Tracked copy, paste and right-click are also blocked.
- A tab switch also blurs the window; the blur handler skips that case so one action is one event.
  Repeats of the same event within one second are merged.
- Events are batched and retried until the server acknowledges them.
- The server clamps event timestamps to the attempt window, stores them, counts only the event types the
  assessment tracks, and increments `violationCount` atomically. Reaching `maxViolations` submits the
  attempt with reason `violation_limit`, which the candidate sees immediately.
- With fullscreen required, the attempt is covered by a prompt until the candidate re-enters fullscreen.

### Security checklist

- bcrypt password hashes, never returned by any endpoint
- JWT auth on all routes by default, role guards, ownership in every query
- Rate limiting on login and register (10/min per IP) and a global limit
- Equal-time login failure for unknown emails and wrong passwords, same message for both
- `helmet` headers, strict CORS allow-list
- DTO whitelisting (`forbidNonWhitelisted`), so unexpected fields such as `role` on register are rejected
- Id parameters validated before hitting the database
- Answer keys and grader notes excluded at the schema level for candidate queries
- Search input escaped before building regular expressions

---

## Assumptions and known limitations

**Assumptions**

- One attempt per candidate per assessment. Retakes would need a new assignment.
- Admins own their assessments. Another admin cannot see or edit them (there is no shared workspace).
- Published assessments are immutable so every candidate is graded against the same questions. To
  change a published assessment, archive it and create a new one.
- Multiple choice is scored all-or-nothing, without partial credit.
- A candidate may keep an in-progress attempt going after the assessment is archived; archiving only
  prevents new starts.
- Seeded passwords are for local demos only.

**Known limitations**

- Browser proctoring is a deterrent, not a guarantee. It cannot detect a second device, a second
  screen, a virtual machine or someone else in the room, and a determined user can tamper with client
  code. The server treats every client report as untrusted input. Webcam or screen recording is out of scope.
- Leaving fullscreen by refreshing the page is not recorded, because the page unloads before the event
  can be sent. The fullscreen prompt appears again after reload.
- Some mobile browsers (notably iOS Safari on iPhone) do not support the Fullscreen API. On those
  devices the fullscreen requirement is skipped; the other events are still tracked.
- The access token is stored in `localStorage` and there is no refresh token; sessions end when it
  expires (8h by default). An httpOnly cookie with refresh tokens would be the production choice.
- The expiry sweeper runs in-process. It is safe with several API instances (closing an attempt is
  atomic), but at scale it would move to a job queue or a scheduled worker.
- Proctoring events are posted in batches rather than streamed, so the admin timeline refreshes every
  10 seconds while an attempt is running.
- No email notifications for assignments or results.

---

## Project structure

```
backend/
  src/
    common/            decorators, guards, filters, pipes, enums
    config/            env validation and typed config
    modules/
      auth/            register, login, JWT strategy
      users/           user schema and admin user endpoints
      assessments/     assessments, questions, question rules
      assignments/     assigning, admin submissions list, candidate dashboard
      attempts/        start, autosave, submit, scoring, expiry sweep, admin review and grading
      proctoring/      event ingestion, violation limit, timeline
      health/
    scripts/seed.ts
  test/                e2e suite
frontend/
  src/
    api/               fetch client, types, endpoint functions
    auth/              auth context and route guard
    components/        layout and shared UI
    features/attempt/  autosave queue, event batcher, clock, proctoring hook
    pages/admin/       list, editor, candidates and submissions, attempt review
    pages/candidate/   dashboard, start screen, attempt runner, result
docker-compose.yml
```
