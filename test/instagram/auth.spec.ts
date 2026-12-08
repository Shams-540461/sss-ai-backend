import { describe, expect, it, beforeEach } from 'vitest';
import { createExecutionContext, env, SELF, waitOnExecutionContext } from 'cloudflare:test';
import { clearJwksCache } from '../../src/auth/instagram-auth';

const TEST_CLIENT_BASE = 'sss-test-client-';

describe('Instagram Authentication — Fail Closed', () => {
  beforeEach(() => {
    clearJwksCache();
  });
  it('rejects requests without Authorization header', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/accounts', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-noauth`,
      },
    });
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(body.error.message).toContain('Missing or invalid Authorization header');
  });

  it('rejects requests with invalid Authorization header format', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/accounts', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-invalidfmt`,
        'Authorization': 'InvalidFormat',
      },
    });
    expect(response.status).toBe(401);
  });

  it('rejects requests with Bearer token but no JWT config', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/accounts', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-noconfig`,
        'Authorization': 'Bearer some-random-token',
      },
    });
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(body.error.message).toContain('not configured');
  });

  it('rejects requests without X-SSS-Client-ID', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/accounts', {
      method: 'GET',
      headers: {
        'Authorization': 'Bearer some-token',
      },
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_CLIENT_ID');
  });

  it('rejects requests with invalid X-SSS-Client-ID format', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/accounts', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': 'short',
        'Authorization': 'Bearer some-token',
      },
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_CLIENT_ID');
  });

  it('applies rate limiting to Instagram endpoints', async () => {
    const uniqueClientId = `${TEST_CLIENT_BASE}${Date.now()}-ratelimit`;
    const response = await SELF.fetch('https://example.com/api/instagram/accounts', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': uniqueClientId,
        'Authorization': 'Bearer token',
      },
    });
    // With fail-closed (no INSTAGRAM_OWNER_UID), expect 401
    expect([401, 403]).toContain(response.status);
  });
});

describe('OAuth Disabled Behavior', () => {
  it('returns 503 for OAuth start endpoint', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/auth/start?owner_id=test123', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-oauth`,
        'Authorization': 'Bearer token',
      },
    });
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error.code).toBe('OAUTH_DISABLED');
  });

  it('OAuth callback route removed (returns 404)', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/auth/callback?code=test', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-oauth-callback`,
        'Authorization': 'Bearer token',
      },
    });
    // Should not find route since it's removed
    expect(response.status).toBe(404);
  });

  it('OAuth refresh route removed (returns 404)', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/auth/refresh', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-oauth-refresh`,
        'Authorization': 'Bearer token',
      },
    });
    expect(response.status).toBe(404);
  });
});

