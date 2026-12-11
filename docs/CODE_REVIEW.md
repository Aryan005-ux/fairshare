# Code review (Phase 9)

A review of the whole codebase (server, client, config and dependencies) on 11 Dec 2026, looking for security, correctness, data-integrity and performance problems. Each suspected problem was checked with a test or measurement before being called a finding. Each fix came with a test that failed before the change and passes after.

## Method

1. **Automated checks:** `npm audit` and `npm outdated` (all three packages), ESLint, Prettier, a scan for leftover debug code and TODOs, a scan of git history for secrets, coverage reports.
2. **Reading the code:** every route, middleware, service, model and validator on the server; auth state, data fetching, forms and the modal on the client. The main checklist was who can do what, input validation, error handling, concurrent requests, privacy, CSRF/XSS/injection, and query cost.
3. **Probing:** suspicions about concurrency, pagination and permissions were tested with throwaway tests against the real app and an in-memory MongoDB. Confirmed ones became permanent tests.

## Findings

| ID    | Severity | Area               | Finding                                                                                                   | Outcome                                          |
| ----- | -------- | ------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| CR-1  | Medium   | API / concurrency  | Simultaneous requests could add a member twice, or erase a member added during a removal                  | **Fixed** (BUG-006)                              |
| CR-2  | Medium   | Client / privacy   | After a session expired, the next person to log in on the same tab saw the previous user's cached data    | **Fixed** (BUG-007)                              |
| CR-3  | Medium   | API / permissions  | A member couldn't remove a payment falsely recorded as paid to them (only its creator or the owner could) | **Fixed**                                        |
| CR-4  | Medium   | Privacy            | Anyone can add any registered user to a group by email, without their consent                             | **Mitigated** (rate limit); invitations deferred |
| CR-5  | Low      | Deployment         | `trust proxy` hard-coded to 1 hop: behind Vercel + Render, all visitors could share one rate-limit bucket | **Fixed** (configurable)                         |
| CR-6  | Low      | Operations         | No request logging in production                                                                          | **Fixed**                                        |
| CR-7  | Low      | Config             | A malformed `JWT_EXPIRES_IN` passed startup and made every login fail with a 500                          | **Fixed**                                        |
| CR-8  | Low      | API / concurrency  | Balance checks before removing a member or deleting a group aren't in a transaction                       | Accepted (see below)                             |
| CR-9  | Low      | Auth               | Logging out clears the cookie but a copied token stays valid until it expires (7 days)                    | Accepted (see below)                             |
| CR-10 | Info     | Design             | Any member can add an expense naming other members; only its creator or the owner can change it           | Accepted design                                  |
| CR-11 | Info     | Client performance | One 194 KB (gzipped) JavaScript bundle; Vite warns about chunk size                                       | Measured; no change (see below)                  |
| CR-12 | Info     | Performance        | Balances are recalculated on every read; dashboard activity is sorted in memory                           | Fine at this scale                               |
| CR-13 | Medium   | Deployment         | Calling the Render URL directly skipped Vercel, so a caller could invent `X-Forwarded-For` addresses      | **Fixed** (origin secret, Phase 11)              |
| CR-14 | Medium   | Deployment         | The configured proxy hop count (2) was wrong in production: the login limiter wasn't limiting anything    | **Fixed** (measured: 4 hops, Phase 11)           |
| CR-15 | Low      | Auth               | A single fake `X-Forwarded-For` address sent through Vercel still gets its own per-IP bucket              | **Mitigated** (per-account limit, Phase 11)      |

### CR-1: Concurrent member changes (fixed)

`addMember` checked "already a member?" and then saved, so five requests at once stored the same person twice. `removeMember` saved the whole member list from a copy loaded at the start of the request, silently undoing any add that happened in between. The Group model has no version key, so nothing caught the conflict. Adding is now a single atomic `findOneAndUpdate`, which only pushes if the person isn't already there and the group has room. Removal uses `$pull`. Details are in [BUG_LOG.md](BUG_LOG.md) (BUG-006).

