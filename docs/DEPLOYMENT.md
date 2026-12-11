# Deployment

FairShare runs on three free tiers:

| Part     | Service            | Region                         | Config in this repo                           |
| -------- | ------------------ | ------------------------------ | --------------------------------------------- |
| Frontend | Vercel             | Global CDN                     | [`client/vercel.json`](../client/vercel.json) |
| API      | Render web service | Singapore                      | [`render.yaml`](../render.yaml)               |
| Database | MongoDB Atlas (M0) | AWS Singapore (ap-southeast-1) | none (set up in the Atlas UI)                 |

```
browser ──https──▶ Vercel (static files)
                     │  /api/*  rewrite + x-origin-secret header
                     ▼
                   Render (Express API, Singapore) ──▶ MongoDB Atlas (Singapore)
```

**Why it's wired this way**

- **Same origin.** The browser only ever talks to the Vercel domain. Vercel forwards `/api/*` to Render, so the login cookie is first-party (no third-party cookie blocking), no backend URL is built into the frontend, and the browser never makes a cross-origin request.
- **Origin secret.** Vercel adds an `x-origin-secret` header to every request it forwards, and the API refuses requests without it. Without this check, anyone calling the Render URL directly could invent `X-Forwarded-For` addresses and get unlimited login attempts past the rate limiter. The health check is the only exception, so Render can monitor the service.
- **`TRUST_PROXY_HOPS=4`, measured rather than assumed.** Render serves through Cloudflare, so `X-Forwarded-For` gains entries from Vercel, Cloudflare and Render's load balancer. Tested live by matching the rate limiter's partition key (`pk` in the `RateLimit-Policy` header, a SHA-256 prefix of the key) against hashes of known addresses: with 2 hops the key was a new proxy address on every request, with 3 it cycled through about three shared proxy addresses, and with 4 it is the visitor's own IP.
- **A per-account login limit as well.** A fake single-address `X-Forwarded-For` sent to the Vercel URL still reaches the API and gets its own per-IP bucket (tested), and Vercel's docs don't promise to strip it. So login also allows 10 failed attempts per account per 15 minutes, whatever the IP. That's the limit password guessing can't get around.
- **Same region as the database.** Each API request makes 1 to 4 database round trips. With the API and Atlas both in Singapore, those take about 1 ms instead of about 100 ms from elsewhere (measured in [INTEGRATION.md](INTEGRATION.md)).

## Setting it up

