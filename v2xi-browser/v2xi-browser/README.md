# V2XI Browser — By The Creator Of Untitled V2

A real Chromium browser running on a server, streamed live to the web page.
Frontend: Next.js 14 + TypeScript + Tailwind (Vercel). Backend: FastAPI + Playwright + Chromium in Docker (Railway).

```
v2xi-browser/
├─ frontend/   Next.js app  -> deploy to Vercel (Root Directory: frontend)
└─ backend/    FastAPI + Chromium (Dockerfile) -> deploy to Railway (Root Directory: backend)
```

## Popups, verification and admin
- **about:blank popup:** shown when the site opens. "Yes" opens V2XI inside an `about:blank` tab (needs pop-ups allowed). It also lists https://bit.ly/MathLearning-V2 as a recommendation.
- **Verification code:** Start Browser asks for a code (people get one by emailing v2xi.untitled@gmail.com). It is enforced by the backend, not just the popup: `POST /api/sessions` returns 403 without it. A user stays verified only while the code they used still exists.
- **Admin panel:** press **Ctrl+H** on any page, enter the admin password (`ADMIN_PASSWORD`, default `V2 Mod Best`), then add custom codes, generate random ones, delete a code, reset all codes, or force-refresh every open page. Checked on the server; the password is never in the frontend code.
- **First setup:** there are no codes until you make some. Press Ctrl+H -> Generate random, then email codes to people.

## How it works
1. User signs up / signs in (email + password, scrypt-hashed, JWT).
2. `POST /api/sessions` launches a **separate Chromium process** with its own incognito-style context.
3. The page opens a WebSocket to `/ws/{id}?token=...`. The token is random, per session, and checked with a constant-time compare.
4. Chromium's DevTools `Page.startScreencast` pushes JPEG frames over the socket to a `<canvas>`.
   Mouse, wheel, keyboard, paste and touch events go back over the same socket and are replayed in Chromium.
5. Sessions are destroyed on: End session, inactivity (5 min), max lifetime (60 min), or 60 s after the socket drops with no reconnect.

## Run locally
```bash
# backend (needs Docker)
cd backend
docker build -t v2xi-backend .
docker run --rm -p 8000:8000 -e JWT_SECRET=dev-secret -e ALLOWED_ORIGINS=http://localhost:3000 --memory=2g --cpus=2 v2xi-backend

# frontend
cd frontend
cp .env.example .env.local        # NEXT_PUBLIC_API_URL=http://localhost:8000
npm install && npm run dev
```

## Deploy through GitHub
1. Create a GitHub repo and push this whole folder (`git init && git add . && git commit -m "V2XI" && git push`).
2. **Railway (backend)**
   - New Project -> Deploy from GitHub repo -> select the repo.
   - Service Settings -> **Root Directory: `backend`** (it auto-detects the Dockerfile / `railway.json`).
   - Variables: `JWT_SECRET` (long random string), `ADMIN_PASSWORD` (change it from the default), `ALLOWED_ORIGINS` (your Vercel URL, e.g. `https://v2xi.vercel.app`, comma-separate extra domains). Leave the rest at defaults or see `backend/.env.example`.
   - Settings -> Networking -> **Generate Domain**. Copy the `https://...up.railway.app` URL.
   - Settings -> set service **memory/CPU limits** (about 2 GB RAM / 2 vCPU is a sensible start for `MAX_SESSIONS=3`).
   - Add a **Volume mounted at `/data`** so accounts survive redeploys (see note below).
3. **Vercel (frontend)**
   - Add New -> Project -> import the same repo.
   - **Root Directory: `frontend`**, framework Next.js (auto-detected).
   - Environment variable: `NEXT_PUBLIC_API_URL` = your Railway URL (no trailing slash).
   - Deploy. Then put the final Vercel URL into Railway's `ALLOWED_ORIGINS` and redeploy the backend.
4. Every `git push` redeploys both.

## Limits and cost control
- `MAX_SESSIONS` (default 3) caps concurrent Chromium processes. Budget roughly 300-500 MB RAM per session.
- One session per account; starting a new one replaces the old one.
- Viewport is capped (`MAX_WIDTH`/`MAX_HEIGHT`), JPEG quality is `JPEG_QUALITY`, and frames stop being encoded when nobody is watching.
- Chromium runs with a V8 heap cap and a renderer process cap, as an unprivileged user.
- Downloads, service workers and permission prompts are disabled.

## Security notes (read these)
- **SSRF guard:** every request Chromium makes is checked; hosts that resolve to private, loopback, link-local, or `.internal` addresses are blocked. This is best-effort: it does not cover WebSocket connections opened by pages, and a hostile DNS server could in theory change answers between the check and the connection. Keep the Railway service free of secrets it doesn't need and don't give it access to other private services you care about.
- Railway doesn't allow Docker-in-Docker, so isolation is per Chromium process and browser context inside one container, not one container per user.
- `--no-sandbox` is used (Playwright's default in containers). Running as the unprivileged `pwuser` limits the damage of a browser exploit.
- Set a strong `JWT_SECRET`. Login/sign-up are rate limited per IP.

## The one persistence exception
Accounts have to live somewhere. They are stored in a tiny SQLite file at `$DATA_DIR/v2xi.db`. Without a Railway Volume on `/data`, the file is wiped on every redeploy and everyone has to sign up again. Browser sessions themselves store nothing.

## Known limitations
- Websites that detect datacenter IPs (Google included) may show a CAPTCHA or "unusual traffic" page.
- No audio, no file downloads, no copying text out of the remote page (pasting in works).
- Typing on phones/tablets via the on-screen keyboard is limited because the display is a canvas.
- Streaming is WebSocket + JPEG (simple and cheap), not WebRTC.
