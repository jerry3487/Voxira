# VOXIRA

**Give Your Words a Voice.** — AI-Powered Multilingual Text-to-Speech Platform

VOXIRA is a privacy-first, open-source Text-to-Speech studio. It turns written text
(documents, articles, scripts, notes) into natural-sounding audio using local CPU/ONNX
speech models, with an optional LLM step to polish the text before it is spoken.

> Formerly "VoxLocal Studio". Deploying VOXIRA? See **[DEPLOYMENT.md](./DEPLOYMENT.md)**.

## What it does

- **Multilingual text-to-speech** with local engines — **Kokoro-82M** (82M params,
  Apache-2.0) and **Piper** (MIT) — synthesized on your own CPU, with no per-character
  cloud TTS bill.
- **Document import** — extract text from `.txt`/`.md`/PDF (via `pypdf`) and auto-detect
  the language (`langdetect`).
- **Optional text enhancement** — refine tone/pacing with a local **Ollama** model or
  **Groq Cloud** before synthesis (LLM only; it does not perform text-to-speech).
- **Voice library & history** — browse installed voices, preview them, generate long-form
  audio (chunked sentence-by-sentence), rename/download/delete past generations.
- **Studio UI** — React 19 + Tailwind v4 workspace with live job progress and light/dark themes.

## Tech stack & licenses

| Component | Technology | License | Hardware Notes |
| --- | --- | --- | --- |
| Primary TTS engine | **Kokoro-82M** (`kokoro-onnx` int8 ONNX) | Apache-2.0 | CPU inference (~115 MB weights, ~350 MB RAM) |
| Secondary TTS engine | **Piper TTS** (`piper-tts` ONNX) | MIT | Ultra-lightweight CPU (~63 MB per voice; good for low-RAM laptops) |
| Optional text enhancement | **Ollama** (local) or **Groq Cloud** (remote) | MIT (Ollama) | Ollama optional; core TTS works standalone when it is offline |
| Backend API | **Python 3.12 / 3.11 + FastAPI + Uvicorn** | MIT / BSD | Single-worker background synthesis queue smooths CPU/RAM spikes |
| Audio processing | **NumPy + SoundFile + FFmpeg** | BSD / LGPL | WAV output + MP3 encoding |
| Storage (dev) | **SQLite + Local Filesystem** | Public Domain | Metadata in `data/tts_studio.db`; audio in `data/audio_outputs/` |
| Frontend | **React 19 + Vite + Tailwind CSS v4 + Lucide** | MIT | Responsive light/dark studio UI |

## Authentication

