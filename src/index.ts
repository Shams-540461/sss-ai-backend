import {
	generateAiReply,
	type AiProviderEnvironment,
} from './ai-provider-service';

import {
	generateVisionOcr,
	type VisionOcrRequest,
} from './vision-ocr-service';

import {
	validateChatRequest,
} from './chat-validation';

import {
	RemoteAiError,
} from './openai-service';

import {
	checkChatRateLimit,
} from './rate-limit';

import type {
	ChatErrorResponse,
	ChatSuccessResponse,
} from './chat-types';

// Instagram imports
import {
	createAccount,
	getAccountById,
	getAccountByIgUserId,
	getAccountsByOwner,
	getAccountWithToken,
	updateAccount,
	updateAccountToken,
	setAccountStatus,
	revokeAccount,
	needsTokenRefresh,
	type AccountEnvironment,
	type CreateAccountParams,
	type UpdateAccountParams,
} from './instagram/account-service';

import {
	createDraft,
	getDraft,
	getDraftsByAccount,
	getPendingApprovals,
	submitForApproval,
	processApprovalDecision,
	updateDraftContent,
	markPublishing,
	markPublished,
	markFailed,
	writeAuditLog,
	getAuditLog,
	type ApprovalEnvironment,
	type CreateDraftParams,
	type ApprovalDecisionParams,
} from './instagram/approval-service';

import {
	buildAuthorizationUrl,
	parseState,
	getOAuthConfig,
	type OAuthConfig,
	type AuthorizationUrlParams,
} from './instagram/oauth';

import { computeContentHash, verifyContentHash } from './instagram/content-hash';

import type {
	InstagramAccount,
	InstagramAccountType,
	InstagramAccountStatus,
	ContentDraft,
	ContentStatus,
	InstagramContentType,
	AuditLogEntry,
} from './instagram/types';

type AppEnvironment =
	Env &
	AiProviderEnvironment & {
		DB: D1Database;
		TOKEN_ENCRYPTION_KEY: string;
		META_APP_ID?: string;
		META_APP_SECRET?: string;
		META_REDIRECT_URI?: string;
	};

const commonHeaders = {
	'Cache-Control': 'no-store',
	'X-Content-Type-Options': 'nosniff',

	'Access-Control-Allow-Origin': '*',

	'Access-Control-Allow-Headers':
		'Content-Type, X-SSS-Client-ID, Authorization',

	'Access-Control-Allow-Methods':
		'GET, POST, PUT, DELETE, OPTIONS',
};

function errorResponse(
	status: number,
	code: string,
	message: string,
): Response {
	const body: ChatErrorResponse = {
		success: false,

		error: {
			code,
			message,
		},
	};

	return Response.json(
		body,
		{
			status,
			headers: commonHeaders,
		},
	);
}

function successResponse<T>(data: T, status: number = 200): Response {
	return Response.json(
		{ success: true, data },
		{
			status,
			headers: commonHeaders,
		},
	);
}

function statusForRemoteError(
	code: string,
): number {
	switch (code) {
		case 'AI_INVALID_REQUEST':
			return 400;

		case 'AI_SAFETY_BLOCKED':
			return 422;

		case 'AI_RATE_LIMITED':
			return 429;

		case 'AI_TIMEOUT':
			return 504;

		case 'AI_NOT_CONFIGURED':
		case 'AI_QUOTA_EXCEEDED':
		case 'AI_PROVIDER_UNAVAILABLE':
			return 503;

		default:
			return 502;
	}
}

