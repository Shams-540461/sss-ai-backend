import type { GeminiEnvironment } from './gemini-service';
import { RemoteAiError } from './openai-service';

export interface VisionOcrRequest {
	imageBase64: string;
	mimeType: string;
	languageCode: string;
}

interface GeminiVisionResponse {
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

export async function generateVisionOcr(
	request: VisionOcrRequest,
	env: GeminiEnvironment,
): Promise<string> {
	if (!env.GEMINI_API_KEY) {
		throw new RemoteAiError(
			'AI_NOT_CONFIGURED',
			'Gemini AI service is not configured yet.',
		);
	}

	const controller = new AbortController();

	const timeoutId = setTimeout(
		() => controller.abort(),
		30_000,
	);

	try {
		const model =
			env.GEMINI_MODEL ??
			'gemini-3.5-flash-lite';

		const languageName = languageNameFor(
			request.languageCode,
		);

		const prompt = `
Extract all readable text from this image.

The expected source language is ${languageName}.

Strict rules:
- Perform OCR only.
- Do not translate the text.
- Return only text that is actually visible in the image.
- Preserve the original language and script.
- Preserve useful line breaks.
- Preserve names, numbers, dates, punctuation, and symbols when readable.
- Do not describe the image.
- Do not add headings, explanations, notes, markdown, or quotation marks.
- Never invent missing or unclear words.
- If no readable text is visible, return exactly: NO_TEXT_FOUND
`.trim();

		const endpoint =
			`https://generativelanguage.googleapis.com/v1beta/models/` +
			`${encodeURIComponent(model)}:generateContent`;

		const response = await fetch(
			endpoint,
			{
				method: 'POST',

				headers: {
					'Content-Type':
						'application/json',

					'x-goog-api-key':
						env.GEMINI_API_KEY,
				},

				body: JSON.stringify({
					contents: [
						{
							role: 'user',

							parts: [
								{
									text: prompt,
								},
								{
									inlineData: {
										mimeType:
											request.mimeType,

										data:
											request.imageBase64,
									},
								},
							],
						},
					],

					generationConfig: {
						maxOutputTokens: 3000,
						temperature: 0,
					},
				}),

				signal: controller.signal,
			},
		);

		if (!response.ok) {
			if (response.status === 400) {
				throw new RemoteAiError(
					'AI_INVALID_REQUEST',
					'Gemini could not process the OCR image.',
				);
			}

			if (
				response.status === 401 ||
				response.status === 403
			) {
				throw new RemoteAiError(
					'AI_AUTHENTICATION_FAILED',
					'Gemini service authentication failed.',
				);
			}

			if (response.status === 404) {
				throw new RemoteAiError(
					'AI_MODEL_UNAVAILABLE',
					'The configured Gemini model is unavailable.',
				);
			}

			if (response.status === 429) {
				throw new RemoteAiError(
					'AI_RATE_LIMITED',
					'Gemini is temporarily rate limited.',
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
				'Gemini could not process the OCR image.',
			);
		}

		const data =
			(await response.json()) as GeminiVisionResponse;

		if (
			data.promptFeedback?.blockReason
		) {
			throw new RemoteAiError(
				'AI_SAFETY_BLOCKED',
				'The OCR image could not be processed safely.',
			);
		}

		let text = (
			data.candidates ?? []
		)
			.flatMap(
				(candidate) =>
					candidate.content?.parts ??
					[],
			)
			.map(
				(part) =>
					part.text?.trim() ?? '',
			)
			.filter(
				(part) => part.length > 0,
			)
			.join('\n')
			.trim();

		text = cleanOcrResponse(text);

		if (
			!text ||
			text.toUpperCase() ===
				'NO_TEXT_FOUND'
		) {
			return '';
		}

		return text;
	} catch (error) {
		if (
			error instanceof RemoteAiError
		) {
			throw error;
		}

		if (
			error instanceof Error &&
			error.name === 'AbortError'
		) {
			throw new RemoteAiError(
				'AI_TIMEOUT',
				'Vision OCR took too long to respond.',
			);
		}

		throw new RemoteAiError(
			'AI_CONNECTION_FAILED',
			'Could not connect to the Vision OCR service.',
		);
	} finally {
		clearTimeout(timeoutId);
	}
}

function cleanOcrResponse(
	value: string,
): string {
	let text = value.trim();

	if (!text) {
		return '';
	}

	text = text.replace(
		/^```(?:text)?\s*/i,
		'',
	);

	text = text.replace(
		/\s*```$/,
		'',
	);

	return text.trim();
}

function languageNameFor(
	languageCode: string,
): string {
	switch (
		languageCode
			.trim()
			.toLowerCase()
	) {
		case 'ur':
			return 'Urdu';

		case 'ar':
			return 'Arabic';

		case 'hi':
			return 'Hindi';

		default:
			return 'English';
	}
}