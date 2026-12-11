# Testing

How FairShare is tested, what the tests prove, and what they don't. Phase 8 set this up. The numbers below were updated from real runs on 12 Dec 2026 (macOS, Node 26.15), after verified payments, the exact fewest-payments algorithm, itemised bills and the fixes from the Code0 review ([CODE0_LOG.md](CODE0_LOG.md)) were added: **245 server tests and 112 client tests, all passing**.

## Running the tests

| Command                                 | What it runs                                                       |
| --------------------------------------- | ------------------------------------------------------------------ |
| `npm test`                              | Server suite, then client suite                                    |
| `npm --prefix server test`              | Server: unit + integration (in-memory MongoDB, no setup needed)    |
| `npm --prefix client test`              | Client: unit + component tests (jsdom, API mocked)                 |
| `npm --prefix server run test:coverage` | Server suite with a coverage report (`server/coverage/index.html`) |
| `npm --prefix client run test:coverage` | Client suite with a coverage report (`client/coverage/index.html`) |
| `npm run lint` / `npm run format:check` | ESLint (both packages) / Prettier                                  |

No database, account or `.env` is needed. Server tests start their own MongoDB in memory (`mongodb-memory-server`; the first run downloads a ~100 MB binary), and `vitest.config.js` supplies throwaway test values for the environment variables. The tests never touch Atlas.

## What's tested

**Server: 174 tests in 14 files**

| Layer                  | Files                                                       | What they prove                                                                                                                                                               |
| ---------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money logic (unit)     | `splitCalculator`, `debtSimplifier`, `ledger`, `invariants` | Hand-picked examples (₹100 ÷ 3, 33.34/33.33/33.33%, debt chains), plus randomized invariant tests (below)                                                                     |
| Plumbing (unit)        | `dates`, `errorHandler`, `env`                              | Calendar-date parsing; every error type maps to the right status without leaking internals; bad config stops startup without printing secrets                                 |
| API (integration)      | `auth`, `groups`, `expenses`, `balances`, `app`             | Every endpoint through real HTTP (Supertest) and a real MongoDB engine: validation, permissions (owner / member / outsider), balances, settling up, deleting                  |
| Security (integration) | `security`, `rateLimit`                                     | Forged tokens (`alg: none`, edited payload), NoSQL operator injection, mass assignment, no password hashes in any response, 10 KB body limit, 50-member cap, login rate limit |

**Client: 88 tests in 12 files**

| Layer               | Files                                                                        | What they prove                                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Logic (unit)        | `money`, `splits`, `dates`, `upi`, `queryClient`, `api/client`               | Rupee ↔ paise parsing, live split preview, UPI link format, retry policy (no retries on 4xx), error normalisation                                                  |
| Client ↔ server     | `splits.parity`                                                              | The expense form's preview equals what the server will store, to the paisa (below)                                                                                 |
| Screens (component) | `routeGuards`, `LoginPage`, `accountPages`, `ExpenseFormModal`, `groupPages` | The real router and providers with the API mocked: login/register/logout, session expiry, server down, dashboard, profile, all four group tabs, settle-up with UPI |

Component tests use Testing Library and query by role and label, as a screen-reader user would. A test that passes therefore also shows that buttons, dialogs and form fields are labelled correctly.

## Randomized invariant tests

Hand-picked examples only cover the cases someone thought of. For the money logic, `server/tests/unit/invariants.test.js` generates random but **seeded** cases (same seed = same cases, so any failure can be replayed) and checks rules that must hold for every input:

| Rule checked                                                                                                               | Cases                                                                  |
| -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Splits always add up to the expense total, to the paisa                                                                    | 1,000 random expenses (all 4 split types, 1–20 people, up to ₹1 crore) |
| Everyone's share is within 1 paisa of their exact fair share                                                               | same 1,000                                                             |
| The result doesn't depend on the order participants are listed                                                             | 250                                                                    |
| Suggested payments settle everyone to exactly zero, in at most n − 1 payments; only debtors pay and only creditors receive | 1,000 random groups of 2–30 people                                     |
| Balances from any mix of expenses sum to zero, and the suggested payments clear them                                       | 250 random groups with 1–15 expenses each                              |

`client/src/lib/splits.parity.test.js` imports the server's real `calculateSplits` and checks it against the client's preview on 900 random expenses. Every amount must be identical. This guarantees that what the user sees before saving is what gets saved.

## Tests for the newer features

