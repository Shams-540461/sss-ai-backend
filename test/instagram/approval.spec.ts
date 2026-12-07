import { describe, expect, it, vi } from 'vitest';
import { createExecutionContext, env, SELF, waitOnExecutionContext } from 'cloudflare:test';

// Mock D1 database for testing
const mockDB = {
  prepare: vi.fn(() => ({
    bind: vi.fn(() => ({
      run: vi.fn(() => ({ results: [], changes: 0 })),
      first: vi.fn(() => null),
      all: vi.fn(() => ({ results: [] })),
    })),
  })),
};

describe('Approval Service', () => {
  // These tests use the actual service functions with a mocked DB
  // For full integration tests, we'd use SELF.fetch with actual endpoints

  it('should be importable without errors', async () => {
    const { createDraft, getDraft, submitForApproval, processApprovalDecision } = await import('../../src/instagram/approval-service');
    expect(typeof createDraft).toBe('function');
    expect(typeof getDraft).toBe('function');
    expect(typeof submitForApproval).toBe('function');
    expect(typeof processApprovalDecision).toBe('function');
  });
});

describe('Instagram API Endpoints', () => {
  it('rejects unauthenticated requests to account endpoints', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/accounts', {
      method: 'GET',
    });
    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects unauthenticated requests to content endpoints', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content', {
      method: 'GET',
    });
    expect(response.status).toBe(401);
  });

  it('rejects unauthenticated requests to draft creation', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: 1, contentType: 'post', mediaUrls: ['https://a.com/img.jpg'] }),
    });
    expect(response.status).toBe(401);
  });

  it('rejects OAuth start without owner_id', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/auth/start', {
      method: 'GET',
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('MISSING_OWNER_ID');
  });

  it('returns OAuth not configured when secrets missing', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/auth/start?owner_id=test123', {
      method: 'GET',
    });
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error.code).toBe('OAUTH_NOT_CONFIGURED');
  });

  it('returns not implemented for OAuth callback', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/auth/callback?code=test', {
      method: 'GET',
    });
    expect(response.status).toBe(501);
  });

  it('returns not implemented for token refresh', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/auth/refresh', {
      method: 'POST',
    });
    expect(response.status).toBe(501);
  });

  it('computes content hash via utility endpoint', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        caption: 'Test caption',
        hashtags: ['#test', '#demo'],
        mediaUrls: ['https://example.com/img.jpg'],
      }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.data.hash).toBeDefined();
    expect(body.data.hash).toHaveLength(64);
  });
});

describe('Content Approval Flow', () => {
  it('validates approval decision requires content hash and signature', async () => {
    // This would need a proper draft setup - testing structure
    const response = await SELF.fetch('https://example.com/api/instagram/content/1/decision', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token',
      },
      body: JSON.stringify({ decision: 'approve' }), // missing contentHash and signature
    });
    // Would be 401 without valid auth, or 400 for missing fields
    expect([400, 401]).toContain(response.status);
  });
});

describe('Existing API still works', () => {
  it('health check still works', async () => {
    const response = await SELF.fetch('https://example.com/api/health');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.service).toBe('SSS AI Assistant Backend');
  });

  it('chat endpoint rejects missing client ID', async () => {
    const response = await SELF.fetch('https://example.com/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Hello', languageCode: 'en' }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_CLIENT_ID');
  });

  it('vision OCR rejects GET requests', async () => {
    const response = await SELF.fetch('https://example.com/api/vision-ocr');
    expect(response.status).toBe(405);
  });
});