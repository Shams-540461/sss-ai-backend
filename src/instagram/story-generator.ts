/**
 * Story Generator - Creates Instagram Story content for SSS.
 * Generates story concepts, frames, interactive elements (polls, quizzes, questions).
 */

import type { AiProviderEnvironment } from '../ai-provider-service';
import { parseJSONResponse } from './json-parser';
import type {
  StoryContent,
  StoryFrame,
  StoryQuizQuestion,
  GenerateStoryRequest,
  SupportedLanguage,
} from './types';

const SSS_STORY_CONTEXT = `
Shams Smart Services (SSS) Mobile App - Instagram Story Generation

APP: SSS Mobile App (@sss.mobile.app)
SERVICES: PDF Suite, OCR Scanner (En/Ar/Ur/Hi), QR Tools, Document Scanner, Passport Photo Maker, Digital Services

STORY BEST PRACTICES:
- 3-10 frames max (attention span)
- Each frame: 3-7 seconds
- Visual-first, minimal text
- Interactive elements boost engagement (polls, quizzes, questions, sliders)
- Sequential narrative or themed series
- Swipe-up/link sticker for CTA (if eligible)
- Highlights-worthy content
- 9:16 vertical format

INTERACTIVE OPTIONS:
- Poll: 2-option A/B question
- Quiz: Multiple choice with correct answer
- Question: Open-ended, user types response
- Slider: Emoji scale reaction
- Link: Swipe up / link sticker

BRAND VOICE: Helpful, practical, trustworthy, tech-savvy but accessible, multilingual, problem-solving
`;

function buildStoryPrompt(request: GenerateStoryRequest, language: SupportedLanguage): string {
  const langNames: Record<SupportedLanguage, string> = {
    en: 'English',
    ur: 'Urdu',
    ar: 'Arabic',
    hi: 'Hindi',
  };

  const toneDescriptions: Record<string, string> = {
    professional: 'Professional, informative, clean',
    friendly: 'Warm, conversational, relatable',
    enthusiastic: 'Exciting, energetic, fun',
    educational: 'Clear, instructional, helpful',
  };

  const tone = request.tone ?? 'friendly';
  const frameCount = Math.min(Math.max(request.frameCount ?? 5, 3), 10);
  const includeInteractive = request.includeInteractive ?? true;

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
    contentSource = 'GENERAL: Create an engaging Story series about SSS Mobile App';
  }

  return `
${SSS_STORY_CONTEXT}

TASK: Create an Instagram Story series for @sss.mobile.app.

LANGUAGE: ${langNames[language]} (${language})
TONE: ${toneDescriptions[tone]}
FRAMES: ${frameCount}
INTERACTIVE ELEMENTS: ${includeInteractive ? 'Include 1-2 interactive frames (poll/quiz/question)' : 'No interactive elements'}
${contentSource}

REQUIREMENTS:
- Write in ${langNames[language]}
- ${frameCount} frames, each 3-7 seconds
- Frame-by-frame breakdown with:
  - Visual description
  - On-screen text (minimal, readable)
  - Duration
  - Interactive element type (if any)
- If interactive: poll questions, quiz questions with answers, or question prompts
- Final frame must have clear CTA (link sticker / swipe up / profile visit)
- Cohesive narrative or theme across frames
- Show app UI/features where relevant
- Cultural sensitivity for ${langNames[language]} audience
- Hashtags for discoverability (3-8)

OUTPUT FORMAT (JSON):
{
  "concept": "One-sentence Story concept",
  "frames": [
    {
      "frameNumber": 1,
      "text": "On-screen text (short)",
      "visualDescription": "What viewer sees - app screen, graphic, photo",
      "durationSeconds": 5,
      "interactiveElement": "poll|quiz|question|slider|link|null"
    }
  ],
  "caption": "Story caption (for when shared as highlight/post)",
  "hashtags": ["#SSSMobileApp", "#Story", "#Productivity"],
  "language": "${language}",
  "pollQuestions": ["Poll question 1", "Poll question 2"],
  "quizQuestions": [
    { "question": "Quiz question?", "options": ["A", "B", "C", "D"], "correctAnswer": 0 }
  ],
  "cta": "Final call to action text"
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

export interface StoryGeneratorEnvironment extends AiProviderEnvironment {}

export async function generateStory(
  env: StoryGeneratorEnvironment,
  request: GenerateStoryRequest
): Promise<StoryContent> {
  const language = request.language ?? 'en';
  const prompt = buildStoryPrompt(request, language);
  const response = await callAI(prompt, env, language);
  const result = parseJSONResponse<StoryContent & { pollQuestions?: string[]; quizQuestions?: StoryQuizQuestion[] }>(response);

  // Validate and sanitize
  const frames = Array.isArray(result.frames) ? result.frames.map((f, i) => ({
    frameNumber: f.frameNumber ?? i + 1,
    text: f.text?.slice(0, 100) || `Frame ${i + 1}`,
    visualDescription: f.visualDescription || '',
    durationSeconds: Math.min(Math.max(f.durationSeconds ?? 5, 3), 10),
    interactiveElement: f.interactiveElement ?? undefined,
  })) : [];

  const hashtags = Array.isArray(result.hashtags) ? result.hashtags.slice(0, 8) : [];
  const caption = result.caption?.slice(0, 500) || 'SSS Mobile App Story';
  const cta = result.cta || 'Download SSS Mobile App!';

  return {
    concept: result.concept || 'SSS Mobile App Story',
    frames,
    caption,
    hashtags,
    language,
    pollQuestions: result.pollQuestions,
    quizQuestions: result.quizQuestions,
    cta,
  };
}