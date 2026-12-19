# Universal MCQ Preparation Platform

A full-stack, mobile-first **Multi-User AI-Powered MCQ Preparation Platform** built with **React + Vite + Tailwind CSS**, **Express**, **MongoDB Atlas**, **Supabase Auth**, **Groq / xAI**, and **ImgBB**.

Users can sign in, upload MCQ PDFs for automatic AI extraction with a live streaming progress bar, manage Public or Private question banks, practice individual/mixed/wrong-question subtests with instant audio feedback, and track attempt history—while administrators oversee users, live activity, announcements, and all question banks through a Google-authenticated Admin Dashboard.

---

## Key Features

### User & Quiz Experience
- **Supabase Authentication:** Sign in with **Google OAuth** or **Email + Password** (username + email uniqueness validated against MongoDB before signup).
- **Dashboard & Cloud Announcements:** Displays summary stats, Public/Private question banks, trending attempt counts, and a compact **3-per-page 16:9 announcement showcase** hosted on ImgBB (auto-rotates every 3 seconds with Previous/Next controls).
- **AI-Only PDF-to-MCQ Creation:** Upload a PDF (up to 15 MB); the backend extracts pages via `pdfjs-dist`, detects embedded images, paces requests automatically against AI rate limits, streams real-time progress (`0%–100%`) to a progress bar, and opens an interactive **Review & Edit** editor before saving to MongoDB.
- **Public & Private Question Banks:** Choose **Public** (playable by all registered users) or **Private** (visible and playable only by the creator and administrators), enforced on all backend endpoints.
- **My Banks Studio:** Track banks created, total questions, public/private split, toggle visibility, edit metadata or individual questions, and delete owned banks.
- **Smart Test Configuration:** Search banks by name/subject/creator, filter by **All Banks** vs **Only My Banks**, sort by **Most Trending** (`attemptCount`), and launch **Single Bank**, **Mixed**, or **Wrong-Questions Subtest** attempts.
- **Exam Runner & Sound Effects:** Code snippet rendering, question images, immediate answer feedback with preloaded audio (`start.mpeg`, `correct.mpeg`, `wrong.mpeg`, `submit.mp3`), mute/volume controls persisted in `localStorage`, and detailed review screens.
- **Scoped Test History:** Users can review past attempts, retake tests, or clear their personal history view (soft-cleared via `userCleared: true` while preserved for admin auditing).

### Admin Dashboard & Security
- **Google OAuth Admin Gate:** Protected strictly by Google Sign-In verified server-side (`pranavborkar40@gmail.com` as default admin) plus IP rate limiting and short-lived `mcq_admin_session` tokens.
- **Delegated Admin Access Grants:** Authorize additional email addresses for **5 Hours**, **7 Days**, or **Permanent** admin access, with instant session invalidation upon revocation.
- **All-Platform Question Bank Management:** Search and filter all `PUBLIC` and `PRIVATE` question banks by name, owner, or visibility; inspect questions/answers; or delete individual questions or entire banks.
- **User Management & Live Active Monitoring:** View total registered users, live **Online / Idle / Offline** status (90s online / 5m idle heartbeat timeouts, auto-synced every 5s), inspect user details, and delete user accounts safely.
- **ImgBB Announcement Manager:** Upload 16:9 announcement banners directly to ImgBB from the Admin Dashboard and delete banners anytime.
- **Audit-Friendly Test History:** View all users' attempts (including user-cleared attempts) filtered by user, bank, or date, with separate permanent delete controls.

---

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, Lucide React, `@supabase/supabase-js`
- **Backend:** Node.js, Express 4, MongoDB Node Driver (`mongodb`), `multer`, `pdfjs-dist`
- **Cloud Services:** MongoDB Atlas (`mcq` database), Supabase Auth, Groq / xAI API, ImgBB API
- **Testing:** Vitest

---

## Environment Configuration

All backend secrets and configuration live in **`atlas-credentials.env`** in the project root (ignored by Git via `.gitignore`). Never commit real keys or expose backend secrets (`MONGODB_URI`, `MONGODB_PASSWORD`, `SUPABASE_SERVICE_ROLE_KEY`, `GROK_API_KEY`, `IMGBB`) to frontend `VITE_*` variables.

