/**
 * Content Strategy Service - AI-powered content ideas for SSS Instagram.
 * Generates relevant content ideas based on SSS business context.
 */

import type {
  AiProviderEnvironment,
} from '../ai-provider-service';
import type { ChatRequest } from '../chat-types';
import { parseJSONResponse } from './json-parser';
import type {
  ContentIdea,
  WeeklyContentPlan,
  GenerateContentIdeasRequest,
  GenerateWeeklyPlanRequest,
  SupportedLanguage,
  ContentCategory,
  InstagramContentType,
} from './types';

const SSS_BUSINESS_CONTEXT = `
Shams Smart Services (SSS) - Business Context for Instagram @sss.mobile.app

APP: SSS Mobile App - A comprehensive digital services platform

CORE SERVICES:
1. PDF Suite - PDF merge, split, compress, convert, annotate, protect, sign
2. OCR Scanner - Multilingual text extraction (English, Arabic, Urdu, Hindi)
3. QR Tools - QR code generator and scanner
4. Document Scanner - High-quality mobile document scanning with auto-crop
5. Passport Photo Maker - Compliant passport/visa photos for multiple countries
6. Digital Services - Government services, bill payments, appointments

TARGET AUDIENCE:
- Mobile users in South Asia (Pakistan, India, Bangladesh) and Middle East
- Students, professionals, small business owners, travelers
- Multilingual: English, Urdu, Arabic, Hindi speakers

BRAND VOICE:
- Helpful, practical, trustworthy
- Tech-savvy but accessible
- Multilingual and culturally aware
- Problem-solving oriented

KEY VALUE PROPS:
- "All your document needs in one app"
- "Works offline for core features"
- "Privacy-first: no data uploaded"
- "Supports RTL languages (Urdu, Arabic)"
- "Free tier with generous limits"

CONTENT THEMES:
1. Educational - How-to guides, feature tutorials, tips
2. Promotional - New features, app updates, premium benefits
3. Engagement - Polls, questions, user stories, challenges
4. Testimonial - User reviews, success stories
5. Behind the scenes - Development updates, team highlights
6. Tips - Productivity hacks, document management advice
7. Announcement - Major releases, partnerships, milestones

SEASONAL OPPORTUNITIES:
- Back to school (Aug-Sep): Student document prep
- Tax season (varies): Document organization
- Ramadan/Eid: Travel documents, passport photos
- Hajj season: Passport/visa photos
- New Year: Productivity resolutions
- Exam seasons: Scan notes, OCR textbooks
`;

function buildContentIdeasPrompt(
  request: GenerateContentIdeasRequest,
  language: SupportedLanguage
): string {
  const langNames: Record<SupportedLanguage, string> = {
    en: 'English',
    ur: 'Urdu',
    ar: 'Arabic',
    hi: 'Hindi',
  };

  const categoryFocus = request.category
    ? `Focus on "${request.category}" category content.`
    : 'Provide a mix across all categories: educational, promotional, engagement, testimonial, behind_the_scenes, tips, announcement.';

  const count = Math.min(Math.max(request.count ?? 5, 1), 20);

  return `
${SSS_BUSINESS_CONTEXT}

TASK: Generate ${count} Instagram content ideas for @sss.mobile.app.

LANGUAGE: ${langNames[language]} (${language})
${categoryFocus}

REQUIREMENTS:
- Each idea must be specific to SSS services (PDF, OCR, QR, Scanner, Passport Photo, Digital Services)
- Explain WHY each idea is relevant to SSS audience
- Suggest appropriate Instagram format (post, reel, carousel, story)
- Include 3-5 relevant hashtags per idea
- Estimate engagement potential (low/medium/high)
- Ideas should be actionable and specific, not generic
- Consider cultural context for ${langNames[language]} audience
- ${request.includeSeasonal ? 'Include seasonal/timely ideas.' : ''}
- ${request.includeTrending ? 'Consider current social media trends for document/productivity apps.' : ''}

OUTPUT FORMAT (JSON array):
[
  {
    "id": "unique-id",
    "title": "Short catchy title",
    "description": "Detailed description of the content concept",
    "contentType": "post|reel|carousel|story",
    "category": "educational|promotional|engagement|testimonial|behind_the_scenes|tips|announcement",
    "language": "${language}",
    "rationale": "Why this resonates with SSS audience",
    "suggestedHashtags": ["#hashtag1", "#hashtag2", "#hashtag3"],
    "estimatedEngagement": "low|medium|high"
  }
]

Return ONLY valid JSON. No markdown, no explanations.
`;
}

