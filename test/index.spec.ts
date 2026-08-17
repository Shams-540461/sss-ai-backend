import {
	createExecutionContext,
	env,
	SELF,
	waitOnExecutionContext,
} from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker from '../src/index';

describe('SSS AI Assistant Backend', () => {
	it('returns a healthy response (unit style)', async () => {
		const request = new Request('http://example.com/api/health');
		const ctx = createExecutionContext();

		const response = await worker.fetch(request, env, ctx);

		await waitOnExecutionContext(ctx);

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			success: true,
			service: 'SSS AI Assistant Backend',
			status: 'healthy',
		});
	});

	it('returns a healthy response (integration style)', async () => {
		const response = await SELF.fetch('https://example.com/api/health');

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			success: true,
			service: 'SSS AI Assistant Backend',
			status: 'healthy',
		});
	});

	it('rejects a missing client identifier', async () => {
		const response = await SELF.fetch('https://example.com/api/chat', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				message: 'Hello',
				languageCode: 'en',
			}),
		});

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			success: false,
			error: {
				code: 'INVALID_CLIENT_ID',
				message: 'A valid client identifier is required.',
			},
		});
	});

	it('rejects an invalid chat request', async () => {
		const response = await SELF.fetch('https://example.com/api/chat', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'X-SSS-Client-ID': 'sss-test-client-0001',
			},
			body: JSON.stringify({
				message: '',
				languageCode: 'en',
			}),
		});

		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			success: false,
			error: {
				code: 'INVALID_REQUEST',
				message: 'Message is required.',
			},
		});
	});

	it('returns a safe response for an unknown endpoint', async () => {
		const response = await SELF.fetch('https://example.com/unknown');

		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({
			success: false,
			error: {
				code: 'NOT_FOUND',
				message: 'Endpoint not found.',
			},
		});
	});
});