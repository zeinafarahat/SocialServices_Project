// Controllers are thin: read the request, call a service, send the response.
// OWNERS: X routes -> Member 1, Instagram routes -> Member 2, logout -> Member 4.
import { notImplemented } from '../utils/AppError.js';

// ---- X (Member 1) ----
export async function xLogin(req, res) {
  // TODO: const { url, state, codeVerifier } = xService.buildAuthUrl();
  //       save state + codeVerifier in req.session, then res.redirect(url)
  throw notImplemented('X login', 'Member 1');
}

export async function xCallback(req, res) {
  // TODO: check req.query.state matches the session, call xService.handleCallback,
  //       create/find the User, upsert the LinkedAccount (encrypted tokens),
  //       set req.session.userId, then res.redirect(env.frontendUrl)
  throw notImplemented('X callback', 'Member 1');
}

// ---- Instagram (Member 2) ----
export async function instagramLogin(req, res) {
  throw notImplemented('Instagram login', 'Member 2');
}

export async function instagramCallback(req, res) {
  // Same steps as xCallback, using instagramService.
  throw notImplemented('Instagram callback', 'Member 2');
}

// ---- Session (Member 4) ----
export async function logout(req, res) {
  // TODO: req.session.destroy(), clear the cookie, res.json({ ok: true })
  throw notImplemented('logout', 'Member 4');
}