| Feature                 | What the tests prove                                                                                                                                                                                                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fewest payments (exact) | `debtSimplifier.test.js` compares the plan with a brute-force backtracking search on 400 random groups: never more payments than the true minimum. Also the classic case where greedy needs 5 payments and FairShare 4, independent pairs, and 16 people solved exactly in well under a second |
| Verified payments       | Payer-recorded payments start `pending` and don't move balances; receiver-recorded ones count at once; only the receiver can confirm or reject; answering twice gives 409; a member with a pending payment can't be removed                                                                    |
| Itemised bills          | Hand-checked restaurant bills, rounding, a bill near ₹1 crore (BigInt path), every validation error, editing back to an equal split, and 300 random bills whose shares must add up to the total. The client preview is checked against the server on random itemised bills too                 |
| Settle map, screens     | The map's two views, the auto-collapse animation and the reduced-motion setting; the QR code, confirm/reject buttons and pending states on the group tabs and dashboard                                                                                                                        |

## Checking that the tests can fail

A passing test only means something if it would fail when the code is wrong. I broke the code on purpose, ran the tests, and restored the code from git:

| Deliberate bug                                                   | Result                                   |
| ---------------------------------------------------------------- | ---------------------------------------- |
| Leftover paise never handed out (`part.base += 1` → `+= 0`)      | 5 invariant tests failed                 |
| Debt simplifier pays the larger amount (`Math.min` → `Math.max`) | 10 invariant tests failed                |
| Client breaks rounding ties in the opposite order to the server  | All 3 parity tests failed                |
| Edit/delete buttons shown to every member                        | Expenses tab permission test failed      |
| UPI "Open app" link offered to the person receiving the money    | Settle-up test failed                    |
| Cluster search skipped, so only the greedy method runs           | 3 tests failed (incl. brute-force check) |
| GST and service split equally instead of by what each person had | 4 tests failed                           |
| Pending and rejected payments counted in balances                | 2 tests failed                           |
| Anyone in the group can confirm a payment, not just the receiver | 1 test failed                            |

The last four were run on 11 Dec 2026 against the new code (the file was backed up, broken, tested and restored, then the full suite passed again). This was done by hand for the riskiest logic. It wasn't a full mutation-testing run (e.g. Stryker).

## Coverage

| Suite  | Lines (before → after Phase 8 → now) | Statements | Branches | Functions |
| ------ | ------------------------------------ | ---------- | -------- | --------- |
| Server | 95.8% → 98.8% → **98.8%** now        | 98.1%      | 92.8%    | 99.1%     |
| Client | 50.8% → 86.7% → **89.0%** now        | 88.5%      | 85.7%    | 86.2%     |

Coverage shows which code ran, not that it was checked, so the invariant and mutation checks above matter more than the percentage. What's still uncovered:

- **Server:** `server.js` (process startup and shutdown) is excluded and exercised by the smoke test. `env.js` lines 22–26 run in a child process in `env.test.js`, which the coverage tool can't see. The rest are defensive branches such as `?? 0` fallbacks.
- **Client:** `api/endpoints.js` is mocked in every component test; the real requests were checked end to end in Phase 7 (see [INTEGRATION.md](INTEGRATION.md)). Also untested: pagination controls (needs more than 20 items), the route error page, and some error toasts in the group tabs.

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request:

1. Prettier check and ESLint (both packages).
2. Server tests with coverage, on Node 22 (the minimum in `engines`) and Node 26.
3. Client tests with coverage, then the production build, on Node 22 and Node 26.

It needs no secrets. The MongoDB test binary is cached between runs.

**Verified:** the [first run on GitHub](https://github.com/Aryan005-ux/fairshare/actions/runs/48730254384) (11 Dec 2026, commit `7dd6a85`) passed all five jobs. It ran 174 server and 88 client tests on both Node 22.23 and Node 26.13, with the same coverage as locally. Before pushing, every step was also run locally in a fresh clone with no `.env`.

## Not covered by automated tests

| Gap                                        | Why / mitigation                                                                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Real-browser end-to-end tests (Playwright) | Not set up within the time limit. Covered by the scripted API smoke test and manual browser checks against Atlas ([INTEGRATION.md](INTEGRATION.md)) |
| UPI link or QR code opening a real UPI app | Link format is unit tested and the QR encodes it; not tried with a real UPI app                                                                     |
| Two people editing the same group at once  | Each request is checked against current data, but there's no test of simultaneous writes                                                            |
| Load and performance                       | Not tested; latency was measured by hand in Phase 7                                                                                                 |
| Automated accessibility audit (axe)        | Partly covered by role/label queries; no full audit                                                                                                 |

## Changes made to support testing

- `BCRYPT_ROUNDS` moved from `config/constants.js` into `authService.js`, so the constants file no longer loads environment config. That lets pure modules like the split calculator be imported anywhere, including by the client's parity test, without a `JWT_SECRET`. Behaviour is unchanged.
- Added `@vitest/coverage-v8` and a `test:coverage` script to both packages.

Phase 8 found no new application bugs. The bugs found by earlier tests are in [BUG_LOG.md](BUG_LOG.md).
