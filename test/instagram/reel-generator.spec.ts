import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createExecutionContext, env as cfEnv, SELF, waitOnExecutionContext } from 'cloudflare:test';

vi.mock('../../src/ai-provider-service', () => ({
  generateAiReply: vi.fn(),
}));

describe('Reel Generator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should be importable without errors', async () => {
    const { generateReel } = await import('../../src/instagram/reel-generator');
    expect(typeof generateReel).toBe('function');
  });

  describe('generateReel', () => {
    it('generates reel script with correct structure', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateReel } = await import('../../src/instagram/reel-generator');

      const mockReel = {
        concept: 'Show how to scan documents with SSS app',
        hook: 'Stop taking blurry document photos! 📱',
        scenes: [
          {
            sceneNumber: 1,
            description: 'Problem: blurry photo',
            visualDescription: 'Hand holding phone, blurry document',
            durationSeconds: 3,
            voiceoverText: 'Stop taking blurry document photos',
            onScreenText: 'Blurry docs? 😫',
          },
          {
            sceneNumber: 2,
            description: 'Solution: SSS scanner',
            visualDescription: 'Phone screen showing SSS scanner auto-crop',
            durationSeconds: 5,
            voiceoverText: 'SSS Mobile App scans perfectly every time',
            onScreenText: 'Auto-crop magic ✨',
          },
        ],
        voiceoverScript: 'Stop taking blurry document photos. SSS Mobile App scans perfectly every time.',
        onScreenText: ['Blurry docs? 😫', 'Auto-crop magic ✨'],
        caption: 'Scan like a pro with SSS Mobile App! 📱 #DocumentScanner #SSSMobileApp',
        hashtags: ['#SSSMobileApp', '#DocumentScanner', '#Productivity', '#MobileApp'],
        language: 'en',
        estimatedDurationSeconds: 30,
        imageBriefs: [],
      };

      (generateAiReply as any).mockResolvedValue(JSON.stringify(mockReel));

      const env = {
        DB: cfEnv.DB,
        GEMINI_API_KEY: 'test-key',
      };

      const result = await generateReel(env, {
        accountId: 1,
        topic: 'Document scanning',
        language: 'en',
        durationSeconds: 30,
        tone: 'educational',
        includeImageBriefs: false,
      });

      expect(result.concept).toBeDefined();
      expect(result.hook).toBeDefined();
      expect(result.scenes).toHaveLength(2);
      expect(result.voiceoverScript).toBeDefined();
      expect(result.onScreenText).toHaveLength(2);
      expect(result.caption).toContain('SSS Mobile App');
      expect(result.hashtags.length).toBeGreaterThan(0);
      expect(result.estimatedDurationSeconds).toBe(30);
    });

    it('handles AI errors', async () => {
      const { generateAiReply } = await import('../../src/ai-provider-service');
      const { generateReel } = await import('../../src/instagram/reel-generator');
      const { RemoteAiError } = await import('../../src/openai-service');

      (generateAiReply as any).mockRejectedValue(new RemoteAiError('AI_RATE_LIMITED', 'Rate limited'));

      const env = { DB: cfEnv.DB, GEMINI_API_KEY: 'test-key' };

      await expect(generateReel(env, { accountId: 1, topic: 'test' })).rejects.toThrow('Rate limited');
    });
  });
});

describe('Reel Generator API Endpoints', () => {
  it('rejects unauthenticated requests', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/ai/generate-reel', {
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