/**
 * Post Generator - Creates Instagram post content for SSS.
 * Generates captions, headlines, CTAs, hashtags, and optional image briefs.
 */

import type { AiProviderEnvironment } from '../ai-provider-service';
import { parseJSONResponse } from './json-parser';
import type {
  PostContent,
  GeneratePostRequest,
  SupportedLanguage,
  InstagramContentType,
  ImageBrief,
} from './types';

const SSS_POST_CONTEXT = `
Shams Smart Services (SSS) Mobile App - Instagram Post Generation

APP: SSS Mobile App (@sss.mobile.app)
SERVICES: PDF Suite, OCR Scanner (En/Ar/Ur/Hi), QR Tools, Document Scanner, Passport Photo Maker, Digital Services

BRAND VOICE: Helpful, practical, trustworthy, tech-savvy but accessible, multilingual, problem-solving

HASHTAG STRATEGY:
- Brand: #SSSMobileApp #ShamsSmartServices #SSSApp
- Category: #PDFTools #OCRScanner #DocumentScanner #QRCode #PassportPhoto
- Audience: #ProductivityApps #MobileApps #DigitalTools #PaperlessOffice
- Regional: #Pakistan #India #Bangladesh #MiddleEast #SouthAsia
- Language-specific tags per language
`;

function buildPostPrompt(request: GeneratePostRequest, language: SupportedLanguage): string {
  const langNames: Record<SupportedLanguage, string> = {
    en: 'English',
    ur: 'Urdu',
    ar: 'Arabic',
    hi: 'Hindi',
  };

  const toneDescriptions: Record<string, string> = {
    professional: 'Professional, authoritative, clear',
    friendly: 'Warm, approachable, conversational',
    enthusiastic: 'Energetic, exciting, engaging',
    educational: 'Clear, instructive, step-by-step',
  };

  const tone = request.tone ?? 'friendly';
  const contentType = request.contentType ?? 'post';
  const includeImageBrief = request.includeImageBrief ?? true;

  let contentSource = '';
  if (request.idea) {
    contentSource = `BASED ON THIS IDEA:
Title: ${request.idea.title}
Description: ${request.idea.description}
Category: ${request.idea.category}
Rationale: ${request.idea.rationale}
Suggested Hashtags: ${request.idea.suggestedHashtags.join(', ')}
`;
  } else if (request.topic) {
    contentSource = `TOPIC: ${request.topic}`;
  } else {
    contentSource = 'GENERAL: Create an engaging post about SSS Mobile App features';
  }

  return `
${SSS_POST_CONTEXT}

TASK: Create an Instagram ${contentType} for @sss.mobile.app.

LANGUAGE: ${langNames[language]} (${language})
TONE: ${toneDescriptions[tone]}
${contentSource}

REQUIREMENTS:
- Write in ${langNames[language]}
- Headline: Catchy, under 125 characters (for feed preview)
- Caption: Engaging, valuable, 150-2000 characters
- Include 1 clear Call-to-Action (CTA)
- 5-15 relevant hashtags (mix brand, category, audience, regional)
- ${includeImageBrief ? 'Include an image brief for visual content creation' : ''}
- Focus on SSS value proposition
- No false claims about features
- Include emojis appropriate for ${langNames[language]} audience
- Mention @sss.mobile.app naturally

OUTPUT FORMAT (JSON):
{
  "headline": "Catchy headline under 125 chars",
  "caption": "Full caption text with emojis and CTA",
  "hashtags": ["#hashtag1", "#hashtag2", "#hashtag3", "#hashtag4", "#hashtag5"],
  "cta": "Clear call to action text",
  "language": "${language}",
  ${includeImageBrief ? '"imageBrief": { "visualConcept": "", "mainSubject": "", "background": "", "brandStyle": "", "textOverlaySuggestions": [], "aspectRatio": "1:1|4:5|9:16|16:9", "imageGenerationPrompt": "", "contentType": "' + contentType + '", "language": "' + language + '" }' : ''}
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

export interface PostGeneratorEnvironment extends AiProviderEnvironment {}

export async function generatePost(
  env: PostGeneratorEnvironment,
  request: GeneratePostRequest
): Promise<PostContent> {
  const language = request.language ?? 'en';
  const prompt = buildPostPrompt(request, language);
  const response = await callAI(prompt, env, language);
  const result = parseJSONResponse<PostContent & { imageBrief?: ImageBrief }>(response);

  // Validate and sanitize
  const hashtags = Array.isArray(result.hashtags) ? result.hashtags.slice(0, 15) : [];
  const headline = result.headline?.slice(0, 125) || 'SSS Mobile App';
  const caption = result.caption?.slice(0, 2200) || 'Discover SSS Mobile App';
  const cta = result.cta || 'Download SSS Mobile App today!';

  return {
    headline,
    caption,
    hashtags,
    cta,
    language,
    imageBrief: result.imageBrief,
  };
}

export async function generatePostVariants(
  env: PostGeneratorEnvironment,
  request: GeneratePostRequest,
  count: number = 3
): Promise<PostContent[]> {
  const variants: PostContent[] = [];
  for (let i = 0; i < Math.min(count, 5); i++) {
    const variantRequest = {
      ...request,
      // Add variation instruction
    };
    const variant = await generatePost(env, variantRequest);
    variants.push(variant);
  }
  return variants;
}