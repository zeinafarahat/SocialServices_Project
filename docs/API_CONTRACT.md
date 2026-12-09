# API contract

Everyone builds against this file. Don't change it without telling the whole team: the normalizers,
the database and the frontend all depend on it.

Platforms: **Bluesky** (AT Protocol) and **Pixelfed** (Mastodon-compatible API). Both APIs are free.

## 1. The Post object

Every post from every platform has this shape. Normalizers output it, MongoDB stores it,
and `GET /api/posts` returns it.

```json
{
  "_id": "6751f0c2a1b2c3d4e5f60718",
  "platform": "bluesky",
  "platformPostId": "at://did:plc:abc123/app.bsky.feed.post/3lbxyz",
  "accountId": "6751ef00a1b2c3d4e5f60001",
  "feeds": ["home", "own"],
  "author": {
    "id": "did:plc:abc123",
    "username": "zeina.bsky.social",
    "name": "Zeina",
    "avatarUrl": "https://cdn.bsky.app/img/avatar/plain/.../abc@jpeg",
    "profileUrl": "https://bsky.app/profile/zeina.bsky.social"
  },
  "repostedBy": { "username": "lina.bsky.social", "name": "Lina" },
  "text": "Our NETW903 project is live!",
  "media": [
    { "type": "image", "url": "https://cdn.bsky.app/img/feed_fullsize/....jpg", "alt": "Team photo" },
    { "type": "video", "url": "https://video.bsky.app/watch/.../playlist.m3u8", "previewUrl": "https://video.bsky.app/.../thumbnail.jpg" }
  ],
  "link": { "url": "https://atproto.com/guides/overview", "title": "AT Protocol overview", "description": "...", "imageUrl": "https://..." },
  "sensitive": false,
  "permalink": "https://bsky.app/profile/zeina.bsky.social/post/3lbxyz",
  "createdAt": "2026-12-05T14:30:00.000Z",
  "likeCount": 42,
  "commentCount": 7,
  "repostCount": 3,
  "statsUpdatedAt": "2026-12-05T15:00:00.000Z",
  "firstSeenAt": "2026-12-05T15:00:00.000Z",
  "lastFetchedAt": "2026-12-05T15:00:00.000Z"
}
```

