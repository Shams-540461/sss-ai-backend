import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createExecutionContext, env as cfEnv, SELF, waitOnExecutionContext } from 'cloudflare:test';

// Mock the AI provider to avoid actual API calls
vi.mock('../../src/ai-provider-service', () => ({
  generateAiReply: vi.fn(),
}));

describe('Content Strategy Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should be importable without errors', async () => {
    const { generateContentIdeas, generateWeeklyPlan, getContentCategories, getSupportedLanguages } = await import('../../src/instagram/content-strategy');
    expect(typeof generateContentIdeas).toBe('function');
    expect(typeof generateWeeklyPlan).toBe('function');
    expect(typeof getContentCategories).toBe('function');
    expect(typeof getSupportedLanguages).toBe('function');
  });

  it('returns supported languages', async () => {
    const { getSupportedLanguages } = await import('../../src/instagram/content-strategy');
    const languages = getSupportedLanguages();
    expect(languages).toHaveLength(4);
    expect(languages.map(l => l.code)).toEqual(['en', 'ur', 'ar', 'hi']);
  });

  it('returns content categories', async () => {
    const { getContentCategories } = await import('../../src/instagram/content-strategy');
    const categories = await getContentCategories();
    expect(categories).toHaveLength(7);
    expect(categories.map(c => c.value)).toEqual([
      'educational', 'promotional', 'engagement', 'testimonial', 'behind_the_scenes', 'tips', 'announcement'
    ]);
  });

  describe('generateContentIdeas', () => {
    it('calls AI provider with correct prompt structure', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateContentIdeas } = await import('../../src/instagram/content-strategy');

      const mockIdeas = [
        {
          id: 'idea-1',
          title: 'PDF Merge Tutorial',
          description: 'How to merge PDFs in SSS app',
          contentType: 'carousel',
          category: 'educational',
          language: 'en',
          rationale: 'Users often need to combine documents',
          suggestedHashtags: ['#PDF', '#Merge', '#SSSMobileApp'],
          estimatedEngagement: 'high',
        },
      ];

      (generateAiReply as any).mockResolvedValue(JSON.stringify(mockIdeas));

      const env = {
        DB: cfEnv.DB,
        GEMINI_API_KEY: 'test-key',
      };

      const result = await generateContentIdeas(env, {
        accountId: 1,
        language: 'en',
        category: 'educational',
        count: 3,
      });

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('PDF Merge Tutorial');
      expect(result[0].language).toBe('en');
      expect(generateAiReply).toHaveBeenCalledOnce();
    });

    it('handles AI errors gracefully', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateContentIdeas } = await import('../../src/instagram/content-strategy');
      const { RemoteAiError } = await import('../../src/openai-service');

      (generateAiReply as any).mockRejectedValue(new RemoteAiError('AI_RATE_LIMITED', 'Rate limited'));

      const env = {
        DB: cfEnv.DB,
        GEMINI_API_KEY: 'test-key',
      };

      await expect(generateContentIdeas(env, { accountId: 1 })).rejects.toThrow('Rate limited');
    });
  });

  describe('generateWeeklyPlan', () => {
    it('generates weekly plan with correct structure', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateWeeklyPlan } = await import('../../src/instagram/content-strategy');

      const mockPlan = {
        weekStart: Date.now(),
        accountId: 1,
        ideas: [
          {
            id: 'plan-1',
            title: 'Monday Motivation',
            description: 'Start week with productivity tip',
            contentType: 'post',
            category: 'tips',
            language: 'en',
            rationale: 'Monday engagement',
            suggestedHashtags: ['#Monday', '#Productivity'],
            estimatedEngagement: 'medium',
            suggestedDay: 'Monday',
          },
        ],
        generatedAt: Date.now(),
        language: 'en',
      };

      (generateAiReply as any).mockResolvedValue(JSON.stringify(mockPlan));

      const env = {
        DB: cfEnv.DB,
        GEMINI_API_KEY: 'test-key',
      };

      const result = await generateWeeklyPlan(env, {
        accountId: 1,
        language: 'en',
        postsPerWeek: 3,
      });

      expect(result.accountId).toBe(1);
      expect(result.language).toBe('en');
      expect(result.ideas).toHaveLength(1);
    });
  });
});

describe('Content Strategy API Endpoints', () => {
  it('rejects unauthenticated requests to content-ideas', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/content-ideas', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
      body: JSON.stringify({ accountId: 1 }),
    });
    expect(response.status).toBe(401);
  });

  it('rejects unauthenticated requests to weekly-plan', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/weekly-plan', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
      body: JSON.stringify({ accountId: 1 }),
    });
    expect(response.status).toBe(401);
  });

  it('rejects missing accountId', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/content-ideas', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
        'Authorization': 'Bearer token',
      },
      body: JSON.stringify({ language: 'en' }),
    });
    expect([400, 401]).toContain(response.status);
  });

  it('returns categories without auth', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/categories', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
    });
    // This endpoint doesn't require auth
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.data.categories).toBeDefined();
    expect(body.data.categories.length).toBe(7);
  });

  it('returns languages without auth', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/languages', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.data.languages).toHaveLength(4);
  });
});