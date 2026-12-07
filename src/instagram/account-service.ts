/**
 * Instagram Account Service - CRUD operations for Instagram accounts.
 * Uses D1 database and secure token vault.
 */

import type {
  InstagramAccount,
  InstagramAccountType,
  InstagramAccountStatus,
} from './types';
import { encryptToken, decryptToken, serializeEncryptedToken, parseEncryptedToken } from './token-vault';

export interface AccountEnvironment {
  DB: D1Database;
  TOKEN_ENCRYPTION_KEY: string;
}

export interface CreateAccountParams {
  ownerId: string;
  igUserId: string;
  igUsername: string;
  accountType: InstagramAccountType;
  accessToken: string;           // Plaintext - will be encrypted
  tokenExpiresAt: number;        // Unix ms
  businessPortfolioId?: string;
}

export interface UpdateAccountParams {
  igUsername?: string;
  accountType?: InstagramAccountType;
  accessToken?: string;
  tokenExpiresAt?: number;
  businessPortfolioId?: string;
  status?: InstagramAccountStatus;
}

function rowToAccount(row: any): InstagramAccount {
  return {
    id: row.id,
    ownerId: row.owner_id,
    igUserId: row.ig_user_id,
    igUsername: row.ig_username,
    accountType: row.account_type,
    accessTokenEncrypted: row.access_token_encrypted,
    tokenExpiresAt: row.token_expires_at,
    businessPortfolioId: row.business_portfolio_id,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Create a new Instagram account record with encrypted token.
 */
export async function createAccount(
  env: AccountEnvironment,
  params: CreateAccountParams
): Promise<InstagramAccount> {
  const encrypted = await encryptToken(params.accessToken, env.TOKEN_ENCRYPTION_KEY);
  const encryptedJson = serializeEncryptedToken(encrypted);

  const now = Date.now();
  const result = await env.DB.prepare(`
    INSERT INTO instagram_accounts (
      owner_id, ig_user_id, ig_username, account_type,
      access_token_encrypted, token_expires_at, business_portfolio_id,
      status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    RETURNING *
  `).bind(
    params.ownerId,
    params.igUserId,
    params.igUsername,
    params.accountType,
    encryptedJson,
    params.tokenExpiresAt,
    params.businessPortfolioId ?? null,
    now,
    now
  ).run();

  if (!result.results?.[0]) {
    throw new Error('Failed to create account');
  }
  return rowToAccount(result.results[0]);
}

/**
 * Get account by ID.
 */
export async function getAccountById(
  env: AccountEnvironment,
  id: number
): Promise<InstagramAccount | null> {
  const result = await env.DB.prepare(`
    SELECT * FROM instagram_accounts WHERE id = ?
  `).bind(id).first();

  return result ? rowToAccount(result) : null;
}

/**
 * Get account by Instagram user ID.
 */
export async function getAccountByIgUserId(
  env: AccountEnvironment,
  igUserId: string
): Promise<InstagramAccount | null> {
  const result = await env.DB.prepare(`
    SELECT * FROM instagram_accounts WHERE ig_user_id = ?
  `).bind(igUserId).first();

  return result ? rowToAccount(result) : null;
}

/**
 * Get all accounts for an owner.
 */
export async function getAccountsByOwner(
  env: AccountEnvironment,
  ownerId: string
): Promise<InstagramAccount[]> {
  const result = await env.DB.prepare(`
    SELECT * FROM instagram_accounts WHERE owner_id = ? ORDER BY created_at DESC
  `).bind(ownerId).all();

  return (result.results ?? []).map(rowToAccount);
}

/**
 * Get account with decrypted access token.
 * Use sparingly - only when making API calls to Meta.
 */
export async function getAccountWithToken(
  env: AccountEnvironment,
  id: number
): Promise<{ account: InstagramAccount; accessToken: string } | null> {
  const account = await getAccountById(env, id);
  if (!account) return null;

  const encrypted = parseEncryptedToken(account.accessTokenEncrypted);
  const accessToken = await decryptToken(encrypted, env.TOKEN_ENCRYPTION_KEY);

  return { account, accessToken };
}

/**
 * Update account fields.
 */
export async function updateAccount(
  env: AccountEnvironment,
  id: number,
  params: UpdateAccountParams
): Promise<InstagramAccount | null> {
  const account = await getAccountById(env, id);
  if (!account) return null;

  let encryptedJson = account.accessTokenEncrypted;
  if (params.accessToken) {
    const encrypted = await encryptToken(params.accessToken, env.TOKEN_ENCRYPTION_KEY);
    encryptedJson = serializeEncryptedToken(encrypted);
  }

  const updates: string[] = [];
  const values: any[] = [];

  if (params.igUsername !== undefined) {
    updates.push('ig_username = ?');
    values.push(params.igUsername);
  }
  if (params.accountType !== undefined) {
    updates.push('account_type = ?');
    values.push(params.accountType);
  }
  if (params.accessToken !== undefined) {
    updates.push('access_token_encrypted = ?');
    values.push(encryptedJson);
  }
  if (params.tokenExpiresAt !== undefined) {
    updates.push('token_expires_at = ?');
    values.push(params.tokenExpiresAt);
  }
  if (params.businessPortfolioId !== undefined) {
    updates.push('business_portfolio_id = ?');
    values.push(params.businessPortfolioId);
  }
  if (params.status !== undefined) {
    updates.push('status = ?');
    values.push(params.status);
  }

  if (updates.length === 0) return account;

  updates.push('updated_at = ?');
  values.push(Date.now());
  values.push(id);

  const result = await env.DB.prepare(`
    UPDATE instagram_accounts SET ${updates.join(', ')} WHERE id = ?
    RETURNING *
  `).bind(...values).run();

  return result.results?.[0] ? rowToAccount(result.results[0]) : null;
}

/**
 * Update token and expiry after refresh.
 */
export async function updateAccountToken(
  env: AccountEnvironment,
  id: number,
  accessToken: string,
  tokenExpiresAt: number
): Promise<InstagramAccount | null> {
  return updateAccount(env, id, { accessToken, tokenExpiresAt });
}

/**
 * Mark account as expired or revoked.
 */
export async function setAccountStatus(
  env: AccountEnvironment,
  id: number,
  status: InstagramAccountStatus
): Promise<InstagramAccount | null> {
  return updateAccount(env, id, { status });
}

/**
 * Delete account (soft delete by setting status to revoked).
 */
export async function revokeAccount(
  env: AccountEnvironment,
  id: number
): Promise<boolean> {
  const result = await env.DB.prepare(`
    UPDATE instagram_accounts SET status = 'revoked', updated_at = ? WHERE id = ?
  `).bind(Date.now(), id).run();

  return (result.meta?.changes ?? 0) > 0;
}

/**
 * Check if token needs refresh (within 30 days of expiry).
 */
export function needsTokenRefresh(tokenExpiresAt: number): boolean {
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  return Date.now() + thirtyDaysMs >= tokenExpiresAt;
}