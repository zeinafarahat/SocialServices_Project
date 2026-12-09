# One Feed: Social Media Integrator (NETW903 Project 1)

One page that shows posts from **Bluesky** and **Pixelfed** together, sorted by date, with filters,
a refresh button, photos, albums and videos. For every connected account you see two feeds:

- **Home**: the platform's home timeline (posts from the people you follow)
- **My posts**: what you posted yourself

Posts are stored in MongoDB without duplicates. Both platforms have free APIs, so no API keys are needed.

**Refresh choice:** we fetch the **latest** posts (reverse chronological), not the most popular ones.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React + Vite, plain CSS (dark theme) |
| Backend | Node.js 20+, Express 5 |
| Database | MongoDB Atlas + Mongoose |
| Auth | Bluesky app passwords (AT Protocol sessions), Pixelfed OAuth 2.0, express-session |
| HTTP | axios (one shared client with timeouts, retries and rate-limit handling) |

## How data flows

```
React UI ──(Refresh)──> Express /api/feed/refresh
                           ├─ bluesky.service ─> Bluesky (user's PDS): getTimeline + getAuthorFeed ┐
                           └─ pixelfed.service ─> Pixelfed server: home timeline + own statuses ───┤ raw JSON
                                                                                                   ▼
                              normalizers ──> shared Post objects (feeds: home / own)
                                                                                                   ▼
                              feed.service.upsertPosts ──> MongoDB (unique: account + platform + platformPostId)
React UI <──(sorted, filtered JSON)── /api/posts?feed=home|mine <── MongoDB
```

## How a user logs in

1. Open the site and choose **Continue with Bluesky** or **Continue with Pixelfed**.
2. **Bluesky:** type your handle and an *app password* (Bluesky → Settings → Privacy and security → App passwords).
   Our backend finds your server, logs in once, and keeps only an encrypted token, never the password.
3. **Pixelfed:** type your server (e.g. `pixelfed.social`). You are sent to that server's own login page,
   approve read-only access, and come back logged in.
4. Connect the other platform any time from the sidebar. The feed fetches the new account's posts right away.
5. **No account yet?** Press *Sign up for Bluesky* / *Sign up for Pixelfed* (or *I'm new* in the connect window).
   We open the platform's own sign-up page in a new tab with short steps, then you come back and connect.
   We can't create the account for you: both platforms require their own email check and robot check.

## Project structure

```
backend/
  src/
    server.js                 entry point: checks .env, connects DB, starts server
    app.js                    Express setup, sessions, routes, error handling
    config/env.js             all settings come from .env, never hard-coded
    config/db.js              MongoDB connection (also updates indexes)
    models/                   User, LinkedAccount, Post (the shared contract), OAuthApp (Pixelfed app per server)
    routes/                   URL → controller mapping
    controllers/
      auth.controller.js      Bluesky login, Pixelfed login + callback, logout
      api.controller.js       /api/me, /api/posts, /api/feed/refresh, DELETE /api/accounts/:id
    services/
      bluesky.service.js      Bluesky login, token refresh, home + own posts
      pixelfed.service.js     Pixelfed app registration, OAuth, token refresh, home + own posts
      feed.service.js         refresh, upsert (no duplicates), feed query, disconnect
    normalizers/
      bluesky.normalizer.js   Bluesky JSON → Post
      pixelfed.normalizer.js  Pixelfed JSON → Post
      shared.js               helpers both normalizers use (counts, dates, HTML → text)
    middleware/
      requireAuth.js          blocks requests without a login
      errorHandler.js         one JSON error format, no crashes
    utils/
      httpClient.js           axios with timeout, retry, rate-limit handling
      publicUrl.js            only lets us call public https servers
      crypto.js               encrypts tokens in the database
      AppError.js             errors with an HTTP status
  scripts/
    seed-dev-data.js          fake accounts and posts for testing
    test-get-feed.js          checks every /api/posts filter
    migrate-to-bluesky-pixelfed.js   removes old Threads/Instagram data (dry run by default)
frontend/
  src/
    App.jsx                   chooses login page or feed; demo mode
    lib/api.js                every call to our backend
    lib/format.js             dates, numbers, links
    components/               Login, ConnectDialog, Sidebar, Feed, PostCard, ui (icons, badges, banners)
docs/
  API_CONTRACT.md             the Post shape, every endpoint, error format: READ THIS FIRST
  mock-posts.json             fake feed data for building the UI without the backend
```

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

**Moving an existing database from Threads/Instagram:** the old posts and accounts no longer fit. Check what
would be removed, then remove it:

```bash
node scripts/migrate-to-bluesky-pixelfed.js           # dry run: only prints counts
node scripts/migrate-to-bluesky-pixelfed.js --apply   # deletes old Threads/Instagram data
```

## Run the frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Without the backend you can still see the design with fake data:
http://localhost:5173/?demo=1 (the feed) and http://localhost:5173/?demo=1&screen=login (the login page).

## How we work with Git

1. Never commit to `main` directly. Create a branch for each task:
   ```bash
   git checkout main && git pull
   git checkout -b feature/pixelfed-albums    # e.g. feature/bluesky-video, feature/feed-filters
   ```
2. Commit small, clear steps: `git commit -m "Add Pixelfed OAuth callback"`.
3. Push and open a Pull Request on GitHub. Your reviewer (see the task doc) approves before merging.
4. **Never commit `.env`** or any key or token. `.gitignore` already blocks `.env`; double-check with `git status`.
5. If you change `docs/API_CONTRACT.md` or a model, tell the whole team first.
