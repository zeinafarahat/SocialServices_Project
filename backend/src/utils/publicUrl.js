// Checks for server addresses that come from USERS (a Pixelfed server they typed, a Bluesky PDS from their DID).
// Our backend sends requests to these addresses, so we only accept public https web addresses:
// never localhost, a raw IP address or an internal name. Otherwise someone could make our server
// call machines on its own private network (an attack called SSRF).
import net from 'node:net';
import { AppError } from './AppError.js';

const HOSTNAME = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home', '.corp'];

/** "pixelfed.social", "https://pixelfed.social/", "@me@pixelfed.social" -> "https://pixelfed.social", or throw 400. */
export function toPublicHttpsOrigin(input, { what = 'server address', code = 'INVALID_SERVER' } = {}) {
  let text = String(input ?? '').trim().toLowerCase();
  if (!text) throw new AppError(400, `Please enter a ${what}.`, code);

  // "@zeina@pixelfed.social" (a full fediverse handle) -> the part after the last @
  if (text.includes('@') && !text.includes('/')) text = text.slice(text.lastIndexOf('@') + 1);
  if (!/^[a-z]+:\/\//.test(text)) text = `https://${text}`;

  let url;
  try {
    url = new URL(text);
  } catch {
    throw new AppError(400, `"${input}" is not a valid ${what}.`, code);
  }
  assertPublicHttpsUrl(url, { what, code });
  return url.origin;
}

/** Throw 400 unless the URL is https, on a normal public domain name, without a username/password in it. */
export function assertPublicHttpsUrl(urlOrString, { what = 'server address', code = 'INVALID_SERVER' } = {}) {
  const url = typeof urlOrString === 'string' ? new URL(urlOrString) : urlOrString;
  const host = url.hostname.toLowerCase();
  const bad =
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    net.isIP(host.replace(/^\[|\]$/g, '')) !== 0 ||
    host === 'localhost' ||
    BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix)) ||
    !HOSTNAME.test(host);
  if (bad) throw new AppError(400, `"${url.host || urlOrString}" is not a public ${what} (it must be an https:// web address).`, code);
  return url;
}
