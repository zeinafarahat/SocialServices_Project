// Controllers are thin: read the request, call a service, send the response.
// OWNERS: Threads routes -> Rawan, Instagram routes -> Member 2, logout -> Member 4.
import { notImplemented } from '../utils/AppError.js';

// ---- Threads (Rawan) ----
export async function threadsLogin(req, res) {
  // TODO: const { url, state } = threadsService.buildAuthUrl();
  //       save state in req.session, then res.redirect(url)
  throw notImplemented('Threads login', 'Rawan');
}

export async function threadsCallback(req, res) {
  // TODO: check req.query.state matches the session, call threadsService.handleCallback,
  //       create/find the User, upsert the LinkedAccount (encrypted tokens),
  //       set req.session.userId, then res.redirect(env.frontendUrl)
  throw notImplemented('Threads callback', 'Rawan');
}

// ---- Instagram (Member 2) ----
export async function instagramLogin(req, res) {
  throw notImplemented('Instagram login', 'Member 2');
}

export async function instagramCallback(req, res) {
  // Same steps as threadsCallback, using instagramService.
  throw notImplemented('Instagram callback', 'Member 2');
}

// ---- Session (Member 4) ----
export async function logout(req, res) {
  // TODO: req.session.destroy(), clear the cookie, res.json({ ok: true })
  throw notImplemented('logout', 'Member 4');
}
