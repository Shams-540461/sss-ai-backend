import type { ChatRequest } from './chat-types';
import { RemoteAiError } from './openai-service';
import { buildSystemInstructions } from './sss-system-instructions';

export interface GeminiEnvironment {
	GEMINI_API_KEY?: string;
	GEMINI_MODEL?: string;
}

interface GeminiResponse {
	candidates?: Array<{
		content?: {
			parts?: Array<{
				text?: string;
			}>;
		};
		finishReason?: string;
	}>;
	promptFeedback?: {
		blockReason?: string;
	};
}

export async function generateGeminiReply(
	request: ChatRequest,
	env: GeminiEnvironment,
): Promise<string> {
	if (!env.GEMINI_API_KEY) {
		throw new RemoteAiError(
			'AI_NOT_CONFIGURED',
			'Gemini AI service is not configured yet.',
		);
	}

	const controller = new AbortController();
	const timeoutId = setTimeout(() => controller.abort(), 25_000);

	try {
		const model = env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';

		const contents = [
			...(request.history ?? []).map((message) => ({
				role: message.role === 'assistant' ? 'model' : 'user',
				parts: [
					{
						text: message.content,
					},
				],
			})),
			{
				role: 'user',
				parts: [
					{
						text: request.message,
					},
				],
			},
		];

		const endpoint =
			`https://generativelanguage.googleapis.com/v1beta/models/` +
			`${encodeURIComponent(model)}:generateContent`;

		const response = await fetch(endpoint, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-goog-api-key': env.GEMINI_API_KEY,
			},
			body: JSON.stringify({
				systemInstruction: {
					parts: [
						{
							text: buildSystemInstructions(
								request.languageCode,
							),
						},
					],
				},
				contents,
				generationConfig: {
					maxOutputTokens: 600,
					temperature: 0.4,
				},
			}),
			signal: controller.signal,
		});

		if (!response.ok) {
			if (response.status === 400) {
				throw new RemoteAiError(
					'AI_INVALID_REQUEST',
					'Gemini could not process this request.',
				);
			}

			if (response.status === 401 || response.status === 403) {
				throw new RemoteAiError(
					'AI_AUTHENTICATION_FAILED',
					'Gemini service authentication failed.',
				);
			}
            if (response.status === 404) {
				throw new RemoteAiError(
					'AI_MODEL_UNAVAILABLE',
					'The configured Gemini model is unavailable for this project.',
				);
			}

			if (response.status === 429) {
				throw new RemoteAiError(
					'AI_RATE_LIMITED',
					'Gemini free-tier limit has been reached temporarily.',
				);
			}

			if (response.status >= 500) {
				throw new RemoteAiError(
					'AI_PROVIDER_UNAVAILABLE',
					'Gemini service is temporarily unavailable.',
				);
			}

			throw new RemoteAiError(
				'AI_PROVIDER_ERROR',
				'Gemini could not complete the request.',
			);
		}

		const data = (await response.json()) as GeminiResponse;

		if (data.promptFeedback?.blockReason) {
			throw new RemoteAiError(
				'AI_SAFETY_BLOCKED',
				'This request could not be answered safely.',
			);
		}

		const text = (data.candidates ?? [])
			.flatMap((candidate) => candidate.content?.parts ?? [])
			.map((part) => part.text?.trim() ?? '')
			.filter((part) => part.length > 0)
			.join('\n')
			.trim();

		if (!text) {
			throw new RemoteAiError(
				'AI_EMPTY_RESPONSE',
				'Gemini returned an empty response.',
			);
		}

		return text;
	} catch (error) {
		if (error instanceof RemoteAiError) {
			throw error;
		}

		if (error instanceof Error && error.name === 'AbortError') {
			throw new RemoteAiError(
				'AI_TIMEOUT',
				'Gemini took too long to respond.',
			);
		}

		throw new RemoteAiError(
			'AI_CONNECTION_FAILED',
			'Could not connect to Gemini service.',
		);
	} finally {
		clearTimeout(timeoutId);
	}
}