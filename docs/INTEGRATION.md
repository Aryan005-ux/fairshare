# Integration (Phase 7)

How the React client, the Express API and MongoDB Atlas connect, what was verified end to end, and what this phase found and fixed.

## How the pieces connect

```
Browser ──/api/*──▶ Vite proxy (dev, :5173 / preview :4173) ──▶ Express API (:4000) ──▶ MongoDB Atlas
                    Vercel rewrite (production)              ──▶ Render                 (AWS ap-southeast-1)
```

- **Same-origin `/api`.** The client always calls the relative path `/api`; no backend URL is built into the bundle. In development Vite's proxy forwards it; in production a Vercel rewrite will. The session cookie (`fairshare_token`, httpOnly, SameSite=Lax) is therefore first-party, and the browser never makes a cross-origin request. CORS stays configured (`CLIENT_ORIGIN`) for direct API use.
- **One error shape.** Every failure reaches components as an `ApiRequestError { status, code, message, details }` (`client/src/api/client.js`). That covers API errors, bare gateway errors from a proxy, timeouts and network failures.
- **One session handler.** Any 401 from any query or mutation clears the cached user, and `ProtectedRoute` sends the user to the login page with a "session expired" toast (`client/src/lib/queryClient.js`).

## Running it locally

| Command                                                            | What it runs                                                               |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `npm run dev:server`                                               | API against the database in `server/.env` (Atlas)                          |
| `npm run dev:server:memory`                                        | API against a throwaway in-memory MongoDB (no setup; data lost on stop)    |
| `npm run dev:client`                                               | Vite dev server on http://localhost:5173, proxying `/api` to `:4000`       |
| `npm --prefix client run build && npm --prefix client run preview` | Production bundle on http://localhost:4173, same proxy                     |
| `BASE=http://localhost:5173/api npm --prefix server run smoke`     | Scripted end-to-end API workflow through the proxy                         |
| `npm --prefix server run smoke:cleanup`                            | Deletes the smoke test's `smoke-*@example.com` users (only if in no group) |

## What was verified (11 Dec 2026)

Every row below was run, not assumed. "Prod build" means `vite build` served by `vite preview`.

| #   | Check                                                                                            | How                                                        | Result                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | Atlas reachable from the API                                                                     | Mongoose connect + `ping`                                  | OK, database `fairshare`                                                                                         |
| 2   | Full API workflow on Atlas through the Vite proxy                                                | `smoke-test.sh` with `BASE=http://localhost:5173/api`      | All steps as expected: ₹1,000.01 split 50001/50000, settle to zero, 403 outsider, 401 no session, 403/204 delete |
| 3   | A valid token for a user who no longer exists                                                    | Browser cookie from the in-memory DB, then switch to Atlas | `/auth/me` 401 → login page                                                                                      |
| 4   | Production bundle: register, create group, add member, add expense, record payment, delete group | Browser, prod build, Atlas                                 | All worked; deleting a settled group returns to the dashboard and removes its expenses and payments              |
| 5   | Client preview matches what the server stores                                                    | ₹500.01 equal split, then read the stored expense          | Preview ₹250.01 / ₹250.00 = stored 25001 / 25000                                                                 |
| 6   | Another user's change shows up                                                                   | Second user records a payment via curl                     | Visible in the first user's Payments and Balances tabs                                                           |
| 7   | Deleted group and malformed group URLs                                                           | Browser, prod build                                        | "Group unavailable" (404 / 400), one request, no retry                                                           |
| 8   | Session ends server-side while the app is open                                                   | Logout via `fetch`, then in-app navigation                 | Back to `/login` in ~0.35 s with "Your session has expired" toast                                                |
| 9   | API down, then back                                                                              | Stop the API, reload the prod build, restart, Try again    | "Can't reach FairShare" + Try again (after BUG-005 fix); recovery works                                          |
| 10  | Login rate limit                                                                                 | 21 bad logins on a throwaway instance                      | 20 × 401 then 429 `TOO_MANY_REQUESTS`, `Retry-After: 899`, `RateLimit` headers; other routes unaffected          |
| 11  | Test data cleaned out of Atlas                                                                   | `smoke:cleanup` + collection counts                        | users / groups / expenses / settlements all 0                                                                    |

Automated checks at the end of the phase: client 63 tests, server 126 tests, ESLint (both), Prettier, production build. All passing.

## Found and fixed in this phase

- **BUG-004:** dates without a time zone could land on the previous day. Calendar dates are now enforced as `YYYY-MM-DD` and stored as midnight UTC.
- **BUG-005:** an unreachable server made a logged-in user look logged out. It now shows a retry screen.

Details, root causes and the tests that caught them are in [BUG_LOG.md](BUG_LOG.md).

## Latency against Atlas

Measured from the development machine (each value is the median of three requests):

| Endpoint                   | Time       |
| -------------------------- | ---------- |
| `GET /auth/me`             | ~0.2 s     |
| `GET /groups`              | ~0.3 s     |
| `GET /groups/:id/balances` | ~0.5 s     |
| `GET /dashboard/summary`   | ~0.5–1.2 s |

A raw Atlas `ping` takes ~105 ms from this machine. The cluster is in **AWS ap-southeast-1 (Singapore)**. Each endpoint costs 2–5 sequential round trips (auth lookup, group membership, then the query; the balance aggregations already run in parallel). So almost all of this time is network distance, not query cost. Running the API in the same region as the cluster cuts each round trip to ~1–2 ms. Code-level changes would save single round trips and aren't worth the complexity.

## Carried into deployment (Phase 11)

1. **Render region: Singapore**, the same region as the Atlas cluster (see latency above).
2. **Vercel rewrites:** `/api/:path*` → the Render URL, plus an SPA fallback (`/(.*)` → `/index.html`) so deep links like `/groups/:id/balances` survive a reload. `vite preview` does this automatically; Vercel doesn't.
3. **`trust proxy` hops:** requests will pass through Vercel and then Render's load balancer. With `trust proxy = 1`, every user may share Vercel's IP in the login rate limiter. The hop count is now the `TRUST_PROXY_HOPS` environment variable (Phase 9, CR-5): check what `req.ip` resolves to in production and set it accordingly (likely 2). **Outcome:** it was 4, because Render serves through Cloudflare. It was measured live, and a per-account login limit was added as well ([CODE_REVIEW.md](CODE_REVIEW.md), CR-14 and CR-15).
4. **Render free-tier cold starts** (~30–60 s after idling) can exceed the client's 15 s timeout. The user then sees the TIMEOUT or "server isn't responding" message with a retry. Note it in the README, or consider a longer first-request timeout. **Outcome:** measured in [DEPLOYMENT.md](DEPLOYMENT.md#verification).
5. **Separate databases** for development and production on the same cluster (e.g. `fairshare-dev` locally, `fairshare` on Render), so local testing never touches real data. **Outcome:** `fairshare` locally, `fairshare_prod` on Render, with a production Atlas user that can only write to `fairshare_prod` (which caught BUG-009).
6. **Production env:** `NODE_ENV=production` (Secure cookie), a new `JWT_SECRET`, and `CLIENT_ORIGIN` set to the Vercel URL.

## Known limitations

- **No real-time updates.** Other members' changes appear when you navigate, or on window focus once cached data is older than 30 s. There's no WebSocket push.
- **UPI links haven't been tested on a phone.** The generated `upi://pay?...` link was checked for the correct payee, amount and note, but no UPI app has opened it yet.
