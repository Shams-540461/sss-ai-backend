import type {
	ChatMessage,
	ChatRequest,
	SupportedLanguage,
} from './chat-types';

const supportedLanguages: SupportedLanguage[] = ['en', 'ur', 'ar', 'hi'];

type ValidationResult =
	| { valid: true; data: ChatRequest }
	| { valid: false; message: string };

export function validateChatRequest(value: unknown): ValidationResult {
	if (!value || typeof value !== 'object') {
		return { valid: false, message: 'Invalid request body.' };
	}

	const body = value as Record<string, unknown>;
	const message = typeof body.message === 'string' ? body.message.trim() : '';

	if (!message) {
		return { valid: false, message: 'Message is required.' };
	}

	if (message.length > 2000) {
		return { valid: false, message: 'Message is too long.' };
	}

	if (
		typeof body.languageCode !== 'string' ||
		!supportedLanguages.includes(body.languageCode as SupportedLanguage)
	) {
		return { valid: false, message: 'Unsupported language code.' };
	}

	if (body.history !== undefined && !Array.isArray(body.history)) {
		return { valid: false, message: 'Invalid conversation history.' };
	}

	const history = (body.history ?? []) as unknown[];

	if (history.length > 8) {
		return { valid: false, message: 'Conversation history is too long.' };
	}

	const validHistory: ChatMessage[] = [];

	for (const item of history) {
		if (!item || typeof item !== 'object') {
			return { valid: false, message: 'Invalid conversation message.' };
		}

		const entry = item as Record<string, unknown>;

		if (
			(entry.role !== 'user' && entry.role !== 'assistant') ||
			typeof entry.content !== 'string' ||
			!entry.content.trim() ||
			entry.content.length > 2000
		) {
			return { valid: false, message: 'Invalid conversation message.' };
		}

		validHistory.push({
			role: entry.role,
			content: entry.content.trim(),
		});
	}

	return {
		valid: true,
		data: {
			message,
			languageCode: body.languageCode as SupportedLanguage,
			history: validHistory,
		},
	};
}