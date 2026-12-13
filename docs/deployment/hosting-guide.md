# DisasterFund — Independent Public Hosting & Deployment Guide

> **Security Rule:** Never expose the Midnight proof server (`:6300`), `MIDNIGHT_PREVIEW_SEED`, `organizerSecretHex`, or `SUPABASE_SERVICE_ROLE_KEY` to browsers or public endpoints.

---

## 1. Architecture Separation in Production

| Component | Host | Publicly Exposed? | Notes |
| --- | --- | --- | --- |
| **Frontend (`frontend/`)** | Vercel (Static SPA) | Yes (HTTPS) | Uses only `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS`, and optional HTTPS `VITE_MIDNIGHT_API_URL`. |
| **Cardano Public Verification** | Supabase Edge Function (`cardano-public-verify`) | Yes (HTTPS) | Proxies Koios Preprod v1; zero browser wallet required for donors. |
| **Midnight Public Verification** | Direct browser GraphQL query | Yes (HTTPS) | Queries `https://indexer.preview.midnight.network/api/v4/graphql` directly; zero wallet or proof server required. |
| **Midnight v2 Backend (`server-v2.ts`)** | Cloud VPS / Container (HTTPS reverse proxy) | Yes (`/health`, `/stats`, `/register`, `/claim`, `/distributions/from-claim`) | CORS restricted via `ALLOWED_ORIGINS`; `/register` and `/distributions/from-claim` require valid Supabase JWT + org membership. |
| **Midnight ZK Proof Server (`9.0.2`)** | Same VPS (`127.0.0.1:6300` internal only) | **NO** | Bound to `127.0.0.1:6300` or Docker internal network only; called exclusively by `server-v2.ts`. |

---

## 2. Hosting Options & Estimated Monthly Costs

1. **Frontend (Vercel):**
   - **Hobby / Pro:** \$0/mo (Hobby for hackathon/evaluation) or \$20/mo (Pro for team commercial use).
2. **Midnight Backend + Proof Server (`4–8 GB RAM` recommended for ZK proving):**
   - **Single VPS (Hetzner CPX31 / DigitalOcean 4–8 GB Droplet):** ~\$12–\$24/mo. Runs Docker `midnightntwrk/proof-server:9.0.2` + `server-v2.ts` under `systemd` + Caddy/Nginx automatic TLS.
   - **Managed Containers (Railway / Fly.io):** ~\$15–\$30/mo for a 4 GB+ worker + HTTP service.
   - **Supabase:** \$0/mo (Free tier) or \$25/mo (Pro).

*(No paid infrastructure is provisioned automatically; request approval before provisioning external hosting.)*

---

## 3. Vercel Frontend Deployment (`frontend/`)

1. Set **Root Directory** to `frontend`.
2. **Build Command:** `npm run build` · **Output Directory:** `dist` (SPA routing handled by `frontend/vercel.json`).
3. Configure Environment Variables in Vercel:
   ```env
   VITE_SUPABASE_URL=https://xjhbfwdikzbxzpthvcjs.supabase.co
   VITE_SUPABASE_ANON_KEY=<client-safe-anon-key>
   VITE_MIDNIGHT_CLAIM_CODE_V2_CONTRACT_ADDRESS=4c33e685470e373634b05a0e4d82af642e1c4cf01444c7abdc671b096ebf8b37
   VITE_MIDNIGHT_API_URL=https://midnight-api.your-domain.example
   ```
4. Never point `VITE_MIDNIGHT_API_URL` to `http://localhost:8788` in production; if the Midnight backend is temporarily offline, omit `VITE_MIDNIGHT_API_URL` so the public portal degrades gracefully while keeping Cardano and Midnight indexer verification active.

---

## 4. Persistent Midnight v2 Backend & Proof Server (VPS)

1. **Proof Server (internal loopback only, auto-restart):**
   ```bash
   docker run -d \
     --name disasterfund-midnight-proof-server \
     --restart unless-stopped \
     -p 127.0.0.1:6300:6300 \
     midnightntwrk/proof-server:9.0.2
   ```
2. **Backend Environment (`midnight/.env.preview`, `chmod 600`):**
   ```env
   MIDNIGHT_PREVIEW_SEED=<funded-preview-seed>
   SUPABASE_URL=https://xjhbfwdikzbxzpthvcjs.supabase.co
   SUPABASE_ANON_KEY=<anon-key>
   SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
   ALLOWED_ORIGINS=https://your-vercel-app.vercel.app
   MIDNIGHT_SERVICE_PORT=8788
   ```
   Ensure `midnight/deployment-v2.preview.json` (`chmod 600`) is present alongside `midnight/.env.preview`.
3. **Process Supervision (`systemd` example):**
   Run `MIDNIGHT_NETWORK=preview npx vite-node src/service/server-v2.ts` with `Restart=always`, `RestartSec=10`, and monitor `http://127.0.0.1:8788/health` and `http://127.0.0.1:6300/health`.
4. **HTTPS Reverse Proxy (Caddy example):**
   ```caddyfile
   midnight-api.your-domain.example {
     reverse_proxy 127.0.0.1:8788
   }
   ```

---

## 5. Temporary Supervised Hackathon Demo Tunnel (Non-Persistent)

For a live supervised hackathon demo before provisioning a VPS, you may expose **only** `127.0.0.1:8788` over HTTPS using Cloudflare Quick Tunnel:

### Startup & Shutdown Scripts (Windows PowerShell)

- **Start the full stack** (proof server on `127.0.0.1:6300`, `server-v2.ts` on `127.0.0.1:8788`, and Cloudflare Quick Tunnel):
  ```powershell
  .\midnight\scripts\start-stack.ps1 -AllowedOrigins "https://your-vercel-app.vercel.app"
  ```
- **Stop the stack**:
  ```powershell
  .\midnight\scripts\stop-stack.ps1
  ```

### Manual Step-by-Step Commands

1. **Proof server (loopback only):**
   ```powershell
   docker run -d --name disasterfund-midnight-proof-server --restart unless-stopped -p 127.0.0.1:6300:6300 midnightntwrk/proof-server:9.0.2
   ```
2. **Midnight v2 backend:**
   ```powershell
   cd midnight; $env:MIDNIGHT_NETWORK="preview"; $env:ALLOWED_ORIGINS="https://your-vercel-app.vercel.app"; npx vite-node src/service/server-v2.ts
   ```
3. **Cloudflare Quick Tunnel:**
   ```powershell
   cloudflared tunnel --url http://127.0.0.1:8788
   ```
4. **Health checks:**
   - Proof server (local only): `Invoke-RestMethod http://127.0.0.1:6300/health`
   - Backend (local): `Invoke-RestMethod http://127.0.0.1:8788/health`
   - Public tunnel: `Invoke-RestMethod https://<tunnel-subdomain>.trycloudflare.com/health` and `/stats`
5. **Recovery after machine restart & Vercel URL updates:**
   - Run `.\midnight\scripts\start-stack.ps1` (Docker container `disasterfund-midnight-proof-server` auto-starts via `--restart unless-stopped`).
   - Quick-tunnel URLs are ephemeral: if the `https://*.trycloudflare.com` URL changes after a restart, update `VITE_MIDNIGHT_API_URL` in **Vercel → Project → Settings → Environment Variables** and trigger a **Redeploy** so the static SPA picks up the new URL.
- **Never** tunnel port `6300` (the proof server) and **never** commit `midnight/.env.preview`, `midnight/.runtime-logs/`, or private seeds.
