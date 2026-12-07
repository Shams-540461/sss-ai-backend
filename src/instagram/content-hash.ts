/**
 * Content Integrity - SHA-256 hashing for Instagram content approval.
 * Ensures approved content cannot be modified without re-approval.
 */

const ENCODER = new TextEncoder();

export type InstagramContentType = 'post' | 'reel' | 'carousel' | 'story';

/**
 * Canonical representation of content for hashing.
 * Includes ALL publishing-relevant fields.
 */
export interface CanonicalContent {
  contentType: InstagramContentType;
  caption: string;
  hashtags: string[];
  mediaUrls: string[];
  scheduledFor: number | null;
}

/**
 * Normalize content for consistent hashing.
 * - Trims caption
 * - Sorts hashtags alphabetically (case-insensitive)
 * - PRESERVES media URL order for carousel (critical for multi-image posts)
 * - Sorts media URLs alphabetically for non-carousel types
 * - Includes contentType and scheduledFor
 */
export function normalizeContent(
  contentType: InstagramContentType,
  caption: string,
  hashtags: string[],
  mediaUrls: string[],
  scheduledFor: number | null
): CanonicalContent {
  const normalizedHashtags = [...(hashtags ?? [])]
    .map(h => h.trim().toLowerCase())
    .filter(h => h.length > 0)
    .sort();

  // Preserve original order for carousel (multi-image/video posts)
  // Sort alphabetically for other types
  const normalizedMediaUrls = [...(mediaUrls ?? [])]
    .map(u => u.trim())
    .filter(u => u.length > 0);

  const orderedMediaUrls = contentType === 'carousel'
    ? normalizedMediaUrls  // Preserve order for carousel
    : normalizedMediaUrls.sort(); // Sort for single post, reel, story

  return {
    contentType,
    caption: caption?.trim() ?? '',
    hashtags: normalizedHashtags,
    mediaUrls: orderedMediaUrls,
    scheduledFor: scheduledFor ?? null,
  };
}

/**
 * Compute SHA-256 hash of canonical content.
 * Returns hex-encoded hash string.
 */
export async function computeContentHash(
  contentType: InstagramContentType,
  caption: string,
  hashtags: string[],
  mediaUrls: string[],
  scheduledFor: number | null
): Promise<string> {
  const canonical = normalizeContent(contentType, caption, hashtags, mediaUrls, scheduledFor);
  const json = JSON.stringify(canonical);
  const data = ENCODER.encode(json);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = new Uint8Array(hashBuffer);
  return Array.from(hashArray, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Verify that content matches a previously computed hash.
 * Returns true if content has NOT been modified.
 */
export async function verifyContentHash(
  contentType: InstagramContentType,
  caption: string,
  hashtags: string[],
  mediaUrls: string[],
  scheduledFor: number | null,
  expectedHash: string
): Promise<boolean> {
  const actualHash = await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor);
  return actualHash === expectedHash;
}

/**
 * Create a content hash object for storage with approval record.
 */
export interface ContentHashRecord {
  hash: string;
  algorithm: 'SHA-256';
  computedAt: number;
}

export async function createContentHashRecord(
  contentType: InstagramContentType,
  caption: string,
  hashtags: string[],
  mediaUrls: string[],
  scheduledFor: number | null
): Promise<ContentHashRecord> {
  return {
    hash: await computeContentHash(contentType, caption, hashtags, mediaUrls, scheduledFor),
    algorithm: 'SHA-256',
    computedAt: Date.now(),
  };
}