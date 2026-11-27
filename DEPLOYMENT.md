# VOXIRA — Deployment Guide

**VOXIRA** · *Give Your Words a Voice.* · AI-Powered Multilingual Text-to-Speech Platform

This guide explains how to deploy VOXIRA safely. Read the **Architecture** section
first — the single most important constraint is that the **TTS engines cannot run on
Vercel** and **localhost must not be used in production**.

---

## 1. Architecture summary

VOXIRA has two independently deployable pieces plus optional managed services:

```
Browser
  │  HTTPS
  ▼
┌───────────────────────────┐        /api/*        ┌────────────────────────────┐
│  VOXIRA web app           │ ───────────────────▶ │  VOXIRA TTS backend        │
│  React + Vite (static)    │   (reverse proxy)    │  FastAPI + Kokoro/Piper    │
│  or Node/Express server   │                      │  persistent CPU + RAM      │
│  Vercel / Render / etc.   │                      │  Render / Railway / Fly.io │
└───────────────────────────┘                      │  / HF Spaces               │
                                                   └──────────┬─────────────────┘
                                                              │
                     ┌────────────────────────────────────────┼───────────────────┐
                     ▼                                        ▼                   ▼
              Postgres (Neon/Supabase)            Object storage           Local FS (dev)
              metadata & history                  S3/R2/Supabase Storage   data/audio_outputs
```

| Piece | What it is | Where it lives |
| --- | --- | --- |
| **Web app** | `src/**` (React 19 + Vite + Tailwind v4). Static after `npm run build` → `dist/`. | Vercel (static) **or** the Node/Express server (`server.ts`) on any Node host |
| **TTS backend** | `backend/main.py` (Python 3.11 + FastAPI). Runs the local CPU/ONNX speech engines. | A **persistent container/VM**: Render, Railway, Fly.io, or Hugging Face Spaces |
| **Database** (optional) | Metadata + history. SQLite file by default; Postgres in production. | Neon or Supabase (free Postgres) |
| **Audio storage** (optional) | Generated `.wav`/`.mp3` files. Local FS by default; S3-compatible in production. | Cloudflare R2 or Supabase Storage |

### Why the TTS engine cannot run on Vercel (or any serverless platform)

Kokoro-82M and Piper are **local inference models**, not API calls:

- **RAM**: loading the ONNX weights keeps **hundreds of MB resident** in memory for
  the lifetime of the process. A single Piper voice is lighter (~63 MB) but Kokoro-82M
  plus the ONNX runtime easily needs ~350 MB+. Serverless functions are memory-capped
  (often 512 MB–1 GB) and are not sized to hold a model warm.
- **CPU**: synthesis is **CPU-bound and slow** — seconds to minutes for long scripts.
  Serverless functions have short execution timeouts and are not designed for long
  synchronous compute.
- **Lifecycle**: serverless functions are **ephemeral** — they scale to zero and are
  torn down between requests. Re-loading the model on every cold start is unacceptably
  slow and wasteful. There is no persistent process to keep a model in memory.
- **Filesystem**: serverless filesystems are **ephemeral** — downloaded models and
  generated audio would vanish. Model weights are large (Kokoro int8 ≈ 115 MB, plus
  voices; each Piper voice ≈ 63 MB) and must not be re-downloaded on every invocation.

Vercel is an excellent home for the **static frontend** and nothing else here. Run the
TTS backend as a **long-lived service** with a persistent disk/volume.

### Why localhost must not be used in production

An empty `VITE_API_BASE_URL` makes the browser call **same-origin `/api`**. In local
development that is fine because `server.ts` proxies `/api/*` to the local FastAPI
process on `:8000`. In production:

- The frontend (Vercel) and the backend (Render/Fly) are on **different hosts**. There
  is no co-located Python process to proxy to, so a same-origin `/api` call hits the
  static host and **404s**.
- A `localhost`/`127.0.0.1` URL in a browser means **the user's own machine**, not the
  server — it will never reach your deployed backend.

