# FairShare

[![CI](https://github.com/Aryan005-ux/fairshare/actions/workflows/ci.yml/badge.svg)](https://github.com/Aryan005-ux/fairshare/actions/workflows/ci.yml)

**Shared expenses, settled fairly.** A group expense ledger for trips, flatmates and friends. It splits bills four different ways, keeps balances exact to the paisa, settles the whole group in the fewest possible payments, and opens your UPI app with the amount already filled in.

Built with MongoDB, Express, React and Node.js (MERN) for the Frigga Cloud Labs Software Developer Intern assessment.

![FairShare balances screen: 6 payments simplified to 3](docs/screenshots/05-balances.png)

---

## Contents

1. [Project name](#1-project-name)
2. [Project overview](#2-project-overview)
3. [Problem statement](#3-problem-statement)
4. [Features](#4-features-and-functionality)
5. [Technologies](#5-technologies-used)
6. [Architecture](#6-application-architecture)
7. [Folder structure](#7-folder-structure)
8. [Database schema](#8-database-schema-overview)
9. [API documentation](#9-api-documentation)
10. [Installation](#10-installation)
11. [Environment variables](#11-environment-variable-configuration)
12. [Running the frontend](#12-running-the-frontend)
13. [Running the backend](#13-running-the-backend)
14. [Testing](#14-testing)
15. [Screenshots](#15-screenshots)
16. [Live demo](#16-live-demonstration)
17. [Known limitations](#17-known-limitations)
18. [Future improvements](#18-future-improvements)
19. [AI development experience](#19-ai-development-experience)
20. [Code0 development activities](#20-code0-development-activities)

---

## 1. Project name

**FairShare**: group expense ledger with debt simplification and UPI payment links.

## 2. Project overview

Users create a group (a trip, a flat, a dinner club), add friends by email, and record who paid for what. FairShare keeps a running balance for every member and suggests the shortest list of payments that settles everyone. When it's time to pay back, a single tap opens any UPI app with the payee and amount filled in, and the payment is then recorded in the group.

Under the hood, money is stored as **integer paise**, never floating-point rupees. Splits that don't divide evenly (₹100 between three people) are rounded with the **largest-remainder method**, so the shares always add up to exactly the total. Balances are **never stored**: they are recalculated from expenses and payments on every read, so they can't drift out of sync when something is edited or deleted.

## 3. Problem statement

Shared spending in India mostly happens in small groups: a weekend trip, flatmates splitting rent and bills, colleagues ordering lunch. Settling up is harder than it looks:

- **Bills aren't always split equally.** One person skips the drinks, the room is split by nights stayed, the cab is split by distance.
- **Rounding loses money.** ₹1,000.01 split two ways, or ₹100 split three ways, can't be divided evenly. Spreadsheets and mental maths quietly lose or invent paise, and totals stop matching.
- **Too many payments.** With 4 people who all paid for different things, paying everyone back one by one can take 6 transfers. The same debts can usually be cleared in 3.
- **Paying back is friction.** You have to look up someone's UPI ID and type the amount, then remember to tell the group you paid.

FairShare solves these with exact split rules, paisa-accurate rounding, a debt-simplification algorithm, and UPI deep links.

## 4. Features and functionality

**Accounts**

- Register, log in and log out. Sessions use an httpOnly cookie, so JavaScript on the page can't read the token.
- Profile with an optional UPI ID, so friends can pay you in one tap.
- Login and registration are rate-limited against password guessing: 20 attempts per 15 minutes per IP, plus 10 failed logins per account whatever the IP.

**Groups**

- Create, rename and delete groups. A group can only be deleted once everyone is settled, so no debts are erased.
- The owner adds members by email and can remove members. Members can leave. Nobody can leave with an unsettled balance.
- Members and settings in one tab, with an owner badge and a "UPI ready" indicator for each member.

**Expenses**

- Four split types:
  - **Equally** among selected people.
  - **Exact amounts** (must add up to the total).
  - **Percentages** (must total 100%).
  - **Shares** (e.g. 2 : 1 : 1).
- **Live preview** while typing: each person's exact share, and errors such as "₹50.00 left to assign". The preview uses the same rounding as the server. A test checks 900 random expenses to prove what you see is what gets saved.
- Categories, dates, newest-first pagination and a category filter. Expenses can be edited and deleted by their creator or by the group owner.

**Balances and settling up**

- Each member's net balance, with a bar showing relative size.
- **Suggested payments:** the fewest transfers that settle the whole group, and how many payments that saves.
- **Settle up:** record a payment, pre-filled from a suggestion. If the payee has a UPI ID, an **Open UPI app** link (`upi://pay?...`) carries the payee, amount and a note.
- Payment history. Either person in a payment, or the owner, can remove it, which also lets the receiver dispute a payment they never got.

**Dashboard**

- Totals across all groups: what you're owed, what you owe, and your net balance.
- Your groups, sorted by latest activity, with your balance in each.
- Recent activity across all your groups.

**Quality**

- Responsive layout: modals become bottom sheets and payment rows stack on phones.
- Accessible: labelled controls, keyboard-friendly dialogs that trap focus, and status messages announced to screen readers.
- Clear error states:
  - When the server can't be reached, the app says so instead of logging you out.
  - When a session expires, it redirects to login with a message.
  - When a group is deleted or not yours, it shows "Group unavailable".

## 5. Technologies used

| Layer      | Technology                                                       | Why                                                                        |
| ---------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Frontend   | React 19, Vite 8                                                 | Fast dev server and build; modern React                                    |
| Routing    | React Router 8                                                   | Nested routes for group tabs; route guards                                 |
| Data       | TanStack Query 5, Axios                                          | Caching, background refetching, one place for errors and session expiry    |
| Forms      | React Hook Form + Zod                                            | Validation shared in style with the server                                 |
| Styling    | Tailwind CSS 4, lucide-react icons, react-hot-toast              | Consistent, responsive UI without a component library                      |
| Backend    | Node.js 22+, Express 5                                           | Async errors handled natively in Express 5                                 |
| Database   | MongoDB Atlas, Mongoose 9                                        | Flexible documents; aggregation pipelines compute balances                 |
| Validation | Zod 4                                                            | Every request's params, query and body validated before reaching a service |
| Security   | bcryptjs, jsonwebtoken (HS256), helmet, cors, express-rate-limit | Hashed passwords, signed sessions, security headers, rate limits           |
| Testing    | Vitest, Supertest, mongodb-memory-server, React Testing Library  | Real HTTP and a real MongoDB engine in tests, with no external services    |
| Tooling    | ESLint, Prettier, GitHub Actions                                 | Lint, format and tests on every push                                       |

## 6. Application architecture

```mermaid
flowchart TB
  subgraph Browser["Browser (React)"]
    direction LR
    UI["Pages and<br/>components"] --> RQ["TanStack Query<br/>cache · 401 handling"] --> AX["Axios client<br/>one error shape"]
  end
  subgraph API["Express API"]
    direction LR
    EX["helmet · cors<br/>rate limits"] --> MW["requireAuth<br/>group access<br/>Zod validation"] --> CT["Controllers"] --> SV["Services<br/>splits · ledger<br/>debt simplifier"] --> MD["Mongoose<br/>models"]
  end
  Browser -- "same-origin /api · httpOnly cookie" --> PX["Vite proxy (dev) · Vercel rewrite (prod)"]
  PX --> API
  API --> DB[("MongoDB Atlas<br/>users · groups · expenses · settlements")]
```

**Request flow.** The browser always calls the relative path `/api`, so the auth cookie is first-party and no backend URL is built into the bundle. In development Vite's proxy forwards to Express; in production a Vercel rewrite forwards to the API on Render and adds a secret header, so the API can refuse requests that try to bypass Vercel ([DEPLOYMENT.md](docs/DEPLOYMENT.md)). On the server, every request passes through security middleware and then its route. Group routes run `requireAuth`, then `loadGroupMembership` (load the group and check you're a member, once, for every nested route), then Zod validation. Controllers are thin. Services hold the business rules, and the money logic lives in pure functions (`splitCalculator`, `ledger`, `debtSimplifier`) with no database access, so it can be tested exhaustively. Any thrown error reaches one error handler, which returns the standard error format.

**Key decisions**

- **Integer paise and largest-remainder rounding:** no floating-point errors, and splits always sum to the total. Ties go to the lowest user id, so the result is deterministic.
- **Balances computed, not stored:** two aggregation pipelines reduce all expenses and payments to one row per (debtor, creditor) pair. Nothing can drift out of sync.
- **Greedy debt simplification:** the largest debtor pays the largest creditor, repeatedly. It needs at most n − 1 payments for n people. Finding the true minimum is NP-hard, and greedy is optimal in most real cases.
- **Members embedded in the group document:** at most 50 members, always read together. A multikey index answers "which groups am I in?".
- **Calendar dates stored as midnight UTC:** the API only accepts `YYYY-MM-DD`, so a date never shifts by a day across time zones (see [BUG-004](docs/BUG_LOG.md)).

## 7. Folder structure

```
fairshare/
├── client/                     React frontend (Vite)
│   ├── src/
│   │   ├── api/                Axios client (error normalisation) and one function per endpoint
│   │   ├── components/
│   │   │   ├── expenses/       Expense form modal and split editor with live preview
│   │   │   ├── groups/         Group layout (header + tabs), create-group modal
│   │   │   ├── layout/         App/auth layouts, route guards
│   │   │   ├── settlements/    Settle-up modal with UPI link
│   │   │   └── ui/             Button, Modal, ConfirmDialog, form fields, feedback states
│   │   ├── context/            AuthProvider (current user via TanStack Query)
│   │   ├── hooks/              Data hooks: useGroups, useExpenses, useSettlements, ...
│   │   ├── lib/                Money, split preview, UPI links, dates, validation, query client
│   │   ├── pages/              Login, Register, Dashboard, Profile, error pages
│   │   │   └── group/          Expenses, Balances, Payments and Members tabs
│   │   ├── test/               Test setup, render helpers, API fixtures
│   │   └── routes.jsx          Route table
│   ├── vercel.json             Production: /api proxy to Render, SPA fallback, headers
│   └── vite.config.js          Dev proxy (/api → :4000) and test config
├── server/                     Express API
│   ├── src/
│   │   ├── config/             Env validation (Zod), DB connection, constants
│   │   ├── controllers/        Thin HTTP handlers
│   │   ├── middleware/         Auth, group access, validation, rate limits, errors
│   │   ├── models/             User, Group, Expense, Settlement (Mongoose)
│   │   ├── routes/             Route definitions
│   │   ├── services/           Business rules and the pure money logic
│   │   ├── utils/              ApiError, response helpers, auth cookie, dates
│   │   ├── validators/         Zod request schemas
│   │   ├── app.js              Builds the Express app (used by tests)
│   │   └── server.js           Connects to MongoDB and starts listening
│   ├── tests/                  unit/ and integration/ (in-memory MongoDB)
│   ├── scripts/                In-memory dev server, smoke test, smoke cleanup
│   └── .env.example            Template for server/.env
├── docs/                       Deployment, bug log, integration, testing, code review, Code0 log, screenshots
├── render.yaml                 Render Blueprint for the API (no secrets)
├── scripts/screenshots.mjs     Regenerates README screenshots (seed data + headless Chrome)
└── .github/workflows/ci.yml    CI: format, lint, tests on Node 22 and 26, build
```

## 8. Database schema overview

```mermaid
erDiagram
  USER ||--o{ GROUP : "member of (embedded)"
  GROUP ||--o{ EXPENSE : contains
  GROUP ||--o{ SETTLEMENT : contains
  USER ||--o{ EXPENSE : "paid / shares in"
  USER ||--o{ SETTLEMENT : "pays / receives"
```

**users**

| Field          | Type   | Notes                                                    |
| -------------- | ------ | -------------------------------------------------------- |
| `name`         | String | 2–50 characters                                          |
| `email`        | String | Unique index, stored lowercase                           |
| `passwordHash` | String | bcrypt; excluded from queries unless explicitly selected |
| `upiId`        | String | Optional, validated like `name@bank`                     |
| timestamps     | Date   | `createdAt`, `updatedAt`                                 |

**groups**

| Field         | Type                                   | Notes                                     |
| ------------- | -------------------------------------- | ----------------------------------------- |
| `name`        | String                                 | 1–60 characters                           |
| `description` | String                                 | Up to 200 characters                      |
| `createdBy`   | ObjectId → User                        |                                           |
| `members`     | `[{ user, role, joinedAt }]` embedded  | `role`: `owner` or `member`; 1–50 members |
| Index         | `{ 'members.user': 1, updatedAt: -1 }` | "My groups, most recently active first"   |

**expenses**

| Field         | Type                                           | Notes                                                                                                         |
| ------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `group`       | ObjectId → Group                               |                                                                                                               |
| `description` | String                                         | 1–100 characters                                                                                              |
| `amountPaise` | Integer                                        | 1 to 1,000,000,000 (₹1 crore)                                                                                 |
| `paidBy`      | ObjectId → User                                | Must be a member                                                                                              |
| `splitType`   | `equal` \| `exact` \| `percentage` \| `shares` |                                                                                                               |
| `splits`      | `[{ user, amountPaise, value }]`               | Resolved paise per person (always sum to `amountPaise`); `value` is the input (paise, basis points or shares) |
| `category`    | enum                                           | food, groceries, transport, accommodation, entertainment, shopping, utilities, other                          |
| `date`        | Date                                           | Calendar day at midnight UTC                                                                                  |
| `createdBy`   | ObjectId → User                                | Creator (or owner) may edit/delete                                                                            |
| Index         | `{ group: 1, date: -1, _id: -1 }`              | Paginated list, newest first; also serves the balance aggregation                                             |

**settlements** (payments made outside the app)

| Field         | Type                              | Notes                                               |
| ------------- | --------------------------------- | --------------------------------------------------- |
| `group`       | ObjectId → Group                  |                                                     |
| `from`, `to`  | ObjectId → User                   | Different members; the recorder must be one of them |
| `amountPaise` | Integer                           | Positive                                            |
| `note`        | String                            | Up to 120 characters ("GPay", "cash", …)            |
| `date`        | Date                              | Calendar day at midnight UTC                        |
| `createdBy`   | ObjectId → User                   |                                                     |
| Index         | `{ group: 1, date: -1, _id: -1 }` |                                                     |

## 9. API documentation

Base path: `/api`. Requests and responses are JSON. Authentication is the `fairshare_token` httpOnly cookie, set by register and login.

**Response format**

```jsonc
// Success
{ "success": true, "data": { "expense": { ... } }, "meta": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 } }
// Error
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed",
  "details": [{ "path": "body.amountPaise", "message": "Amount must be greater than zero" }] } }
```

Error codes: `VALIDATION_ERROR` / `BAD_REQUEST` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `TOO_MANY_REQUESTS` (429), `INTERNAL_ERROR` (500), `SERVICE_UNAVAILABLE` (503).

**Auth**: `/api/auth`

| Method | Path        | Access                                      | Body                                  | Success                         |
| ------ | ----------- | ------------------------------------------- | ------------------------------------- | ------------------------------- |
| POST   | `/register` | Public, rate-limited                        | `{ name, email, password }`           | 201 `{ user }` + session cookie |
| POST   | `/login`    | Public, rate-limited per IP and per account | `{ email, password }`                 | 200 `{ user }` + session cookie |
| POST   | `/logout`   | Anyone                                      |                                       | 204, cookie cleared             |
| GET    | `/me`       | Logged in                                   |                                       | 200 `{ user }`                  |
| PATCH  | `/me`       | Logged in                                   | `{ name?, upiId? }` (`""` clears UPI) | 200 `{ user }`                  |

**Groups**: `/api/groups` (all require login; `:groupId` routes require membership)

| Method | Path                        | Access                                                     | Body / query              | Success                                                       |
| ------ | --------------------------- | ---------------------------------------------------------- | ------------------------- | ------------------------------------------------------------- |
| GET    | `/`                         | Logged in                                                  |                           | 200 `{ groups }` with `memberCount`, `myRole`, `myNetPaise`   |
| POST   | `/`                         | Logged in                                                  | `{ name, description? }`  | 201 `{ group }`                                               |
| GET    | `/:groupId`                 | Member                                                     |                           | 200 `{ group }` with members' name, email, UPI ID             |
| PATCH  | `/:groupId`                 | Owner                                                      | `{ name?, description? }` | 200 `{ group }`                                               |
| DELETE | `/:groupId`                 | Owner, only when all balances are zero                     |                           | 204 (409 if unsettled)                                        |
| POST   | `/:groupId/members`         | Owner, rate-limited per user                               | `{ email }`               | 201 `{ group }` (404 no account, 409 already a member / full) |
| DELETE | `/:groupId/members/:userId` | Owner (others) or the member (leave); balance must be zero |                           | 204                                                           |
| GET    | `/:groupId/balances`        | Member                                                     |                           | 200 `{ balances, suggestedPayments, stats }`                  |

**Expenses**: `/api/groups/:groupId/expenses` (members only)

| Method | Path          | Access           | Body / query                                                                                          | Success                     |
| ------ | ------------- | ---------------- | ----------------------------------------------------------------------------------------------------- | --------------------------- |
| GET    | `/`           | Member           | `?page=1&limit=20` (max 50) `&category=food`                                                          | 200 `{ expenses }` + `meta` |
| POST   | `/`           | Member           | `{ description, amountPaise, paidBy, splitType, participants: [{ user, value? }], category?, date? }` | 201 `{ expense }`           |
| PUT    | `/:expenseId` | Creator or owner | Same as POST (full replacement; split recalculated)                                                   | 200 `{ expense }`           |
| DELETE | `/:expenseId` | Creator or owner |                                                                                                       | 204                         |

`participants[].value` depends on `splitType`: omitted for `equal`; paise for `exact` (must sum to `amountPaise`); basis points for `percentage` (10000 = 100%, must sum to 10000); a whole number 1–1000 for `shares`. `date` is `YYYY-MM-DD` and defaults to today (UTC).

**Settlements (payments)**: `/api/groups/:groupId/settlements` (members only)

| Method | Path             | Access                                 | Body / query                              | Success                        |
| ------ | ---------------- | -------------------------------------- | ----------------------------------------- | ------------------------------ |
| GET    | `/`              | Member                                 | `?page=1&limit=20`                        | 200 `{ settlements }` + `meta` |
| POST   | `/`              | The payer or the receiver              | `{ from, to, amountPaise, note?, date? }` | 201 `{ settlement }`           |
| DELETE | `/:settlementId` | Either person in the payment, or owner |                                           | 204                            |

**Other**

| Method | Path                     | Access    | Success                                      |
| ------ | ------------------------ | --------- | -------------------------------------------- |
| GET    | `/api/dashboard/summary` | Logged in | 200 `{ totals, groupCount, recentActivity }` |
| GET    | `/api/health`            | Public    | 200 `{ status, database, uptimeSeconds }`    |

**Example**: a ₹100 dinner split equally between three people:

```bash
curl -X POST http://localhost:4000/api/groups/<groupId>/expenses \
  -H 'Content-Type: application/json' -b cookies.txt \
  -d '{"description":"Dinner","amountPaise":10000,"paidBy":"<userA>","splitType":"equal",
       "participants":[{"user":"<userA>"},{"user":"<userB>"},{"user":"<userC>"}]}'
# → splits: 3334, 3333, 3333 paise (the extra paisa goes to the lowest user id)
```

## 10. Installation

**Prerequisites:** Node.js **22.22 or newer** (`node -v`), npm, and Git. A MongoDB Atlas cluster is optional: the app can run on a throwaway in-memory database with no setup.

```bash
git clone https://github.com/Aryan005-ux/fairshare.git
cd fairshare
npm ci                    # root: Prettier
npm ci --prefix server    # API dependencies
npm ci --prefix client    # frontend dependencies
```

To use your own database, copy the environment template and fill it in (next section):

```bash
cp server/.env.example server/.env
```

## 11. Environment variable configuration

Only the server needs configuration. The client has none: it calls `/api` on its own origin, and Vite forwards that to `http://localhost:4000`. Variables are validated at startup, and a missing or malformed value stops the server with a message naming the variable (but never printing its value).

| Variable           | Required | Default                 | Description                                                                                                  |
| ------------------ | -------- | ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| `MONGODB_URI`      | Yes      |                         | `mongodb+srv://<user>:<password>@<cluster-host>/fairshare?...`                                               |
| `MONGODB_DB_NAME`  | No       | from the URI            | Database to use instead of the one in the URI; production sets `fairshare_prod` in `render.yaml`             |
| `JWT_SECRET`       | Yes      |                         | At least 32 characters. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `NODE_ENV`         | No       | `development`           | `production` makes the cookie Secure (HTTPS only)                                                            |
| `PORT`             | No       | `4000`                  | API port (5000 is taken by AirPlay on macOS)                                                                 |
| `JWT_EXPIRES_IN`   | No       | `7d`                    | Session length: a number followed by `s`, `m`, `h` or `d`                                                    |
| `CLIENT_ORIGIN`    | No       | `http://localhost:5173` | Origin allowed by CORS                                                                                       |
| `TRUST_PROXY_HOPS` | No       | `1`                     | Number of proxies in front of the API, so rate limits see real client IPs                                    |
| `ORIGIN_SECRET`    | No       | unset                   | Production only: shared with the Vercel rewrite; requests without it are refused (at least 32 characters)    |

`server/.env` is gitignored. Never commit real credentials.

## 12. Running the frontend

```bash
npm run dev:client
```

This opens http://localhost:5173 with hot reload. It needs the API running on port 4000 (next section).

Production build, served locally with the same proxy:

```bash
npm --prefix client run build
npm --prefix client run preview      # http://localhost:4173
```

## 13. Running the backend

With no setup, on an in-memory database (data is lost when it stops):

```bash
npm run dev:server:memory
```

Against your MongoDB Atlas database (needs `server/.env`):

```bash
npm run dev:server        # restarts on file changes
npm --prefix server start # without watching
```

Check it's up: `curl http://localhost:4000/api/health` should return `"database":"connected"`.

An end-to-end smoke test of the API (register, groups, splits, settling up, permissions):

```bash
npm --prefix server run smoke                # against http://localhost:4000/api
npm --prefix server run smoke:cleanup        # removes the smoke test's users from your database
```

## 14. Testing

```bash
npm test                                   # server suite, then client suite
npm --prefix server run test:coverage      # with coverage report
npm --prefix client run test:coverage
npm run lint && npm run format:check
```

No database or `.env` is needed. Server tests start a real MongoDB engine in memory (the first run downloads it, about 100 MB).

| Suite  | Tests | Line coverage | What's covered                                                                                                                                                                                      |
| ------ | ----- | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server | 197   | 98.7%         | Money logic (including randomized invariant tests), every endpoint over real HTTP, permissions, security (forged tokens, NoSQL injection, mass assignment, rate limits, origin secret), concurrency |
| Client | 92    | 87.1%         | Money and split preview, client/server parity on 900 random expenses, every screen through the real router with the API mocked                                                                      |

[GitHub Actions](https://github.com/Aryan005-ux/fairshare/actions) runs formatting, lint, both suites on Node 22 and Node 26, and the production build on every push.

To check that the tests can actually fail, bugs were deliberately introduced into the rounding, the debt simplifier and the permission checks, and the tests caught every one. Details, gaps and coverage are in **[docs/TESTING.md](docs/TESTING.md)**. Manual end-to-end checks against Atlas are in [docs/INTEGRATION.md](docs/INTEGRATION.md).

## 15. Screenshots

These are real screenshots of the production build, with demo data entered through the API. They're generated by [`scripts/screenshots.mjs`](scripts/screenshots.mjs), which seeds an in-memory database and drives a headless Chrome.

|                                                                   |                                                                                           |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| ![Dashboard](docs/screenshots/02-dashboard.png)                   | ![Expenses tab](docs/screenshots/03-expenses.png)                                         |
| **Dashboard:** totals across groups, balances per group, activity | **Expenses:** each entry from your point of view                                          |
| ![Add expense](docs/screenshots/04-add-expense-shares.png)        | ![Balances](docs/screenshots/05-balances.png)                                             |
| **Add expense:** split by shares with a live, paisa-exact preview | **Balances:** 6 one-by-one payments simplified to 3                                       |
| ![Settle up with UPI](docs/screenshots/07-settle-up-upi.png)      | ![Members](docs/screenshots/06-members.png)                                               |
| **Settle up:** UPI link with the amount filled in                 | **Members:** owner badge, UPI status, group settings                                      |
| ![Login](docs/screenshots/01-login.png)                           | <img src="docs/screenshots/08-mobile-balances.png" width="260" alt="Balances on a phone"> |
| **Login**                                                         | **On a phone:** payment rows stack so names never get squeezed                            |

## 16. Live demonstration

**Live app: https://fairshare-seven-blue.vercel.app**

The frontend is on Vercel and the API on Render (Singapore, next to the Atlas cluster). The whole workflow, the security checks and the rate limits were tested against the live deployment: results are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#verification).

> The API runs on Render's free plan and sleeps after 15 minutes without visitors. The first visit after that shows the loading screen for about 20 seconds (measured: 21 s) while it wakes.

## 17. Known limitations

- **No invitations.** The owner adds anyone with an account by email, without them accepting first. Adding is rate-limited per user, but a proper invite-and-accept flow is still to do ([code review CR-4](docs/CODE_REVIEW.md)).
- **Trust between members.** Like other expense-sharing apps, any member can add an expense naming other members. Only its creator or the owner can change it, and there's no approval step or edit history.
- **No real-time updates.** Other members' changes appear when you navigate, or when you return to the tab once cached data is over 30 seconds old.
- **UPI links haven't been tested on a phone.** The link format is unit-tested and the link appears correctly, but it hasn't been opened in a real UPI app.
- **Rupees only.** A single currency with no conversion.
- **No transactions.** "Balance must be zero" checks before removing a member or deleting a group aren't atomic with the change. The window is milliseconds, and the result is recoverable ([CR-8](docs/CODE_REVIEW.md)).
- **Sessions can't be revoked early.** Logging out deletes the cookie, but a copied token stays valid until it expires (7 days).
- **No password reset, email verification or account deletion.**
- **Rate limits are in memory,** which is correct for one server instance but not shared across several.
- **No browser-level end-to-end tests** (e.g. Playwright). Screens are tested with React Testing Library and the full API over HTTP, plus manual browser checks.

## 18. Future improvements

- **Invitations:** invited people accept before joining, and see who invited them.
- **Activity log and edit history** for expenses and payments, so disputes can be traced.
- **Real-time updates** with Server-Sent Events or WebSockets.
- **MongoDB transactions** for member removal and group deletion.
- **Accounts:** password reset, email verification and account deletion. A token version on each user would allow "log out everywhere".
- **Receipts** (image upload), **recurring expenses** (rent) and **CSV export**.
- **Multiple currencies** for international trips.
- **Playwright end-to-end tests** in CI, and an installable PWA for phones.

## 19. AI development experience

AI tools were used throughout this project, alongside conventional engineering practice:

- **Code0** (VS Code extension), as required by the assessment. Its usage is documented, with evidence, in [docs/CODE0_LOG.md](docs/CODE0_LOG.md) and summarised in the next section.
- **Claude Code** (Anthropic), used as a pair-programming assistant for design, implementation, testing and review. Commits it helped write carry a `Co-Authored-By` trailer.

**How AI output was verified rather than trusted**

- **Tests first for bugs:** each bug got a failing test before the fix. Nine bugs are logged with root causes in [docs/BUG_LOG.md](docs/BUG_LOG.md).
- **Tests that prove themselves:** randomized invariant tests for the money logic, plus deliberate bug injection to confirm the tests can fail ([TESTING.md](docs/TESTING.md)).
- **Measure, don't assume:** latency against Atlas, bundle composition and concurrency bugs were measured or reproduced before acting ([INTEGRATION.md](docs/INTEGRATION.md), [CODE_REVIEW.md](docs/CODE_REVIEW.md)).
- **Honest claims:** nothing is described as working, tested or deployed unless it was. Untested items, like UPI on a real phone, are listed as limitations.

<!-- Add your own reflections here: what AI assistance sped up, where it was wrong and you had to correct it, and what you learned. -->

## 20. Code0 development activities

> **To be completed from [docs/CODE0_LOG.md](docs/CODE0_LOG.md).** Each activity below must be a real Code0 interaction, with the prompt, Code0's actual output, how it was verified, and what was kept or changed.

| #   | Task | What Code0 was asked | What it produced | How it was verified | Outcome |
| --- | ---- | -------------------- | ---------------- | ------------------- | ------- |
|     |      |                      |                  |                     |         |

---

**Further documentation:** [Deployment](docs/DEPLOYMENT.md) · [Bug log](docs/BUG_LOG.md) · [Integration](docs/INTEGRATION.md) · [Testing](docs/TESTING.md) · [Code review](docs/CODE_REVIEW.md) · [Code0 log](docs/CODE0_LOG.md)
