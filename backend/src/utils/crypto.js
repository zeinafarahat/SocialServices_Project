/**
 * Token encryption with AES-256-GCM.
 *
 * OAuth tokens are encrypted before they are saved and decrypted right before an API call,
 * so a leaked database does not leak working tokens.
 *
 * Stored format: "iv:authTag:cipherText" (hex).
 * - iv: a new random 12-byte value for every encryption.
 * - authTag: lets decrypt() detect any change to the stored value.
 *
 * Key: TOKEN_ENCRYPTION_KEY in .env, 64 hex characters (32 bytes). Generate one with:
 *   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from './AppError.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const KEY_LENGTH = 32;

function getKey() {
  const key = Buffer.from(env.tokenEncryptionKey ?? '', 'hex');
  if (key.length !== KEY_LENGTH) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be 64 hex characters (32 bytes)');
  }
  return key;
}

export function encrypt(plainText) {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv);
  const cipherText = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv, authTag, cipherText].map((part) => part.toString('hex')).join(':');
}

export function decrypt(encrypted) {
  const key = getKey();
  try {
    const [iv, authTag, cipherText] = String(encrypted).split(':').map((part) => Buffer.from(part, 'hex'));
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(cipherText), decipher.final()]).toString('utf8');
  } catch {
    throw new AppError(401, 'Stored login could not be read, please reconnect', 'TOKEN_EXPIRED');
  }
}