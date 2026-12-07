/**
 * Carousel Generator - Creates Instagram Carousel post content for SSS.
 * Generates slide-by-slide content with cover headline, descriptions, and final CTA.
 */

import type { AiProviderEnvironment } from '../ai-provider-service';
import { parseJSONResponse } from './json-parser';
import type {
  CarouselContent,
  CarouselSlide,
  GenerateCarouselRequest,
  SupportedLanguage,
} from './types';

const SSS_CAROUSEL_CONTEXT = `
Shams Smart Services (SSS) Mobile App - Instagram Carousel Generation

APP: SSS Mobile App (@sss.mobile.app)
SERVICES: PDF Suite, OCR Scanner (En/Ar/Ur/Hi), QR Tools, Document Scanner, Passport Photo Maker, Digital Services

CAROUSEL BEST PRACTICES:
- Cover slide: Hook + headline (stops scroll)
- 3-10 slides (optimal: 5-7)
- Each slide: One key point/step/feature
- Visual consistency across slides
- Progressive disclosure (build curiosity)
- Last slide: Strong CTA + brand reminder
- Swipe-left instruction on cover
- Text readable on mobile (min 24pt equivalent)
- 1:1 or 4:5 aspect ratio

BRAND VOICE: Helpful, practical, trustworthy, tech-savvy but accessible, multilingual, problem-solving
`;

function buildCarouselPrompt(request: GenerateCarouselRequest, language: SupportedLanguage): string {
  const langNames: Record<SupportedLanguage, string> = {
    en: 'English',
    ur: 'Urdu',
    ar: 'Arabic',
    hi: 'Hindi',
  };

  const toneDescriptions: Record<string, string> = {
    professional: 'Professional, authoritative, structured',
    friendly: 'Warm, approachable, conversational',
    enthusiastic: 'Energetic, exciting, engaging',
    educational: 'Clear, instructional, step-by-step',
  };

  const tone = request.tone ?? 'educational';
  const slideCount = Math.min(Math.max(request.slideCount ?? 5, 3), 10);

  let contentSource = '';
  if (request.idea) {
    contentSource = `BASED ON THIS IDEA:
Title: ${request.idea.title}
Description: ${request.idea.description}
Category: ${request.idea.category}
Rationale: ${request.idea.rationale}
`;
  } else if (request.topic) {
    contentSource = `TOPIC: ${request.topic}`;
  } else {
    contentSource = 'GENERAL: Create an educational carousel about SSS Mobile App';
  }

  return `
${SSS_CAROUSEL_CONTEXT}

TASK: Create an Instagram Carousel post for @sss.mobile.app.

LANGUAGE: ${langNames[language]} (${language})
TONE: ${toneDescriptions[tone]}
SLIDES: ${slideCount} (including cover and CTA slide)
${contentSource}

REQUIREMENTS:
- Write in ${langNames[language]}
- Slide 1 (Cover): Hook headline + "Swipe left →" indicator
- Slides 2-${slideCount - 1}: Content slides - one key point each
- Slide ${slideCount} (Final): CTA + brand + "Follow @sss.mobile.app"
- Each content slide: Headline + description + visual description
- On-screen text suggestions for each slide
- Progressive narrative (each slide builds on previous)
- Show app screenshots/UI where relevant
- Practical value for ${langNames[language]} audience
- Cultural sensitivity
- 5-15 hashtags for caption
- Caption complements carousel (not duplicate)

OUTPUT FORMAT (JSON):
{
  "coverHeadline": "Hook headline for cover slide (under 60 chars)",
  "slides": [
    {
      "slideNumber": 1,
      "headline": "Cover headline",
      "description": "Cover description",
      "visualDescription": "Cover visual - app logo, tagline, swipe indicator",
      "onScreenText": "Swipe left to discover →"
    },
    {
      "slideNumber": 2,
      "headline": "Slide 2 headline",
      "description": "Slide 2 description",
      "visualDescription": "Slide 2 visual - app screen, graphic",
      "onScreenText": "Key text overlay"
    }
  ],
  "finalCTA": "Final slide CTA text",
  "caption": "Carousel caption with hashtags and CTA",
  "hashtags": ["#SSSMobileApp", "#Carousel", "#Productivity"],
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

export interface CarouselGeneratorEnvironment extends AiProviderEnvironment {}

export async function generateCarousel(
  env: CarouselGeneratorEnvironment,
  request: GenerateCarouselRequest
): Promise<CarouselContent> {
  const language = request.language ?? 'en';
  const prompt = buildCarouselPrompt(request, language);
  const response = await callAI(prompt, env, language);
  const result = parseJSONResponse<CarouselContent>(response);

  // Validate and sanitize
  const slides = Array.isArray(result.slides) ? result.slides.map((s, i) => ({
    slideNumber: s.slideNumber ?? i + 1,
    headline: s.headline?.slice(0, 80) || `Slide ${i + 1}`,
    description: s.description?.slice(0, 300) || '',
    visualDescription: s.visualDescription || '',
    onScreenText: s.onScreenText?.slice(0, 100),
  })) : [];

  const hashtags = Array.isArray(result.hashtags) ? result.hashtags.slice(0, 15) : [];
  const caption = result.caption?.slice(0, 2200) || 'Swipe to learn more about SSS Mobile App!';
  const coverHeadline = result.coverHeadline?.slice(0, 60) || 'SSS Mobile App';
  const finalCTA = result.finalCTA?.slice(0, 150) || 'Download SSS Mobile App today!';

  return {
    coverHeadline,
    slides,
    finalCTA,
    caption,
    hashtags,
    language,
  };
}