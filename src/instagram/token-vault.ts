/**
 * Secure Token Vault - AES-256-GCM encryption for Instagram access tokens.
 * Uses Web Crypto API (native, no dependencies).
 * Keys derived from Worker secret + per-account salt.
 */

export interface EncryptedToken {
  iv: string;          // base64 encoded initialization vector (12 bytes)
  salt: string;        // base64 encoded salt (16 bytes)
  ciphertext: string;  // base64 encoded ciphertext
  tag: string;         // base64 encoded authentication tag (16 bytes)
  version: number;     // encryption version for future migration
}

const ENCRYPTION_VERSION = 1;
const KEY_ALGORITHM = 'AES-GCM';
const KEY_LENGTH = 256;
const IV_LENGTH = 12;      // 96 bits for GCM
const SALT_LENGTH = 16;    // 128 bits
const TAG_LENGTH = 16;     // 128 bits
const PBKDF2_ITERATIONS = 100000;
const HASH_ALGORITHM = 'SHA-256';

/**
 * Derive encryption key from master secret and account-specific salt.
 */
async function deriveKey(masterSecret: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(masterSecret),
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: HASH_ALGORITHM,
    },
    keyMaterial,
    { name: KEY_ALGORITHM, length: KEY_LENGTH },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt a plaintext token using AES-256-GCM.
 * Returns an EncryptedToken object with all components base64-encoded.
 */
export async function encryptToken(
  plaintext: string,
  masterSecret: string
): Promise<EncryptedToken> {
  if (!plaintext || !masterSecret) {
    throw new Error('Plaintext and master secret are required');
  }

  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));

  const key = await deriveKey(masterSecret, salt);

  const encoder = new TextEncoder();
  const data = encoder.encode(plaintext);

  const encrypted = await crypto.subtle.encrypt(
    { name: KEY_ALGORITHM, iv, tagLength: TAG_LENGTH * 8 },
    key,
    data
  );

  const encryptedArray = new Uint8Array(encrypted);
  const ciphertext = encryptedArray.slice(0, -TAG_LENGTH);
  const tag = encryptedArray.slice(-TAG_LENGTH);

  return {
    iv: btoa(String.fromCharCode(...iv)),
    salt: btoa(String.fromCharCode(...salt)),
    ciphertext: btoa(String.fromCharCode(...ciphertext)),
    tag: btoa(String.fromCharCode(...tag)),
    version: ENCRYPTION_VERSION,
  };
}

/**
 * Decrypt an EncryptedToken back to plaintext.
 */
export async function decryptToken(
  encrypted: EncryptedToken,
  masterSecret: string
): Promise<string> {
  if (!masterSecret) {
    throw new Error('Master secret is required');
  }

  if (encrypted.version !== ENCRYPTION_VERSION) {
    throw new Error(`Unsupported encryption version: ${encrypted.version}`);
  }

  const salt = Uint8Array.from(atob(encrypted.salt), c => c.charCodeAt(0));
  const iv = Uint8Array.from(atob(encrypted.iv), c => c.charCodeAt(0));
  const ciphertext = Uint8Array.from(atob(encrypted.ciphertext), c => c.charCodeAt(0));
  const tag = Uint8Array.from(atob(encrypted.tag), c => c.charCodeAt(0));

  if (salt.length !== SALT_LENGTH) throw new Error('Invalid salt length');
  if (iv.length !== IV_LENGTH) throw new Error('Invalid IV length');
  if (tag.length !== TAG_LENGTH) throw new Error('Invalid tag length');

  const key = await deriveKey(masterSecret, salt);

  const encryptedData = new Uint8Array(ciphertext.length + tag.length);
  encryptedData.set(ciphertext, 0);
  encryptedData.set(tag, ciphertext.length);

  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: KEY_ALGORITHM, iv, tagLength: TAG_LENGTH * 8 },
      key,
      encryptedData
    );

    const decoder = new TextDecoder();
    return decoder.decode(decrypted);
  } catch {
    throw new Error('Decryption failed: invalid token or master secret');
  }
}

/**
 * Serialize EncryptedToken to JSON string for storage.
 */
export function serializeEncryptedToken(encrypted: EncryptedToken): string {
  return JSON.stringify(encrypted);
}

/**
 * Parse EncryptedToken from JSON string.
 */
export function parseEncryptedToken(json: string): EncryptedToken {
  const parsed = JSON.parse(json);
  if (
    typeof parsed.iv !== 'string' ||
    typeof parsed.salt !== 'string' ||
    typeof parsed.ciphertext !== 'string' ||
    typeof parsed.tag !== 'string' ||
    typeof parsed.version !== 'number'
  ) {
    throw new Error('Invalid encrypted token format');
  }
  return parsed as EncryptedToken;
}

/**
 * Check if a token is expired or near expiry.
 * Returns true if token expires within the given buffer (default 30 days).
 */
export function isTokenNearExpiry(expiresAt: number, bufferMs: number = 30 * 24 * 60 * 60 * 1000): boolean {
  return Date.now() + bufferMs >= expiresAt;
}