### CR-2: Cached data surviving a session expiry (fixed)

Logout cleared the query cache, but a 401 (expired session) only cleared the current user. Someone else logging in on the same tab within 30 seconds saw the first user's groups. Both paths now use one `clearSession()` helper. See BUG-007.

### CR-3: Disputing a payment (fixed)

Payments are recorded by the payer or the receiver. Before, only the person who recorded one (or the owner) could remove it. A debtor could record "I paid Chitra ₹600", and Chitra, if not the owner, had no way to dispute it. Now **either person in the payment** can remove it, and the owner can remove any payment. Other members still can't. The API and the Payments tab were changed together, with tests on both sides.

### CR-4: Adding people without consent (mitigated; invitations deferred)

The owner of a group adds members by email, and the added person doesn't have to accept. That means:

- **Probing for accounts:** the response reveals whether an email has an account.
- **Data exposure:** the added person's name, email and UPI ID become visible to the group.
- **Unwanted debts:** expenses can be assigned to them. They can leave once their balance is zero, and can get to zero by recording the payment themselves.

**Done now:** adding members is rate-limited **per user** (30 per 15 minutes), which makes probing for accounts slow without affecting normal use.

**The real fix:** invitations that the invited person accepts. That means a new model, endpoints and screens, and isn't worth the risk this close to the deadline. It's listed as a known limitation.

### CR-5 to CR-7: Configuration and operations (fixed)

- **`TRUST_PROXY_HOPS`** (default 1) sets how many proxies Express trusts. A test shows the difference: with 1 hop, a request through Vercel and Render's load balancer is attributed to Vercel's IP, and with 2 hops to the real visitor. The right value will be checked against `req.ip` after deployment (Phase 11).
- **Production logging:** one line per request (method, path, status, size, time), with no IPs, cookies or bodies.
- **`JWT_EXPIRES_IN`** must look like `7d` or `12h`, or the server refuses to start with a clear message. Your local `.env` was checked and passes.

### CR-8: Checks without transactions (accepted)

Removing a member and deleting a group first check that balances are zero, then act. An expense created in the few milliseconds between the two could leave a removed member with a balance. Such a group can't be deleted until that's settled, and settling needs the person back in the group. Recovery is simple: re-add them, settle, and remove them again. Getting into that state needs two requests within milliseconds of each other. The full fix is MongoDB transactions. Atlas supports them, but the in-memory test database would need a replica set.

### CR-9: Tokens aren't revocable (accepted)

The session is a signed JWT in an httpOnly cookie, so page scripts can't read it, and it expires after 7 days. Logging out deletes the cookie, but a token copied off the device beforehand would keep working until it expires. The fix, if needed, is a token version stored on the user and checked on each request (`requireAuth` already loads the user, so the cost is small).

### CR-10: Trust between members (accepted design)

Like other expense-sharing apps, FairShare assumes group members trust each other. Any member can add an expense saying who paid and who shares it. To limit abuse, only the creator or the owner can edit or delete it, every change is visible in the group, and the owner can remove anything.

### CR-11: Bundle size (measured, no change)

Splitting the app by page (each page loaded on first visit) only reduced the initial download from 194 KB to 182 KB gzipped (6%). It also added a loading flash on every first navigation, so it was reverted. Breaking down the bundle by package explains why. App code is 6% of it, and libraries are the rest: react-dom 30%, react-router 18%, zod 17%, axios 10%, react-hook-form 8%, TanStack Query 8%. A meaningful reduction would mean replacing libraries (e.g. axios with `fetch`, zod with `zod/mini`), which isn't worth the risk now. 194 KB loads in about a second on a 4G connection. Re-measured on 12 Dec 2026 after release 2 (UPI QR codes, the Settle map, itemised bills): 210 KB gzipped, still the same decision.

### CR-12: Query cost (fine at this scale)

