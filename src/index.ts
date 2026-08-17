import {
	generateAiReply,
	type AiProviderEnvironment,
} from './ai-provider-service';
import { validateChatRequest } from './chat-validation';
import { RemoteAiError } from './openai-service';
import { checkChatRateLimit } from './rate-limit';
import type {
	ChatErrorResponse,
	ChatSuccessResponse,
} from './chat-types';

type AppEnvironment = Env & AiProviderEnvironment;

const commonHeaders = {
	'Cache-Control': 'no-store',
	'X-Content-Type-Options': 'nosniff',
	'Access-Control-Allow-Origin': '*',
	'Access-Control-Allow-Headers': 'Content-Type, X-SSS-Client-ID',
	'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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

	return Response.json(body, {
		status,
		headers: commonHeaders,
	});
}

function statusForRemoteError(code: string): number {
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

export default {
	async fetch(request, env): Promise<Response> {
		const url = new URL(request.url);

		if (request.method === 'OPTIONS') {
			return new Response(null, {
				status: 204,
				headers: commonHeaders,
			});
		}

		if (
			request.method === 'GET' &&
			url.pathname === '/api/health'
		) {
			return Response.json(
				{
					success: true,
					service: 'SSS AI Assistant Backend',
					status: 'healthy',
				},
				{
					headers: commonHeaders,
				},
			);
		}

		if (url.pathname === '/api/chat') {
			if (request.method !== 'POST') {
				return errorResponse(
					405,
					'METHOD_NOT_ALLOWED',
					'Only POST requests are allowed.',
				);
			}

			let requestBody: unknown;

			try {
				requestBody = await request.json();
			} catch {
				return errorResponse(
					400,
					'INVALID_JSON',
					'Request body must contain valid JSON.',
				);
			}

			const validation = validateChatRequest(requestBody);

			if (!validation.valid) {
				return errorResponse(
					400,
					'INVALID_REQUEST',
					validation.message,
				);
			}

			const rateLimit = await checkChatRateLimit(request, env);

			if (!rateLimit.allowed) {
				return errorResponse(
					rateLimit.status,
					rateLimit.code,
					rateLimit.message,
				);
			}

			try {
				const reply = await generateAiReply(
					validation.data,
					env,
				);

				const body: ChatSuccessResponse = {
					success: true,
					reply,
				};

				return Response.json(body, {
					status: 200,
					headers: commonHeaders,
				});
			} catch (error) {
				if (error instanceof RemoteAiError) {
					return errorResponse(
						statusForRemoteError(error.code),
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