/**
 * Shared JSON response parser for AI generation services.
 *
 * Robustly extracts the first complete JSON object or array from an AI response,
 * ignoring surrounding explanatory text. Correctly handles:
 * - Markdown-wrapped JSON code blocks
 * - Nested objects and arrays tracked with a stack
 * - Escaped quotes inside strings
 * - Mismatched or incomplete JSON structures (rejected)
 */

function extractFirstCompleteJson(text: string): string | null {
	let stack: string[] = [];
	let inString = false;
	let escaped = false;
	let jsonStartIndex = -1;

	for (let i = 0; i < text.length; i++) {
		const ch = text[i];

		if (escaped) {
			escaped = false;
			continue;
		}

		if (inString) {
			if (ch === '\\') {
				escaped = true;
			} else if (ch === '"') {
				inString = false;
			}
			continue;
		}

		if (ch === '"') {
			inString = true;
			continue;
		}

		if (ch === '{' || ch === '[') {
			if (stack.length === 0) {
				jsonStartIndex = i;
			}
			stack.push(ch);
		} else if (ch === '}' || ch === ']') {
			const expected = stack[stack.length - 1];
			const matches =
				(ch === '}' && expected === '{') ||
				(ch === ']' && expected === '[');

			if (!matches) {
				// Mismatched closing bracket — reject this structure
				return null;
			}

			stack.pop();

			if (stack.length === 0 && jsonStartIndex !== -1) {
				return text.slice(jsonStartIndex, i + 1);
			}
		}
	}

	// Stack not empty → incomplete JSON structure
	return null;
}

export function parseJSONResponse<T>(response: string): T {
	// 1. If the response is inside a JSON markdown code block, parse that first.
	const markdownMatch = response.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
	if (markdownMatch) {
		return JSON.parse(markdownMatch[1].trim()) as T;
	}

	// 2. Trim whitespace.
	const trimmed = response.trim();

	// 3/4. If the first non-whitespace character is "{" or "[", parse the complete JSON.
	if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
		const completeJson = extractFirstCompleteJson(trimmed);
		if (!completeJson) {
			throw new Error('No complete JSON structure found');
		}
		return JSON.parse(completeJson) as T;
	}

	// 5. If there is surrounding explanatory text, safely extract the first complete JSON object or array.
	const extracted = extractFirstCompleteJson(trimmed);
	if (!extracted) {
		throw new Error('No complete JSON structure found');
	}
	return JSON.parse(extracted) as T;
}