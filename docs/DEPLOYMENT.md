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
- **Cold starts.** Render's free instance sleeps after 15 minutes without traffic, and the first request after that takes about a minute while it wakes. Vercel waits up to 120 seconds for the API, so that request is slow but doesn't fail.
- **Rotating the origin secret.** Generate a new value and set it in Render (which restarts the API), then in Vercel, and redeploy the frontend. Requests fail with 403 in the short gap between the two.
- **Logs.** Render → service → **Logs**: one line per request (method, path, status, time; no IPs or bodies), plus startup and database messages.
