// URLs under /auth: connecting Bluesky and Pixelfed accounts, and logging out. Mounted in app.js.
import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';

const router = Router();

// Bluesky: our own form posts { identifier, appPassword } here (no redirect to another site).
router.post('/bluesky/login', auth.blueskyLogin);

// Pixelfed: standard OAuth redirect to the user's Pixelfed server and back.
router.get('/pixelfed/login', auth.pixelfedLogin); // ?instance=pixelfed.social
router.get('/pixelfed/callback', auth.pixelfedCallback);

router.post('/logout', auth.logout);

export default router;
