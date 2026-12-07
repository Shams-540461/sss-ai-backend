import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createExecutionContext, env as cfEnv, SELF, waitOnExecutionContext } from 'cloudflare:test';

vi.mock('../../src/ai-provider-service', () => ({
  generateAiReply: vi.fn(),
}));

describe('Carousel Generator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should be importable without errors', async () => {
    const { generateCarousel } = await import('../../src/instagram/carousel-generator');
    expect(typeof generateCarousel).toBe('function');
  });

  describe('generateCarousel', () => {
    it('generates carousel with correct structure', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateCarousel } = await import('../../src/instagram/carousel-generator');

      const mockCarousel = {
        coverHeadline: '5 Ways SSS App Boosts Productivity 🚀',
        slides: [
          {
            slideNumber: 1,
            headline: '5 Ways SSS App Boosts Productivity 🚀',
            description: 'Swipe to discover time-saving features',
            visualDescription: 'SSS app logo with swipe indicator',
            onScreenText: 'Swipe left →',
          },
          {
            slideNumber: 2,
            headline: '1. Merge PDFs Instantly',
            description: 'Combine multiple PDFs in one tap',
            visualDescription: 'App screen showing PDF merge',
            onScreenText: 'One tap merge',
          },
          {
            slideNumber: 3,
            headline: '2. OCR Any Language',
            description: 'Extract text in English, Arabic, Urdu, Hindi',
            visualDescription: 'App screen showing OCR result',
            onScreenText: 'Multi-language OCR',
          },
          {
            slideNumber: 4,
            headline: '3. Scan Documents Perfectly',
            description: 'Auto-crop, enhance, save as PDF/JPG',
            visualDescription: 'App screen showing document scanner',
            onScreenText: 'Perfect scans',
          },
          {
            slideNumber: 5,
            headline: 'Download SSS Mobile App Today! 📱',
            description: 'All your document needs in one app',
            visualDescription: 'App store badges + phone with app',
            onScreenText: 'Link in bio 👆',
          },
        ],
        finalCTA: 'Download SSS Mobile App Today! 📱',
        caption: 'Your all-in-one document toolkit. Link in bio! #SSSMobileApp #Productivity SSS Mobile App',
        hashtags: ['#SSSMobileApp', '#Productivity', '#PDFTools', '#OCR', '#DocumentScanner'],
        language: 'en',
      };

      (generateAiReply as any).mockResolvedValue(JSON.stringify(mockCarousel));

      const env = {
        DB: cfEnv.DB,
        GEMINI_API_KEY: 'test-key',
      };

      const result = await generateCarousel(env, {
        accountId: 1,
        topic: 'Productivity features',
        language: 'en',
        slideCount: 5,
        tone: 'enthusiastic',
      });

      expect(result.coverHeadline).toBeDefined();
      expect(result.slides).toHaveLength(5);
      expect(result.slides[0].slideNumber).toBe(1);
      expect(result.slides[4].slideNumber).toBe(5);
      expect(result.finalCTA).toBeDefined();
      expect(result.caption).toContain('SSS Mobile App');
      expect(result.hashtags.length).toBeGreaterThan(0);
    });

    it('handles AI errors', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateCarousel } = await import('../../src/instagram/carousel-generator');
      const { RemoteAiError } = await import('../../src/openai-service');

      (generateAiReply as any).mockRejectedValue(new RemoteAiError('AI_TIMEOUT', 'Timeout'));

      const env = { DB: cfEnv.DB, GEMINI_API_KEY: 'test-key' };

      await expect(generateCarousel(env, { accountId: 1, topic: 'test' })).rejects.toThrow('Timeout');
    });
  });
});

describe('Carousel Generator API Endpoints', () => {
  it('rejects unauthenticated requests', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/generate-carousel', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
      body: JSON.stringify({ accountId: 1, topic: 'test' }),
    });
    expect(response.status).toBe(401);
  });
});