Therefore, in production you **must** set `VITE_API_BASE_URL` to the public HTTPS URL
of the deployed TTS backend (or configure the Node server's proxy to point at it).

---

## 2. Hosting recommendations (honest free-tier limits)

> **There is no promise of unlimited, always-on, free hosting for VOXIRA.** The TTS
> engines are heavy by nature. Free tiers are great for demos and light personal use,
> but they have real limits. Anything that must stay warm and fast will eventually
> need a paid instance.

### Frontend — Vercel (Hobby) or Render (Static/Free)

- **Vercel Hobby**: generous for static sites, but it is **for non-commercial use**,
  has monthly bandwidth/edge-function caps, and expects a fast response. Perfect for
  the static `dist/` build behind `vercel.json`.
- **Note**: `vercel.json` here intentionally has **no `/api` rewrites**. Do not add
  rewrites pointing at `localhost`.

### TTS backend — Render / Railway / Fly.io / Hugging Face Spaces

| Platform | Free reality |
| --- | --- |
| **Render** | Free web instances have **512 MB RAM / shared CPU** and **spin down after ~15 min of inactivity** (cold start of tens of seconds). Loading Kokoro-82M may exceed 512 MB → OOM. Use a paid `starter`+ instance or Fly with more RAM for reliability. |
| **Railway** | Trial credits, then usage-based billing. No permanent free compute guarantee. |
| **Fly.io** | Usage-based; a `shared-cpu-1x` at 512–1024 MB is cheap but not free forever. Persistent volumes are billed separately. |
| **Hugging Face Spaces** | A Docker Space on the free CPU tier is possible but **sleeps after inactivity**, has limited CPU/RAM, and public Spaces are, by nature, public. |

**Cold starts + long generation**: even on a warm instance, synthesizing a long script
takes time (chunked sentence-by-sentence). If your host (or an intermediary/proxy) has
a short request timeout, job status polling may time out — raise the timeout and/or use
the job-based `/api/tts/jobs/{job_id}` polling flow the API already exposes.

**RAM callout**: loading **Kokoro-82M in under 512 MB RAM is not reliable** once the
ONNX runtime, phonemizer, and Python overhead are included. Plan for **≥1 GB** for
comfortable Kokoro use; single lightweight Piper voices are the only realistic 512 MB
candidate.

### Database — Neon or Supabase (free Postgres)

- **Neon free**: one project, limited storage/compute-hours, and **auto-suspend** when
  idle (a couple of seconds to wake). Fine for metadata/history.
- **Supabase free**: 500 MB database, pauses after ~1 week of inactivity on the free
  tier. Fine for small installs.
- The bundled **SQLite** file is perfect for local dev and single-instance hosts with a
  persistent volume; it is **not** suitable for multi-instance/scale-out deployments.

### Audio storage — Cloudflare R2 or Supabase Storage

- **R2 free**: storage + Class A/B operation allowances, then billed. **No egress fees**
  (attractive for serving audio). Needs an S3-compatible client (`boto3`).
- **Supabase Storage free**: a few GB storage with bandwidth caps.
- **Local filesystem** is fine for dev and single-instance hosts with a volume, but
  audio will **not** survive restarts on ephemeral hosts and **cannot** be shared across
  scaled-out instances.

---

## 3. Local development setup

Prerequisites (Ubuntu/Debian):

```bash
sudo apt-get update
sudo apt-get install -y python3 python3-venv python3-pip espeak-ng ffmpeg libsndfile1 nodejs npm
```

Create the Python environment and install dependencies:

```bash
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt
```

Install frontend dependencies and configure environment:

```bash
npm install
cp .env.example .env    # then edit values as needed (never commit .env)
```

Download the local TTS models (or use **Settings → Open-Source Speech Models** in the UI):

```bash
.venv/bin/python -c "from backend.engines.model_manager import model_manager; model_manager.download_kokoro(); model_manager.download_piper_voice('en_US-lessac-medium')"
```

Start everything (FastAPI on `:8000`, web UI + `/api` proxy on `:3000`):

```bash
npm run dev
```

Open <http://localhost:3000>.

---

## 4. Environment variable reference

Values are read from `.env` (see `.env.example`). **Never commit `.env`.**

| Variable | Required | Local value | Production value | Notes |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | Yes | `development` | `production` | `production` serves `dist/` instead of Vite dev middleware. |
| `APP_NAME` | No | `VOXIRA` | `VOXIRA` | Display name. |
| `APP_URL` | Yes | `http://localhost:3000` | `https://<your-app-domain>` | Public URL of the **web app** (auth/session, links). |
| `CORS_ORIGINS` | Yes | `http://localhost:3000,http://127.0.0.1:3000` | `https://<your-app-domain>` | Comma-separated allowed browser origins. Never `*` with credentials. |
| `VITE_API_BASE_URL` | Prod only | *(empty)* | `https://<your-backend-domain>` | **Build-time**, baked into the bundle. Empty ⇒ same-origin `/api`. Must point at the TTS backend in production. |
| `LLM_PROVIDER` | No | `local` | `local` \| `groq` \| `google` | Which LLM refines text (optional). Not TTS. |
| `LOCAL_LLM_BASE_URL` | No | `http://127.0.0.1:11434` | (same or unset) | Ollama base URL when `LLM_PROVIDER=local`. |
| `LOCAL_LLM_MODEL` | No | `llama3.2:3b` | (same) | Ollama model name. |
| `GROQ_API_KEY` | No | *(empty)* | **secret** | **SECRET.** Server-side only. Never expose to the browser. |
| `GROQ_MODEL` | No | `openai/gpt-oss-120b` | (same) | Groq model for text refinement. |
| `GOOGLE_API_KEY` | No | *(empty)* | **secret** | **SECRET.** Server-side only. Google Gemini (Generative Language API) key. |
| `GOOGLE_MODEL` | No | `gemini-flash-lite-latest` | (same) | Gemini model for text refinement. |
| `TTS_PROVIDER` | No | `local` | `local` \| `cloud` | Local ONNX engines vs. a cloud TTS HTTP API. |
| `LOCAL_TTS_ENGINE` | No | `kokoro` | `kokoro` \| `piper` | Default local engine. |
| `CLOUD_TTS_PROVIDER` | No | *(empty)* | provider name | Required only when `TTS_PROVIDER=cloud`. |
| `CLOUD_TTS_API_KEY` | No | *(empty)* | **secret** | **SECRET.** Server-side only. |
| `CLOUD_TTS_BASE_URL` | No | *(empty)* | provider URL | Required when `TTS_PROVIDER=cloud`. |
| `CLOUD_TTS_MODEL` | No | *(empty)* | model id | Required when `TTS_PROVIDER=cloud`. |
| `DATABASE_URL` | Prod (for Postgres) | *(empty ⇒ SQLite)* | `postgresql://…` | Also `pip install "psycopg[binary]"`. |
| `AUTH_SECRET` | Yes (prod) | *(any local string)* | **secret** | **SECRET.** Signs the short-lived media cookie used to authenticate `<audio>` streaming. Generate with the command below. |
| `AUTH_URL` | Yes | `http://localhost:3000` | `https://<your-app-domain>` | Base URL used by the auth flow. |
| `SESSION_TTL_HOURS` | No | `168` | `168` | Media cookie lifetime (hours). |
| `VITE_CLERK_PUBLISHABLE_KEY` | Yes | *(empty)* | `pk_live_…` \| `pk_test_…` | Clerk publishable key. Client-side (embedded in the browser bundle). |
| `CLERK_SECRET_KEY` | Yes | *(empty)* | **secret** | **SECRET.** Clerk secret key. Server-side only — never expose to the browser. |
| `CLERK_ISSUER` | Yes | *(empty)* | `https://<app>.clerk.accounts.dev` | Clerk Frontend API issuer; used to verify session JWTs via JWKS. |
| `AUDIO_STORAGE_PROVIDER` | No | `local` | `local` \| `s3` | `s3` = any S3-compatible store (needs `boto3`). |
| `AUDIO_STORAGE_BUCKET` | If `s3` | *(empty)* | bucket name | |
| `AUDIO_STORAGE_ACCESS_KEY` | If `s3` | *(empty)* | **secret** | **SECRET.** |
| `AUDIO_STORAGE_SECRET_KEY` | If `s3` | *(empty)* | **secret** | **SECRET.** |
| `AUDIO_STORAGE_ENDPOINT_URL` | If `s3` | *(empty)* | e.g. R2 endpoint | Required for non-AWS S3 (R2, Supabase). |

Generate a strong secret:

```bash
python3 -c "import secrets;print(secrets.token_urlsafe(48))"
```

> **Secret handling**: `GROQ_API_KEY`, `GOOGLE_API_KEY`, `CLOUD_TTS_API_KEY`, `AUTH_SECRET`,
> `CLERK_SECRET_KEY`, the `AUDIO_STORAGE_*` keys, and `DATABASE_URL` are **server-side
> secrets**. They must **never be committed**, and must **never** be exposed through a
> client-visible variable. **Do not** prefix them with `VITE_` (or `NEXT_PUBLIC_`) — any
> `VITE_` variable is embedded into the browser bundle and is public. Only
> `VITE_API_BASE_URL` and `VITE_CLERK_PUBLISHABLE_KEY` are intentionally client-side, and
> neither holds a secret.

---

## 5. Production configuration

### 5a. Frontend on Vercel

`vercel.json` sets `framework: vite`, `buildCommand: npm run build`, and
`outputDirectory: dist`. It deliberately contains **no `/api` rewrites** (never point
rewrites at localhost).

1. Import the repo into Vercel.
2. Add the build-time env var **`VITE_API_BASE_URL`** = the public URL of your deployed
   TTS backend (e.g. `https://voxira-tts.onrender.com`).
3. Deploy. The static bundle now calls the backend directly.

Because `VITE_API_BASE_URL` is baked in at **build time**, changing it requires a
**redeploy**.

### 5b. TTS backend host (Render / Fly.io / Railway / HF Spaces)

- **Render**: use `render.yaml` (Blueprint) or create a Python web service with
  `pip install -r requirements.txt` and
  `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`. Set the env vars from
  section 4. Attach a **persistent disk** at `/app/data` and/or switch to S3 storage.
  Pick a plan with **≥1 GB RAM** for Kokoro.
- **Fly.io**: `fly launch --copy-config`, create the volume
  (`fly volumes create voxira_data --size 3`), then `fly deploy`. See `fly.toml`
  (1024 MB `shared-cpu-1x`, `internal_port 8000`, volume at `/app/data`).
- **Docker (anywhere)**: build the backend image and run it:

  ```bash
  docker build -t voxira-tts .
  docker run -p 8000:8000 -v voxira_data:/app/data --env-file .env voxira-tts
  ```

- Set `CORS_ORIGINS` on the backend to your **frontend's** origin
  (`https://<your-app-domain>`), and set `APP_URL`/`AUTH_URL` to the frontend URL.

### 5c. Postgres (Neon or Supabase)

1. Create a database; copy its connection string.
2. Install the driver on the backend:

   ```bash
   .venv/bin/pip install "psycopg[binary]"   # uncomment the line in requirements.txt
   ```

3. Set `DATABASE_URL` (secret) on the backend service. Leave it empty to keep SQLite.
4. SSL is typically required by managed Postgres — most providers include the
   `?sslmode=require` parameter in the connection string they give you; keep it.

### 5d. Audio storage

Set `AUDIO_STORAGE_PROVIDER=s3` and the `AUDIO_STORAGE_*` values so generated audio
lands in persistent object storage. Install the client:

```bash
.venv/bin/pip install boto3   # uncomment the line in requirements.txt
```

For Cloudflare R2, set `AUDIO_STORAGE_ENDPOINT_URL` to
`https://<account-id>.r2.cloudflarestorage.com`; for Supabase Storage, use the
project's S3 endpoint. Keep `AUDIO_STORAGE_ACCESS_KEY` / `AUDIO_STORAGE_SECRET_KEY`
as **server-side secrets only**.

---

## 6. Audio storage guidance

- **Development**: local filesystem (`AUDIO_STORAGE_PROVIDER=local`) under
  `data/audio_outputs/`. Simple and fast.
- **Production**: use **persistent object storage** (S3-compatible: Cloudflare R2 or
  Supabase Storage). Reasons:
  - Audio **survives restarts and redeploys** (ephemeral container filesystems lose it).
  - It **survives scale-out**: multiple backend instances can share one bucket, whereas
    a local file on instance A is invisible to instance B.
  - It offloads serving/download bandwidth from your app host.
- If you stay on the local filesystem in production, you **must** attach a persistent
  volume and keep **exactly one** instance — no horizontal scaling.

---

## 7. Security checklist

- [ ] **Secrets server-side only.** `GROQ_API_KEY`, `GOOGLE_API_KEY`, `AUTH_SECRET`, `CLERK_SECRET_KEY`,
      `CLOUD_TTS_API_KEY`, `AUDIO_STORAGE_*`, `DATABASE_URL` never committed and never in a
      `VITE_`/`NEXT_PUBLIC_` var (only `VITE_CLERK_PUBLISHABLE_KEY` is client-side).
- [ ] **`.env` is git-ignored** (it is). Only `.env.example` is committed.
- [ ] **Clerk configured** for production: production keys in the host's env vars, the deploy
      domain added as an allowed origin in the Clerk dashboard, and `CLERK_ISSUER` set.
- [ ] **Strong `AUTH_SECRET`** generated with `secrets.token_urlsafe(48)`; rotate if leaked.
- [ ] **Secure media cookie**: `HttpOnly`, `Secure` (HTTPS only), `SameSite=Lax`
      (or `Strict`), and a bounded `SESSION_TTL_HOURS`.
- [ ] **HTTPS everywhere** — enforce it on both hosts (Vercel does; Fly `force_https = true`).
- [ ] **`CORS_ORIGINS` restricted** to your exact frontend origin(s). Never `*` together
      with credentials.
- [ ] **Rate limits** on synthesis/enhancement endpoints — they are CPU-heavy and
      expensive; a few requests can saturate a small instance.
- [ ] **Upload limits** respected (the API enforces a 10 MB document cap / 50k char text).
- [ ] **Least-privilege storage credentials** scoped to the single bucket used for audio.
- [ ] Keep dependencies patched (`pip install -r requirements.txt`, `npm audit`).

---

## 8. Known limitations

- **No unlimited 24/7 free hosting.** Free instances spin down (cold starts) and are
  RAM/CPU-limited; Kokoro-82M realistically needs ≥1 GB RAM.
- **TTS is slow on CPU.** Long scripts are chunked and synthesized sequentially; large
  documents can take minutes. Use the job-status polling endpoint rather than assuming a
  synchronous response.
- **Vercel cannot host the TTS engine** (RAM/CPU/timeout/ephemeral — see section 1).
- **SQLite is single-instance only.** Use Postgres for any multi-instance deployment.
- **Local audio storage does not scale out** and is lost on ephemeral hosts — use S3.
- **Groq provides LLM text refinement only**, not speech synthesis; it cannot replace
  the local TTS engines.
- **Model downloads** are large and must be re-fetched on hosts without a persistent
  volume; bake models into the image or attach a volume to avoid cold-start downloads.
- **Public Spaces / shared hosts**: anything free and public may be visible to others
  and is not suited to private or sensitive content.
- This guide documents configuration and deployment mechanics. It does not invent
  credentials or assert that any specific third-party free tier will meet your load —
  always verify current limits with the provider before relying on them.