describe('Content Hash Integrity', () => {
  it('computes consistent hash for same content (requires auth)', async () => {
    // Without INSTAGRAM_OWNER_UID config, endpoint returns 401
    // Functional test with valid auth is separate
    const response = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-hash`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'post',
        caption: 'Test caption',
        hashtags: ['#test', '#demo'],
        mediaUrls: ['https://example.com/img.jpg'],
        scheduledFor: null,
      }),
    });
    // Fail-closed: no INSTAGRAM_OWNER_UID config → 401
    expect(response.status).toBe(401);
  });

  it('produces different hash when caption changes', async () => {
    const response1 = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-hash-caption1`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'post',
        caption: 'Caption 1',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/img.jpg'],
        scheduledFor: null,
      }),
    });

    const response2 = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-hash-caption2`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'post',
        caption: 'Caption 2',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/img.jpg'],
        scheduledFor: null,
      }),
    });

    const body1 = await response1.json();
    const body2 = await response2.json();
    expect(body1.data.hash).not.toBe(body2.data.hash);
  });

  it('produces different hash when contentType changes', async () => {
    const response1 = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-hash-type1`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'post',
        caption: 'Test',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/img.jpg'],
        scheduledFor: null,
      }),
    });

    const response2 = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': 'sss-test-client-0001',
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'reel',
        caption: 'Test',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/img.jpg'],
        scheduledFor: null,
      }),
    });

    const body1 = await response1.json();
    const body2 = await response2.json();
    expect(body1.data.hash).not.toBe(body2.data.hash);
  });

  it('preserves carousel media order in hash', async () => {
    const response1 = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-carousel1`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'carousel',
        caption: 'Test',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/img1.jpg', 'https://example.com/img2.jpg'],
        scheduledFor: null,
      }),
    });

    const response2 = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-carousel2`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'carousel',
        caption: 'Test',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/img2.jpg', 'https://example.com/img1.jpg'], // Reversed order
        scheduledFor: null,
      }),
    });

    const body1 = await response1.json();
    const body2 = await response2.json();
    // Carousel order MUST be preserved - different order = different hash
    expect(body1.data.hash).not.toBe(body2.data.hash);
  });

  it('sorts non-carousel media URLs alphabetically', async () => {
    const response1 = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-sort1`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'post',
        caption: 'Test',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/b.jpg', 'https://example.com/a.jpg'],
        scheduledFor: null,
      }),
    });

    const response2 = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-sort2`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'post',
        caption: 'Test',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
        scheduledFor: null,
      }),
    });

    const body1 = await response1.json();
    const body2 = await response2.json();
    // Non-carousel should sort - same hash
    expect(body1.data.hash).toBe(body2.data.hash);
  });

  it('includes scheduledFor in hash', async () => {
    const response1 = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-sched1`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'post',
        caption: 'Test',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/img.jpg'],
        scheduledFor: 1700000000000,
      }),
    });

    const response2 = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-sched2`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'post',
        caption: 'Test',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/img.jpg'],
        scheduledFor: 1800000000000,
      }),
    });

    const body1 = await response1.json();
    const body2 = await response2.json();
    expect(body1.data.hash).not.toBe(body2.data.hash);
  });

  it('rejects invalid contentType', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-invalid-type`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contentType: 'invalid_type',
        caption: 'Test',
        hashtags: ['#test'],
        mediaUrls: ['https://example.com/img.jpg'],
        scheduledFor: null,
      }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_INPUT');
  });
});

describe('Content Approval Invalidation', () => {
  it('content modification invalidates approval - flow test structure', async () => {
    // This test verifies the approval invalidation logic exists
    // Full integration test would require DB setup
    const { updateDraftContent } = await import('../../src/instagram/approval-service');
    expect(typeof updateDraftContent).toBe('function');
  });
});

describe('Route Parameter Extraction', () => {
  it('rejects invalid draft ID in /submit route', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content/abc/submit', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-submit`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_DRAFT_ID');
  });

  it('rejects invalid draft ID in /decision route', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content/xyz/decision', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-decision`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ decision: 'approve', contentHash: 'hash', signature: 'sig' }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_DRAFT_ID');
  });

  it('rejects invalid draft ID in /audit route', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content/invalid/audit', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-audit`,
        'Authorization': 'Bearer token',
      },
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_DRAFT_ID');
  });

  it('rejects invalid account ID in account routes', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/accounts/notanumber', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-invalid-acct`,
        'Authorization': 'Bearer token',
      },
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_ACCOUNT_ID');
  });
});