### Required in `atlas-credentials.env` (Local & Backend)

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_USERNAME` | Yes | MongoDB Atlas database username |
| `MONGODB_PASSWORD` | Yes | MongoDB Atlas database password |
| `MONGODB_URI` | Yes | MongoDB Atlas SRV connection string (`mongodb+srv://...`) |
| `SUPABASE_URL` | Yes | Your Supabase project URL (`https://<ref>.supabase.co`) |
| `SUPABASE_ANON_KEY` | Yes | Supabase public anon key (served safely via `/api/auth/config` locally) |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase server-only service role key (for admin user deletion & verification) |
| `GROK_API_KEY` | Yes | AI extraction key: supports both Groq (`gsk_...`, auto-routed to `api.groq.com`) and xAI Grok (`xai-...`, routed to `api.x.ai`). `GROQ_API_KEY` is also accepted. |
| `IMGBB` | Yes | ImgBB API key (`IMGBB_API_KEY` also accepted) for uploading announcement banners |

### Optional Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `5000` | Express backend HTTP port |
| `BOOTSTRAP_ADMIN_EMAIL` | `pranavborkar40@gmail.com` | Additional default Google admin email |
| `GROK_MODEL` / `GROQ_MODEL` | `openai/gpt-oss-120b` (Groq) / `grok-3-mini` (xAI) | Override default AI extraction model |
| `GROK_API_URL` | Auto-detected by key prefix | Override OpenAI-compatible chat completions endpoint |
| `FRONTEND_ORIGIN` | — | Allowed frontend origin metadata in production |

### Optional Frontend Build Variables (For Split Vercel + Render Deployment)

If deploying the Vite frontend separately (e.g. on **Vercel**) from the Express backend (e.g. on **Render**), configure these public variables in Vercel:

```env
VITE_API_BASE_URL=https://your-backend-service.onrender.com
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-public-anon-key
```

> **Note:** In **Supabase Dashboard → Authentication → URL Configuration**, add your local (`http://localhost:5173`) and production URLs to **Redirect URLs** so Google OAuth works for both normal users and `?adminAuth=1` admin sign-ins.

---

## MongoDB Database Structure (`mcq`)

- **`credits`:** Question bank metadata (`bankId`, `collectionName`, `displayName`, `category`, `visibility`, `ownerUserId`, `ownerUsername`, `importMethod`, `questionCount`, timestamps).
- **Per-bank question collections** (`credit_1`, `credit_2`, `qb_<owner>_<slug>_<id>`): Question documents (`questionNumber`, `question`, `codeSnippet`, `options`, `correctAnswer`, `acceptedAnswers`, `answerText`, `explanation`, `questionImageUrl`, `sourcePage`, `needsReview`, `reviewNote`).
- **`platform_users`:** Synced user accounts (`userId`, `username`, `email`, `authProvider`, `role`, `status`, `lastActiveAt`, `activityStatus`, `currentActivity`).
- **`test_history`:** Submitted quiz attempts, scores, snapshots, and `userCleared` flags.
- **`announcements`:** Published ImgBB announcement banner URLs, titles, and optional links.
- **`admin_sessions` / `admin_grants` / `admin_audit_logs`:** Short-lived admin sessions, delegated `5h`/`7d`/`permanent` email grants, and audit trails.

---

## Local Setup & Scripts

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create `atlas-credentials.env`** in the project root with the variables listed above.

3. *(Optional, if upgrading an older database)* **Backfill multi-user metadata:**
   ```bash
   npm run migrate:multiuser
   ```

4. **Run frontend + backend in development:**
   ```bash
   npm run dev:full
   ```
   - Frontend (Vite): `http://localhost:5173` (proxies `/api` to `localhost:5000`)
   - Backend (Express): `http://localhost:5000`

### Available `package.json` Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Vite frontend dev server |
| `npm run server` | Start Express backend server (`server/index.js`) |
| `npm run dev:full` | Run backend and Vite frontend concurrently |
| `npm run build` | Build production frontend bundle into `dist/` |
| `npm run preview` | Preview built production bundle locally |
| `npm run test` | Run Vitest test suite (`vitest run`) |
| `npm run migrate` | Legacy migration into per-credit collections |
| `npm run migrate:multiuser` | Backfill multi-user ownership & visibility metadata |

*(Tip: On memory-constrained Windows machines, run `node ./node_modules/vitest/vitest.mjs run --no-file-parallelism` if Vitest hits worker memory limits.)*
