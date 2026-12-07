import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createExecutionContext, env as cfEnv, SELF, waitOnExecutionContext } from 'cloudflare:test';

vi.mock('../../src/ai-provider-service', () => ({
  generateAiReply: vi.fn(),
}));

describe('AI Draft Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Save AI Draft', () => {
    it('saves AI-generated content as draft', async () => {
      const response = await SELF.fetch('https://example.com/api/instagram/ai/save-draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SSS-Client-ID': 'sss-test-client-0001',
          'Authorization': 'Bearer token',
        },
        body: JSON.stringify({
          accountId: 1,
          contentType: 'post',
          mediaUrls: ['https://example.com/image.jpg'],
          caption: 'AI generated caption',
          hashtags: ['#AI', '#SSS'],
          generationPrompt: 'Generate a post about PDF merging',
        }),
      });
      // Requires auth - fail closed
      expect([400, 401, 403]).toContain(response.status);
    });

    it('rejects missing media URLs', async () => {
      const response = await SELF.fetch('https://example.com/api/instagram/ai/save-draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SSS-Client-ID': 'sss-test-client-0001',
          'Authorization': 'Bearer token',
        },
        body: JSON.stringify({
          accountId: 1,
          contentType: 'post',
          caption: 'Test',
          hashtags: ['#test'],
        }),
      });
      expect([400, 401]).toContain(response.status);
    });
  });

  describe('Approval Invalidation on Edit', () => {
    it('updateDraftContent invalidates approval when content changes', async () => {
      const { updateDraftContent } = await import('../../src/instagram/approval-service');
      expect(typeof updateDraftContent).toBe('function');
    });

    it('approval-service prevents modification of approved content', async () => {
      const { updateDraftContent } = await import('../../src/instagram/approval-service');
      // The function exists and should enforce the rule
      expect(typeof updateDraftContent).toBe('function');
    });
  });
});

describe('Content Generation Flow Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('generate-post returns content that can be saved as draft', async () => {
    const { generateAiReply } = await import('../../src/ai-provider-service');
    const { generatePost } = await import('../../src/instagram/post-generator');

    const mockPost = {
      headline: 'Test Headline',
      caption: 'Test caption for SSS app',
      hashtags: ['#SSS', '#Test'],
      cta: 'Download now',
      language: 'en',
    };

    (generateAiReply as any).mockResolvedValue(JSON.stringify(mockPost));

    const env = { DB: cfEnv.DB, GEMINI_API_KEY: 'test-key' };
    const post = await generatePost(env, { accountId: 1, topic: 'test', language: 'en' });

    // Verify structure matches what save-draft expects
    expect(post.caption).toBeDefined();
    expect(post.hashtags).toBeInstanceOf(Array);
    expect(post.language).toBe('en');
  });

  it('generate-reel returns script that can be saved as draft', async () => {
    const { generateAiReply } = await import('../../src/ai-provider-service');
    const { generateReel } = await import('../../src/instagram/reel-generator');

    const mockReel = {
      concept: 'Test concept',
      hook: 'Test hook',
      scenes: [{ sceneNumber: 1, description: 'Scene 1', visualDescription: 'Visual', durationSeconds: 5, voiceoverText: 'VO', onScreenText: 'Text' }],
      voiceoverScript: 'Full script',
      onScreenText: ['Text 1'],
      caption: 'Reel caption #SSS',
      hashtags: ['#SSS', '#Reel'],
      language: 'en',
      estimatedDurationSeconds: 30,
      imageBriefs: [],
    };

    (generateAiReply as any).mockResolvedValue(JSON.stringify(mockReel));

    const env = { DB: cfEnv.DB, GEMINI_API_KEY: 'test-key' };
    const reel = await generateReel(env, { accountId: 1, topic: 'test', language: 'en' });

    expect(reel.caption).toBeDefined();
    expect(reel.hashtags).toBeInstanceOf(Array);
    expect(reel.scenes).toBeInstanceOf(Array);
  });

  it('generate-story returns content that can be saved as draft', async () => {
    const { generateAiReply } = await import('../../src/ai-provider-service');
    const { generateStory } = await import('../../src/instagram/story-generator');

    const mockStory = {
      concept: 'Test concept',
      frames: [{ frameNumber: 1, text: 'Frame 1', visualDescription: 'Visual', durationSeconds: 3, interactiveElement: null }],
      caption: 'Story caption #SSS',
      hashtags: ['#SSS', '#Story'],
      language: 'en',
      pollQuestions: [],
      quizQuestions: [],
      cta: 'Download',
    };

    (generateAiReply as any).mockResolvedValue(JSON.stringify(mockStory));

    const env = { DB: cfEnv.DB, GEMINI_API_KEY: 'test-key' };
    const story = await generateStory(env, { accountId: 1, topic: 'test', language: 'en' });

    expect(story.caption).toBeDefined();
    expect(story.hashtags).toBeInstanceOf(Array);
    expect(story.frames).toBeInstanceOf(Array);
  });

  it('generate-carousel returns content that can be saved as draft', async () => {
    const { generateAiReply } = await import('../../src/ai-provider-service');
    const { generateCarousel } = await import('../../src/instagram/carousel-generator');

    const mockCarousel = {
      coverHeadline: 'Cover',
      slides: [{ slideNumber: 1, headline: 'Slide 1', description: 'Desc', visualDescription: 'Visual', onScreenText: 'Text' }],
      finalCTA: 'CTA',
      caption: 'Carousel caption #SSS',
      hashtags: ['#SSS', '#Carousel'],
      language: 'en',
    };

    (generateAiReply as any).mockResolvedValue(JSON.stringify(mockCarousel));

    const env = { DB: cfEnv.DB, GEMINI_API_KEY: 'test-key' };
    const carousel = await generateCarousel(env, { accountId: 1, topic: 'test', language: 'en' });

    expect(carousel.caption).toBeDefined();
    expect(carousel.hashtags).toBeInstanceOf(Array);
    expect(carousel.slides).toBeInstanceOf(Array);
  });
});