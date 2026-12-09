// URLs under /api: the JSON API the React app calls. Mounted in app.js.
import { Router } from 'express';
import * as api from '../controllers/api.controller.js';
import { requireAuth } from '../middleware/requireAuth.js';

const router = Router();

router.get('/health', api.health); // public

// Everything below needs a logged-in user
router.get('/me', requireAuth, api.me);
router.get('/posts', requireAuth, api.getPosts);
router.post('/feed/refresh', requireAuth, api.refresh);
router.delete('/accounts/:id', requireAuth, api.disconnectAccount);

export default router;
