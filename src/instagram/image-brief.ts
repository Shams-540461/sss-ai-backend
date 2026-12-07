/**
 * Image Brief Generator - Creates structured image briefs for AI image generation.
 * Modular design allows integration with any image generation provider (DALL-E, Midjourney, Stable Diffusion, etc.)
 */

import type { AiProviderEnvironment } from '../ai-provider-service';
import { parseJSONResponse } from './json-parser';
import type {
  ImageBrief,
  GenerateImageBriefRequest,
  SupportedLanguage,
  InstagramContentType,
} from './types';

const SSS_BRAND_STYLE = `
Shams Smart Services (SSS) Brand Style Guide:

VISUAL IDENTITY:
- Primary Colors: Deep Blue (#1E3A8A), Teal (#0D9488), White (#FFFFFF)
- Secondary Colors: Amber (#F59E0B) for accents, Green (#10B981) for success
- Typography: Clean, modern sans-serif (Inter, Roboto, or system fonts)
- Logo: SSS monogram + "Shams Smart Services" wordmark
- App Icon: Blue gradient background with white SSS symbol

BRAND PERSONALITY:
- Professional yet approachable
- Tech-forward but human-centered
- Trustworthy, reliable, efficient
- Multicultural, inclusive (South Asia + Middle East focus)

IMAGE STYLE:
- Clean, uncluttered compositions
- Real mobile devices showing app UI
- Diverse hands/people using the app
- Soft natural lighting
- Subtle gradients and depth
- Minimal text overlays (app UI speaks for itself)
- Aspect ratios: 1:1 (feed), 4:5 (portrait), 9:16 (stories/reels), 16:9 (landscape)

CULTURAL CONSIDERATIONS:
- Arabic/Urdu: RTL layout awareness, appropriate imagery
- Hindi: Devanagari script support in overlays
- Religious sensitivity (no inappropriate imagery during Ramadan, etc.)
- Regional diversity in people representation
`;

const ASPECT_RATIOS: Record<InstagramContentType, '1:1' | '4:5' | '9:16' | '16:9'> = {
  post: '4:5',
  reel: '9:16',
  carousel: '1:1',
  story: '9:16',
};

function buildImageBriefPrompt(request: GenerateImageBriefRequest, language: SupportedLanguage): string {
  const langNames: Record<SupportedLanguage, string> = {
    en: 'English',
    ur: 'Urdu',
    ar: 'Arabic',
    hi: 'Hindi',
  };

  const aspectRatio = ASPECT_RATIOS[request.contentType];

  return `
${SSS_BRAND_STYLE}

TASK: Create a detailed image generation brief for SSS Instagram content.

CONTENT TYPE: ${request.contentType} (aspect ratio: ${aspectRatio})
CONCEPT: ${request.concept}
LANGUAGE: ${langNames[language]} (${language})
${request.subject ? `MAIN SUBJECT: ${request.subject}` : ''}
${request.stylePreferences ? `STYLE PREFERENCES: ${request.stylePreferences}` : ''}

REQUIREMENTS:
- Visual concept: Overall mood and composition
- Main subject: What's the focus (phone with app, hands, documents, etc.)
- Background: Setting/environment
- Brand style: How to incorporate SSS branding (colors, logo, app UI)
- Text overlay suggestions: Specific text for overlays in ${langNames[language]} (max 3 short phrases)
- Aspect ratio: ${aspectRatio}
- Image generation prompt: Detailed prompt ready for DALL-E/Midjourney/Stable Diffusion
- Must be culturally appropriate for ${langNames[language]} audience
- No text in languages other than ${langNames[language]} and English
- Show actual SSS app features where relevant
- Professional, high-quality aesthetic

OUTPUT FORMAT (JSON):
{
  "visualConcept": "Overall visual concept description",
  "mainSubject": "Primary subject of the image",
  "background": "Background/setting description",
  "brandStyle": "How to apply SSS brand style",
  "textOverlaySuggestions": ["Overlay text 1 in ${language}", "Overlay text 2 in ${language}"],
  "aspectRatio": "${aspectRatio}",
  "imageGenerationPrompt": "Complete detailed prompt for image generation AI",
  "contentType": "${request.contentType}",
  "language": "${language}"
}

Return ONLY valid JSON. No markdown, no explanations.
`;
}

async function callAI(prompt: string, env: AiProviderEnvironment, language: SupportedLanguage): Promise<string> {
  const { generateAiReply } = await import('../ai-provider-service');
  const request = {
    message: prompt,
    languageCode: language,
    history: [],
  };
  return generateAiReply(request, env);
}

