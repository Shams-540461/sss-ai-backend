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

import { verifyInstagramAuth, getAuthConfig } from './auth/instagram-auth';

import type {
	InstagramAccount,
	InstagramAccountType,
	InstagramAccountStatus,
	ContentDraft,
	ContentStatus,
	InstagramContentType,
	AuditLogEntry,
	ContentIdea,
	WeeklyContentPlan,
	PostContent,
	ReelScript,
	StoryContent,
	CarouselContent,
	ImageBrief,
	GenerateContentIdeasRequest,
	GenerateWeeklyPlanRequest,
	GeneratePostRequest,
	GenerateReelRequest,
	GenerateStoryRequest,
	GenerateCarouselRequest,
	GenerateImageBriefRequest,
	SaveAIDraftRequest,
	CalendarEntryRequest,
	ContentCalendarEntry,
	SupportedLanguage,
	ContentCategory,
} from './instagram/types';

// Phase 2: AI Content Generation imports
import {
	generateContentIdeas,
	generateWeeklyPlan,
	getContentCategories,
	getSupportedLanguages,
	type ContentStrategyEnvironment,
} from './instagram/content-strategy';

import {
	generatePost,
	type PostGeneratorEnvironment,
} from './instagram/post-generator';

import {
	generateReel,
	type ReelGeneratorEnvironment,
} from './instagram/reel-generator';

import {
	generateStory,
	type StoryGeneratorEnvironment,
} from './instagram/story-generator';

import {
	generateCarousel,
	type CarouselGeneratorEnvironment,
} from './instagram/carousel-generator';

import {
	generateImageBrief,
	type ImageBriefGeneratorEnvironment,
} from './instagram/image-brief';

import {
	createCalendarEntry,
	getCalendarEntry,
	getCalendarEntries,
	getWeekCalendar,
	getMonthCalendar,
	updateCalendarEntry,
	deleteCalendarEntry,
	linkContentToCalendar,
	unlinkContentFromCalendar,
	rescheduleCalendarEntry,
	getCalendarStats,
	createCalendarFromWeeklyPlan,
	type CalendarEnvironment,
} from './instagram/calendar-service';