| Field | Rules |
| --- | --- |
| `platform` | `"bluesky"` or `"pixelfed"` only |
| `platformPostId` | the ID on the platform, as a string (Bluesky: the post's `at://` URI; Pixelfed: the status ID). With `accountId` and `platform` it is unique: this is what prevents duplicates. Two of our users who both see the same post each get their own copy |
| `feeds` | where the account saw it: `"home"` (its home timeline: people it follows) and/or `"own"` (posted by the account itself). Never empty |
| `author.profileUrl` | link to the author's profile on the platform |
| `repostedBy` | only when the post appeared in the home feed because someone reposted (Bluesky) or boosted (Pixelfed) it. Missing otherwise |
| `text` | `""` when the post has no text (never `null`). Pixelfed's HTML is turned into plain text. A Pixelfed content warning is put at the start of the text |
| `media` | `[]` when the post has no media. `type` is `"image"`, `"video"` or `"gif"`. `alt` is the description written by the author, when there is one. Bluesky videos are HLS streams (`.m3u8`) with a `previewUrl` thumbnail; Pixelfed videos and GIFs are mp4 |
| `link` | a link preview card (Bluesky "external" embed). Missing when there is none |
| `sensitive` | `true` when the post is marked sensitive (Pixelfed `sensitive`, Bluesky adult/graphic labels): the frontend blurs the media until clicked |
| `createdAt` | when it was posted on the platform, ISO 8601 in UTC. The feed is sorted by this, newest first |
| `likeCount` | likes (Pixelfed: favourites) at the last refresh. `null` = unknown: show nothing, not `0` |
| `commentCount` | replies (Bluesky) or comments (Pixelfed) at the last refresh. `null` = unknown |
| `repostCount` | reposts (Bluesky) or shares/boosts (Pixelfed) at the last refresh. `null` = unknown |
| `statsUpdatedAt` | when the counts were last read from the platform. Missing when they never were |

Counts are a snapshot: they change only when the user presses Refresh (`POST /api/feed/refresh`).
Both platforms send the counts inside each post, so no extra API calls are needed.

## 2. How each platform logs in

| | Bluesky | Pixelfed |
| --- | --- | --- |
| How | handle + **app password** sent to our backend (`POST /auth/bluesky/login`) | OAuth 2.0 redirect to the user's own Pixelfed server |
| What we store | encrypted access + refresh tokens (never the password) | encrypted access + refresh tokens |
| Server | found automatically from the handle (handle → DID → the user's PDS) | the user types it (default `pixelfed.social`) |
| App registration | none needed | our backend registers itself on each new server once (`POST /api/v1/apps`) and keeps the app in the `oauthapps` collection |
| Token lifetime | ~2 hours, refreshed automatically | long-lived, refreshed when close to expiry |
| Scope | read-only use (we only call read endpoints) | `read` |

No API keys are needed in `.env` for either platform.

## 3. Endpoints

All responses are JSON (except the redirects). The frontend calls them with `fetch('/api/...')` (Vite proxies to the backend).

| Method | URL | Login needed |
| --- | --- | --- |
| GET | `/api/health` | no |
| POST | `/auth/bluesky/login` | no |
| GET | `/auth/pixelfed/login?instance=pixelfed.social` → redirects to the Pixelfed server | no |
| GET | `/auth/pixelfed/callback` → redirects to the frontend | no |
| POST | `/auth/logout` | yes |
| GET | `/api/me` | yes |
| GET | `/api/posts` | yes |
| POST | `/api/feed/refresh` | yes |
| DELETE | `/api/accounts/:id` | yes |

Connecting an account when you are **already logged in** adds it to your user. When you are not logged
in, it logs you in (and creates your user the first time).

### POST /auth/bluesky/login

Body (JSON): `{ "identifier": "zeina.bsky.social", "appPassword": "abcd-efgh-ijkl-mnop" }`.
`identifier` may be a handle with or without `@`; a name without a dot gets `.bsky.social` added.

```json
{ "ok": true, "account": { "_id": "...", "platform": "bluesky", "username": "zeina.bsky.social", "displayName": "Zeina", "avatarUrl": "...", "profileUrl": "...", "instanceUrl": "https://...host.bsky.network" } }
```

Errors: `400 INVALID_LOGIN` (empty fields, or not an app password: format `xxxx-xxxx-xxxx-xxxx`),
`401 INVALID_LOGIN` (handle and app password do not match), `415 BAD_REQUEST` (body not JSON).

### Pixelfed redirects

`/auth/pixelfed/login?instance=...` sends the browser to the server's login page. Afterwards the backend
sends the browser back to the frontend:

| Result | Frontend URL |
| --- | --- |
| success | `/` (now logged in) |
| user pressed Deny | `/?error=pixelfed_denied` |
| anything else | `/?error=pixelfed_failed&reason=<message to show>` (e.g. not an https server, not a Pixelfed server, login check failed) |

Only public `https://` servers are accepted (no IP addresses, no `localhost`): this stops our server
from being used to reach private networks.

### GET /api/me

```json
{
  "user": { "_id": "6751eeffa1b2c3d4e5f60000", "displayName": "Zeina", "avatarUrl": "..." },
  "accounts": [
    { "_id": "6751ef00a1b2c3d4e5f60001", "platform": "bluesky", "username": "zeina.bsky.social", "displayName": "Zeina", "avatarUrl": "...", "profileUrl": "https://bsky.app/profile/zeina.bsky.social", "instanceUrl": "https://...", "needsReconnect": false, "lastSyncedAt": "2026-12-05T15:00:00.000Z" },
    { "_id": "6751ef00a1b2c3d4e5f60002", "platform": "pixelfed", "username": "zeina", "displayName": "Zeina", "avatarUrl": "...", "profileUrl": "https://pixelfed.social/zeina", "instanceUrl": "https://pixelfed.social", "needsReconnect": false }
  ]
}
```

`lastSyncedAt` is missing until the first refresh: the frontend refreshes automatically when it sees that.
`401 NOT_LOGGED_IN` when there is no session. Tokens are never included.

### GET /api/posts

Query parameters (all optional):

| Param | Example | Meaning |
| --- | --- | --- |
| `feed` | `home` | `home` = home timelines (people you follow), `mine` = posts you wrote. Missing = both |
| `platform` | `bluesky` | only this platform: `bluesky` or `pixelfed` |
| `accountId` | `6751ef00a1b2c3d4e5f60001` | only this linked account (must be one of the logged-in user's own; another user's ID returns no posts) |
| `author` | `zeina` | author username **or** display name contains this text (case-insensitive; `.` `*` etc. are matched literally) |
| `from`, `to` | `2026-12-01`, `2026-12-05` | posted between these dates, both inclusive (`to` covers the whole day; dates are UTC) |
| `page`, `limit` | `1`, `20` | pagination: default page 1, 20 per page, at most 50 per page (a bigger `limit` is lowered to 50) |

```json
{ "posts": [ /* Post objects, newest first */ ], "page": 1, "limit": 20, "total": 57 }
```

`total` is the number of posts matching the filters on ALL pages.
An empty parameter (`?author=`) counts as not given. Invalid filters return `400 INVALID_FILTER`.

### POST /api/feed/refresh

For every linked account, fetches the **latest** posts of its home timeline and its own posts
(Bluesky: 50 each, Pixelfed: 40 each), saves them without duplicates, and reports what happened.
One account failing does not stop the others.

```json
{
  "inserted": 6,
  "updated": 14,
  "errors": [
    { "platform": "bluesky", "code": "TOKEN_EXPIRED", "message": "Your Bluesky login has expired, please reconnect" }
  ]
}
```

The answer is `200` even when a platform fails: each failure is one entry in `errors`, and a `TOKEN_EXPIRED`
account gets `needsReconnect: true` in `/api/me`. `inserted` counts new posts, `updated` counts posts we already had.
An `errors[].code` is a platform error (`TOKEN_EXPIRED`, `RATE_LIMITED`, `PLATFORM_UNREACHABLE`, `PLATFORM_ERROR`),
`INVALID_POSTS` (some posts were incomplete and were skipped) or `REFRESH_FAILED` (anything unexpected).

### DELETE /api/accounts/:id

Disconnects one of your accounts: deletes the account (and its encrypted tokens) and the posts saved for it.
Nothing is deleted on Bluesky or Pixelfed.

```json
{ "ok": true, "removedPosts": 37 }
```

`400 INVALID_ACCOUNT` for a malformed ID, `404 ACCOUNT_NOT_FOUND` when it is not one of your accounts.

## 4. Errors

Every error has the same shape, so the frontend can show `error.message` directly:

```json
{ "error": { "message": "Please log in first.", "code": "NOT_LOGGED_IN" } }
```

| Status | `code` | When |
| --- | --- | --- |
| 400 | `INVALID_FILTER` | a `GET /api/posts` filter is invalid: unknown feed or platform, bad date, `from` after `to`, `page`/`limit` not a whole number of 1 or more, malformed `accountId` |
| 400 / 401 | `INVALID_LOGIN` | Bluesky login refused (see above) |
| 400 | `INVALID_SERVER` | the Pixelfed server is not a public https address, or is not a Pixelfed server |
| 400 | `BAD_CALLBACK`, `BAD_STATE` | the Pixelfed login came back without a code, or could not be verified |
| 400 | `INVALID_ACCOUNT` | malformed account ID |
| 401 | `NOT_LOGGED_IN` | no session |
| 401 | `TOKEN_EXPIRED` | the platform login expired and could not be refreshed: reconnect |
| 404 | `ACCOUNT_NOT_FOUND` | that account is not connected to you |
| 404 | `NOT_FOUND` | unknown route |
| 415 | `BAD_REQUEST` | Bluesky login not sent as JSON |
| 429 | `RATE_LIMITED` | the platform rate-limited us |
| 502 | `PLATFORM_ERROR` | the platform answered with an error we did not expect |
| 503 | `PLATFORM_UNREACHABLE` | network error or timeout calling Bluesky / Pixelfed |
| 503 | `DB_UNAVAILABLE` | the database is not reachable |
| 500 | `INTERNAL_ERROR` | anything unexpected |
