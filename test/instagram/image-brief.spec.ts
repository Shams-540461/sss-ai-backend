import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createExecutionContext, env as cfEnv, SELF, waitOnExecutionContext } from 'cloudflare:test';

vi.mock('../../src/ai-provider-service', () => ({
  generateAiReply: vi.fn(),
}));

describe('Image Brief Generator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should be importable without errors', async () => {
    const { generateImageBrief, imageGenerationRegistry } = await import('../../src/instagram/image-brief');
    expect(typeof generateImageBrief).toBe('function');
    expect(imageGenerationRegistry).toBeDefined();
  });

  describe('generateImageBrief', () => {
    it('generates image brief with correct structure', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateImageBrief } = await import('../../src/instagram/image-brief');

      const mockBrief = {
        visualConcept: 'Professional app marketing shot',
        mainSubject: 'Smartphone with SSS app showing PDF merge',
        background: 'Clean minimal desk',
        brandStyle: 'SSS blue/teal colors, subtle logo',
        textOverlaySuggestions: ['Merge PDFs Free', 'Try Now'],
        aspectRatio: '4:5',
        imageGenerationPrompt: 'Professional product photo of smartphone showing SSS Mobile App PDF merge feature, clean modern aesthetic, 4:5 aspect ratio',
        contentType: 'post',
        language: 'en',
      };

      (generateAiReply as any).mockResolvedValue(JSON.stringify(mockBrief));

      const env = {
        DB: cfEnv.DB,
        GEMINI_API_KEY: 'test-key',
      };

      const result = await generateImageBrief(env, {
        accountId: 1,
        contentType: 'post',
        concept: 'PDF merge feature showcase',
        language: 'en',
      });

      expect(result.visualConcept).toBeDefined();
      expect(result.mainSubject).toBeDefined();
      expect(result.aspectRatio).toBe('4:5');
      expect(result.imageGenerationPrompt).toBeDefined();
      expect(result.contentType).toBe('post');
      expect(result.language).toBe('en');
    });

    it('uses correct aspect ratio per content type', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateImageBrief } = await import('../../src/instagram/image-brief');

      const mockBrief = {
        visualConcept: 'Reel scene',
        mainSubject: 'Phone recording reel',
        background: 'Bright studio',
        brandStyle: 'SSS colors',
        textOverlaySuggestions: ['Watch Now'],
        aspectRatio: '9:16',
        imageGenerationPrompt: 'Reel thumbnail',
        contentType: 'reel',
        language: 'en',
      };

      (generateAiReply as any).mockResolvedValue(JSON.stringify(mockBrief));

      const env = { DB: cfEnv.DB, GEMINI_API_KEY: 'test-key' };

      const result = await generateImageBrief(env, {
        accountId: 1,
        contentType: 'reel',
        concept: 'Reel about scanning',
        language: 'en',
      });

      expect(result.aspectRatio).toBe('9:16');
    });

    it('handles AI errors', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateImageBrief } = await import('../../src/instagram/image-brief');
      const { RemoteAiError } = await import('../../src/openai-service');

      (generateAiReply as any).mockRejectedValue(new RemoteAiError('AI_PROVIDER_UNAVAILABLE', 'Unavailable'));

      const env = { DB: cfEnv.DB, GEMINI_API_KEY: 'test-key' };

      await expect(generateImageBrief(env, { accountId: 1, contentType: 'post', concept: 'test' })).rejects.toThrow('Unavailable');
    });
  });

  describe('Image Generation Registry', () => {
    it('can register and retrieve providers', async () => {
      const { imageGenerationRegistry, ImageGenerationProvider } = await import('../../src/instagram/image-brief');

      const mockProvider: ImageGenerationProvider = {
        name: 'test-provider',
        generate: vi.fn().mockResolvedValue({ imageUrl: 'https://example.com/image.png', provider: 'test-provider' }),
        isAvailable: vi.fn().mockReturnValue(true),
      };

      imageGenerationRegistry.register(mockProvider);
      const retrieved = imageGenerationRegistry.get('test-provider');
      expect(retrieved).toBe(mockProvider);

      const available = imageGenerationRegistry.getAvailable();
      expect(available).toContain(mockProvider);
    });
  });
});

describe('Image Brief API Endpoints', () => {
  it('rejects unauthenticated requests', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/image-brief', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
      body: JSON.stringify({ accountId: 1, contentType: 'post', concept: 'test' }),
    });
    expect(response.status).toBe(401);
  });

  it('rejects missing concept', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/image-brief', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
        'Authorization': 'Bearer token',
      },
      body: JSON.stringify({ accountId: 1, contentType: 'post' }),
    });
    expect([400, 401]).toContain(response.status);
  });

  it('rejects invalid contentType', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/image-brief', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
        'Authorization': 'Bearer token',
      },
      body: JSON.stringify({ accountId: 1, contentType: 'invalid', concept: 'test' }),
    });
    expect([400, 401]).toContain(response.status);
  });
});