function validateVisionRequest(
	value: unknown,
):
	| {
			valid: true;
			data: VisionOcrRequest;
	  }
	| {
			valid: false;
			message: string;
	  } {
	if (
		typeof value !== 'object' ||
		value === null
	) {
		return {
			valid: false,
			message:
				'Request body must be an object.',
		};
	}

	const body =
		value as Record<
			string,
			unknown
		>;

	const imageBase64 =
		typeof body.imageBase64 ===
		'string'
			? body.imageBase64.trim()
			: '';

	const mimeType =
		typeof body.mimeType ===
		'string'
			? body.mimeType
					.trim()
					.toLowerCase()
			: '';

	const languageCode =
		typeof body.languageCode ===
		'string'
			? body.languageCode
					.trim()
					.toLowerCase()
			: '';

	if (!imageBase64) {
		return {
			valid: false,
			message:
				'Image data is required.',
		};
	}

	//
	// Roughly prevents excessively large
	// request bodies before reaching Gemini.
	//
	if (imageBase64.length > 6_000_000) {
		return {
			valid: false,
			message:
				'The OCR image is too large.',
		};
	}

	const supportedMimeTypes =
		new Set([
			'image/jpeg',
			'image/png',
			'image/webp',
		]);

	if (
		!supportedMimeTypes.has(
			mimeType,
		)
	) {
		return {
			valid: false,
			message:
				'Unsupported OCR image format.',
		};
	}

	const supportedLanguages =
		new Set([
			'en',
			'ur',
			'ar',
			'hi',
		]);

	if (
		!supportedLanguages.has(
			languageCode,
		)
	) {
		return {
			valid: false,
			message:
				'Unsupported OCR language.',
		};
	}

	return {
		valid: true,

		data: {
			imageBase64,
			mimeType,
			languageCode,
		},
	};
}

function getClientId(request: Request): string | null {
	const clientId = request.headers.get('X-SSS-Client-ID')?.trim();
	if (!clientId || !/^[A-Za-z0-9_-]{16,128}$/.test(clientId)) {
		return null;
	}
	return clientId;
}

function getOwnerId(request: Request): string | null {
	// In production, this would validate JWT from Authorization header
	// For now, we use a header that the SSS mobile app would set
	// TODO: Replace with proper JWT verification
	const authHeader = request.headers.get('Authorization');
	if (authHeader?.startsWith('Bearer ')) {
		// Extract owner ID from JWT - placeholder for actual implementation
		const token = authHeader.slice(7);
		// For now, return a placeholder - real implementation would verify JWT
		return token.length > 10 ? `owner_${token.slice(0, 8)}` : null;
	}
	return null;
}

function getInstagramEnv(env: AppEnvironment): AccountEnvironment & ApprovalEnvironment {
	return {
		DB: env.DB,
		TOKEN_ENCRYPTION_KEY: env.TOKEN_ENCRYPTION_KEY,
	};
}

