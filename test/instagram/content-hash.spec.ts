import { describe, expect, it } from 'vitest';
import { computeContentHash, verifyContentHash, normalizeContent, createContentHashRecord } from '../../src/instagram/content-hash';

describe('Content Hash', () => {
	const caption = 'Hello Instagram! 📸 #photo #travel';
	const hashtags = ['#travel', '#photo', '#adventure'];
	const mediaUrls = [
		'https://example.com/image1.jpg',
		'https://example.com/image2.jpg',
	];

	it('normalizes content consistently', () => {
		const normalized = normalizeContent(caption, hashtags, mediaUrls);
		expect(normalized.caption).toBe('Hello Instagram! 📸 #photo #travel');
		expect(normalized.hashtags).toEqual(['#adventure', '#photo', '#travel']); // sorted
		expect(normalized.mediaUrls).toEqual([
			'https://example.com/image1.jpg',
			'https://example.com/image2.jpg',
		]); // sorted
	});

	it('handles empty and whitespace values', () => {
		const normalized = normalizeContent('  ', ['  ', '#tag', ''], ['  ', 'https://a.com']);
		expect(normalized.caption).toBe('');
		expect(normalized.hashtags).toEqual(['#tag']);
		expect(normalized.mediaUrls).toEqual(['https://a.com']);
	});

	it('computes consistent SHA-256 hash', async () => {
		const hash1 = await computeContentHash(caption, hashtags, mediaUrls);
		const hash2 = await computeContentHash(caption, hashtags, mediaUrls);
		expect(hash1).toBe(hash2);
		expect(hash1).toHaveLength(64); // SHA-256 hex = 64 chars
	});

	it('produces different hash for different content', async () => {
		const hash1 = await computeContentHash(caption, hashtags, mediaUrls);
		const hash2 = await computeContentHash('Different caption', hashtags, mediaUrls);
		expect(hash1).not.toBe(hash2);
	});

	it('produces different hash for different hashtag order (normalized)', async () => {
		const hash1 = await computeContentHash(caption, ['#a', '#b'], mediaUrls);
		const hash2 = await computeContentHash(caption, ['#b', '#a'], mediaUrls);
		expect(hash1).toBe(hash2); // Should be same after normalization
	});

	it('produces different hash for different media URL order (normalized)', async () => {
		const hash1 = await computeContentHash(caption, hashtags, ['url1', 'url2']);
		const hash2 = await computeContentHash(caption, hashtags, ['url2', 'url1']);
		expect(hash1).toBe(hash2); // Should be same after normalization
	});

	it('produces different hash when media URL changes', async () => {
		const hash1 = await computeContentHash(caption, hashtags, ['https://a.com/img.jpg']);
		const hash2 = await computeContentHash(caption, hashtags, ['https://b.com/img.jpg']);
		expect(hash1).not.toBe(hash2);
	});

	it('verifies matching content hash', async () => {
		const hash = await computeContentHash(caption, hashtags, mediaUrls);
		const valid = await verifyContentHash(caption, hashtags, mediaUrls, hash);
		expect(valid).toBe(true);
	});

	it('rejects modified caption', async () => {
		const hash = await computeContentHash(caption, hashtags, mediaUrls);
		const valid = await verifyContentHash('Modified caption', hashtags, mediaUrls, hash);
		expect(valid).toBe(false);
	});

	it('rejects added hashtag', async () => {
		const hash = await computeContentHash(caption, hashtags, mediaUrls);
		const valid = await verifyContentHash(caption, [...hashtags, '#new'], mediaUrls, hash);
		expect(valid).toBe(false);
	});

	it('rejects removed media URL', async () => {
		const hash = await computeContentHash(caption, hashtags, mediaUrls);
		const valid = await verifyContentHash(caption, hashtags, [mediaUrls[0]], hash);
		expect(valid).toBe(false);
	});

	it('creates hash record with metadata', async () => {
		const record = await createContentHashRecord(caption, hashtags, mediaUrls);
		expect(record.hash).toHaveLength(64);
		expect(record.algorithm).toBe('SHA-256');
		expect(record.computedAt).toBeGreaterThan(0);
		expect(record.computedAt).toBeLessThanOrEqual(Date.now());
	});

	it('handles case-insensitive hashtag sorting', async () => {
		const hash1 = await computeContentHash(caption, ['#Travel', '#PHOTO'], mediaUrls);
		const hash2 = await computeContentHash(caption, ['#photo', '#travel'], mediaUrls);
		expect(hash1).toBe(hash2);
	});
});