type AppEnvironment =
	Env &
	AiProviderEnvironment & {
		DB: D1Database;
		TOKEN_ENCRYPTION_KEY: string;
		META_APP_ID?: string;
		META_APP_SECRET?: string;
		META_REDIRECT_URI?: string;
		// Firebase ID Token verification config
		FIREBASE_JWKS_URI?: string;
		FIREBASE_ISSUER?: string;
		FIREBASE_AUDIENCE?: string;
		INSTAGRAM_OWNER_UID?: string;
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

function getInstagramEnv(env: AppEnvironment): AccountEnvironment & ApprovalEnvironment {
	return {
		DB: env.DB,
		TOKEN_ENCRYPTION_KEY: env.TOKEN_ENCRYPTION_KEY,
	};
}

// Input validation constants
const MAX_CAPTION_LENGTH = 2200;
const MAX_HASHTAGS = 30;
const MAX_MEDIA_URLS = 20;
const MAX_MEDIA_URL_LENGTH = 2048;
const SUPPORTED_CONTENT_TYPES: InstagramContentType[] = ['post', 'reel', 'carousel', 'story'];

function validateContentInput(body: Record<string, unknown>): { valid: true; data: CreateDraftParams } | { valid: false; message: string } {
	// Required fields
	if (!body.accountId || typeof body.accountId !== 'number') {
		return { valid: false, message: 'accountId is required and must be a number' };
	}
	if (!body.contentType || !SUPPORTED_CONTENT_TYPES.includes(body.contentType as InstagramContentType)) {
		return { valid: false, message: `contentType must be one of: ${SUPPORTED_CONTENT_TYPES.join(', ')}` };
	}
	if (!body.mediaUrls || !Array.isArray(body.mediaUrls) || body.mediaUrls.length === 0) {
		return { valid: false, message: 'At least one media URL is required' };
	}
	if (body.mediaUrls.length > MAX_MEDIA_URLS) {
		return { valid: false, message: `Maximum ${MAX_MEDIA_URLS} media URLs allowed` };
	}

	// Validate media URLs
	for (const url of body.mediaUrls) {
		if (typeof url !== 'string' || url.length > MAX_MEDIA_URL_LENGTH) {
			return { valid: false, message: 'Invalid media URL format or too long' };
		}
		try {
			new URL(url);
		} catch {
			return { valid: false, message: 'Media URLs must be valid URLs' };
		}
	}

	// Optional fields with validation
	const caption = typeof body.caption === 'string' ? body.caption : '';
	if (caption.length > MAX_CAPTION_LENGTH) {
		return { valid: false, message: `Caption exceeds maximum length of ${MAX_CAPTION_LENGTH}` };
	}

	const hashtags = Array.isArray(body.hashtags) ? body.hashtags.map(String) : [];
	if (hashtags.length > MAX_HASHTAGS) {
		return { valid: false, message: `Maximum ${MAX_HASHTAGS} hashtags allowed` };
	}
	for (const tag of hashtags) {
		if (tag.length > 100 || !/^[a-zA-Z0-9_]+$/.test(tag.replace('#', ''))) {
			return { valid: false, message: 'Invalid hashtag format' };
		}
	}

	const scheduledFor = body.scheduledFor ? Number(body.scheduledFor) : undefined;
	if (scheduledFor !== undefined && (isNaN(scheduledFor) || scheduledFor < Date.now())) {
		return { valid: false, message: 'scheduledFor must be a future timestamp' };
	}

	const aiGenerated = Boolean(body.aiGenerated);
	const generationPrompt = typeof body.generationPrompt === 'string' ? body.generationPrompt : undefined;

	return {
		valid: true,
		data: {
			accountId: body.accountId,
			contentType: body.contentType as InstagramContentType,
			mediaUrls: body.mediaUrls as string[],
			caption,
			hashtags,
			scheduledFor,
			aiGenerated,
			generationPrompt,
		},
	};
}

async function handleInstagramRoutes(
	request: Request,
	env: AppEnvironment,
	url: URL,
): Promise<Response | null> {
	const path = url.pathname;
	const method = request.method;

	// Apply rate limiting to all Instagram endpoints
	const clientId = getClientId(request);
	if (!clientId) {
		return errorResponse(400, 'INVALID_CLIENT_ID', 'A valid client identifier is required.');
	}

	const rateLimit = await checkChatRateLimit(request, env);
	if (!rateLimit.allowed) {
		return errorResponse(rateLimit.status, rateLimit.code, rateLimit.message);
	}

	// ===========================================
	// Public AI Metadata Routes (no authentication required)
	// Expose only static metadata — no private data.
	// ===========================================
	if (path === '/api/instagram/ai/categories' && method === 'GET') {
		const categories = await getContentCategories();
		return successResponse({ categories });
	}

	if (path === '/api/instagram/ai/languages' && method === 'GET') {
		const languages = getSupportedLanguages();
		return successResponse({ languages });
	}

	// Only Instagram routes require owner authentication.
	// Non-Instagram routes (e.g. /api/chat, /api/vision-ocr) fall through
	// to their own router handlers.
	if (!path.startsWith('/api/instagram/')) {
		return null;
	}

	// Authenticate owner for protected endpoints
	const authConfig = getAuthConfig(env);
	const authResult = await verifyInstagramAuth(request, authConfig);
	if (!authResult.success) {
		return errorResponse(401, 'UNAUTHORIZED', authResult.error!);
	}
	const ownerId = authResult.ownerId!;

	// ===========================================
	// Instagram OAuth Routes (DISABLED - feature flagged)
	// ===========================================
	if (path === '/api/instagram/auth/start' && method === 'GET') {
		// OAuth is disabled until Meta app configuration is verified
		return errorResponse(503, 'OAUTH_DISABLED', 'Instagram OAuth not yet configured. Contact administrator.');
	}

	// OAuth callback and refresh routes removed - not implemented

	// ===========================================
	// Instagram Account Routes
	// ===========================================
	const instagramEnv = getInstagramEnv(env);

	// GET /api/instagram/accounts - List owner's accounts
	if (path === '/api/instagram/accounts' && method === 'GET') {
		const accounts = await getAccountsByOwner(instagramEnv, ownerId);
		const safeAccounts = accounts.map(({ accessTokenEncrypted, ...acc }) => acc);
		return successResponse({ accounts: safeAccounts });
	}

	// POST /api/instagram/accounts - Create account (after OAuth)
	if (path === '/api/instagram/accounts' && method === 'POST') {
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
		} catch {
			return errorResponse(500, 'CREATE_FAILED', 'Failed to create account');
		}
	}

	// GET /api/instagram/accounts/:id - Get account details
	const accountGetMatch = path.match(/^\/api\/instagram\/accounts\/(\d+)$/);
	if (accountGetMatch && method === 'GET') {
		const accountId = parseInt(accountGetMatch[1], 10);
		if (isNaN(accountId)) {
			return errorResponse(400, 'INVALID_ACCOUNT_ID', 'Invalid account ID');
		}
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
	const accountPutMatch = path.match(/^\/api\/instagram\/accounts\/(\d+)$/);
	if (accountPutMatch && method === 'PUT') {
		const accountId = parseInt(accountPutMatch[1], 10);
		if (isNaN(accountId)) {
			return errorResponse(400, 'INVALID_ACCOUNT_ID', 'Invalid account ID');
		}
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
	const accountDeleteMatch = path.match(/^\/api\/instagram\/accounts\/(\d+)$/);
	if (accountDeleteMatch && method === 'DELETE') {
		const accountId = parseInt(accountDeleteMatch[1], 10);
		if (isNaN(accountId)) {
			return errorResponse(400, 'INVALID_ACCOUNT_ID', 'Invalid account ID');
		}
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
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const validation = validateContentInput(body as Record<string, unknown>);
		if (!validation.valid) {
			return errorResponse(400, 'INVALID_INPUT', validation.message);
		}

		// Verify account ownership
		const account = await getAccountById(instagramEnv, validation.data.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const draft = await createDraft(instagramEnv, validation.data);
		return successResponse({ draft }, 201);
	}

	// GET /api/instagram/content - List drafts (with optional status filter)
	if (path === '/api/instagram/content' && method === 'GET') {
		const accountId = url.searchParams.get('accountId');
		const status = url.searchParams.get('status') as ContentStatus | null || undefined;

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
	const draftGetMatch = path.match(/^\/api\/instagram\/content\/(\d+)$/);
	if (draftGetMatch && method === 'GET') {
		const draftId = parseInt(draftGetMatch[1], 10);
		if (isNaN(draftId)) {
			return errorResponse(400, 'INVALID_DRAFT_ID', 'Invalid draft ID');
		}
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
	const draftPutMatch = path.match(/^\/api\/instagram\/content\/(\d+)$/);
	if (draftPutMatch && method === 'PUT') {
		const draftId = parseInt(draftPutMatch[1], 10);
		if (isNaN(draftId)) {
			return errorResponse(400, 'INVALID_DRAFT_ID', 'Invalid draft ID');
		}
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
	const submitMatch = path.match(/^\/api\/instagram\/content\/(\d+)\/submit$/);
	if (submitMatch && method === 'POST') {
		const draftId = parseInt(submitMatch[1], 10);
		if (isNaN(draftId)) {
			return errorResponse(400, 'INVALID_DRAFT_ID', 'Invalid draft ID');
		}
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
	const decisionMatch = path.match(/^\/api\/instagram\/content\/(\d+)\/decision$/);
	if (decisionMatch && method === 'POST') {
		const draftId = parseInt(decisionMatch[1], 10);
		if (isNaN(draftId)) {
			return errorResponse(400, 'INVALID_DRAFT_ID', 'Invalid draft ID');
		}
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

			// Verify content hash matches draft (with all fields)
			const hashValid = await verifyContentHash(
				draft.contentType,
				draft.caption,
				draft.hashtags,
				draft.mediaUrls,
				draft.scheduledFor ?? null,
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
	const auditMatch = path.match(/^\/api\/instagram\/content\/(\d+)\/audit$/);
	if (auditMatch && method === 'GET') {
		const draftId = parseInt(auditMatch[1], 10);
		if (isNaN(draftId)) {
			return errorResponse(400, 'INVALID_DRAFT_ID', 'Invalid draft ID');
		}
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
	// Content Hash Verification Utility (Protected)
	// ===========================================
	if (path === '/api/instagram/content/hash' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		const contentType = b.contentType as InstagramContentType;
		const caption = typeof b.caption === 'string' ? b.caption : '';
		const hashtags = Array.isArray(b.hashtags) ? b.hashtags.map(String) : [];
		const mediaUrls = Array.isArray(b.mediaUrls) ? b.mediaUrls.map(String) : [];
		const scheduledFor = b.scheduledFor ? Number(b.scheduledFor) : null;

		if (!contentType || !SUPPORTED_CONTENT_TYPES.includes(contentType)) {
			return errorResponse(400, 'INVALID_INPUT', 'contentType is required and must be valid');
		}

		const hash = await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor);
		return successResponse({ hash });
	}

	// ===========================================
	// Phase 2: AI Content Generation Routes
	// ===========================================

	// POST /api/instagram/ai/content-ideas - Generate content ideas
	if (path === '/api/instagram/ai/content-ideas' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		if (!b.accountId || typeof b.accountId !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'accountId is required and must be a number');
		}

		// Verify account ownership
		const account = await getAccountById(instagramEnv, b.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const ideasRequest: GenerateContentIdeasRequest = {
			accountId: b.accountId,
			language: (b.language as SupportedLanguage) ?? 'en',
			category: b.category as ContentCategory | undefined,
			count: typeof b.count === 'number' ? Math.min(Math.max(b.count, 1), 20) : 5,
			includeSeasonal: Boolean(b.includeSeasonal),
			includeTrending: Boolean(b.includeTrending),
		};

		try {
			const strategyEnv: ContentStrategyEnvironment = { ...env };
			const ideas = await generateContentIdeas(strategyEnv, ideasRequest);
			return successResponse({ ideas });
		} catch (error) {
			if (error instanceof RemoteAiError) {
				return errorResponse(statusForRemoteError(error.code), error.code, error.message);
			}
			return errorResponse(500, 'AI_GENERATION_FAILED', 'Failed to generate content ideas');
		}
	}

	// POST /api/instagram/ai/weekly-plan - Generate weekly content plan
	if (path === '/api/instagram/ai/weekly-plan' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		if (!b.accountId || typeof b.accountId !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'accountId is required and must be a number');
		}

		// Verify account ownership
		const account = await getAccountById(instagramEnv, b.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const planRequest: GenerateWeeklyPlanRequest = {
			accountId: b.accountId,
			weekStart: typeof b.weekStart === 'number' ? b.weekStart : undefined,
			language: (b.language as SupportedLanguage) ?? 'en',
			postsPerWeek: typeof b.postsPerWeek === 'number' ? Math.min(Math.max(b.postsPerWeek, 1), 7) : 3,
			mixCategories: Boolean(b.mixCategories),
		};

		try {
			const strategyEnv: ContentStrategyEnvironment = { ...env };
			const plan = await generateWeeklyPlan(strategyEnv, planRequest);
			return successResponse({ plan });
		} catch (error) {
			if (error instanceof RemoteAiError) {
				return errorResponse(statusForRemoteError(error.code), error.code, error.message);
			}
			return errorResponse(500, 'AI_GENERATION_FAILED', 'Failed to generate weekly plan');
		}
	}

	// POST /api/instagram/ai/generate-post - Generate post content
	if (path === '/api/instagram/ai/generate-post' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		if (!b.accountId || typeof b.accountId !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'accountId is required and must be a number');
		}

		// Verify account ownership
		const account = await getAccountById(instagramEnv, b.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const postRequest: GeneratePostRequest = {
			accountId: b.accountId,
			idea: b.idea as any,
			topic: typeof b.topic === 'string' ? b.topic : undefined,
			language: (b.language as SupportedLanguage) ?? 'en',
			contentType: (b.contentType as InstagramContentType) ?? 'post',
			tone: b.tone as any,
			includeImageBrief: Boolean(b.includeImageBrief),
		};

		try {
			const generatorEnv: PostGeneratorEnvironment = { ...env };
			const post = await generatePost(generatorEnv, postRequest);
			return successResponse({ post });
		} catch (error) {
			if (error instanceof RemoteAiError) {
				return errorResponse(statusForRemoteError(error.code), error.code, error.message);
			}
			return errorResponse(500, 'AI_GENERATION_FAILED', 'Failed to generate post');
		}
	}

	// POST /api/instagram/ai/generate-reel - Generate Reel script
	if (path === '/api/instagram/ai/generate-reel' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		if (!b.accountId || typeof b.accountId !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'accountId is required and must be a number');
		}

		// Verify account ownership
		const account = await getAccountById(instagramEnv, b.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const reelRequest: GenerateReelRequest = {
			accountId: b.accountId,
			idea: b.idea as any,
			topic: typeof b.topic === 'string' ? b.topic : undefined,
			language: (b.language as SupportedLanguage) ?? 'en',
			durationSeconds: typeof b.durationSeconds === 'number' ? Math.min(Math.max(b.durationSeconds, 15), 90) : 30,
			tone: b.tone as any,
			includeImageBriefs: Boolean(b.includeImageBriefs),
		};

		try {
			const generatorEnv: ReelGeneratorEnvironment = { ...env };
			const reel = await generateReel(generatorEnv, reelRequest);
			return successResponse({ reel });
		} catch (error) {
			if (error instanceof RemoteAiError) {
				return errorResponse(statusForRemoteError(error.code), error.code, error.message);
			}
			return errorResponse(500, 'AI_GENERATION_FAILED', 'Failed to generate Reel script');
		}
	}

	// POST /api/instagram/ai/generate-story - Generate Story content
	if (path === '/api/instagram/ai/generate-story' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		if (!b.accountId || typeof b.accountId !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'accountId is required and must be a number');
		}

		// Verify account ownership
		const account = await getAccountById(instagramEnv, b.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const storyRequest: GenerateStoryRequest = {
			accountId: b.accountId,
			idea: b.idea as any,
			topic: typeof b.topic === 'string' ? b.topic : undefined,
			language: (b.language as SupportedLanguage) ?? 'en',
			frameCount: typeof b.frameCount === 'number' ? Math.min(Math.max(b.frameCount, 3), 10) : 5,
			includeInteractive: Boolean(b.includeInteractive),
			tone: b.tone as any,
		};

		try {
			const generatorEnv: StoryGeneratorEnvironment = { ...env };
			const story = await generateStory(generatorEnv, storyRequest);
			return successResponse({ story });
		} catch (error) {
			if (error instanceof RemoteAiError) {
				return errorResponse(statusForRemoteError(error.code), error.code, error.message);
			}
			return errorResponse(500, 'AI_GENERATION_FAILED', 'Failed to generate Story content');
		}
	}

	// POST /api/instagram/ai/generate-carousel - Generate Carousel content
	if (path === '/api/instagram/ai/generate-carousel' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		if (!b.accountId || typeof b.accountId !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'accountId is required and must be a number');
		}

		// Verify account ownership
		const account = await getAccountById(instagramEnv, b.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const carouselRequest: GenerateCarouselRequest = {
			accountId: b.accountId,
			idea: b.idea as any,
			topic: typeof b.topic === 'string' ? b.topic : undefined,
			language: (b.language as SupportedLanguage) ?? 'en',
			slideCount: typeof b.slideCount === 'number' ? Math.min(Math.max(b.slideCount, 3), 10) : 5,
			tone: b.tone as any,
		};

		try {
			const generatorEnv: CarouselGeneratorEnvironment = { ...env };
			const carousel = await generateCarousel(generatorEnv, carouselRequest);
			return successResponse({ carousel });
		} catch (error) {
			if (error instanceof RemoteAiError) {
				return errorResponse(statusForRemoteError(error.code), error.code, error.message);
			}
			return errorResponse(500, 'AI_GENERATION_FAILED', 'Failed to generate Carousel content');
		}
	}

	// POST /api/instagram/ai/image-brief - Generate image brief
	if (path === '/api/instagram/ai/image-brief' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		if (!b.accountId || typeof b.accountId !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'accountId is required and must be a number');
		}
		if (!b.contentType || !SUPPORTED_CONTENT_TYPES.includes(b.contentType as InstagramContentType)) {
			return errorResponse(400, 'INVALID_INPUT', `contentType must be one of: ${SUPPORTED_CONTENT_TYPES.join(', ')}`);
		}
		if (!b.concept || typeof b.concept !== 'string') {
			return errorResponse(400, 'MISSING_FIELD', 'concept is required and must be a string');
		}

		// Verify account ownership
		const account = await getAccountById(instagramEnv, b.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const imageBriefRequest: GenerateImageBriefRequest = {
			accountId: b.accountId,
			contentType: b.contentType as InstagramContentType,
			concept: String(b.concept),
			language: (b.language as SupportedLanguage) ?? 'en',
			subject: typeof b.subject === 'string' ? b.subject : undefined,
			stylePreferences: typeof b.stylePreferences === 'string' ? b.stylePreferences : undefined,
		};

		try {
			const generatorEnv: ImageBriefGeneratorEnvironment = { ...env };
			const brief = await generateImageBrief(generatorEnv, imageBriefRequest);
			return successResponse({ brief });
		} catch (error) {
			if (error instanceof RemoteAiError) {
				return errorResponse(statusForRemoteError(error.code), error.code, error.message);
			}
			return errorResponse(500, 'AI_GENERATION_FAILED', 'Failed to generate image brief');
		}
	}

	// POST /api/instagram/ai/save-draft - Save AI-generated content as draft
	if (path === '/api/instagram/ai/save-draft' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;

		// Validate required fields
		const validation = validateContentInput(b);
		if (!validation.valid) {
			return errorResponse(400, 'INVALID_INPUT', validation.message);
		}

		// Verify account ownership
		const account = await getAccountById(instagramEnv, validation.data.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		// Ensure AI-generated flag and generation prompt
		const draftParams: CreateDraftParams = {
			...validation.data,
			aiGenerated: true,
			generationPrompt: typeof b.generationPrompt === 'string' ? b.generationPrompt : 'AI-generated content',
		};

		const draft = await createDraft(instagramEnv, draftParams);
		return successResponse({ draft }, 201);
	}

	// ===========================================
	// Content Calendar Routes
	// ===========================================

	// GET /api/instagram/calendar - List calendar entries
	if (path === '/api/instagram/calendar' && method === 'GET') {
		const accountId = url.searchParams.get('accountId');
		const startDate = url.searchParams.get('startDate');
		const endDate = url.searchParams.get('endDate');
		const status = url.searchParams.get('status') as ContentCalendarEntry['status'] | null;
		const contentType = url.searchParams.get('contentType') as InstagramContentType | null;
		const limit = url.searchParams.get('limit');
		const offset = url.searchParams.get('offset');
		const weekStart = url.searchParams.get('weekStart');
		const monthStart = url.searchParams.get('monthStart');

		if (!accountId) {
			return errorResponse(400, 'MISSING_FIELD', 'accountId query parameter is required');
		}

		const accountIdNum = parseInt(accountId, 10);
		if (isNaN(accountIdNum)) {
			return errorResponse(400, 'INVALID_ACCOUNT_ID', 'Invalid accountId');
		}

		// Verify ownership
		const account = await getAccountById(instagramEnv, accountIdNum);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const calendarEnv: CalendarEnvironment = { DB: env.DB };

		// Week view
		if (weekStart) {
			const weekStartNum = parseInt(weekStart, 10);
			if (!isNaN(weekStartNum)) {
				const entries = await getWeekCalendar(calendarEnv, accountIdNum, weekStartNum);
				return successResponse({ entries });
			}
		}

		// Month view
		if (monthStart) {
			const monthStartNum = parseInt(monthStart, 10);
			if (!isNaN(monthStartNum)) {
				const entries = await getMonthCalendar(calendarEnv, accountIdNum, monthStartNum);
				return successResponse({ entries });
			}
		}

		// Date range view
		const entries = await getCalendarEntries(calendarEnv, accountIdNum, {
			startDate: startDate ? parseInt(startDate, 10) : undefined,
			endDate: endDate ? parseInt(endDate, 10) : undefined,
			status: status ?? undefined,
			contentType: contentType ?? undefined,
			limit: limit ? parseInt(limit, 10) : 50,
			offset: offset ? parseInt(offset, 10) : 0,
		});

		return successResponse({ entries });
	}

	// GET /api/instagram/calendar/:id - Get calendar entry
	const calendarGetMatch = path.match(/^\/api\/instagram\/calendar\/(\d+)$/);
	if (calendarGetMatch && method === 'GET') {
		const calendarId = parseInt(calendarGetMatch[1], 10);
		if (isNaN(calendarId)) {
			return errorResponse(400, 'INVALID_CALENDAR_ID', 'Invalid calendar ID');
		}

		const calendarEnv: CalendarEnvironment = { DB: env.DB };
		const entry = await getCalendarEntry(calendarEnv, calendarId);

		if (!entry) {
			return errorResponse(404, 'NOT_FOUND', 'Calendar entry not found');
		}

		// Verify ownership via account
		const account = await getAccountById(instagramEnv, entry.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this calendar entry');
		}

		return successResponse({ entry });
	}

	// POST /api/instagram/calendar - Create calendar entry
	if (path === '/api/instagram/calendar' && method === 'POST') {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		if (!b.accountId || typeof b.accountId !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'accountId is required and must be a number');
		}
		if (!b.title || typeof b.title !== 'string') {
			return errorResponse(400, 'MISSING_FIELD', 'title is required');
		}
		if (!b.contentType || !SUPPORTED_CONTENT_TYPES.includes(b.contentType as InstagramContentType)) {
			return errorResponse(400, 'INVALID_INPUT', `contentType must be one of: ${SUPPORTED_CONTENT_TYPES.join(', ')}`);
		}
		if (!b.scheduledFor || typeof b.scheduledFor !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'scheduledFor is required and must be a timestamp');
		}

		// Verify account ownership
		const account = await getAccountById(instagramEnv, b.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const calendarEntryRequest: CalendarEntryRequest = {
			accountId: b.accountId,
			title: String(b.title),
			description: typeof b.description === 'string' ? b.description : undefined,
			contentType: b.contentType as InstagramContentType,
			scheduledFor: Number(b.scheduledFor),
			recurrence: typeof b.recurrence === 'string' ? b.recurrence : 'none',
			status: b.status as any ?? 'planned',
			linkedContentId: typeof b.linkedContentId === 'number' ? b.linkedContentId : undefined,
		};

		const calendarEnv: CalendarEnvironment = { DB: env.DB };
		const calendarEntry = await createCalendarEntry(calendarEnv, calendarEntryRequest);
		return successResponse({ entry: calendarEntry }, 201);
	}

	// PUT /api/instagram/calendar/:id - Update calendar entry
	const calendarPutMatch = path.match(/^\/api\/instagram\/calendar\/(\d+)$/);
	if (calendarPutMatch && method === 'PUT') {
		const calendarId = parseInt(calendarPutMatch[1], 10);
		if (isNaN(calendarId)) {
			return errorResponse(400, 'INVALID_CALENDAR_ID', 'Invalid calendar ID');
		}

		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const calendarEnv: CalendarEnvironment = { DB: env.DB };
		const entry = await getCalendarEntry(calendarEnv, calendarId);

		if (!entry) {
			return errorResponse(404, 'NOT_FOUND', 'Calendar entry not found');
		}

		// Verify ownership via account
		const account = await getAccountById(instagramEnv, entry.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this calendar entry');
		}

		const b = body as Record<string, unknown>;
		const updates: Partial<Pick<ContentCalendarEntry, 'title' | 'description' | 'contentType' | 'scheduledFor' | 'recurrence' | 'status' | 'linkedContentId'>> = {};

		if (b.title !== undefined) updates.title = String(b.title);
		if (b.description !== undefined) updates.description = typeof b.description === 'string' ? b.description : undefined;
		if (b.contentType !== undefined) {
			if (!SUPPORTED_CONTENT_TYPES.includes(b.contentType as InstagramContentType)) {
				return errorResponse(400, 'INVALID_INPUT', `contentType must be one of: ${SUPPORTED_CONTENT_TYPES.join(', ')}`);
			}
			updates.contentType = b.contentType as InstagramContentType;
		}
		if (b.scheduledFor !== undefined) {
			const scheduledFor = Number(b.scheduledFor);
			if (isNaN(scheduledFor)) {
				return errorResponse(400, 'INVALID_INPUT', 'scheduledFor must be a valid timestamp');
			}
			updates.scheduledFor = scheduledFor;
		}
		if (b.recurrence !== undefined) updates.recurrence = String(b.recurrence);
		if (b.status !== undefined) updates.status = b.status as any;
		if (b.linkedContentId !== undefined) updates.linkedContentId = typeof b.linkedContentId === 'number' ? b.linkedContentId : undefined;

		const updated = await updateCalendarEntry(calendarEnv, calendarId, updates);
		if (!updated) {
			return errorResponse(500, 'UPDATE_FAILED', 'Failed to update calendar entry');
		}
		return successResponse({ entry: updated });
	}

	// DELETE /api/instagram/calendar/:id - Delete calendar entry
	const calendarDeleteMatch = path.match(/^\/api\/instagram\/calendar\/(\d+)$/);
	if (calendarDeleteMatch && method === 'DELETE') {
		const calendarId = parseInt(calendarDeleteMatch[1], 10);
		if (isNaN(calendarId)) {
			return errorResponse(400, 'INVALID_CALENDAR_ID', 'Invalid calendar ID');
		}

		const calendarEnv: CalendarEnvironment = { DB: env.DB };
		const entry = await getCalendarEntry(calendarEnv, calendarId);

		if (!entry) {
			return errorResponse(404, 'NOT_FOUND', 'Calendar entry not found');
		}

		// Verify ownership via account
		const account = await getAccountById(instagramEnv, entry.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this calendar entry');
		}

		const deleted = await deleteCalendarEntry(calendarEnv, calendarId);
		if (!deleted) {
			return errorResponse(500, 'DELETE_FAILED', 'Failed to delete calendar entry');
		}
		return successResponse({ deleted: true });
	}

	// POST /api/instagram/calendar/:id/link - Link content draft to calendar entry
	const calendarLinkMatch = path.match(/^\/api\/instagram\/calendar\/(\d+)\/link$/);
	if (calendarLinkMatch && method === 'POST') {
		const calendarId = parseInt(calendarLinkMatch[1], 10);
		if (isNaN(calendarId)) {
			return errorResponse(400, 'INVALID_CALENDAR_ID', 'Invalid calendar ID');
		}

		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		if (!b.contentId || typeof b.contentId !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'contentId is required and must be a number');
		}

		const calendarEnv: CalendarEnvironment = { DB: env.DB };
		const entry = await getCalendarEntry(calendarEnv, calendarId);

		if (!entry) {
			return errorResponse(404, 'NOT_FOUND', 'Calendar entry not found');
		}

		// Verify ownership via account
		const account = await getAccountById(instagramEnv, entry.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this calendar entry');
		}

		// Verify content draft ownership
		const draft = await getDraft(instagramEnv, b.contentId);
		if (!draft || draft.accountId !== entry.accountId) {
			return errorResponse(403, 'FORBIDDEN', 'Content draft does not belong to this account');
		}

		const linked = await linkContentToCalendar(calendarEnv, calendarId, b.contentId);
		if (!linked) {
			return errorResponse(500, 'LINK_FAILED', 'Failed to link content to calendar');
		}
		return successResponse({ entry: linked });
	}

	// POST /api/instagram/calendar/:id/unlink - Unlink content from calendar entry
	const calendarUnlinkMatch = path.match(/^\/api\/instagram\/calendar\/(\d+)\/unlink$/);
	if (calendarUnlinkMatch && method === 'POST') {
		const calendarId = parseInt(calendarUnlinkMatch[1], 10);
		if (isNaN(calendarId)) {
			return errorResponse(400, 'INVALID_CALENDAR_ID', 'Invalid calendar ID');
		}

		const calendarEnv: CalendarEnvironment = { DB: env.DB };
		const entry = await getCalendarEntry(calendarEnv, calendarId);

		if (!entry) {
			return errorResponse(404, 'NOT_FOUND', 'Calendar entry not found');
		}

		// Verify ownership via account
		const account = await getAccountById(instagramEnv, entry.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this calendar entry');
		}

		const unlinked = await unlinkContentFromCalendar(calendarEnv, calendarId);
		if (!unlinked) {
			return errorResponse(500, 'UNLINK_FAILED', 'Failed to unlink content from calendar');
		}
		return successResponse({ entry: unlinked });
	}

	// POST /api/instagram/calendar/:id/reschedule - Reschedule calendar entry
	const calendarRescheduleMatch = path.match(/^\/api\/instagram\/calendar\/(\d+)\/reschedule$/);
	if (calendarRescheduleMatch && method === 'POST') {
		const calendarId = parseInt(calendarRescheduleMatch[1], 10);
		if (isNaN(calendarId)) {
			return errorResponse(400, 'INVALID_CALENDAR_ID', 'Invalid calendar ID');
		}

		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return errorResponse(400, 'INVALID_JSON', 'Request body must be valid JSON');
		}

		const b = body as Record<string, unknown>;
		if (!b.scheduledFor || typeof b.scheduledFor !== 'number') {
			return errorResponse(400, 'MISSING_FIELD', 'scheduledFor is required and must be a timestamp');
		}

		const calendarEnv: CalendarEnvironment = { DB: env.DB };
		const entry = await getCalendarEntry(calendarEnv, calendarId);

		if (!entry) {
			return errorResponse(404, 'NOT_FOUND', 'Calendar entry not found');
		}

		// Verify ownership via account
		const account = await getAccountById(instagramEnv, entry.accountId);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this calendar entry');
		}

		const rescheduled = await rescheduleCalendarEntry(calendarEnv, calendarId, b.scheduledFor);
		if (!rescheduled) {
			return errorResponse(500, 'RESCHEDULE_FAILED', 'Failed to reschedule calendar entry');
		}
		return successResponse({ entry: rescheduled });
	}

	// GET /api/instagram/calendar/stats - Get calendar statistics
	if (path === '/api/instagram/calendar/stats' && method === 'GET') {
		const accountId = url.searchParams.get('accountId');
		const startDate = url.searchParams.get('startDate');
		const endDate = url.searchParams.get('endDate');

		if (!accountId) {
			return errorResponse(400, 'MISSING_FIELD', 'accountId query parameter is required');
		}

		const accountIdNum = parseInt(accountId, 10);
		if (isNaN(accountIdNum)) {
			return errorResponse(400, 'INVALID_ACCOUNT_ID', 'Invalid accountId');
		}

		// Verify ownership
		const account = await getAccountById(instagramEnv, accountIdNum);
		if (!account || account.ownerId !== ownerId) {
			return errorResponse(403, 'FORBIDDEN', 'Not authorized for this account');
		}

		const calendarEnv: CalendarEnvironment = { DB: env.DB };
		const now = Date.now();
		const stats = await getCalendarStats(calendarEnv, accountIdNum, startDate ? parseInt(startDate, 10) : now - 30 * 24 * 60 * 60 * 1000, endDate ? parseInt(endDate, 10) : now + 30 * 24 * 60 * 60 * 1000);
		return successResponse({ stats });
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