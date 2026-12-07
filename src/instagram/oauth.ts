/**
 * Instagram OAuth Adapter - Unified Login (Business Login) flow.
 *
 * IMPORTANT: This is an ADAPTER/INTERFACE layer. OAuth execution is DISABLED
 * until the exact Meta app configuration is verified. All endpoints are
 * documented but not activated.
 *
 * References:
 * - https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login
 * - https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started
 */

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string[];
  authEndpoint: string;
  tokenEndpoint: string;
}

export interface AuthorizationUrlParams {
  url: string;
  state: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string;
}

export interface LongLivedTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface RefreshTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

/**
 * Default Unified Login configuration.
 * VERIFY THESE ENDPOINTS AGAINST YOUR META APP SETTINGS BEFORE ENABLING.
 */
export const UNIFIED_LOGIN_CONFIG: OAuthConfig = {
  clientId: '', // Set via META_APP_ID secret
  clientSecret: '', // Set via META_APP_SECRET secret
  redirectUri: '', // Set via META_REDIRECT_URI secret
  scopes: [
    'instagram_business_basic',
    'instagram_business_content_publish',
    'instagram_business_manage_comments',
  ],
  authEndpoint: 'https://www.facebook.com/v27.0/dialog/oauth',
  tokenEndpoint: 'https://graph.facebook.com/v27.0/oauth/access_token',
};

/**
 * Instagram Login (legacy) configuration - for reference only.
 * NOT USED unless app is confirmed to use Instagram Login.
 */
export const INSTAGRAM_LOGIN_CONFIG: OAuthConfig = {
  clientId: '',
  clientSecret: '',
  redirectUri: '',
  scopes: [
    'instagram_basic',
    'instagram_content_publish',
    'instagram_manage_comments',
    'instagram_manage_insights', // Note: Only available in Instagram Login, NOT Unified Login
  ],
  authEndpoint: 'https://api.instagram.com/oauth/authorize',
  tokenEndpoint: 'https://api.instagram.com/oauth/access_token',
};

/**
 * Build authorization URL for Unified Login flow.
 * Returns URL and state parameter for CSRF protection.
 */
export function buildAuthorizationUrl(
  config: OAuthConfig,
  ownerId: string
): AuthorizationUrlParams {
  const state = generateState(ownerId);
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: config.scopes.join(','),
    response_type: 'code',
    state,
  });
  return {
    url: `${config.authEndpoint}?${params.toString()}`,
    state,
  };
}

/**
 * Generate cryptographically secure state parameter.
 */
function generateState(ownerId: string): string {
  const timestamp = Date.now().toString(36);
  const random = crypto.getRandomValues(new Uint8Array(16));
  const randomStr = Array.from(random, b => b.toString(16).padStart(2, '0')).join('');
  return `${ownerId}.${timestamp}.${randomStr}`;
}

/**
 * Parse and validate state parameter.
 */
export function parseState(state: string): { ownerId: string; timestamp: number; valid: boolean } {
  const parts = state.split('.');
  if (parts.length !== 3) return { ownerId: '', timestamp: 0, valid: false };
  const [ownerId, timestampStr, randomStr] = parts;
  const timestamp = parseInt(timestampStr, 36);
  const age = Date.now() - timestamp;
  return { ownerId, timestamp, valid: age < 10 * 60 * 1000 && randomStr.length === 32 }; // 10 min expiry
}

/**
 * Exchange authorization code for short-lived access token.
 * DISABLED - implement after Meta app verification.
 */
export async function exchangeCodeForToken(
  _config: OAuthConfig,
  _code: string
): Promise<TokenResponse> {
  throw new Error('OAuth execution disabled: Meta app configuration not verified. Enable after confirmation.');
}

/**
 * Exchange short-lived token for long-lived token (60 days).
 * DISABLED - implement after Meta app verification.
 */
export async function exchangeForLongLivedToken(
  _clientId: string,
  _clientSecret: string,
  _shortLivedToken: string
): Promise<LongLivedTokenResponse> {
  throw new Error('OAuth execution disabled: Meta app configuration not verified. Enable after confirmation.');
}

/**
 * Refresh long-lived token before expiry.
 * DISABLED - implement after Meta app verification.
 */
export async function refreshLongLivedToken(
  _longLivedToken: string
): Promise<RefreshTokenResponse> {
  throw new Error('OAuth execution disabled: Meta app configuration not verified. Enable after confirmation.');
}

/**
 * Get Instagram account info using access token.
 * DISABLED - implement after Meta app verification.
 */
export async function getInstagramAccounts(
  _accessToken: string
): Promise<Array<{ id: string; username: string; account_type: string }>> {
  throw new Error('OAuth execution disabled: Meta app configuration not verified. Enable after confirmation.');
}

/**
 * OAuth flow type for documentation.
 */
export type OAuthFlowType = 'unified_login' | 'instagram_login' | 'facebook_login';

/**
 * Get the appropriate config based on verified app type.
 * Currently returns Unified Login config as default.
 */
export function getOAuthConfig(flowType: OAuthFlowType = 'unified_login'): OAuthConfig {
  switch (flowType) {
    case 'unified_login':
      return { ...UNIFIED_LOGIN_CONFIG };
    case 'instagram_login':
      return { ...INSTAGRAM_LOGIN_CONFIG };
    default:
      return { ...UNIFIED_LOGIN_CONFIG };
  }
}

/**
 * Scopes documentation for reference.
 *
 * UNIFIED LOGIN (Business Login) scopes:
 * - instagram_business_basic
 * - instagram_business_content_publish
 * - instagram_business_manage_comments
 * - instagram_business_manage_messages
 *
 * INSTAGRAM LOGIN scopes:
 * - instagram_basic
 * - instagram_content_publish
 * - instagram_manage_comments
 * - instagram_manage_insights
 * - instagram_manage_messages
 *
 * FACEBOOK LOGIN scopes:
 * - instagram_basic
 * - instagram_content_publish
 * - instagram_manage_comments
 * - instagram_manage_insights
 * - instagram_manage_messages
 * - pages_show_list
 * - pages_read_engagement
 *
 * NOTE: instagram_business_manage_insights does NOT exist in Unified Login.
 * If insights are required, app must use Instagram Login or Facebook Login.
 */
export const SCOPES_DOCUMENTATION = {
  unified_login: [
    'instagram_business_basic',
    'instagram_business_content_publish',
    'instagram_business_manage_comments',
    'instagram_business_manage_messages',
  ],
  instagram_login: [
    'instagram_basic',
    'instagram_content_publish',
    'instagram_manage_comments',
    'instagram_manage_insights',
    'instagram_manage_messages',
  ],
  facebook_login: [
    'instagram_basic',
    'instagram_content_publish',
    'instagram_manage_comments',
    'instagram_manage_insights',
    'instagram_manage_messages',
    'pages_show_list',
    'pages_read_engagement',
  ],
};