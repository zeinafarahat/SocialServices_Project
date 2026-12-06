# Frontend (Member 4 sets this up)

This folder is empty on purpose: Member 4 creates the React app here on Saturday.

## Create the app

From the repo root:

```bash
# delete this README first, or Vite will complain the folder is not empty
rm frontend/README.md
npm create vite@latest frontend -- --template react
cd frontend
npm install
npm install -D tailwindcss @tailwindcss/vite
```

## Talk to the backend through a proxy

Add this to `frontend/vite.config.js`, so `fetch('/api/posts')` and the login links reach the
backend on port 3000. Because the browser sees one address, the session cookie just works and no CORS setup is needed.

```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/auth': 'http://localhost:3000',
    },
  },
});
```

Login buttons are plain links: `<a href="/auth/threads/login">Continue with Threads</a>` and
`<a href="/auth/instagram/login">Continue with Instagram</a>`.

## Until the backend is ready

Use `docs/mock-posts.json`. It follows the exact shape `GET /api/posts` will return, and it includes
a text-only post, a photo, a carousel, videos and a broken image URL, so every UI case can be built now.