Balances are never stored. Every read aggregates the group's expenses and payments, which keeps them always correct and uses the `{ group, date }` index. Dashboard activity sorts the user's expenses by `createdAt` in memory (no index on it). Both are cheap with groups of up to 50 people. With many thousands of expenses per group, cached balances and a `{ group, createdAt }` index would be the next steps.

### CR-13 to CR-15: Rate limiting behind real proxies (Phase 11)

These came from testing the deployed app rather than reading code, so the review is extended here.

- **CR-13.** The frontend's `/api` proxy on Vercel isn't the only way in: the Render URL is public. Behind more than one proxy, Express has to trust some `X-Forwarded-For` entries, and a direct caller can write those entries themselves. Vercel now adds a secret header (`x-origin-secret`) to every request it forwards, and the API refuses requests without it, except `/api/health`. Seven tests cover it. Live: direct calls get 403 with or without a guessed secret, and a fake secret sent to the Vercel URL is replaced by the real one.
- **CR-14.** The hop count was set to 2 from the documented path (Vercel, then Render's load balancer). Live testing showed a different rate-limit key on every login attempt. Render serves through Cloudflare, which adds entries of its own. The key was identified by matching the `pk` value in the `RateLimit-Policy` header (a SHA-256 prefix of the key) against hashes of known addresses: 2 hops gave a new proxy address each time, 3 gave about three shared proxy addresses, and 4 gives the visitor's own IP. `TRUST_PROXY_HOPS` is now 4 in `render.yaml`.
- **CR-15.** With 4 hops, a request to the Vercel URL carrying a single fake `X-Forwarded-For` address was counted under that address (its `pk` matched `1.2.3.4`). Vercel's documentation doesn't say client-supplied values are stripped. So login now also allows 10 failed attempts per account per 15 minutes, whatever the IP, and successful logins don't count. Live: 10 wrong passwords from 10 different fake IPs, then 429 on the 11th, while another account could still try. The per-IP limit can still be dodged this way, which matters for registration spam but not for password guessing.

## Checked and found sound

- **Access control:** every `/groups/:groupId/...` route passes through one membership check (`loadGroupMembership`), so no handler can forget it. Expenses and payments are looked up scoped to their group, so ids from other groups return 404.
- **Input:** every route validates its params, query and body with Zod, and handlers only read validated values. Query operators like `{ "$gt": "" }` are rejected. Absurd page numbers (e.g. 10¹⁷) are rejected with a 400.
- **Auth:** bcrypt hashing; a dummy hash comparison for unknown emails so response time doesn't reveal which emails exist; JWT algorithm pinned to HS256; httpOnly, SameSite=Lax, Secure-in-production cookie; a rate limit on login and register; duplicate registrations blocked by a unique index even under races.
- **CSRF / XSS:** the API only accepts JSON and the cookie is SameSite=Lax, so cross-site forms can't act as the user. React escapes all output. Nothing uses `dangerouslySetInnerHTML` or stores tokens in `localStorage`. UPI links always start with `upi://pay?` and are built from encoded parameters.
- **Errors:** unexpected errors return a generic 500 with no stack trace or internal message.
- **Money:** integer paise everywhere, with largest-remainder rounding. Covered by the randomized tests in [TESTING.md](TESTING.md).

## Automated check results

| Check                              | Result                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| `npm audit` (root, server, client) | 0 vulnerabilities, including dev dependencies                                     |
| `npm outdated`                     | Server up to date; client has two minor updates (jsdom, lucide-react), not needed |
| Leftover debug code / TODOs        | None (only the three intended startup and shutdown logs in `server.js`)           |
| Secrets in git history             | None found (searched all commits for Atlas connection strings)                    |
| ESLint, Prettier                   | Clean                                                                             |
| Tests after the review             | Server 182 (was 174), client 90 (was 88), all passing                             |
| Line coverage                      | Server 98.7%, client 87.2%                                                        |