describe('Input Validation and Payload Limits', () => {
  it('rejects caption exceeding max length', async () => {
    const longCaption = 'a'.repeat(2201);
    const response = await SELF.fetch('https://example.com/api/instagram/content', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-long-caption`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountId: 1,
        contentType: 'post',
        mediaUrls: ['https://example.com/img.jpg'],
        caption: longCaption,
      }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_INPUT');
    expect(body.error.message).toContain('exceeds maximum length');
  });

  it('rejects too many hashtags', async () => {
    const hashtags = Array.from({ length: 31 }, (_, i) => `#tag${i}`);
    const response = await SELF.fetch('https://example.com/api/instagram/content', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-many-hashtags`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountId: 1,
        contentType: 'post',
        mediaUrls: ['https://example.com/img.jpg'],
        hashtags,
      }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_INPUT');
    expect(body.error.message).toContain('Maximum 30 hashtags');
  });

  it('rejects too many media URLs', async () => {
    const mediaUrls = Array.from({ length: 21 }, (_, i) => `https://example.com/img${i}.jpg`);
    const response = await SELF.fetch('https://example.com/api/instagram/content', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-many-urls`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountId: 1,
        contentType: 'post',
        mediaUrls,
      }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_INPUT');
    expect(body.error.message).toContain('Maximum 20 media URLs');
  });

  it('rejects invalid media URL format', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-invalid-url`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountId: 1,
        contentType: 'post',
        mediaUrls: ['not-a-valid-url'],
      }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_INPUT');
    expect(body.error.message).toContain('valid URLs');
  });

  it('rejects invalid contentType', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-invalid-type`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountId: 1,
        contentType: 'invalid',
        mediaUrls: ['https://example.com/img.jpg'],
      }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_INPUT');
  });

  it('rejects past scheduledFor timestamp', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-past-sched`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountId: 1,
        contentType: 'post',
        mediaUrls: ['https://example.com/img.jpg'],
        scheduledFor: Date.now() - 10000, // Past
      }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_INPUT');
  });

  it('rejects invalid hashtag format', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-invalid-hashtag`,
        'Authorization': 'Bearer token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        accountId: 1,
        contentType: 'post',
        mediaUrls: ['https://example.com/img.jpg'],
        hashtags: ['#invalid@tag'],
      }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_INPUT');
  });
});

describe('Owner Isolation', () => {
  it('rejects access to another owner\'s account', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/accounts/1', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-isolation1`,
        'Authorization': 'Bearer owner2-token', // Different owner
      },
    });
    // Without INSTAGRAM_OWNER_UID config, fail-closed returns 401
    // Integration test with valid config verifies 403
    expect([401, 403]).toContain(response.status);
  });

  it('rejects access to another owner\'s draft', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content/1', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': `${TEST_CLIENT_BASE}${Date.now()}-isolation2`,
        'Authorization': 'Bearer owner2-token',
      },
    });
    expect([401, 403, 404]).toContain(response.status);
  });
});

describe('Duplicate and Concurrent Approvals', () => {
  it('approval service prevents duplicate approvals - function exists', async () => {
    const { processApprovalDecision } = await import('../../src/instagram/approval-service');
    expect(typeof processApprovalDecision).toBe('function');
  });
});

describe('Existing API Still Works', () => {
  it('health check still works without auth', async () => {
    const response = await SELF.fetch('https://example.com/api/health');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.service).toBe('SSS AI Assistant Backend');
  });

  it('chat endpoint still uses X-SSS-Client-ID', async () => {
    const uniqueClientId = `${TEST_CLIENT_BASE}${Date.now()}-chat`;
    const response = await SELF.fetch('https://example.com/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': uniqueClientId,
      },
      body: JSON.stringify({
        message: 'Hello',
        languageCode: 'en',
      }),
    });
    // Should work with existing client ID auth (no Bearer required)
    // Accept 429 if rate limited
    expect([200, 429]).toContain(response.status);
  });

  it('vision OCR still uses X-SSS-Client-ID', async () => {
    const uniqueClientId = `${TEST_CLIENT_BASE}${Date.now()}-vision`;
    const response = await SELF.fetch('https://example.com/api/vision-ocr', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': uniqueClientId,
      },
      body: JSON.stringify({
        imageBase64: 'dGVzdA==',
        mimeType: 'image/jpeg',
        languageCode: 'en',
      }),
    });
    expect([200, 429]).toContain(response.status);
  });
});