async function handleInstagramRoutes(
	request: Request,
	env: AppEnvironment,
	url: URL,
): Promise<Response | null> {
	const path = url.pathname;
	const method = request.method;

	// ===========================================
	// Instagram OAuth Routes (DISABLED - adapter only)
	// ===========================================
	if (path === '/api/instagram/auth/start' && method === 'GET') {
		const ownerId = url.searchParams.get('owner_id');
		if (!ownerId) {
			return errorResponse(400, 'MISSING_OWNER_ID', 'owner_id query parameter required');
		}

		const config: OAuthConfig = getOAuthConfig('unified_login');
		if (!env.META_APP_ID || !env.META_APP_SECRET || !env.META_REDIRECT_URI) {
			return errorResponse(503, 'OAUTH_NOT_CONFIGURED', 'Meta app credentials not configured');
		}

		config.clientId = env.META_APP_ID;
		config.clientSecret = env.META_APP_SECRET;
		config.redirectUri = env.META_REDIRECT_URI;

		const { url: authUrl, state } = buildAuthorizationUrl(config, ownerId);

		// Store state in KV or memory for validation on callback
		// For now, return the URL - production would store state securely
		return successResponse({ authUrl, state });
	}

	if (path === '/api/instagram/auth/callback' && method === 'GET') {
		return errorResponse(501, 'NOT_IMPLEMENTED', 'OAuth callback not implemented - Meta app configuration not verified');
	}

	if (path === '/api/instagram/auth/refresh' && method === 'POST') {
		return errorResponse(501, 'NOT_IMPLEMENTED', 'Token refresh not implemented - Meta app configuration not verified');
	}

	// ===========================================
	// Instagram Account Routes
	// ===========================================
	const instagramEnv = getInstagramEnv(env);

	// GET /api/instagram/accounts - List owner's accounts
	if (path === '/api/instagram/accounts' && method === 'GET') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		const accounts = await getAccountsByOwner(instagramEnv, ownerId);
		// Don't return encrypted tokens in list
		const safeAccounts = accounts.map(({ accessTokenEncrypted, ...acc }) => acc);
		return successResponse({ accounts: safeAccounts });
	}

	// POST /api/instagram/accounts - Create account (after OAuth)
	if (path === '/api/instagram/accounts' && method === 'POST') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		const required = ['igUserId', 'igUsername', 'accountType', 'accessToken', 'tokenExpiresAt'];
		for (const field of required) {
			if (!b[field]) {
				return errorResponse(400, 'MISSING_FIELD', `Missing required field: ${field}`);
			}
		}

		const params: CreateAccountParams = {
			ownerId,
			igUserId: String(b.igUserId),
			igUsername: String(b.igUsername),
			accountType: b.accountType as InstagramAccountType,
			accessToken: String(b.accessToken),
			tokenExpiresAt: Number(b.tokenExpiresAt),
			businessPortfolioId: b.businessPortfolioId ? String(b.businessPortfolioId) : undefined,
		};

		try {
			const account = await createAccount(instagramEnv, params);
			const { accessTokenEncrypted, ...safeAccount } = account;
			return successResponse({ account: safeAccount }, 201);
		} catch (e) {
			return errorResponse(500, 'CREATE_FAILED', 'Failed to create account');
		}
	}

	// GET /api/instagram/accounts/:id - Get account details
	if (path.match(/^\/api\/instagram\/accounts\/(\d+)$/) && method === 'GET') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		const accountId = parseInt(path.split('/').pop()!, 10);
		const account = await getAccountById(instagramEnv, accountId);
		if (!account) {
			return errorResponse(404, 'NOT_FOUND', 'Account not found');
		}
		if (account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized to access this account');
		}

		const { accessTokenEncrypted, ...safeAccount } = account;
		return successResponse({ account: safeAccount });
	}

	// PUT /api/instagram/accounts/:id - Update account
	if (path.match(/^\/api\/instagram\/accounts\/(\d+)$/) && method === 'PUT') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		const accountId = parseInt(path.split('/').pop()!, 10);
		const account = await getAccountById(instagramEnv, accountId);
		if (!account) {
			return errorResponse(404, 'NOT_FOUND', 'Account not found');
		}
		if (account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized to access this account');
		}

		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		const params: UpdateAccountParams = {};
		if (b.igUsername) params.igUsername = String(b.igUsername);
		if (b.accountType) params.accountType = b.accountType as InstagramAccountType;
		if (b.accessToken) params.accessToken = String(b.accessToken);
		if (b.tokenExpiresAt) params.tokenExpiresAt = Number(b.tokenExpiresAt);
		if (b.businessPortfolioId) params.businessPortfolioId = String(b.businessPortfolioId);
		if (b.status) params.status = b.status as InstagramAccountStatus;

		const updated = await updateAccount(instagramEnv, accountId, params);
		if (!updated) {
			return errorResponse(500, 'UPDATE_FAILED', 'Failed to update account');
		}
		const { accessTokenEncrypted, ...safeAccount } = updated;
		return successResponse({ account: safeAccount });
	}

	// DELETE /api/instagram/accounts/:id - Revoke account
	if (path.match(/^\/api\/instagram\/accounts\/(\d+)$/) && method === 'DELETE') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		const accountId = parseInt(path.split('/').pop()!, 10);
		const account = await getAccountById(instagramEnv, accountId);
		if (!account) {
			return errorResponse(404, 'NOT_FOUND', 'Account not found');
		}
		if (account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized to access this account');
		}

		const revoked = await revokeAccount(instagramEnv, accountId);
		if (!revoked) {
			return errorResponse(500, 'REVOKE_FAILED', 'Failed to revoke account');
		}
		return successResponse({ revoked: true });
	}

	// ===========================================
	// Content Draft Routes
	// ===========================================

	// POST /api/instagram/content - Create draft
	if (path === '/api/instagram/content' && method === 'POST') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		const required = ['accountId', 'contentType', 'mediaUrls'];
		for (const field of required) {
			if (!b[field]) {
				return errorResponse(400, 'MISSING_FIELD', `Missing required field: ${field}`);
			}
		}

		// Verify account ownership
		const accountId = Number(b.accountId);
		const account = await getAccountById(instagramEnv, accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const mediaUrls = Array.isArray(b.mediaUrls) ? b.mediaUrls.map(String) : [];
		if (mediaUrls.length === 0) {
			return errorResponse(400, 'NO_MEDIA', 'At least one media URL required');
		}

		const params: CreateDraftParams = {
			accountId,
			contentType: b.contentType as InstagramContentType,
			mediaUrls,
			caption: typeof b.caption === 'string' ? b.caption : '',
			hashtags: Array.isArray(b.hashtags) ? b.hashtags.map(String) : [],
			scheduledFor: b.scheduledFor ? Number(b.scheduledFor) : undefined,
			aiGenerated: Boolean(b.aiGenerated),
			generationPrompt: typeof b.generationPrompt === 'string' ? b.generationPrompt : undefined,
		};

		const draft = await createDraft(instagramEnv, params);
		return successResponse({ draft }, 201);
	}

	// GET /api/instagram/content - List drafts (with optional status filter)
	if (path === '/api/instagram/content' && method === 'GET') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		const accountId = url.searchParams.get('accountId');
		const status = url.searchParams.get('status') as ContentStatus | null;

		if (accountId) {
			// Verify ownership
			const account = await getAccountById(instagramEnv, parseInt(accountId, 10));
			if (!account || account.ownerId !== ownerId) {
				return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
			}
			const drafts = await getDraftsByAccount(instagramEnv, parseInt(accountId, 10), status);
			return successResponse({ drafts });
		} else {
			// Get all pending approvals for owner
			const drafts = await getPendingApprovals(instagramEnv, ownerId);
			return successResponse({ drafts });
		}
	}

	// GET /api/instagram/content/:id - Get draft
	if (path.match(/^\/api\/instagram\/content\/(\d+)$/) && method === 'GET') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		const draftId = parseInt(path.split('/').pop()!, 10);
		const draft = await getDraft(instagramEnv, draftId);
		if (!draft) {
			return errorResponse(404, 'NOT_FOUND', 'Draft not found');
		}

		// Verify ownership via account
		const account = await getAccountById(instagramEnv, draft.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized to access this draft');
		}

		return successResponse({ draft });
	}

	// PUT /api/instagram/content/:id - Update draft (invalidates approval if content changed)
	if (path.match(/^\/api\/instagram\/content\/(\d+)$/) && method === 'PUT') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		const draftId = parseInt(path.split('/').pop()!, 10);
		const draft = await getDraft(instagramEnv, draftId);
		if (!draft) {
			return errorResponse(404, 'NOT_FOUND', 'Draft not found');
		}

		const account = await getAccountById(instagramEnv, draft.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized to access this draft');
		}

		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		const updates: Partial<Pick<ContentDraft, 'caption' | 'hashtags' | 'mediaUrls' | 'scheduledFor'>> = {};
		if (b.caption !== undefined) updates.caption = String(b.caption);
		if (b.hashtags !== undefined) updates.hashtags = Array.isArray(b.hashtags) ? b.hashtags.map(String) : [];
		if (b.mediaUrls !== undefined) updates.mediaUrls = Array.isArray(b.mediaUrls) ? b.mediaUrls.map(String) : [];
		if (b.scheduledFor !== undefined) updates.scheduledFor = b.scheduledFor ? Number(b.scheduledFor) : undefined;

		const result = await updateDraftContent(instagramEnv, draftId, updates);
		if (!result.success) {
			return errorResponse(400, 'UPDATE_FAILED', result.error!);
		}
		return successResponse({ draft: result.draft! });
	}

	// POST /api/instagram/content/:id/submit - Submit for approval
	if (path.match(/^\/api\/instagram\/content\/(\d+)\/submit$/) && method === 'POST') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		const draftId = parseInt(path.split('/').pop()!.replace('/submit', ''), 10);
		const draft = await getDraft(instagramEnv, draftId);
		if (!draft) {
			return errorResponse(404, 'NOT_FOUND', 'Draft not found');
		}

		const account = await getAccountById(instagramEnv, draft.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this draft');
		}

		const result = await submitForApproval(instagramEnv, draftId);
		if (!result.success) {
			return errorResponse(400, 'SUBMIT_FAILED', result.error!);
		}
		return successResponse({ draft: result.draft! });
	}

	// POST /api/instagram/content/:id/decision - Owner approval/rejection
	if (path.match(/^\/api\/instagram\/content\/(\d+)\/decision$/) && method === 'POST') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		const draftId = parseInt(path.split('/').pop()!.replace('/decision', ''), 10);
		const draft = await getDraft(instagramEnv, draftId);
		if (!draft) {
			return errorResponse(404, 'NOT_FOUND', 'Draft not found');
		}

		if (draft.status !== 'pending_approval') {
			return errorResponse(400, 'INVALID_STATUS', `Draft is not pending approval (current: ${draft.status})`);
		}

		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		const required = ['decision', 'contentHash', 'signature'];
		for (const field of required) {
			if (!b[field]) {
				return errorResponse(400, 'MISSING_FIELD', `Missing required field: ${field}`);
			}
		}

		// Verify content hash matches draft
		const hashValid = await verifyContentHash(
			draft.caption,
			draft.hashtags,
			draft.mediaUrls,
			String(b.contentHash)
		);
		if (!hashValid) {
			return errorResponse(400, 'HASH_MISMATCH', 'Content hash does not match current draft content');
		}

		const params: ApprovalDecisionParams = {
			draftId,
			decision: b.decision as 'approve' | 'reject',
			ownerId,
			contentHash: String(b.contentHash),
			signature: String(b.signature),
			note: typeof b.note === 'string' ? b.note : undefined,
		};

		const result = await processApprovalDecision(instagramEnv, params);
		if (!result.success) {
			return errorResponse(400, 'DECISION_FAILED', result.error!);
		}
		return successResponse({ draft: result.draft! });
	}

	// GET /api/instagram/content/:id/audit - Get audit log for draft
	if (path.match(/^\/api\/instagram\/content\/(\d+)\/audit$/) && method === 'GET') {
		const ownerId = getOwnerId(request);
		if (!ownerId) {
			return errorResponse(401, 'UNAUTHORIZED', 'Valid owner authentication required');
		}

		const draftId = parseInt(path.split('/').pop()!.replace('/audit', ''), 10);
		const draft = await getDraft(instagramEnv, draftId);
		if (!draft) {
			return errorResponse(404, 'NOT_FOUND', 'Draft not found');
		}

		const account = await getAccountById(instagramEnv, draft.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this draft');
		}

		const auditLog = await getAuditLog(instagramEnv, 'content_queue', draftId);
		return successResponse({ auditLog });
	}

	// ===========================================
	// Content Hash Verification Utility
	// ===========================================
	if (path === '/api/instagram/content/hash' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		const caption = typeof b.caption === 'string' ? b.caption : '';
		const hashtags = Array.isArray(b.hashtags) ? b.hashtags.map(String) : [];
		const mediaUrls = Array.isArray(b.mediaUrls) ? b.mediaUrls.map(String) : [];

		const hash = await computeContentHash(caption, hashtags, mediaUrls);
		return successResponse({ hash });
	}

	return null; // Not an Instagram route
}

