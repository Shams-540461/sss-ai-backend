import type { ChatRequest } from './chat-types';
import {
	generateGeminiReply,
	type GeminiEnvironment,
} from './gemini-service';
import {
	generateRemoteReply,
	RemoteAiError,
	type AiEnvironment,
} from './openai-service';

export interface AiProviderEnvironment
	extends AiEnvironment,
		GeminiEnvironment {
	AI_PROVIDER?: string;
}

export async function generateAiReply(
	request: ChatRequest,
	env: AiProviderEnvironment,
): Promise<string> {
	const provider = (env.AI_PROVIDER ?? 'gemini')
		.trim()
		.toLowerCase();

	switch (provider) {
		case 'gemini':
			return generateGeminiReply(request, env);

		case 'openai':
			return generateRemoteReply(request, env);

		default:
			throw new RemoteAiError(
				'AI_PROVIDER_INVALID',
				'The configured AI provider is not supported.',
			);
	}
}