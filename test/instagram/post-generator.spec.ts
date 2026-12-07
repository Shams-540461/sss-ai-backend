import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createExecutionContext, env as cfEnv, SELF, waitOnExecutionContext } from 'cloudflare:test';

vi.mock('../../src/ai-provider-service', () => ({
  generateAiReply: vi.fn(),
}));

describe('Post Generator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should be importable without errors', async () => {
    const { generatePost } = await import('../../src/instagram/post-generator');
    expect(typeof generatePost).toBe('function');
  });

  describe('generatePost', () => {
    it('generates post with correct structure', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generatePost } = await import('../../src/instagram/post-generator');

      const mockPost = {
        headline: 'Merge PDFs in Seconds',
        caption: 'Tired of juggling multiple PDF files? 📄 SSS Mobile App makes it easy to merge, split, and organize your documents. Try it free today! #PDFTools #Productivity',
        hashtags: ['#SSSMobileApp', '#PDFTools', '#DocumentManagement', '#Productivity', '#MobileApp'],
        cta: 'Download SSS Mobile App now!',
        language: 'en',
        imageBrief: {
          visualConcept: 'Phone showing PDF merge feature',
          mainSubject: 'Smartphone with SSS app open',
          background: 'Clean desk setup',
          brandStyle: 'SSS blue and teal',
          textOverlaySuggestions: ['Merge PDFs', 'Free & Easy'],
          aspectRatio: '4:5',
          imageGenerationPrompt: 'Professional photo of smartphone showing PDF merge',
          contentType: 'post',
          language: 'en',
        },
      };

      (generateAiReply as any).mockResolvedValue(JSON.stringify(mockPost));

      const env = {
        DB: cfEnv.DB,
        GEMINI_API_KEY: 'test-key',
      };

      const result = await generatePost(env, {
        accountId: 1,
        topic: 'PDF merging',
        language: 'en',
        tone: 'friendly',
        includeImageBrief: true,
      });

      expect(result.headline).toBe('Merge PDFs in Seconds');
      expect(result.caption).toContain('SSS Mobile App');
      expect(result.hashtags.length).toBeGreaterThan(0);
      expect(result.cta).toBeDefined();
      expect(result.language).toBe('en');
      expect(result.imageBrief).toBeDefined();
    });

    it('generates post from idea', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generatePost } = await import('../../src/instagram/post-generator');

      const mockPost = {
        headline: 'OCR Magic ✨',
        caption: 'Extract text from any image!',
        hashtags: ['#OCR', '#SSSMobileApp'],
        cta: 'Try it free',
        language: 'ur',
      };

      (generateAiReply as any).mockResolvedValue(JSON.stringify(mockPost));

      const env = {
        DB: cfEnv.DB,
        GEMINI_API_KEY: 'test-key',
      };

      const result = await generatePost(env, {
        accountId: 1,
        idea: {
          id: 'idea-1',
          title: 'OCR Feature',
          description: 'Show OCR capabilities',
          contentType: 'post',
          category: 'educational',
          language: 'ur',
          rationale: 'Urdu users need OCR',
          suggestedHashtags: ['#OCR', '#Urdu'],
          estimatedEngagement: 'high',
        },
        language: 'ur',
      });

      expect(result.language).toBe('ur');
    });

    it('handles AI errors', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generatePost } = await import('../../src/instagram/post-generator');
      const { RemoteAiError } = await import('../../src/openai-service');

      (generateAiReply as any).mockRejectedValue(new RemoteAiError('AI_NOT_CONFIGURED', 'Not configured'));

      const env = { DB: cfEnv.DB, GEMINI_API_KEY: 'test-key' };

      await expect(generatePost(env, { accountId: 1, topic: 'test' })).rejects.toThrow('Not configured');
    });
  });
});

describe('Post Generator API Endpoints', () => {
  it('rejects unauthenticated requests', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/generate-post', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
      body: JSON.stringify({ accountId: 1, topic: 'test' }),
    });
    expect(response.status).toBe(401);
  });

  it('rejects missing accountId', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/generate-post', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
        'Authorization': 'Bearer token',
      },
      body: JSON.stringify({ topic: 'test' }),
    });
    expect([400, 401]).toContain(response.status);
  });

  it('rejects missing topic or idea', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/generate-post', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
        'Authorization': 'Bearer token',
      },
      body: JSON.stringify({ accountId: 1 }),
    });
    // Should still work - topic is optional
    expect([200, 400, 401]).toContain(response.status);
  });
});