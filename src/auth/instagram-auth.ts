/**
 * Instagram Authentication — Firebase ID Token Verification.
 *
 * Verifies Firebase ID tokens (RS256) using Google's published JWKS endpoint.
 * Enforces: valid signature, correct issuer/audience, non-expired, valid subject,
 * and Firebase sign_in_provider != 'anonymous'. Owner UID must match
 * INSTAGRAM_OWNER_UID secret.
 *
 * Fail-closed on all errors: missing config, network, verification, authorization.
 */

export interface AuthConfig {
  firebaseJwksUri: string;
  firebaseIssuer: string;
  firebaseAudience: string;
  ownerUid: string; // Required secret: INSTAGRAM_OWNER_UID
}

export interface VerifiedClaims {
  sub: string;
  iat: number;
  exp: number;
  iss: string;
  aud: string;
  authTime: number;
  firebase: {
    identities: Record<string, string[]>;
    sign_in_provider: string;
  };
}

export interface AuthResult {
  success: boolean;
  ownerId?: string;
  claims?: VerifiedClaims;
  error?: string;
}

interface JWKSKey {
  kty: string;
  use?: string;
  kid?: string;
  alg?: string;
  n: string; // RSA modulus
  e: string; // RSA exponent
}

interface JWKSResponse {
  keys: JWKSKey[];
}

// JWKS cache with TTL
let jwksCache: { keys: JWKSKey[]; fetchedAt: number; maxAge: number } | null = null;
const DEFAULT_JWKS_MAX_AGE_MS = 60 * 60 * 1000; // 1 hour default

/**
 * Base64URL decode helper.
 */
function base64UrlDecode(str: string): Uint8Array {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

/**
 * Parse JWT header and payload (without verification).
 */
function parseJwtUnverified(token: string): { header: any; payload: any; signingInput: string; signature: Uint8Array } {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid JWT format: expected 3 parts');
  }

  const [headerB64, payloadB64, signatureB64] = parts;

  const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(headerB64)));
  const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64)));
  const signingInput = `${headerB64}.${payloadB64}`;
  const signature = base64UrlDecode(signatureB64);

  return { header, payload, signingInput, signature };
}

/**
 * Convert JWKS RSA key to CryptoKey for verification.
 */