User accounts, sign-in, and profile management are handled by **[Clerk](https://clerk.com)**.

- The frontend wraps the app in `<ClerkProvider>` and renders Clerk's `<SignIn>` component
  until the user is signed in. Clerk issues a short-lived session JWT to the browser.
- Every API call sends that JWT as `Authorization: Bearer <token>`; the backend verifies it
  against Clerk's JWKS endpoint (RS256) and maps the identity onto a local `users` row,
  linking by email so existing accounts keep their audio history.
- Because `<audio>` elements cannot send an Authorization header, `POST /api/auth/sync`
  also issues a short-lived httpOnly **media cookie** signed with `AUTH_SECRET`, used only
  to authenticate protected audio streaming.
- Configure with `VITE_CLERK_PUBLISHABLE_KEY` (public, embedded in the browser bundle),
  `CLERK_SECRET_KEY` (**server-only secret**), and `CLERK_ISSUER` (your Clerk Frontend API
  issuer, e.g. `https://your-app.clerk.accounts.dev`).
- `AUTH_SECRET` signs the media cookie; `SESSION_TTL_HOURS` controls its lifetime
  (default `168` hours / 7 days). Generate a strong secret with:
  ```bash
  python3 -c "import secrets;print(secrets.token_urlsafe(48))"
  ```
- `CLERK_SECRET_KEY` and `AUTH_SECRET` are **server-side secrets**. Never commit them and
  never expose them to the browser through any `VITE_` (or `NEXT_PUBLIC_`) variable — only
  the publishable key is safe to expose.

## Optional LLM: local, Groq, or Google Gemini

VOXIRA can refine text before speaking it. Pick one with `LLM_PROVIDER`:

- **`LLM_PROVIDER=local`** — a local **Ollama** server (`LOCAL_LLM_BASE_URL`,
  `LOCAL_LLM_MODEL`). Runs offline; if Ollama is stopped, TTS, previews, and history keep
  working normally.
- **`LLM_PROVIDER=groq`** — **Groq Cloud** (`GROQ_API_KEY`, `GROQ_MODEL`) for fast hosted
  LLM inference.
- **`LLM_PROVIDER=google`** — **Google Gemini** (`GOOGLE_API_KEY`, `GOOGLE_MODEL`) via the
  Generative Language API.

You can also override the provider per request by sending `provider` to `POST /api/enhance`.

> Groq and Google Gemini are **LLM inference providers only**. They do **not** provide the
> speech synthesis, and are unrelated to the speech engines below.

## TTS providers: local vs cloud

- **`TTS_PROVIDER=local`** (default) — synthesis runs **in-process** on your CPU using
  Kokoro-82M or Piper (`LOCAL_TTS_ENGINE=kokoro|piper`). No base URL; fully local.
- **`TTS_PROVIDER=cloud`** (optional) — route synthesis to an external HTTP TTS API via
  `CLOUD_TTS_PROVIDER`, `CLOUD_TTS_API_KEY`, `CLOUD_TTS_BASE_URL`, `CLOUD_TTS_MODEL`. Use
  this when you cannot run the local models; the local engines remain the default and
  privacy-preserving path.

## Hardware guidance (low-RAM laptops — e.g. Intel i3 / 7.4 GB RAM)

- **Low-RAM Single-Model Mode** is enabled by default in **Settings**: switching between
  Kokoro-82M and Piper unloads the inactive model first, so two models are never resident
  in memory at once.
- **Single-Worker Synthesis Queue**: long-form scripts are split into sentence-preserving
  segments (~380 characters) and synthesized sequentially to keep CPU load steady.
- **Optional Ollama**: only run a small quantized model (e.g. `llama3.2:1b` or
  `qwen2.5:1.5b`) if you have spare RAM alongside TTS.

## Local development

1. System dependencies (Ubuntu/Debian):
   ```bash
   sudo apt-get update
   sudo apt-get install -y python3 python3-venv python3-pip espeak-ng ffmpeg libsndfile1 nodejs npm
   ```

2. Python environment and backend packages:
   ```bash
   python3 -m venv .venv
   .venv/bin/pip install --upgrade pip
   .venv/bin/pip install -r requirements.txt
   ```

3. Frontend dependencies:
   ```bash
   npm install
   ```

4. Environment file — copy the template and adjust as needed:
   ```bash
   cp .env.example .env
   ```
   Every variable is documented in [`.env.example`](./.env.example). Keep `.env` local;
   it is git-ignored and must never be committed.

5. Download the local TTS models (or use **Settings → Open-Source Speech Models** in the UI):
   ```bash
   .venv/bin/python -c "from backend.engines.model_manager import model_manager; model_manager.download_kokoro(); model_manager.download_piper_voice('en_US-lessac-medium')"
   ```

6. Start the app (FastAPI on `:8000`; web UI + `/api` proxy on `:3000`):
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

## Deployment

Production splits the **static frontend** (e.g. Vercel) from the **persistent TTS
backend** (e.g. Render / Fly.io), because the CPU/ONNX speech engines need a long-lived
process with hundreds of MB of RAM and cannot run on serverless functions. Configuration
files are included:

- [`vercel.json`](./vercel.json) — frontend deploy (Vite build → `dist/`).
- [`render.yaml`](./render.yaml) — Render Blueprint (web app + TTS backend).
- [`fly.toml`](./fly.toml) — Fly.io config for the TTS backend container.
- [`Dockerfile`](./Dockerfile) — the TTS **backend** image (not the frontend).

See **[DEPLOYMENT.md](./DEPLOYMENT.md)** for the full step-by-step guide, an environment
variable reference, free-tier limitations, and a security checklist. In short: deploy the
frontend to Vercel with `VITE_API_BASE_URL` pointing at your deployed backend URL, and run
the TTS backend on a persistent host with enough RAM.

## Optional local Ollama setup

1. Install Ollama from <https://ollama.com> and pull a lightweight local model:
   ```bash
   ollama pull llama3.2:3b
   ollama serve
   ```
2. Configure the URL (`http://127.0.0.1:11434`) and model name via
   `LOCAL_LLM_BASE_URL` / `LOCAL_LLM_MODEL` (or in **Settings**). If Ollama is stopped,
   all TTS generation, voice previews, and history features continue working normally.

## Running tests

```bash
npx --yes tsx --test src/lib/textMetrics.test.ts
.venv/bin/python -m unittest discover -s backend/tests
```
