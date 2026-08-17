export type SupportedLanguage = 'en' | 'ur' | 'ar' | 'hi';

export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
	role: ChatRole;
	content: string;
}

export interface ChatRequest {
	message: string;
	languageCode: SupportedLanguage;
	history?: ChatMessage[];
}

export interface ChatSuccessResponse {
	success: true;
	reply: string;
}

export interface ChatErrorResponse {
	success: false;
	error: {
		code: string;
		message: string;
	};
}