async function importRsaKey(jwk: JWKSKey): Promise<CryptoKey> {
  if (!jwk.n || !jwk.e) {
    throw new Error('RSA JWK missing n or e parameter');
  }

  const keyData = {
    kty: 'RSA',
    n: jwk.n,
    e: jwk.e,
    alg: jwk.alg || 'RS256',
    ext: true,
  };

  return crypto.subtle.importKey(
    'jwk',
    keyData,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
}

/**
 * Fetch JWKS from Google's endpoint with caching.
 * Respects Cache-Control max-age header.
 */
async function fetchJWKS(jwksUri: string): Promise<JWKSKey[]> {
  const now = Date.now();

  // Return cached keys if still valid
  if (jwksCache && now - jwksCache.fetchedAt < jwksCache.maxAge) {
    return jwksCache.keys;
  }

  const response = await fetch(jwksUri, {
    method: 'GET',
    headers: { 'Accept': 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`JWKS fetch failed: ${response.status} ${response.statusText}`);
  }

  // Parse Cache-Control for max-age
  let maxAge = DEFAULT_JWKS_MAX_AGE_MS;
  const cacheControl = response.headers.get('Cache-Control');
  if (cacheControl) {
    const match = cacheControl.match(/max-age=(\d+)/);
    if (match) {
      maxAge = parseInt(match[1], 10) * 1000;
    }
  }

  const jwks: JWKSResponse = await response.json();

  if (!jwks.keys || !Array.isArray(jwks.keys) || jwks.keys.length === 0) {
    throw new Error('JWKS response contains no keys');
  }

  // Filter to RSA RS256 keys only
  const supportedKeys = jwks.keys.filter(key =>
    key.kty === 'RSA' && (key.alg === 'RS256' || !key.alg) && key.use !== 'enc'
  );

  if (supportedKeys.length === 0) {
    throw new Error('JWKS contains no supported RSA RS256 keys');
  }

  // Cache the keys
  jwksCache = { keys: supportedKeys, fetchedAt: now, maxAge };

  return supportedKeys;
}

/**
 * Verify Firebase ID token using RS256 with JWKS.
 * Validates: signature, algorithm, issuer, audience, exp, iat, auth_time, sub,
 * and Firebase sign_in_provider != 'anonymous'.
 */
async function verifyFirebaseIdToken(
  token: string,
  jwksKeys: JWKSKey[],
  expectedIssuer: string,
  expectedAudience: string,
  expectedOwnerUid: string
): Promise<VerifiedClaims> {
  const { header, payload, signingInput, signature } = parseJwtUnverified(token);

  // Validate algorithm
  if (header.alg !== 'RS256') {
    throw new Error(`Unsupported algorithm: ${header.alg}. Expected RS256`);
  }

  // Find matching key by kid
  const keyId = header.kid;
  let jwk: JWKSKey | undefined;

  if (keyId) {
    jwk = jwksKeys.find(k => k.kid === keyId);
    if (!jwk) {
      throw new Error(`Key ID '${keyId}' not found in JWKS`);
    }
  } else {
    jwk = jwksKeys[0];
    if (!jwk) {
      throw new Error('No keys available in JWKS');
    }
  }

  // Import the public key
  const cryptoKey = await importRsaKey(jwk);

  // Verify signature
  const encoder = new TextEncoder();
  const data = encoder.encode(signingInput);
  const isValid = await crypto.subtle.verify(
    { name: 'RSASSA-PKCS1-v1_5' },
    cryptoKey,
    signature,
    data
  );

  if (!isValid) {
    throw new Error('Invalid JWT signature');
  }

  // Validate standard claims
  const now = Math.floor(Date.now() / 1000);
  const clockSkew = 30; // 30 seconds tolerance

  // Required claims
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Missing or invalid "sub" claim');
  }
  if (typeof payload.iat !== 'number') {
    throw new Error('Missing or invalid "iat" claim');
  }
  if (typeof payload.exp !== 'number') {
    throw new Error('Missing or invalid "exp" claim');
  }
  if (!payload.iss || typeof payload.iss !== 'string') {
    throw new Error('Missing or invalid "iss" claim');
  }
  if (!payload.aud) {
    throw new Error('Missing or invalid "aud" claim');
  }
  if (typeof payload.auth_time !== 'number') {
    throw new Error('Missing or invalid "auth_time" claim');
  }

  // Validate issuer
  if (payload.iss !== expectedIssuer) {
    throw new Error(`Invalid issuer: expected "${expectedIssuer}", got "${payload.iss}"`);
  }

  // Validate audience (can be string or array)
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(expectedAudience)) {
    throw new Error(`Invalid audience: expected "${expectedAudience}", got "${JSON.stringify(payload.aud)}"`);
  }

  // Validate expiry
  if (payload.exp < now - clockSkew) {
    throw new Error('Token expired');
  }

  // Validate issued-at (not in future)
  if (payload.iat > now + clockSkew) {
    throw new Error('Token issued in the future');
  }

  // Validate auth_time (not in future)
  if (payload.auth_time > now + clockSkew) {
    throw new Error('auth_time in the future');
  }

  // Validate Firebase-specific claims
  if (!payload.firebase || typeof payload.firebase !== 'object') {
    throw new Error('Missing "firebase" claim');
  }

  const signInProvider = payload.firebase.sign_in_provider;
  if (!signInProvider || typeof signInProvider !== 'string') {
    throw new Error('Missing "firebase.sign_in_provider" claim');
  }

  // Reject anonymous users
  if (signInProvider === 'anonymous') {
    throw new Error('Anonymous users are not authorized');
  }

  // Validate owner UID matches expected
  if (payload.sub !== expectedOwnerUid) {
    throw new Error('UID does not match authorized owner');
  }

  return {
    sub: payload.sub,
    iat: payload.iat,
    exp: payload.exp,
    iss: payload.iss,
    aud: expectedAudience,
    authTime: payload.auth_time,
    firebase: {
      identities: payload.firebase.identities || {},
      sign_in_provider: signInProvider,
    },
  };
}

/**
 * Main authentication function for Instagram endpoints.
 * FAILS CLOSED: Returns { success: false } on any error.
 *
 * Flow:
 * 1. Extract Bearer token from Authorization header
 * 2. Check if Firebase config is complete (JWKS URI, issuer, audience, owner UID)
 * 3. Fetch JWKS keys (cached)
 * 4. Verify Firebase ID token signature and claims
 * 5. Return ownerId from verified 'sub' claim
 */
export async function verifyInstagramAuth(
  request: Request,
  env: AuthConfig
): Promise<AuthResult> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return { success: false, error: 'Missing or invalid Authorization header' };
  }

  const token = authHeader.slice(7);

  // Check if Firebase authentication is fully configured
  const hasConfig = env.firebaseJwksUri && env.firebaseIssuer && env.firebaseAudience && env.ownerUid;

  if (!hasConfig) {
    // FAIL CLOSED: No authentication provider configured
    return {
      success: false,
      error: 'Instagram authentication not configured. Contact administrator.'
    };
  }

  try {
    const jwksKeys = await fetchJWKS(env.firebaseJwksUri);
    const claims = await verifyFirebaseIdToken(
      token,
      jwksKeys,
      env.firebaseIssuer,
      env.firebaseAudience,
      env.ownerUid
    );

    return { success: true, ownerId: claims.sub, claims };
  } catch (e) {
    // Fail closed on any verification error
    const message = e instanceof Error ? e.message : 'Invalid or expired token';
    return { success: false, error: message };
  }
}

/**
 * Get authentication configuration from environment.
 * Reads from wrangler vars/secrets.
 */
export function getAuthConfig(env: any): AuthConfig {
  return {
    firebaseJwksUri: env.FIREBASE_JWKS_URI,
    firebaseIssuer: env.FIREBASE_ISSUER,
    firebaseAudience: env.FIREBASE_AUDIENCE,
    ownerUid: env.INSTAGRAM_OWNER_UID,
  };
}

/**
 * Clear JWKS cache (for testing).
 */
export function clearJwksCache(): void {
  jwksCache = null;
}