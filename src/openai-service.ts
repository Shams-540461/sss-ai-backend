import type { ChatRequest } from './chat-types';
import { buildSystemInstructions } from './sss-system-instructions';

export interface AiEnvironment {
	OPENAI_API_KEY?: string;
	OPENAI_MODEL?: string;
}

export class RemoteAiError extends Error {
	constructor(
		public readonly code: string,
		message: string,
	) {
		super(message);
		this.name = 'RemoteAiError';
	}
}

export async function generateRemoteReply(
	request: ChatRequest,
	env: AiEnvironment,
): Promise<string> {
	if (!env.OPENAI_API_KEY) {
		throw new RemoteAiError(
			'AI_NOT_CONFIGURED',
			'Remote AI service is not configured yet.',
		);
	}

	const controller = new AbortController();
	const timeoutId = setTimeout(() => controller.abort(), 25_000);

	try {
		const input = [
			...(request.history ?? []).map((message) => ({
				role: message.role,
				content: message.content,
			})),
			{
				role: 'user' as const,
				content: request.message,
			},
		];

		const response = await fetch('https://api.openai.com/v1/responses', {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.OPENAI_API_KEY}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				model: env.OPENAI_MODEL ?? 'gpt-5.6-luna',
				instructions: buildSystemInstructions(request.languageCode),
				input,
				max_output_tokens: 600,
				store: false,
			}),
			signal: controller.signal,
		});

		if (!response.ok) {
			if (response.status === 401) {
				throw new RemoteAiError(
					'AI_AUTHENTICATION_FAILED',
					'AI service authentication failed.',
				);
			}

			if (response.status === 429) {
	const errorBody = (await response.json().catch(() => null)) as {
		error?: {
			code?: string;
			type?: string;
		};
	} | null;

	const providerCode = errorBody?.error?.code;
	const providerType = errorBody?.error?.type;

	if (
		providerCode === 'insufficient_quota' ||
		providerType === 'insufficient_quota'
	) {
		throw new RemoteAiError(
			'AI_QUOTA_EXCEEDED',
			'AI service credits are currently unavailable.',
		);
	}

	throw new RemoteAiError(
		'AI_RATE_LIMITED',
		'AI service is temporarily busy.',
	);
}

			throw new RemoteAiError(
				'AI_PROVIDER_ERROR',
				'AI service could not complete the request.',
			);
		}

		const data = (await response.json()) as {
			output?: Array<{
				type?: string;
				content?: Array<{
					type?: string;
					text?: string;
				}>;
			}>;
		};

		for (const item of data.output ?? []) {
			for (const content of item.content ?? []) {
				if (
					content.type === 'output_text' &&
					typeof content.text === 'string' &&
					content.text.trim()
				) {
					return content.text.trim();
				}
			}
		}

		throw new RemoteAiError(
			'AI_EMPTY_RESPONSE',
			'AI service returned an empty response.',
		);
	} catch (error) {
		if (error instanceof RemoteAiError) {
			throw error;
		}

		if (error instanceof Error && error.name === 'AbortError') {
			throw new RemoteAiError(
				'AI_TIMEOUT',
				'AI service took too long to respond.',
			);
		}

		throw new RemoteAiError(
			'AI_CONNECTION_FAILED',
			'Could not connect to the AI service.',
		);
	} finally {
		clearTimeout(timeoutId);
	}
}