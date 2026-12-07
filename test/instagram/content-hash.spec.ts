import { describe, expect, it } from 'vitest';
import { computeContentHash, verifyContentHash, normalizeContent, createContentHashRecord } from '../../src/instagram/content-hash';

describe('Content Hash', () => {
  const caption = 'Hello Instagram! 📸 #photo #travel';
  const hashtags = ['#travel', '#photo', '#adventure'];
  const mediaUrls = [
    'https://example.com/image1.jpg',
    'https://example.com/image2.jpg',
  ];
  const contentType = 'post' as const;
  const scheduledFor = 1700000000000;

  it('normalizes content consistently', () => {
    const normalized = normalizeContent(contentType, caption, hashtags, mediaUrls, scheduledFor);
    expect(normalized.contentType).toBe('post');
    expect(normalized.caption).toBe('Hello Instagram! 📸 #photo #travel');
    expect(normalized.hashtags).toEqual(['#adventure', '#photo', '#travel']); // sorted
    expect(normalized.mediaUrls).toEqual([
      'https://example.com/image1.jpg',
      'https://example.com/image2.jpg',
    ]); // sorted for non-carousel
    expect(normalized.scheduledFor).toBe(scheduledFor);
  });

  it('handles empty and whitespace values', () => {
    const normalized = normalizeContent('post' as const, '  ', ['  ', '#tag', ''], ['  ', 'https://a.com'], null);
    expect(normalized.caption).toBe('');
    expect(normalized.hashtags).toEqual(['#tag']);
    expect(normalized.mediaUrls).toEqual(['https://a.com']);
    expect(normalized.scheduledFor).toBeNull();
  });

  it('computes consistent SHA-256 hash', async () => {
    const hash1 = await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor);
    const hash2 = await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor);
    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64); // SHA-256 hex = 64 chars
  });

  it('produces different hash for different content', async () => {
    const hash1 = await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor);
    const hash2 = await computeContentHash(contentType, 'Different caption', hashtags, mediaUrls, scheduledFor);
    expect(hash1).not.toBe(hash2);
  });

  it('produces different hash for different contentType', async () => {
    const hash1 = await computeContentHash('post' as const, caption, hashtags, mediaUrls, scheduledFor);
    const hash2 = await computeContentHash('reel' as const, caption, hashtags, mediaUrls, scheduledFor);
    expect(hash1).not.toBe(hash2);
  });

  it('produces different hash for different scheduledFor', async () => {
    const hash1 = await computeContentHash(contentType, caption, hashtags, mediaUrls, 1700000000000);
    const hash2 = await computeContentHash(contentType, caption, hashtags, mediaUrls, 1800000000000);
    expect(hash1).not.toBe(hash2);
  });

  it('produces same hash for different hashtag order (normalized)', async () => {
    const hash1 = await computeContentHash(contentType, caption, ['#a', '#b'], mediaUrls, scheduledFor);
    const hash2 = await computeContentHash(contentType, caption, ['#b', '#a'], mediaUrls, scheduledFor);
    expect(hash1).toBe(hash2); // Should be same after normalization
  });

  it('preserves carousel media order in hash', async () => {
    const hash1 = await computeContentHash('carousel' as const, caption, hashtags, ['url1', 'url2'], scheduledFor);
    const hash2 = await computeContentHash('carousel' as const, caption, hashtags, ['url2', 'url1'], scheduledFor);
    expect(hash1).not.toBe(hash2); // Carousel order MUST be preserved
  });

  it('sorts non-carousel media URLs alphabetically', async () => {
    const hash1 = await computeContentHash('post' as const, caption, hashtags, ['url2', 'url1'], scheduledFor);
    const hash2 = await computeContentHash('post' as const, caption, hashtags, ['url1', 'url2'], scheduledFor);
    expect(hash1).toBe(hash2); // Non-carousel sorts alphabetically
  });

  it('produces different hash when media URL changes', async () => {
    const hash1 = await computeContentHash(contentType, caption, hashtags, ['https://a.com/img.jpg'], scheduledFor);
    const hash2 = await computeContentHash(contentType, caption, hashtags, ['https://b.com/img.jpg'], scheduledFor);
    expect(hash1).not.toBe(hash2);
  });

  it('verifies matching content hash', async () => {
    const hash = await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor);
    const valid = await verifyContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor, hash);
    expect(valid).toBe(true);
  });

  it('rejects modified caption', async () => {
    const hash = await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor);
    const valid = await verifyContentHash(contentType, 'Modified caption', hashtags, mediaUrls, scheduledFor, hash);
    expect(valid).toBe(false);
  });

  it('rejects added hashtag', async () => {
    const hash = await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor);
    const valid = await verifyContentHash(contentType, caption, [...hashtags, '#new'], mediaUrls, scheduledFor, hash);
    expect(valid).toBe(false);
  });

  it('rejects removed media URL', async () => {
    const hash = await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor);
    const valid = await verifyContentHash(contentType, caption, hashtags, [mediaUrls[0]], scheduledFor, hash);
    expect(valid).toBe(false);
  });

  it('rejects modified scheduledFor', async () => {
    const hash = await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor);
    const valid = await verifyContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor + 1000, hash);
    expect(valid).toBe(false);
  });

  it('creates hash record with metadata', async () => {
    const record = await createContentHashRecord(contentType, caption, hashtags, mediaUrls, scheduledFor);
    expect(record.hash).toHaveLength(64);
    expect(record.algorithm).toBe('SHA-256');
    expect(record.computedAt).toBeGreaterThan(0);
    expect(record.computedAt).toBeLessThanOrEqual(Date.now());
  });

  it('handles case-insensitive hashtag sorting', async () => {
    const hash1 = await computeContentHash(contentType, caption, ['#Travel', '#PHOTO'], mediaUrls, scheduledFor);
    const hash2 = await computeContentHash(contentType, caption, ['#photo', '#travel'], mediaUrls, scheduledFor);
    expect(hash1).toBe(hash2);
  });
});