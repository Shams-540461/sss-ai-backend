import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createExecutionContext, env as cfEnv, SELF, waitOnExecutionContext } from 'cloudflare:test';

vi.mock('../../src/ai-provider-service', () => ({
  generateAiReply: vi.fn(),
}));

describe('Story Generator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should be importable without errors', async () => {
    const { generateStory } = await import('../../src/instagram/story-generator');
    expect(typeof generateStory).toBe('function');
  });

  describe('generateStory', () => {
    it('generates story with correct structure', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateStory } = await import('../../src/instagram/story-generator');

      const mockStory = {
        concept: '3 ways SSS app saves time',
        frames: [
          {
            frameNumber: 1,
            text: '3 Time-Saving Features',
            visualDescription: 'SSS app logo with number 3',
            durationSeconds: 3,
            interactiveElement: null,
          },
          {
            frameNumber: 2,
            text: '1. Instant PDF Merge',
            visualDescription: 'App screen showing PDF merge',
            durationSeconds: 4,
            interactiveElement: 'poll',
          },
          {
            frameNumber: 3,
            text: 'Which feature do you need most?',
            visualDescription: 'Poll sticker overlay',
            durationSeconds: 5,
            interactiveElement: 'poll',
          },
        ],
        caption: 'Save time with SSS Mobile App! ⏰',
        hashtags: ['#SSSMobileApp', '#Productivity', '#TimeSaving'],
        language: 'en',
        pollQuestions: ['Which feature?', 'PDF Merge or OCR?'],
        quizQuestions: [],
        cta: 'Download now - link in bio!',
      };

      (generateAiReply as any).mockResolvedValue(JSON.stringify(mockStory));

      const env = {
        DB: cfEnv.DB,
        GEMINI_API_KEY: 'test-key',
      };

      const result = await generateStory(env, {
        accountId: 1,
        topic: 'Time-saving features',
        language: 'en',
        frameCount: 3,
        includeInteractive: true,
        tone: 'friendly',
      });

      expect(result.concept).toBeDefined();
      expect(result.frames).toHaveLength(3);
      expect(result.caption).toContain('SSS Mobile App');
      expect(result.hashtags.length).toBeGreaterThan(0);
      expect(result.cta).toBeDefined();
      expect(result.pollQuestions).toBeDefined();
    });

    it('handles AI errors', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateStory } = await import('../../src/instagram/story-generator');
      const { RemoteAiError } = await import('../../src/openai-service');

      (generateAiReply as any).mockRejectedValue(new RemoteAiError('AI_QUOTA_EXCEEDED', 'Quota exceeded'));

      const env = { DB: cfEnv.DB, GEMINI_API_KEY: 'test-key' };

      await expect(generateStory(env, { accountId: 1, topic: 'test' })).rejects.toThrow('Quota exceeded');
    });
  });
});

describe('Story Generator API Endpoints', () => {
  it('rejects unauthenticated requests', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/generate-story', {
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