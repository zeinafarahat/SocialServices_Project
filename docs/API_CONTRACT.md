# API contract

Everyone builds against this file. Agree on it in the kickoff call, then don't change it
without telling the whole team: the normalizers (Members 1 and 2), the database (Member 3)
and the frontend (Members 3, 4 and 5) all depend on it.

## 1. The Post object

Every post from every platform has this shape. Normalizers output it, MongoDB stores it,
and `GET /api/posts` returns it.

```json
{
  "_id": "6751f0c2a1b2c3d4e5f60718",
  "platform": "threads",
  "platformPostId": "18053211234567890",
  "accountId": "6751ef00a1b2c3d4e5f60001",
  "author": {
    "id": "1520000000000000000",
    "username": "zeina_dev",
    "name": "Zeina",
    "avatarUrl": "https://scontent.cdninstagram.com/.../profile.jpg"
  },
  "text": "Our NETW903 project is live!",
  "media": [
    { "type": "image", "url": "https://scontent.cdninstagram.com/....jpg" },
    { "type": "video", "url": "https://scontent.cdninstagram.com/....mp4", "previewUrl": "https://scontent.cdninstagram.com/....jpg" }
  ],
  "permalink": "https://www.threads.com/@zeina_dev/post/DAbCdEfGhIj",
  "createdAt": "2026-12-05T14:30:00.000Z",
  "likeCount": 42,
  "commentCount": 7,
  "statsUpdatedAt": "2026-12-05T15:00:00.000Z",
  "firstSeenAt": "2026-12-05T15:00:00.000Z",
  "lastFetchedAt": "2026-12-05T15:00:00.000Z"
}
```

| Field | Rules |
| --- | --- |
| `platform` | `"threads"` or `"instagram"` only |
| `platformPostId` | the ID on the platform, as a string. With `platform` it is unique: this is what prevents duplicates |
| `text` | `""` when the post has no text (never `null`) |
| `media` | `[]` when the post has no media. `type` is `"image"`, `"video"` or `"gif"`. For videos, `url` must be playable in a `<video>` tag (mp4) |
| `createdAt` | when it was posted on the platform, ISO 8601 in UTC. The feed is sorted by this, newest first |
| `likeCount` | number of likes at the last refresh. `null` = unknown (Instagram owner hid likes, or the Threads insights permission is missing): show nothing, not `0` |
| `commentCount` | number of comments (Instagram) or replies (Threads) at the last refresh. `null` = unknown, same rule |
| `statsUpdatedAt` | when `likeCount`/`commentCount` were last read from the platform. Missing when they never were |

Counts are a snapshot: they change only when the user presses Refresh (`POST /api/feed/refresh`).
Instagram returns them as post fields (`like_count`, `comments_count`). Threads needs one
`GET /{post-id}/insights?metric=likes,replies` call per post and the `threads_manage_insights`
permission, so a Threads account connected before this was added must log in with Threads again.

## 2. Endpoints

All responses are JSON. The frontend calls them with `fetch('/api/...')` (Vite proxies to the backend).

| Method | URL | Login needed | Owner |
| --- | --- | --- | --- |
| GET | `/api/health` | no | Member 3 |
| GET | `/auth/threads/login` → redirects to Threads | no | Rawan |
| GET | `/auth/threads/callback` → redirects to the frontend | no | Rawan |
| GET | `/auth/instagram/login` → redirects to Instagram | no | Member 2 |
| GET | `/auth/instagram/callback` → redirects to the frontend | no | Member 2 |
| POST | `/auth/logout` | yes | Member 4 |
| GET | `/api/me` | yes | Member 4 |
| GET | `/api/posts` | yes | Member 3 |
| POST | `/api/feed/refresh` | yes | Member 3 |

### GET /api/me

```json
{
  "user": { "_id": "6751eeffa1b2c3d4e5f60000", "displayName": "Zeina" },
  "accounts": [
    { "_id": "6751ef00a1b2c3d4e5f60001", "platform": "threads", "username": "zeina_dev", "needsReconnect": false },
    { "_id": "6751ef00a1b2c3d4e5f60002", "platform": "instagram", "username": "zeina.creates", "needsReconnect": false }
  ]
}
```

### GET /api/posts

Query parameters (all optional):

| Param | Example | Meaning |
| --- | --- | --- |
| `platform` | `threads` | only this platform: `threads` or `instagram` |
| `accountId` | `6751ef00a1b2c3d4e5f60001` | only this linked account (must be one of the logged-in user's own; another user's ID returns no posts) |
| `author` | `zeina` | author username contains this text (case-insensitive; `.` `*` etc. are matched literally) |
| `from`, `to` | `2026-12-01`, `2026-12-05` | posted between these dates, both inclusive (`to` covers the whole day; dates are UTC) |
| `page`, `limit` | `1`, `20` | pagination: default page 1, 20 per page, at most 50 per page (a bigger `limit` is lowered to 50) |

```json
{ "posts": [ /* Post objects, newest first */ ], "page": 1, "limit": 20, "total": 57 }
```

`total` is the number of posts matching the filters on ALL pages, so the frontend can show "page 2 of 3" (`Math.ceil(total / limit)`).
An empty parameter (`?author=`) counts as not given. Invalid filters return `400 INVALID_FILTER`.

### POST /api/feed/refresh

Fetches the **latest** posts from every linked account (our refresh choice: latest, not most popular),
saves them without duplicates, and reports what happened. One platform failing does not stop the other.

```json
{
  "inserted": 6,
  "updated": 14,
  "errors": [
    { "platform": "instagram", "code": "TOKEN_EXPIRED", "message": "Instagram session expired, please reconnect." }
  ]
}
```

The answer is `200` even when a platform fails: each failure is one entry in `errors`. `inserted` counts new posts,
`updated` counts posts we already had (found again by `platform` + `platformPostId`, so never duplicated).
An `errors[].code` is the platform error (`TOKEN_EXPIRED`, `RATE_LIMITED`, `PLATFORM_UNREACHABLE`, `NOT_IMPLEMENTED`),
`INVALID_POSTS` (some posts were unavailable or incomplete and were skipped) or `REFRESH_FAILED` (anything unexpected).

## 3. Errors

Every error has the same shape, so the frontend can show `error.message` directly:

```json
{ "error": { "message": "Please log in first.", "code": "NOT_LOGGED_IN" } }
```

| Status | `code` | When |
| --- | --- | --- |
| 400 | `INVALID_FILTER` | a `GET /api/posts` filter is invalid: unknown platform, bad date, `from` after `to`, `page`/`limit` not a whole number of 1 or more, malformed `accountId` |
| 401 | `NOT_LOGGED_IN` | no session |
| 401 | `TOKEN_EXPIRED` | the platform token expired and could not be refreshed |
| 404 | `NOT_FOUND` | unknown route |
| 429 | `RATE_LIMITED` | the platform rate-limited us |
| 501 | `NOT_IMPLEMENTED` | a stub that nobody has written yet |
| 503 | `PLATFORM_UNREACHABLE` | network error or timeout calling Threads / Instagram |
| 503 | `DB_UNAVAILABLE` | the database is not reachable (refresh and feed endpoints) |
| 500 | `INTERNAL_ERROR` | anything unexpected |
