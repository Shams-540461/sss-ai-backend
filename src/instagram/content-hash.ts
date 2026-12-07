/**
 * Content Integrity - SHA-256 hashing for Instagram content approval.
 * Ensures approved content cannot be modified without re-approval.
 */

const ENCODER = new TextEncoder();

/**
 * Canonical representation of content for hashing.
 * Only includes fields that affect the published output.
 */
export interface CanonicalContent {
  caption: string;
  hashtags: string[];
  mediaUrls: string[];
}

/**
 * Normalize content for consistent hashing.
 * - Trims caption
 * - Sorts hashtags alphabetically (case-insensitive)
 * - Sorts media URLs alphabetically
 * - Filters empty values
 */
export function normalizeContent(
  caption: string,
  hashtags: string[],
  mediaUrls: string[]
): CanonicalContent {
  return {
    caption: caption?.trim() ?? '',
    hashtags: [...(hashtags ?? [])]
      .map(h => h.trim().toLowerCase())
      .filter(h => h.length > 0)
      .sort(),
    mediaUrls: [...(mediaUrls ?? [])]
      .map(u => u.trim())
      .filter(u => u.length > 0)
      .sort(),
  };
}

/**
 * Compute SHA-256 hash of canonical content.
 * Returns hex-encoded hash string.
 */
export async function computeContentHash(
  caption: string,
  hashtags: string[],
  mediaUrls: string[]
): Promise<string> {
  const canonical = normalizeContent(caption, hashtags, mediaUrls);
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
  caption: string,
  hashtags: string[],
  mediaUrls: string[],
  expectedHash: string
): Promise<boolean> {
  const actualHash = await computeContentHash(caption, hashtags, mediaUrls);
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
  caption: string,
  hashtags: string[],
  mediaUrls: string[]
): Promise<ContentHashRecord> {
  return {
    hash: await computeContentHash(caption, hashtags, mediaUrls),
    algorithm: 'SHA-256',
    computedAt: Date.now(),
  };
}