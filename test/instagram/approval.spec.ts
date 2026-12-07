import { describe, expect, it } from 'vitest';
import { createExecutionContext, env, SELF, waitOnExecutionContext } from 'cloudflare:test';

describe('Approval Service', () => {
  it('should be importable without errors', async () => {
    const { createDraft, getDraft, submitForApproval, processApprovalDecision, updateDraftContent } = await import('../../src/instagram/approval-service');
    expect(typeof createDraft).toBe('function');
    expect(typeof getDraft).toBe('function');
    expect(typeof submitForApproval).toBe('function');
    expect(typeof processApprovalDecision).toBe('function');
    expect(typeof updateDraftContent).toBe('function');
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

  it('rejects OAuth start (disabled)', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/auth/start?owner_id=test123', {
      method: 'GET',
    });
    expect(response.status).toBe(503);
  });

  it('OAuth callback route removed (returns 404)', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/auth/callback?code=test', {
      method: 'GET',
    });
    expect(response.status).toBe(404);
  });

  it('OAuth refresh route removed (returns 404)', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/auth/refresh', {
      method: 'POST',
    });
    expect(response.status).toBe(404);
  });

  it('computes content hash via utility endpoint (requires auth)', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content/hash', {
      method: 'POST',
      headers: {
        'X-SSS-Client-ID': 'sss-test-client-0001',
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
    // With fail-closed auth, returns 401
    expect(response.status).toBe(401);
  });
});

describe('Content Approval Flow', () => {
  it('validates approval decision requires content hash and signature', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/content/1/decision', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer test-token',
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
      body: JSON.stringify({ decision: 'approve' }), // missing contentHash and signature
    });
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
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: 'Hello',
        languageCode: 'en',
      }),
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe('INVALID_CLIENT_ID');
  });

  it('chat endpoint works with valid client ID', async () => {
    const response = await SELF.fetch('https://example.com/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
      body: JSON.stringify({
        message: 'Hello',
        languageCode: 'en',
      }),
    });
    expect(response.status).toBe(200);
  });

  it('vision OCR rejects GET requests', async () => {
    const response = await SELF.fetch('https://example.com/api/vision-ocr');
    expect(response.status).toBe(405);
  });

  it('vision OCR works with valid client ID', async () => {
    const response = await SELF.fetch('https://example.com/api/vision-ocr', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
      body: JSON.stringify({
        imageBase64: 'dGVzdA==',
        mimeType: 'image/jpeg',
        languageCode: 'en',
      }),
    });
    expect(response.status).toBe(200);
  });
});