function buildWeeklyPlanPrompt(
  request: GenerateWeeklyPlanRequest,
  language: SupportedLanguage
): string {
  const langNames: Record<SupportedLanguage, string> = {
    en: 'English',
    ur: 'Urdu',
    ar: 'Arabic',
    hi: 'Hindi',
  };

  const postsPerWeek = Math.min(Math.max(request.postsPerWeek ?? 3, 1), 7);

  return `
${SSS_BUSINESS_CONTEXT}

TASK: Create a weekly Instagram content plan for @sss.mobile.app.

WEEK START: ${new Date(request.weekStart ?? Date.now()).toISOString().split('T')[0]}
LANGUAGE: ${langNames[language]} (${language})
POSTS PER WEEK: ${postsPerWeek}
${request.mixCategories ? 'Mix content categories for variety.' : 'Focus on educational content.'}

REQUIREMENTS:
- Generate ${postsPerWeek} content ideas distributed across the week
- Each idea must specify which day (Monday-Sunday)
- Mix content types (post, reel, carousel, story)
- ${request.mixCategories ? 'Ensure category variety: educational, promotional, engagement, tips.' : ''}
- Consider best posting times for ${langNames[language]} audience
- Include specific SSS service focus for each day
- Provide rationale for each day's content

OUTPUT FORMAT (JSON):
{
  "weekStart": ${request.weekStart ?? Date.now()},
  "accountId": ${request.accountId},
  "ideas": [
    {
      "id": "unique-id",
      "title": "Title",
      "description": "Detailed concept",
      "contentType": "post|reel|carousel|story",
      "category": "educational|promotional|engagement|testimonial|behind_the_scenes|tips|announcement",
      "language": "${language}",
      "rationale": "Why this works for this day",
      "suggestedHashtags": ["#tag1", "#tag2"],
      "estimatedEngagement": "low|medium|high",
      "suggestedDay": "Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday"
    }
  ],
  "generatedAt": ${Date.now()},
  "language": "${language}"
}

Return ONLY valid JSON. No markdown, no explanations.
`;
}

async function callAI(
  prompt: string,
  env: AiProviderEnvironment,
  language: SupportedLanguage
): Promise<string> {
  const request: import('../chat-types').ChatRequest = {
    message: prompt,
    languageCode: language,
    history: [],
  };

  // Import dynamically to avoid circular dependency
  const { generateAiReply } = await import('../ai-provider-service');
  return generateAiReply(request, env);
}

export interface ContentStrategyEnvironment extends AiProviderEnvironment {}

export async function generateContentIdeas(
  env: ContentStrategyEnvironment,
  request: GenerateContentIdeasRequest
): Promise<ContentIdea[]> {
  const language = request.language ?? 'en';
  const prompt = buildContentIdeasPrompt(request, language);
  const response = await callAI(prompt, env, language);
  const ideas = parseJSONResponse<ContentIdea[]>(response);

  // Validate and sanitize
  return ideas.map((idea, index) => ({
    ...idea,
    id: idea.id || `idea-${Date.now()}-${index}`,
    language,
    contentType: idea.contentType as InstagramContentType,
    category: idea.category as ContentCategory,
    estimatedEngagement: idea.estimatedEngagement || 'medium',
    suggestedHashtags: Array.isArray(idea.suggestedHashtags) ? idea.suggestedHashtags.slice(0, 5) : [],
  }));
}

export async function generateWeeklyPlan(
  env: ContentStrategyEnvironment,
  request: GenerateWeeklyPlanRequest
): Promise<WeeklyContentPlan> {
  const language = request.language ?? 'en';
  const weekStart = request.weekStart ?? getUpcomingMonday();
  const prompt = buildWeeklyPlanPrompt({ ...request, weekStart }, language);
  const response = await callAI(prompt, env, language);
  const plan = parseJSONResponse<WeeklyContentPlan>(response);

  return {
    weekStart,
    accountId: request.accountId,
    ideas: plan.ideas.map((idea, index) => ({
      ...idea,
      id: idea.id || `plan-${weekStart}-${index}`,
      language,
      contentType: idea.contentType as InstagramContentType,
      category: idea.category as ContentCategory,
      estimatedEngagement: idea.estimatedEngagement || 'medium',
      suggestedHashtags: Array.isArray(idea.suggestedHashtags) ? idea.suggestedHashtags.slice(0, 5) : [],
    })),
    generatedAt: Date.now(),
    language,
  };
}

function getUpcomingMonday(): number {
  const now = new Date();
  const day = now.getDay(); // 0 = Sunday, 1 = Monday
  const daysUntilMonday = day === 1 ? 0 : day === 0 ? 1 : 8 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + daysUntilMonday);
  monday.setHours(0, 0, 0, 0);
  return monday.getTime();
}

export async function getContentCategories(): Promise<{ value: ContentCategory; label: string; description: string }[]> {
  return [
    { value: 'educational', label: 'Educational', description: 'How-to guides, tutorials, feature explanations' },
    { value: 'promotional', label: 'Promotional', description: 'New features, updates, premium benefits' },
    { value: 'engagement', label: 'Engagement', description: 'Polls, questions, challenges, user interaction' },
    { value: 'testimonial', label: 'Testimonial', description: 'User reviews, success stories, case studies' },
    { value: 'behind_the_scenes', label: 'Behind the Scenes', description: 'Development updates, team highlights, process' },
    { value: 'tips', label: 'Tips & Tricks', description: 'Productivity hacks, document management advice' },
    { value: 'announcement', label: 'Announcement', description: 'Major releases, partnerships, milestones' },
  ];
}

export function getSupportedLanguages(): { code: SupportedLanguage; name: string; nativeName: string }[] {
  return [
    { code: 'en', name: 'English', nativeName: 'English' },
    { code: 'ur', name: 'Urdu', nativeName: 'اردو' },
    { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
    { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  ];
}