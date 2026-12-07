/**
 * Instagram Authentication — Fail-closed implementation.
 *
 * This module provides authentication for Instagram endpoints.
 * Currently fails closed (returns null) until a real identity provider
 * and token verification configuration are established.
 *
 * REQUIRED INFORMATION TO ENABLE REAL AUTHENTICATION:
 * 1. Identity Provider: Firebase Auth, Auth0, custom JWT, or other
 * 2. JWKS endpoint URL (for RS256/ES256) or shared secret (for HS256)
 * 3. Expected JWT issuer (iss claim)
 * 4. Expected JWT audience (aud claim)
 * 5. Flutter app private key for token signing (if custom JWT)
 * 6. Whether X-SSS-Client-ID should be bound to JWT claims
 *
 * DO NOT INVENT an authentication provider or JWT issuer.
 * Integration requires coordination with the SSS mobile app team.
 */

export interface AuthConfig {
  // Set these via wrangler secrets/vars when real auth is configured
  jwtJwksUri?: string;
  jwtIssuer?: string;
  jwtAudience?: string;
  jwtAlgorithm?: 'RS256' | 'ES256' | 'HS256';
  hmacSecret?: string; // For HS256 only
}

export interface VerifiedClaims {
  sub: string;
  iat: number;
  exp: number;
  iss: string;
  aud: string;
  clientId?: string;
}

export interface AuthResult {
  success: boolean;
  ownerId?: string;
  claims?: VerifiedClaims;
  error?: string;
}

/**
 * Verify JWT using RS256/ES256 with JWKS.
 * STUB: Throws error — real implementation requires JWKS fetching, key validation, and JWT verification.
 * DO NOT CLAIM THIS WORKS. Replace with actual crypto.subtle.verify() implementation when config is ready.
 */
async function verifyRS256(
  _token: string,
  _jwksKeys: any[],
  _expectedIssuer: string,
  _expectedAudience: string
): Promise<VerifiedClaims> {
  throw new Error('STUB: RS256/ES256 verification not implemented. Requires JWKS fetch, key selection, and crypto.subtle.verify.');
}

/**
 * Verify JWT using HS256 with shared secret.
 * STUB: Throws error — real implementation requires crypto.subtle.sign/verify with HMAC.
 * DO NOT CLAIM THIS WORKS. Replace with actual HMAC verification when config is ready.
 */
async function verifyHS256(
  _token: string,
  _secret: string,
  _expectedIssuer: string,
  _expectedAudience: string
): Promise<VerifiedClaims> {
  throw new Error('STUB: HS256 verification not implemented. Requires crypto.subtle.importKey and verify.');
}

/**
 * Fetch JWKS from configured endpoint with caching.
 * STUB: Throws error — real implementation requires HTTP fetch, caching, and key parsing.
 * DO NOT CLAIM THIS WORKS. Replace with actual JWKS client when config is ready.
 */
async function fetchJWKS(_jwksUri: string): Promise<any[]> {
  throw new Error('STUB: JWKS fetch not implemented. Requires HTTP client, caching, and JWK parsing.');
}

/**
 * Main authentication function for Instagram endpoints.
 * FAILS CLOSED: Returns { success: false } if no valid configuration.
 *
 * IMPORTANT: RS256/ES256/HS256 verification functions are STUBS that throw errors.
 * Real JWT verification is NOT IMPLEMENTED. To enable:
 * 1. Configure JWT_JWKS_URI, JWT_ISSUER, JWT_AUDIENCE (or JWT_HMAC_SECRET) in wrangler secrets
 * 2. Implement verifyRS256/verifyHS256/fetchJWKS with actual crypto.subtle operations
 * 3. The Flutter app must then send valid JWTs in Authorization header
 *
 * Current behavior with config set: throws "STUB: ... not implemented" error → caught → returns 401
 * Current behavior without config: returns 401 "Instagram authentication not configured"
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

  // Check if real authentication is configured
  const hasJwksConfig = env.jwtJwksUri && env.jwtIssuer && env.jwtAudience;
  const hasHmacConfig = env.hmacSecret && env.jwtIssuer && env.jwtAudience;

  if (!hasJwksConfig && !hasHmacConfig) {
    // FAIL CLOSED: No authentication provider configured
    return {
      success: false,
      error: 'Instagram authentication not configured. Contact administrator to set up JWT verification.'
    };
  }

  try {
    let claims: VerifiedClaims;

    if (hasJwksConfig) {
      const jwksKeys = await fetchJWKS(env.jwtJwksUri!);
      claims = await verifyRS256(token, jwksKeys, env.jwtIssuer!, env.jwtAudience!);
    } else {
      claims = await verifyHS256(token, env.hmacSecret!, env.jwtIssuer!, env.jwtAudience!);
    }

    // Optional: Bind X-SSS-Client-ID to JWT
    const clientId = request.headers.get('X-SSS-Client-ID')?.trim();
    if (clientId && claims.clientId && claims.clientId !== clientId) {
      return { success: false, error: 'Client ID mismatch' };
    }

    return { success: true, ownerId: claims.sub, claims };
  } catch (e) {
    return { success: false, error: 'Invalid or expired token' };
  }
}

/**
 * Get authentication configuration from environment.
 * Reads from wrangler vars/secrets.
 */
export function getAuthConfig(env: any): AuthConfig {
  return {
    jwtJwksUri: env.JWT_JWKS_URI,
    jwtIssuer: env.JWT_ISSUER,
    jwtAudience: env.JWT_AUDIENCE,
    jwtAlgorithm: env.JWT_ALGORITHM as AuthConfig['jwtAlgorithm'],
    hmacSecret: env.JWT_HMAC_SECRET,
  };
}