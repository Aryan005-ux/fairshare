# FairShare

[![CI](https://github.com/Aryan005-ux/fairshare/actions/workflows/ci.yml/badge.svg)](https://github.com/Aryan005-ux/fairshare/actions/workflows/ci.yml)

**Shared expenses, settled fairly.** A group expense ledger for trips, flatmates and friends. It splits bills five ways (including item by item from a restaurant bill, with GST and service charge), keeps balances exact to the paisa, and settles the whole group in a number of payments that is **proven to be the fewest possible**. Paying back is a UPI QR code with the amount filled in, and a payment only counts once the person who received it **confirms** it.

Built with MongoDB, Express, React and Node.js (MERN) for the Frigga Cloud Labs Software Developer Intern assessment.

![FairShare balances screen: 6 payments simplified to 3](docs/screenshots/05-balances.png)

### Highlights

- **An exact algorithm, not a heuristic.** Debt simplification finds the provably fewest payments (bitmask dynamic programming over zero-sum sub-groups), checked against brute force. Most expense apps use a greedy method that can need extra payments.
- **Money that always adds up.** Integer paise and largest-remainder rounding across five split types, including itemised restaurant bills with GST and service charge. The live preview matches the server on 900 random expenses.
- **Payments you can trust.** A payment only counts once the receiver confirms it, with atomic database updates that hold up under 10 simultaneous answers.
- **357 automated tests, 98.8% server coverage.** 245 server and 112 client tests run in CI on Node 22 and 26 for every push. Deliberately injected bugs were all caught.
- **Security built in.** httpOnly JWT cookies, per-IP and per-account login limits, Helmet headers, an origin secret between Vercel and the API, and tests for forged tokens, NoSQL injection and mass assignment.
- **Deployed and verified live** on Vercel, Render and MongoDB Atlas, with each check recorded in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- **12 bugs found, root-caused and fixed**, each with a regression test ([docs/BUG_LOG.md](docs/BUG_LOG.md)).
- **Code0 used for real engineering work:** four documented reviews led to a crash fix, a validation fix, a disproved false alarm and a cleaner component, with 16 new tests ([section 20](#20-code0-development-activities)).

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

Users create a group (a trip, a flat, a dinner club), add friends by email, and record who paid for what. FairShare keeps a running balance for every member and suggests the shortest list of payments that settles everyone. When it's time to pay back, you scan a UPI QR code (or tap through to your UPI app on a phone) with the payee and amount filled in. The payment is recorded as **awaiting confirmation**, and the balances only change once the person who received the money confirms it.

Under the hood, money is stored as **integer paise**, never floating-point rupees. Splits that don't divide evenly (₹100 between three people) are rounded with the **largest-remainder method**, so the shares always add up to exactly the total. Balances are **never stored**: they are recalculated from expenses and payments on every read, so they can't drift out of sync when something is edited or deleted.

## 3. Problem statement

Shared spending in India mostly happens in small groups: a weekend trip, flatmates splitting rent and bills, colleagues ordering lunch. Settling up is harder than it looks:

- **Bills aren't always split equally.** One person skips the drinks, the room is split by nights stayed, the cab is split by distance.
- **Rounding loses money.** ₹1,000.01 split two ways, or ₹100 split three ways, can't be divided evenly. Spreadsheets and mental maths quietly lose or invent paise, and totals stop matching.
- **Too many payments.** With 4 people who all paid for different things, paying everyone back one by one can take 6 transfers. The same debts can usually be cleared in 3.
- **Restaurant bills don't split evenly.** One person had the steak, two shared a starter, and GST and service charge sit on top of everything.
- **Paying back is friction.** You have to look up someone's UPI ID and type the amount, then remember to tell the group you paid.
- **"I paid you" isn't proof.** In most apps anyone can mark a debt as paid. If the money never arrived, the balances are now wrong and nobody notices.

FairShare solves these with exact split rules (including item-by-item bills), paisa-accurate rounding, an exact fewest-payments algorithm, UPI QR codes, and payments that the receiver has to confirm.

## 4. Features and functionality

**Accounts**

- Register, log in and log out. Sessions use an httpOnly cookie, so JavaScript on the page can't read the token.
- An optional UPI ID, added while signing up, from a prompt on the dashboard after login, or in Profile, so friends who owe you get a QR code to pay you.
- Login and registration are rate-limited against password guessing: 20 attempts per 15 minutes per IP, plus 10 failed logins per account whatever the IP.

**Groups**

- Create, rename and delete groups. A group can only be deleted once everyone is settled, so no debts are erased.
- The owner adds members by email and can remove members. Members can leave. Nobody can leave with an unsettled balance.
- Members and settings in one tab, with an owner badge and a "UPI ready" indicator for each member.

**Expenses**

- Five split types:
  - **Equally** among selected people.
  - **Exact amounts** (must add up to the total).
  - **Percentages** (must total 100%).
  - **Shares** (e.g. 2 : 1 : 1).
  - **Itemised bill:** enter each item and tick who had it. Each item is split equally between the people who shared it, then GST and service charge (typed in, or one tap for 5% / 18% GST and 5% / 10% service) are shared in proportion to what each person ordered. The total is calculated from the bill, so it always matches.
- **Live preview** while typing: each person's exact share, and errors such as "₹50.00 left to assign". The preview uses the same rounding as the server. A test checks 900 random expenses to prove what you see is what gets saved.
- Categories, dates, newest-first pagination and a category filter. Expenses can be edited and deleted by their creator or by the group owner.

**Balances and settling up**

- Each member's net balance, with a bar showing relative size.
- **Suggested payments that are provably the fewest.** Most expense apps use a quick greedy method that can need more payments than necessary. FairShare finds the true minimum (see [How the fewest payments are found](#how-the-fewest-payments-are-found)) and says how many payments it saves.
- **Settle map:** an animated diagram of the group. It first draws every "who owes whom" debt, then collapses them into the simplified plan, with coins flowing along each payment. You can switch between the two views or replay it. It respects the "reduce motion" setting.
- **Settle up with a UPI QR code:** if the payee has a UPI ID, the payment form shows a QR code that any UPI app can scan (on a laptop), and an **Open UPI app** button (on a phone). Both carry the payee, the amount and a note.
- **Verified payments.** A payment recorded by the payer stays **awaiting confirmation** and doesn't change any balance until the receiver confirms it. The receiver can also reject it, for example if the money never arrived. A payment recorded by the receiver ("I got the cash") counts straight away.
- Payment history with each payment's status. Either person in a payment, or the owner, can remove it.

#### How the fewest payments are found

After all expenses and confirmed payments are added up, each person has a net balance. Some are owed money, some owe money, and the balances add up to zero.

- If a group of _n_ people with non-zero balances can be split into _k_ separate sub-groups that each add up to zero, each sub-group can settle on its own in (its size − 1) payments. That gives _n − k_ payments in total.
- No plan can do better: in any plan, the people connected by payments form groups that each add up to zero, and connecting a group of _s_ people takes at least _s − 1_ payments. So the fewest payments is _n − k_ for the **largest** possible _k_.
- FairShare finds that largest _k_ with dynamic programming over subsets of people (a bitmask of who's included), in O(2ⁿ · n) time. This is exact for up to 16 people with non-zero balances, which takes a few milliseconds. Larger groups fall back to the greedy method, and the API reports whether the answer was proven minimal (`provablyMinimal`).
- Within each sub-group, the largest debtor pays the largest creditor until everyone in it is settled.

Example: balances of +₹500, +₹500, −₹400, −₹300, −₹200 and −₹100 take 5 payments with the greedy method, but FairShare finds {+500, −400, −100} and {+500, −300, −200} and settles them in 4. The tests check the result against a brute-force search on 400 random groups.

**Dashboard**

- Payments waiting for **your** confirmation, with Confirm and Reject buttons.
- Totals across all groups: what you're owed, what you owe, and your net balance.
- Your groups, sorted by latest activity, with your balance in each.
- Recent activity across all your groups.

**Quality**

- A designed interface: Plus Jakarta Sans, a teal colour system, gradient hero panels and subtle animations that switch off for people who prefer reduced motion.
- Responsive layout: modals become bottom sheets and payment rows stack on phones.
- Accessible: labelled controls, keyboard-friendly dialogs that trap focus, and status messages announced to screen readers.
- Clear error states:
  - When the server can't be reached, the app says so instead of logging you out.
  - When a session expires, it redirects to login with a message.
  - When a group is deleted or not yours, it shows "Group unavailable".

## 5. Technologies used

| Layer      | Technology                                                             | Why                                                                        |
| ---------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Frontend   | React 19, Vite 8                                                       | Fast dev server and build; modern React                                    |
| Routing    | React Router 8                                                         | Nested routes for group tabs; route guards                                 |
| Data       | TanStack Query 5, Axios                                                | Caching, background refetching, one place for errors and session expiry    |
| Forms      | React Hook Form + Zod                                                  | Validation shared in style with the server                                 |
| Styling    | Tailwind CSS 4, lucide-react icons, react-hot-toast, Plus Jakarta Sans | Consistent, responsive UI without a component library                      |
| Payments   | qrcode.react                                                           | UPI QR codes drawn in the browser as SVG, with no external service         |
| Backend    | Node.js 22+, Express 5                                                 | Async errors handled natively in Express 5                                 |
| Database   | MongoDB Atlas, Mongoose 9                                              | Flexible documents; aggregation pipelines compute balances                 |
| Validation | Zod 4                                                                  | Every request's params, query and body validated before reaching a service |
| Security   | bcryptjs, jsonwebtoken (HS256), helmet, cors, express-rate-limit       | Hashed passwords, signed sessions, security headers, rate limits           |
| Testing    | Vitest, Supertest, mongodb-memory-server, React Testing Library        | Real HTTP and a real MongoDB engine in tests, with no external services    |
| Tooling    | ESLint, Prettier, GitHub Actions                                       | Lint, format and tests on every push                                       |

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

| Field                      | Type                                                         | Notes                                                                                                         |
| -------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `group`                    | ObjectId → Group                                             |                                                                                                               |
| `description`              | String                                                       | 1–100 characters                                                                                              |
| `amountPaise`              | Integer                                                      | 1 to 1,000,000,000 (₹1 crore)                                                                                 |
| `paidBy`                   | ObjectId → User                                              | Must be a member                                                                                              |
| `splitType`                | `equal` \| `exact` \| `percentage` \| `shares` \| `itemized` |                                                                                                               |
| `splits`                   | `[{ user, amountPaise, value }]`                             | Resolved paise per person (always sum to `amountPaise`); `value` is the input (paise, basis points or shares) |
| `items`                    | `[{ name, amountPaise, sharedBy: [User] }]`                  | Itemised bills only (up to 50 items); removed when the expense is changed to another split type               |
| `taxPaise`, `servicePaise` | Integer                                                      | Itemised bills only: GST and service charge, shared in proportion to each person's items                      |
| `category`                 | enum                                                         | food, groceries, transport, accommodation, entertainment, shopping, utilities, other                          |
| `date`                     | Date                                                         | Calendar day at midnight UTC                                                                                  |
| `createdBy`                | ObjectId → User                                              | Creator (or owner) may edit/delete                                                                            |
| Index                      | `{ group: 1, date: -1, _id: -1 }`                            | Paginated list, newest first; also serves the balance aggregation                                             |

**settlements** (payments made outside the app)

| Field         | Type                                   | Notes                                                                                                  |
| ------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `group`       | ObjectId → Group                       |                                                                                                        |
| `from`, `to`  | ObjectId → User                        | Different members; the recorder must be one of them                                                    |
| `amountPaise` | Integer                                | Positive                                                                                               |
| `note`        | String                                 | Up to 120 characters ("GPay", "cash", …)                                                               |
| `status`      | `pending` \| `confirmed` \| `rejected` | `pending` when the payer records it, `confirmed` when the receiver does. Only confirmed payments count |
| `respondedAt` | Date                                   | When the receiver confirmed or rejected it                                                             |
| `date`        | Date                                   | Calendar day at midnight UTC                                                                           |
| `createdBy`   | ObjectId → User                        |                                                                                                        |
| Index         | `{ group: 1, date: -1, _id: -1 }`      |                                                                                                        |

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
| POST   | `/register` | Public, rate-limited                        | `{ name, email, password, upiId? }`   | 201 `{ user }` + session cookie |
| POST   | `/login`    | Public, rate-limited per IP and per account | `{ email, password }`                 | 200 `{ user }` + session cookie |
| POST   | `/logout`   | Anyone                                      |                                       | 204, cookie cleared             |
| GET    | `/me`       | Logged in                                   |                                       | 200 `{ user }`                  |
| PATCH  | `/me`       | Logged in                                   | `{ name?, upiId? }` (`""` clears UPI) | 200 `{ user }`                  |

**Groups**: `/api/groups` (all require login; `:groupId` routes require membership)

| Method | Path                        | Access                                                     | Body / query              | Success                                                                      |
| ------ | --------------------------- | ---------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------- |
| GET    | `/`                         | Logged in                                                  |                           | 200 `{ groups }` with `memberCount`, `myRole`, `myNetPaise`                  |
| POST   | `/`                         | Logged in                                                  | `{ name, description? }`  | 201 `{ group }`                                                              |
| GET    | `/:groupId`                 | Member                                                     |                           | 200 `{ group }` with members' name, email, UPI ID                            |
| PATCH  | `/:groupId`                 | Owner                                                      | `{ name?, description? }` | 200 `{ group }`                                                              |
| DELETE | `/:groupId`                 | Owner, only when all balances are zero                     |                           | 204 (409 if unsettled)                                                       |
| POST   | `/:groupId/members`         | Owner, rate-limited per user                               | `{ email }`               | 201 `{ group }` (404 no account, 409 already a member / full)                |
| DELETE | `/:groupId/members/:userId` | Owner (others) or the member (leave); balance must be zero |                           | 204                                                                          |
| GET    | `/:groupId/balances`        | Member                                                     |                           | 200 `{ balances, suggestedPayments, pairwiseDebts, pendingPayments, stats }` |

**Expenses**: `/api/groups/:groupId/expenses` (members only)

| Method | Path          | Access           | Body / query                                                                                          | Success                     |
| ------ | ------------- | ---------------- | ----------------------------------------------------------------------------------------------------- | --------------------------- |
| GET    | `/`           | Member           | `?page=1&limit=20` (max 50) `&category=food`                                                          | 200 `{ expenses }` + `meta` |
| POST   | `/`           | Member           | `{ description, amountPaise, paidBy, splitType, participants: [{ user, value? }], category?, date? }` | 201 `{ expense }`           |
| PUT    | `/:expenseId` | Creator or owner | Same as POST (full replacement; split recalculated)                                                   | 200 `{ expense }`           |
| DELETE | `/:expenseId` | Creator or owner |                                                                                                       | 204                         |

For `splitType: "itemized"`, send `items: [{ name, amountPaise, sharedBy: [userId] }]`, `taxPaise` and `servicePaise` instead of `participants`. The items, tax and service must add up to `amountPaise`, otherwise the API returns 400 with the expected and actual totals.

`participants[].value` depends on `splitType`: omitted for `equal`; paise for `exact` (must sum to `amountPaise`); basis points for `percentage` (10000 = 100%, must sum to 10000); a whole number 1–1000 for `shares`. `date` is `YYYY-MM-DD` and defaults to today (UTC).

**Settlements (payments)**: `/api/groups/:groupId/settlements` (members only)

| Method | Path             | Access                                 | Body / query                              | Success                                                                                    |
| ------ | ---------------- | -------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| GET    | `/`              | Member                                 | `?page=1&limit=20`                        | 200 `{ settlements }` + `meta`                                                             |
| POST   | `/`              | The payer or the receiver              | `{ from, to, amountPaise, note?, date? }` | 201 `{ settlement }` (`pending` if the payer recorded it, `confirmed` if the receiver did) |
| PATCH  | `/:settlementId` | The receiver only                      | `{ status: "confirmed" \| "rejected" }`   | 200 `{ settlement }` (409 if it was already answered)                                      |
| DELETE | `/:settlementId` | Either person in the payment, or owner |                                           | 204                                                                                        |

**Other**

| Method | Path                     | Access    | Success                                                            |
| ------ | ------------------------ | --------- | ------------------------------------------------------------------ |
| GET    | `/api/dashboard/summary` | Logged in | 200 `{ totals, groupCount, recentActivity, pendingConfirmations }` |
| GET    | `/api/health`            | Public    | 200 `{ status, database, uptimeSeconds }`                          |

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

| Suite  | Tests | Line coverage | What's covered                                                                                                                                                                                                                                                                                     |
| ------ | ----- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server | 245   | 98.8%         | Money logic (including randomized invariant tests and a brute-force check of the fewest-payments algorithm), itemised bills, payment confirmation, every endpoint over real HTTP, permissions, security (forged tokens, NoSQL injection, mass assignment, rate limits, origin secret), concurrency |
| Client | 112   | 89.0%         | Money and split preview, client/server parity on 900 random expenses and random itemised bills, the Settle map, every screen through the real router with the API mocked                                                                                                                           |

[GitHub Actions](https://github.com/Aryan005-ux/fairshare/actions) runs formatting, lint, both suites on Node 22 and Node 26, and the production build on every push.

To check that the tests can actually fail, bugs were deliberately introduced into the rounding, the debt simplifier and the permission checks, and the tests caught every one. Details, gaps and coverage are in **[docs/TESTING.md](docs/TESTING.md)**. Manual end-to-end checks against Atlas are in [docs/INTEGRATION.md](docs/INTEGRATION.md).

## 15. Screenshots

These are real screenshots of the production build, with demo data entered through the API. They're generated by [`scripts/screenshots.mjs`](scripts/screenshots.mjs), which seeds an in-memory database and drives a headless Chrome.

|                                                                                        |                                                                                                             |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| ![Dashboard](docs/screenshots/02-dashboard.png)                                        | ![Expenses tab](docs/screenshots/03-expenses.png)                                                           |
| **Dashboard:** a payment waiting for your confirmation, totals and activity            | **Expenses:** each entry from your point of view                                                            |
| ![Itemised bill](docs/screenshots/04-itemised-bill.png)                                | ![Balances](docs/screenshots/05-balances.png)                                                               |
| **Itemised bill:** items, who had what, GST, and each person's share                   | **Balances:** 6 one-by-one payments simplified to 3, the proven minimum                                     |
| ![Settle map](docs/screenshots/06-settle-map.png)                                      | ![Pay via UPI](docs/screenshots/07-settle-up-upi.png)                                                       |
| **Settle map:** the simplified plan, animated from the original debts                  | **Pay via UPI:** a QR code with the payee and amount filled in, or Open UPI app on a phone                  |
| ![Payee without a UPI ID](docs/screenshots/10-upi-missing.png)                         | ![Add your UPI ID](docs/screenshots/11-upi-prompt.png)                                                      |
| **No UPI ID yet:** explains why there's no QR code and copies a message asking for one | **After login:** people without a UPI ID are asked to add one                                               |
| ![Sign up with a UPI ID](docs/screenshots/12-signup-upi.png)                           | ![Payments](docs/screenshots/08-payments.png)                                                               |
| **Sign up:** an optional UPI ID field                                                  | **Payments:** awaiting confirmation vs confirmed, with Confirm and Reject                                   |
| ![Login](docs/screenshots/01-login.png)                                                | <img src="docs/screenshots/09-mobile-balances.png" width="260" alt="Balances on a phone, with Pay via UPI"> |
| **Login**                                                                              | **On a phone:** Pay via UPI on a suggested payment                                                          |

## 16. Live demonstration

**Live app: https://fairshare-seven-blue.vercel.app**

The frontend is on Vercel and the API on Render (Singapore, next to the Atlas cluster). The whole workflow, the security checks and the rate limits were tested against the live deployment: results are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#verification).

> The API runs on Render's free plan and sleeps after 15 minutes without visitors. The first visit after that shows the loading screen for about 20 seconds (measured: 21 s) while it wakes.

## 17. Known limitations

- **No invitations.** The owner adds anyone with an account by email, without them accepting first. Adding is rate-limited per user, but a proper invite-and-accept flow is still to do ([code review CR-4](docs/CODE_REVIEW.md)).
- **Trust between members.** Like other expense-sharing apps, any member can add an expense naming other members. Only its creator or the owner can change it, and there's no approval step or edit history. (Payments, by contrast, need the receiver's confirmation.)
- **No real-time updates.** Other members' changes appear when you navigate, or when you return to the tab once cached data is over 30 seconds old.
- **UPI links and QR codes haven't been tested with a real UPI app.** The link format is unit-tested and the QR code encodes it, but no real payment has been made through them. FairShare never handles money itself: confirmation is the receiver's word, not a bank check.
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
- **Receipt scanning:** read the items from a photo of the bill into the itemised editor (needs an AI vision API key, so it's not built).
- **Receipts** (image upload), **recurring expenses** (rent) and **CSV export**.
- **Multiple currencies** for international trips.
- **Playwright end-to-end tests** in CI, and an installable PWA for phones.

## 19. AI development experience

AI tools were used throughout this project, alongside conventional engineering practice:

- **Code0** (VS Code extension), as required by the assessment. Its usage is documented, with evidence, in [docs/CODE0_LOG.md](docs/CODE0_LOG.md) and summarised in the next section.
- **Claude Code** (Anthropic), used as a pair-programming assistant for design, implementation, testing and review. Commits up to 12 Dec 2026 that it helped write carry a `Co-Authored-By` trailer; later commits don't, but it was still used the same way.

**How AI output was verified rather than trusted**

- **Tests first for bugs:** each bug got a failing test before the fix. Twelve bugs are logged with root causes in [docs/BUG_LOG.md](docs/BUG_LOG.md).
- **Tests that prove themselves:** randomized invariant tests for the money logic, plus deliberate bug injection to confirm the tests can fail ([TESTING.md](docs/TESTING.md)).
- **Measure, don't assume:** latency against Atlas, bundle composition and concurrency bugs were measured or reproduced before acting ([INTEGRATION.md](docs/INTEGRATION.md), [CODE_REVIEW.md](docs/CODE_REVIEW.md)).
- **Honest claims:** nothing is described as working, tested or deployed unless it was. Untested items, like UPI on a real phone, are listed as limitations.

**What using Code0 showed** (details in the next section): it was quick and accurate at explaining code and at listing test cases, and its suggestions led to two real fixes. It was also confidently wrong once: it rated a race condition "critical" that a stress test showed can't happen, and "fixing" it would have added locking code for no reason. Its refactor plan split the component further than was useful. In each case the deciding evidence came from running the code, not from the AI's answer.

**My reflections**

- **Speed with control.** Using Claude Code as a pair programmer let me ship a tested, deployed product with verified payments, an exact settlement algorithm and UPI within the 72-hour window. I directed the product (for example, adding Pay via UPI in Settle up and a UPI ID at sign-up after reviewing the first version) and set the rules every change had to meet: evidence from a test or a measurement, no invented results, no secrets in the repository, and my approval before every commit.
- **Judging AI output.** The most valuable skill was telling a correct AI answer from a convincing wrong one. Code0's explanation of the algorithm was exact. Its "critical" race condition was not: a stress test of 30 rounds of 10 simultaneous requests proved the update is atomic, and accepting the finding would have added locking code that solved nothing. Of its four answers, two led to real fixes, one was disproved, and one was narrowed to the part that improved the code.
- **What I'd keep doing.** Ask for evidence rather than opinions, write the failing test before the fix, and keep the documentation as precise as the code, so that every decision in this repository is one I can explain and defend.

## 20. Code0 development activities

Four tasks where the Code0 extension (CodeZero AI IDE by Frigga Labs, `frigga.code0`, using a free OpenRouter model) was used on 12 Dec 2026, after release 2. The full prompts, Code0's answers and the checks are in **[docs/CODE0_LOG.md](docs/CODE0_LOG.md)**, with screenshots of each interaction in [docs/screenshots/code0/](docs/screenshots/code0/). Every claim Code0 made was checked against the code or a test before anything was changed. **Result:** a crash fixed, a validation gap closed, a false "critical" alarm disproved with a stress test, and a refactor narrowed to the part that helped, with 16 new tests in total, all passing.

| #   | Task                                        | What Code0 was asked                                                                                | What it produced                                                                                                                                                                                                                | How it was verified                                                                                                                                                                                         | Outcome                                                                                                                                                                                                                    |
| --- | ------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Understanding the fewest-payments algorithm | Explain how `planSettlement` finds the minimum number of payments, and what happens above 16 people | A three-step explanation (the _n − k_ lower bound, the bitmask DP over zero-sum clusters, greedy settling inside each cluster) with line references, plus an example where greedy alone needs 5 payments and the exact method 4 | Checked all 8 line references; ran its example (exact: 4 payments, greedy alone: 5) and a 17-person group (greedy fallback, 16 payments, `provablyMinimal: false`); 11/11 unit tests                        | Accurate. It missed that the function first rejects balances that don't sum to zero. No code change                                                                                                                        |
| 2   | Edge-case tests for itemised bills          | Suggest edge-case tests for `calculateItemizedSplits` not already in the unit tests                 | 17 cases: invalid prices, tax and service values, `sharedBy` that is null, missing or not a list, a missing bill, rounding across items, numeric ids                                                                            | Ran all 17 against the real function before writing tests. 16 behaved as predicted; for `sharedBy: 'a'` it predicted a validation error, but the function **crashed** with a `TypeError`                    | Fixed the crash (BUG-011) and added 12 tests (32 → 44). Removing the fix makes the new test fail                                                                                                                           |
| 3   | Security review of payment confirmation     | Review `respondToSettlement` for security or race-condition problems                                | Its Security Reviewer agent reported 5 findings, including a "critical" race where confirm and reject could both apply, and that any `status` could be stored by a direct call                                                  | Stress test of the race: 30 rounds × 10 simultaneous answers, 3 runs, always exactly one winner, because a filtered `findOneAndUpdate` is atomic. Called the service directly with `'bogus'`: it was stored | **Race claim rejected with evidence**; the stress test stays in the suite. Status check added in the service (BUG-012) with 3 tests that fail on the old code. Its delete "race" doesn't exist; noted as a design question |
| 4   | Refactoring the settle-up dialog            | How could `SettleUpModal.jsx` be split into smaller parts without changing its behaviour?           | A plan for 6 pieces (form, hook, QR section, two copy buttons, a message wrapper), submitted for approval in the CodeZero panel                                                                                                 | Its line counts and ranges were right. Judged each piece: most would add props and layers without removing code. Found two UPI behaviours with no tests, and added a test before refactoring                | Not approved for Code0 to run. Kept one piece: both UPI panels moved into `UpiPayPanel.jsx` (modal 270 → 192 lines). Client 112/112; checked in the browser                                                                |

---

**Further documentation:** [Deployment](docs/DEPLOYMENT.md) · [Bug log](docs/BUG_LOG.md) · [Integration](docs/INTEGRATION.md) · [Testing](docs/TESTING.md) · [Code review](docs/CODE_REVIEW.md) · [Code0 log](docs/CODE0_LOG.md)