You need GitHub sign-in on [Vercel](https://vercel.com) and [Render](https://render.com), and the existing Atlas cluster. Keep every secret in a password manager. Never paste one into chat, an issue or a commit.

### 1. Atlas: a database user for production only

1. Atlas → **Database Access** (under Security) → **Add New Database User**.
2. Authentication: **Password**. Username: `fairshare-prod`. Click **Autogenerate Secure Password** and save it in your password manager.
3. Database User Privileges → **Specific Privileges** → role `readWrite`, database `fairshare_prod`. This user can't touch your development data.
4. **Add User**.
5. **Clusters** → **Connect** → **Drivers**, and copy the connection string. Put in the username and password:

   ```
   mongodb+srv://fairshare-prod:<password>@<cluster-host>/?retryWrites=true&w=majority
   ```

   This full string is your `MONGODB_URI`. It contains the password, so treat it as a secret. It doesn't need a database name: `render.yaml` sets `MONGODB_DB_NAME=fairshare_prod`, which takes precedence over any name in the string.

### 2. Generate the origin secret

Run this in your own terminal:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Save the output. It's `ORIGIN_SECRET`, and it goes into both Vercel and Render.

### 3. Vercel: the frontend

1. Vercel → **Add New…** → **Project** → import the `fairshare` GitHub repository. Allow Vercel access to it if asked.
2. **Root Directory** → **Edit** → `client`. Vercel then detects Vite (build `npm run build`, output `dist`). Leave those as they are.
3. **Environment Variables**: add `ORIGIN_SECRET` with the value from step 2. Tick **Sensitive** if the option is shown.
4. **Deploy**. When it finishes, copy the production URL, e.g. `https://fairshare-abc.vercel.app`.

The page will load, but logging in fails until the API exists. That's expected at this point.

### 4. Render: the API

1. Render → **New** → **Blueprint** → connect the `fairshare` repository. Render reads `render.yaml` and shows one web service, `fairshare-api-sg`.
2. Fill in the three values it asks for:
   - `MONGODB_URI`: from step 1.
   - `ORIGIN_SECRET`: the same value as in Vercel.
   - `CLIENT_ORIGIN`: the Vercel URL from step 3, with no trailing slash.
3. **Deploy Blueprint**. Render generates `JWT_SECRET` itself.
4. Check that the service URL under its name is exactly `https://fairshare-api-sg.onrender.com`. If Render chose a different one, `client/vercel.json` must be changed to match.

### 5. Atlas: let Render connect

1. In the Render service, open **Connect** (top right) → **Outbound**, and copy the IP ranges listed.
2. Atlas → **Network Access** → **Add IP Address**: add each range, with the comment `Render Singapore`.
3. If the first deploy failed with `Could not connect to MongoDB`, go to Render → **Manual Deploy** → **Deploy latest commit**.

If no outbound ranges are listed, allow `0.0.0.0/0` instead. The production user's password and its access to a single database are then what protect the data.

### 6. Check it's up

- `https://fairshare-api-sg.onrender.com/api/health` should say `"database":"connected"`.
- `https://fairshare-api-sg.onrender.com/api/auth/me` should give `403 FORBIDDEN`, because direct calls are refused.
- The Vercel URL should let you register, log in and use the app.

## Running it

- **Deploys.** Every push to `main` redeploys the frontend on Vercel. Render redeploys the API only after GitHub Actions passes (`autoDeployTrigger: checksPass`).
- **Cold starts.** Render's free instance sleeps after 15 minutes without traffic. Measured once after 18 idle minutes: the first request took 21 s, the next 2.4 s. Vercel waits up to 120 s, so it doesn't fail there. The client gives up on a request after 15 s, but page loads retry twice, so the first visit after a quiet spell shows the loading state for about 20 to 25 s and then works. A login submitted during those first seconds can time out once and work on the second try.
- **Rotating the origin secret.** Generate a new value and set it in Render (which restarts the API), then in Vercel, and redeploy the frontend. Requests fail with 403 in the short gap between the two.
- **Logs.** Render → service → **Logs**: one line per request (method, path, status, time; no IPs or bodies), plus startup and database messages.

## Verification

Tested on 11 Dec 2026 against `https://fairshare-seven-blue.vercel.app` (frontend) and `https://fairshare-api-sg.onrender.com` (API), from outside both platforms with curl and a browser. Every check below was run, not assumed.

| Check                                 | How                                                                                                      | Result                                                                                                                                                                                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend serves                       | `GET /`                                                                                                  | 200, `<title>FairShare</title>`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` set                                                                                                                                                                |
| Deep links survive a reload           | `GET /groups/abc`                                                                                        | 200 HTML; in the browser, logged out, it lands on the login page                                                                                                                                                                                          |
| Hashed assets are cached              | `GET /assets/index-*.js`                                                                                 | `Cache-Control: public, max-age=31536000, immutable`                                                                                                                                                                                                      |
| Backend connects to MongoDB           | `GET /api/health` via Vercel                                                                             | `"database":"connected"`. Writes succeed, and the production Atlas user can only write to `fairshare_prod`                                                                                                                                                |
| Frontend reaches the backend          | `scripts/smoke-test.sh` with `BASE=https://fairshare-seven-blue.vercel.app/api`                          | Register ×3, me, create group, add member, ₹1,000.01 split 2 ways → `[50001, 50000]` paise, suggested payment, settle, balances `[0, 0]`, dashboard all zero, outsider 403, no session 401, non-owner delete 403, owner delete 204, logout then `/me` 401 |
| Session cookie                        | `Set-Cookie` on register                                                                                 | `HttpOnly; Secure; SameSite=Lax`, no `Domain` (first-party on the Vercel domain)                                                                                                                                                                          |
| API can't be called around Vercel     | `GET /api/auth/me` on the Render URL, with and without a guessed `x-origin-secret`                       | 403 `Requests must come through the FairShare app`; `/api/health` stays 200 for Render's monitoring                                                                                                                                                       |
| Visitors can't supply the secret      | Guessed `x-origin-secret` sent to the Vercel URL                                                         | 401 from the route, so Vercel replaced the header with the real one                                                                                                                                                                                       |
| CORS                                  | Not needed by the browser: it only calls its own origin. `CLIENT_ORIGIN` is set to the Vercel URL anyway | The smoke test and the browser both work through the same origin                                                                                                                                                                                          |
| Per-IP rate limit keys on the visitor | Repeated failed logins, matching `RateLimit-Policy: pk` against SHA-256 prefixes of known addresses      | With `TRUST_PROXY_HOPS=4`, the key is our own IP and counts down 19, 18, 17… (2 and 3 hops were wrong; see [CODE_REVIEW.md](CODE_REVIEW.md) CR-14)                                                                                                        |
| Per-account login limit               | 11 wrong passwords for one email, each with a different fake `X-Forwarded-For`                           | 401 ×10, then 429 `Too many failed attempts for this account`; another account still gets 401                                                                                                                                                             |
| Cold start                            | No requests for 18 minutes, then `GET /api/health` via Vercel                                            | 21.1 s, then 2.4 s for the next request                                                                                                                                                                                                                   |

Problems found by these checks and fixed: the production connection string named no database, so the app used `test` (BUG-009); the proxy hop count was wrong (CR-14); a fake single `X-Forwarded-For` address still reaches the API through Vercel (CR-15, mitigated by the per-account limit).

### Release 2: verified payments, fewest payments, itemised bills (11 Dec 2026)

Commit `1b0c184` was pushed to `main` at 20:47 IST. Every check below was run against the live site after the deploy.

| Check                        | How                                                                                  | Result                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| CI                           | [Run 48811777901](https://github.com/Aryan005-ux/fairshare/actions/runs/48811777901) | All 5 jobs passed: 228 server and 107 client tests on Node 22 and Node 26, format, lint, build                                    |
| Frontend deployed            | New `index-*.js` bundle served by Vercel                                             | Contains the new features (UPI QR, Settle map, itemised bill)                                                                     |
| API deployed after CI        | `GET /api/health` via Vercel                                                         | `uptimeSeconds: 24` right after CI finished, so Render restarted only once checks passed                                          |
| Smoke test with confirmation | `scripts/smoke-test.sh` through Vercel                                               | B's payment was `pending` and balances stayed `[50000, -50000]` until A confirmed; then `[0, 0]`. All permission checks as before |
| Itemised bill                | ₹700 of items + ₹35 GST, Paneer shared by A and B, Beer only B                       | Shares `{A: 21000, B: 52500}` paise, as worked out by hand; a wrong total gives 400 with both amounts                             |
| Fewest payments              | `GET /balances`                                                                      | `stats.provablyMinimal: true`, `pairwiseDebts` returned                                                                           |
| Only the receiver confirms   | Payer sends `PATCH {status: "confirmed"}`                                            | 403; receiver 200; answering again 409; the receiver's dashboard listed 1 pending confirmation first                              |

Not yet cleaned up: the smoke accounts from this run (`smoke-*@example.com`, in no group). `smoke:cleanup` couldn't connect because the test machine's IP isn't on the Atlas access list, which only allows Render.

Warm requests from the test machine took 1.5 to 2.2 s, but that was the local network: TCP connect alone took about 0.6 s to both Vercel's and Render's edges, and Vercel's static `index.html` took as long as an API call. The API itself answers well under that.

The smoke test leaves three `smoke-*@example.com` accounts (their group is deleted), and the checks above left `deploycheck-*` and `limitcheck-*` accounts in `fairshare_prod`. `npm run smoke:cleanup` (with the production `MONGODB_URI` and `MONGODB_DB_NAME=fairshare_prod`) removes the smoke users.
