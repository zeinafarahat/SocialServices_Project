# Social Media Integrator: NETW903 Project 1

One page that shows posts from **Threads** and **Instagram** together, sorted by date, with filters,
a refresh button, photos and videos. Posts are stored in MongoDB without duplicates.

**Refresh choice:** we fetch the **latest** posts (reverse chronological), not the most popular ones.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React + Vite, Tailwind CSS |
| Backend | Node.js 20+, Express 5 |
| Database | MongoDB Atlas + Mongoose |
| Auth | OAuth 2.0 (Threads Login, Business Login for Instagram), express-session |
| HTTP | axios (one shared client with timeouts and retries) |

## How data flows

```
React UI ──(Refresh)──> Express /api/feed/refresh
                           ├─ threads.service ─> Threads API ┐
                           └─ instagram.service ─> IG API ───┤ raw JSON
                                                             ▼
                              normalizers ──> shared Post objects
                                                             ▼
                              feed.service.upsertPosts ──> MongoDB (unique: platform + platformPostId)
React UI <──(sorted, filtered JSON)── /api/posts <── MongoDB
```

## Project structure and owners

```
backend/
  src/
    server.js               entry point: checks .env, connects DB, starts server   (Member 3)
    app.js                  Express setup, sessions, routes, error handling        (Member 3, sessions: Member 4)
    config/env.js           all settings come from .env, never hard-coded          (Member 3)
    config/db.js            MongoDB connection                                     (Member 3)
    models/                 User, LinkedAccount, Post (the shared contract)        (Member 3)
    routes/                 URL → controller mapping                               (Member 3)
    controllers/
      auth.controller.js    Threads login (Rawan), Instagram login (Member 2), logout (Member 4)
      api.controller.js     /api/me (Member 4), /api/posts + /api/feed/refresh (Member 3)
    services/
      threads.service.js    calls the Threads API                                  (Rawan)
      instagram.service.js  calls the Instagram API                                (Member 2)
      feed.service.js       refresh, upsert (no duplicates), feed query            (Member 3)
    normalizers/
      threads.normalizer.js Threads JSON → Post                                    (Rawan)
      instagram.normalizer.js  Instagram JSON → Post                               (Member 2)
    middleware/
      requireAuth.js        blocks requests without a login                        (Member 4)
      errorHandler.js       one JSON error format, no crashes                      (Member 5)
    utils/
      httpClient.js         axios with timeout, retry, rate-limit handling         (Member 5)
      crypto.js             encrypts OAuth tokens in the database                  (Member 5)
      AppError.js           errors with an HTTP status                             (Member 3)
frontend/                   React app, created by Member 4 (see frontend/README.md)
docs/
  API_CONTRACT.md           the Post shape, every endpoint, error format: READ THIS FIRST
  mock-posts.json           fake feed data for building the UI before the backend is ready
```

Every unfinished function says who owns it and what to do in a `TODO` comment, and returns
`501 Not implemented yet: ... (Member N)` until it is written.

## Run the backend

1. Install Node.js 20 or newer.
2. Install and configure:
   ```bash
   cd backend
   npm install
   cp .env.example .env      # Windows: copy .env.example .env
   ```
3. Fill in `backend/.env`. Member 3 shares `MONGODB_URI` privately. Generate `SESSION_SECRET` and
   `TOKEN_ENCRYPTION_KEY` with the command written in `.env.example`.
4. Start it:
   ```bash
   npm run dev               # restarts automatically when you save a file
   ```
5. Open http://localhost:3000/api/health. You should see `{"status":"ok","database":"connected"}`.

## How we work with Git

1. Never commit to `main` directly. Create a branch for each task:
   ```bash
   git checkout main && git pull
   git checkout -b feature/threads-oauth    # e.g. feature/instagram-normalizer, feature/media-gallery
   ```
2. Commit small, clear steps: `git commit -m "Add Threads OAuth callback"`.
3. Push and open a Pull Request on GitHub. Your reviewer (see the task doc) approves before merging.
4. **Never commit `.env`** or any key or token. `.gitignore` already blocks `.env`; double-check with `git status`.
5. If you change `docs/API_CONTRACT.md` or a model, tell the whole team first.
