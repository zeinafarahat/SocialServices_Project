// URLs under /auth: the OAuth login flows. Mounted in app.js.
import { Router } from 'express';
import * as auth from '../controllers/auth.controller.js';

const router = Router();

router.get('/threads/login', auth.threadsLogin);
router.get('/threads/callback', auth.threadsCallback);

router.get('/instagram/login', auth.instagramLogin);
router.get('/instagram/callback', auth.instagramCallback);

router.post('/logout', auth.logout);

export default router;