export default {
	async fetch(
		request,
		env,
	): Promise<Response> {
		const url =
			new URL(request.url);

		if (
			request.method ===
			'OPTIONS'
		) {
			return new Response(
				null,
				{
					status: 204,
					headers:
						commonHeaders,
				},
			);
		}

		if (
			request.method === 'GET' &&
			url.pathname ===
				'/api/health'
		) {
			return Response.json(
				{
					success: true,
					service:
						'SSS AI Assistant Backend',
					status:
						'healthy',
				},
				{
					headers:
						commonHeaders,
				},
			);
		}

		// Try Instagram routes first
		const instagramResponse = await handleInstagramRoutes(request, env as AppEnvironment, url);
		if (instagramResponse) {
			return instagramResponse;
		}

		//
		// Vision OCR
		//
		if (
			url.pathname ===
			'/api/vision-ocr'
		) {
			if (
				request.method !==
				'POST'
			) {
				return errorResponse(
					405,
					'METHOD_NOT_ALLOWED',
					'Only POST requests are allowed.',
				);
			}

			let requestBody:
				unknown;

			try {
				requestBody =
					await request.json();
			} catch {
				return errorResponse(
					400,
					'INVALID_JSON',
					'Request body must contain valid JSON.',
				);
			}

			const validation =
				validateVisionRequest(
					requestBody,
				);

			if (!validation.valid) {
				return errorResponse(
					400,
					'INVALID_REQUEST',
					validation.message,
				);
			}

			const rateLimit =
				await checkChatRateLimit(
					request,
					env,
				);

			if (!rateLimit.allowed) {
				return errorResponse(
					rateLimit.status,
					rateLimit.code,
					rateLimit.message,
				);
			}

			try {
				const text =
					await generateVisionOcr(
						validation.data,
						env,
					);

				return Response.json(
					{
						success: true,
						text,
					},
					{
						status: 200,
						headers:
							commonHeaders,
					},
				);
			} catch (error) {
				if (
					error instanceof
					RemoteAiError
				) {
					return errorResponse(
						statusForRemoteError(
							error.code,
						),
						error.code,
						error.message,
					);
				}

				return errorResponse(
					500,
					'INTERNAL_ERROR',
					'An unexpected OCR error occurred.',
				);
			}
		}

		//
		// Existing AI Chat
		//
		if (
			url.pathname ===
			'/api/chat'
		) {
			if (
				request.method !==
				'POST'
			) {
				return errorResponse(
					405,
					'METHOD_NOT_ALLOWED',
					'Only POST requests are allowed.',
				);
			}

			let requestBody:
				unknown;

			try {
				requestBody =
					await request.json();
			} catch {
				return errorResponse(
					400,
					'INVALID_JSON',
					'Request body must contain valid JSON.',
				);
			}

			const validation =
				validateChatRequest(
					requestBody,
				);

			if (!validation.valid) {
				return errorResponse(
					400,
					'INVALID_REQUEST',
					validation.message,
				);
			}

			const rateLimit =
				await checkChatRateLimit(
					request,
					env,
				);

			if (!rateLimit.allowed) {
				return errorResponse(
					rateLimit.status,
					rateLimit.code,
					rateLimit.message,
				);
			}

			try {
				const reply =
					await generateAiReply(
						validation.data,
						env,
					);

				const body:
					ChatSuccessResponse = {
					success: true,
					reply,
				};

				return Response.json(
					body,
					{
						status: 200,
						headers:
							commonHeaders,
					},
				);
			} catch (error) {
				if (
					error instanceof
					RemoteAiError
				) {
					return errorResponse(
						statusForRemoteError(
							error.code,
						),
						error.code,
						error.message,
					);
				}

				return errorResponse(
					500,
					'INTERNAL_ERROR',
					'An unexpected error occurred.',
				);
			}
		}

		return errorResponse(
			404,
			'NOT_FOUND',
			'Endpoint not found.',
		);
	},
} satisfies ExportedHandler<AppEnvironment>;