export interface ImageBriefGeneratorEnvironment extends AiProviderEnvironment {}

export async function generateImageBrief(
  env: ImageBriefGeneratorEnvironment,
  request: GenerateImageBriefRequest
): Promise<ImageBrief> {
  const language = request.language ?? 'en';
  const prompt = buildImageBriefPrompt(request, language);
  const response = await callAI(prompt, env, language);
  const result = parseJSONResponse<ImageBrief>(response);

  // Validate and sanitize
  const aspectRatio = ASPECT_RATIOS[request.contentType];
  const textOverlays = Array.isArray(result.textOverlaySuggestions)
    ? result.textOverlaySuggestions.slice(0, 3)
    : [];

  return {
    visualConcept: result.visualConcept || `SSS ${request.contentType} visual`,
    mainSubject: result.mainSubject || 'Mobile phone with SSS app',
    background: result.background || 'Clean gradient background',
    brandStyle: result.brandStyle || 'SSS brand colors: deep blue, teal, white',
    textOverlaySuggestions: textOverlays,
    aspectRatio,
    imageGenerationPrompt: result.imageGenerationPrompt || `Professional mobile app marketing image for SSS Mobile App, ${request.concept}, ${aspectRatio} aspect ratio, clean modern style`,
    contentType: request.contentType,
    language,
  };
}

/**
 * Generate image briefs for multiple content pieces at once
 */
export async function generateImageBriefsBatch(
  env: ImageBriefGeneratorEnvironment,
  requests: GenerateImageBriefRequest[]
): Promise<ImageBrief[]> {
  const briefs: ImageBrief[] = [];
  for (const request of requests) {
    try {
      const brief = await generateImageBrief(env, request);
      briefs.push(brief);
    } catch (error) {
      console.error(`Failed to generate image brief for ${request.contentType}:`, error);
      // Add fallback brief
      briefs.push(createFallbackBrief(request));
    }
  }
  return briefs;
}

function createFallbackBrief(request: GenerateImageBriefRequest): ImageBrief {
  const aspectRatio = ASPECT_RATIOS[request.contentType];
  const langNames: Record<SupportedLanguage, string> = {
    en: 'English', ur: 'Urdu', ar: 'Arabic', hi: 'Hindi',
  };
  const language = request.language ?? 'en';

  return {
    visualConcept: `Professional ${request.contentType} image for SSS Mobile App`,
    mainSubject: 'Smartphone displaying SSS Mobile App interface',
    background: 'Clean gradient background with SSS brand colors',
    brandStyle: 'SSS brand colors: Deep blue (#1E3A8A), Teal (#0D9488), White. Subtle logo placement.',
    textOverlaySuggestions: [
      `SSS Mobile App`,
      `Download Now`,
      langNames[language] === 'English' ? 'All-in-One Document Tool' : 'Complete Document Solution',
    ],
    aspectRatio,
    imageGenerationPrompt: `Professional mobile app marketing image for SSS Mobile App showing ${request.concept}, smartphone with app UI visible, clean modern aesthetic, ${aspectRatio} aspect ratio, deep blue and teal color scheme, high quality, commercial photography style`,
    contentType: request.contentType,
    language,
  };
}

/**
 * Provider-agnostic interface for future image generation integration
 * Implement this interface when adding DALL-E, Midjourney, Stable Diffusion, etc.
 */
export interface ImageGenerationProvider {
  name: string;
  generate(brief: ImageBrief): Promise<{ imageUrl: string; provider: string; metadata?: Record<string, any> }>;
  isAvailable(): boolean;
}

/**
 * Registry for image generation providers
 * Add providers here when credentials/configuration available
 */
export class ImageGenerationRegistry {
  private providers: Map<string, ImageGenerationProvider> = new Map();

  register(provider: ImageGenerationProvider): void {
    this.providers.set(provider.name, provider);
  }

  get(name: string): ImageGenerationProvider | undefined {
    return this.providers.get(name);
  }

  getAvailable(): ImageGenerationProvider[] {
    return Array.from(this.providers.values()).filter(p => p.isAvailable());
  }

  async generateWithFirstAvailable(brief: ImageBrief): Promise<{ imageUrl: string; provider: string } | null> {
    const available = this.getAvailable();
    for (const provider of available) {
      try {
        return await provider.generate(brief);
      } catch (error) {
        console.error(`Provider ${provider.name} failed:`, error);
        continue;
      }
    }
    return null;
  }
}

export const imageGenerationRegistry = new ImageGenerationRegistry();