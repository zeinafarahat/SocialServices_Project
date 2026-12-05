// OWNER: Member 5 (needed by Members 1 and 2 on Sunday morning)
// Encrypts OAuth tokens before they are saved in the database and decrypts them before an API call,
// so a leaked database does not leak working tokens.
import { notImplemented } from './AppError.js';

/**
 * Encrypt a plain-text token.
 * @param {string} plainText
 * @returns {string} one string that contains everything needed to decrypt, e.g. "iv:authTag:cipherText" in hex
 */
export function encrypt(plainText) {
  // TODO (Member 5): AES-256-GCM with node:crypto, key = Buffer.from(env.tokenEncryptionKey, 'hex'),
  // a new random 12-byte IV for every call.
  throw notImplemented('token encryption', 'Member 5');
}

/**
 * Decrypt a value produced by encrypt().
 * @param {string} encrypted
 * @returns {string} the original token
 */
export function decrypt(encrypted) {
  // TODO (Member 5): split "iv:authTag:cipherText", setAuthTag, decipher.
  throw notImplemented('token decryption', 'Member 5');
}
