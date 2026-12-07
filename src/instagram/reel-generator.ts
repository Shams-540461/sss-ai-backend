/**
 * Reel Generator - Creates Instagram Reel scripts for SSS.
 * Generates concepts, scene-by-scene storyboards, voiceover scripts, on-screen text.
 */

import type { AiProviderEnvironment } from '../ai-provider-service';
import { parseJSONResponse } from './json-parser';
import type {
  ReelScript,
  ReelScene,
  GenerateReelRequest,
  SupportedLanguage,
  ImageBrief,
} from './types';

const SSS_REEL_CONTEXT = `
Shams Smart Services (SSS) Mobile App - Instagram Reel Generation

APP: SSS Mobile App (@sss.mobile.app)
SERVICES: PDF Suite, OCR Scanner (En/Ar/Ur/Hi), QR Tools, Document Scanner, Passport Photo Maker, Digital Services

REEL BEST PRACTICES:
- Hook in first 3 seconds (visual + text + audio)
- Fast-paced, visually engaging
- Show, don't just tell - demonstrate the app
- Clear value proposition
- End with strong CTA
- Optimal length: 15-60 seconds (max 90)
- Vertical 9:16 format
- Trending audio friendly
- Text overlays for silent viewing

BRAND VOICE: Helpful, practical, trustworthy, tech-savvy but accessible, multilingual, problem-solving
`;

function buildReelPrompt(request: GenerateReelRequest, language: SupportedLanguage): string {
  const langNames: Record<SupportedLanguage, string> = {
    en: 'English',
    ur: 'Urdu',
    ar: 'Arabic',
    hi: 'Hindi',
  };

  const toneDescriptions: Record<string, string> = {
    professional: 'Professional, authoritative, clear demonstration',
    friendly: 'Warm, approachable, relatable demo',
    enthusiastic: 'Energetic, exciting, feature showcase',
    educational: 'Clear, instructive, step-by-step tutorial',
  };

  const tone = request.tone ?? 'educational';
  const duration = Math.min(Math.max(request.durationSeconds ?? 30, 15), 90);
  const includeImageBriefs = request.includeImageBriefs ?? true;
  const sceneCount = Math.max(3, Math.min(Math.ceil(duration / 5), 12));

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
    contentSource = 'GENERAL: Create an engaging Reel showcasing SSS Mobile App';
  }

  return `
${SSS_REEL_CONTEXT}

TASK: Create an Instagram Reel script for @sss.mobile.app.

LANGUAGE: ${langNames[language]} (${language})
TONE: ${toneDescriptions[tone]}
TARGET DURATION: ${duration} seconds
SCENES: ~${sceneCount} scenes
${contentSource}

REQUIREMENTS:
- Write in ${langNames[language]}
- Hook: First 3 seconds - visual + text + voiceover combined
- ${sceneCount} scenes, each 3-8 seconds
- Scene-by-scene breakdown with:
  - Visual description (what the camera shows)
  - Voiceover text (spoken narration)
  - On-screen text overlay (for silent viewing)
- Complete voiceover script (continuous narration)
- On-screen text array (per scene)
- Final caption with hashtags (5-15 tags)
- ${includeImageBriefs ? 'Image brief for each scene' : ''}
- Show actual app UI/screens where possible
- Demonstrate real features (PDF merge, OCR scan, QR scan, etc.)
- No fake features or exaggerated claims
- Cultural sensitivity for ${langNames[language]} audience
- CTA: Download SSS Mobile App / Link in bio

OUTPUT FORMAT (JSON):
{
  "concept": "One-sentence Reel concept",
  "hook": "First 3 seconds description - visual, text, audio",
  "scenes": [
    {
      "sceneNumber": 1,
      "description": "What happens in this scene",
      "visualDescription": "Detailed visual - app screen, hands, phone, etc.",
      "durationSeconds": 5,
      "voiceoverText": "Spoken narration for this scene",
      "onScreenText": "Text overlay for silent viewing"
    }
  ],
  "voiceoverScript": "Complete continuous voiceover narration",
  "onScreenText": ["Scene 1 text", "Scene 2 text", "Scene 3 text"],
  "caption": "Reel caption with CTA and hashtags",
  "hashtags": ["#SSSMobileApp", "#Reel", "#Productivity"],
  "language": "${language}",
  "estimatedDurationSeconds": ${duration},
  ${includeImageBriefs ? '"imageBriefs": [ { "visualConcept": "", "mainSubject": "", "background": "", "brandStyle": "", "textOverlaySuggestions": [], "aspectRatio": "9:16", "imageGenerationPrompt": "", "contentType": "reel", "language": "' + language + '" } ]' : ''}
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

export interface ReelGeneratorEnvironment extends AiProviderEnvironment {}

export async function generateReel(
  env: ReelGeneratorEnvironment,
  request: GenerateReelRequest
): Promise<ReelScript> {
  const language = request.language ?? 'en';
  const prompt = buildReelPrompt(request, language);
  const response = await callAI(prompt, env, language);
  const result = parseJSONResponse<ReelScript & { imageBriefs?: ImageBrief[] }>(response);

  // Validate and sanitize
  const scenes = Array.isArray(result.scenes) ? result.scenes.map((s, i) => ({
    sceneNumber: s.sceneNumber ?? i + 1,
    description: s.description || `Scene ${i + 1}`,
    visualDescription: s.visualDescription || '',
    durationSeconds: Math.min(Math.max(s.durationSeconds ?? 5, 3), 10),
    voiceoverText: s.voiceoverText || '',
    onScreenText: s.onScreenText || '',
  })) : [];

  const hashtags = Array.isArray(result.hashtags) ? result.hashtags.slice(0, 15) : [];
  const caption = result.caption?.slice(0, 2200) || 'Check out SSS Mobile App!';
  const voiceoverScript = result.voiceoverScript || scenes.map(s => s.voiceoverText).join(' ');
  const onScreenText = Array.isArray(result.onScreenText) ? result.onScreenText : scenes.map(s => s.onScreenText);

  return {
    concept: result.concept || 'SSS Mobile App Feature Demo',
    hook: result.hook || 'Watch how SSS makes documents easy!',
    scenes,
    voiceoverScript,
    onScreenText,
    caption,
    hashtags,
    language,
    estimatedDurationSeconds: result.estimatedDurationSeconds || scenes.reduce((sum, s) => sum + s.durationSeconds, 0),
    imageBriefs: result.imageBriefs || [],
  };
}