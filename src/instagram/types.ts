/**
 * SSS Instagram Automation domain types.
 * Never put access tokens, app secrets, or PII in these types.
 */

export type InstagramAccountType = 'business' | 'creator';
export type InstagramAccountStatus = 'active' | 'expired' | 'revoked';

export interface InstagramAccount {
  id: number;
  ownerId: string;
  igUserId: string;
  igUsername: string;
  accountType: InstagramAccountType;
  accessTokenEncrypted: string;
  tokenExpiresAt: number;
  businessPortfolioId?: string;
  status: InstagramAccountStatus;
  createdAt: number;
  updatedAt: number;
}

export type InstagramContentType = 'post' | 'reel' | 'carousel' | 'story';
export type ContentStatus = 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'publishing' | 'published' | 'failed';

export interface ContentDraft {
  id: number;
  accountId: number;
  contentType: InstagramContentType;
  mediaUrls: string[];
  caption: string;
  hashtags: string[];
  scheduledFor?: number;
  status: ContentStatus;
  aiGenerated: boolean;
  generationPrompt?: string;
  approvalApprovedBy?: string;
  approvalApprovedAt?: number;
  approvalContentHash?: string;
  approvalSignature?: string;
  publishedAt?: number;
  metaMediaId?: string;
  errorMessage?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ContentCalendarEntry {
  id: number;
  accountId: number;
  title: string;
  description?: string;
  contentType: InstagramContentType;
  scheduledFor: number;
  recurrence: string;
  status: 'planned' | 'in_progress' | 'ready' | 'published' | 'skipped';
  linkedContentId?: number;
  createdAt: number;
  updatedAt: number;
}

// ===========================================
// Phase 2: AI Content Generation Types
// ===========================================

export type SupportedLanguage = 'en' | 'ur' | 'ar' | 'hi';
export type ContentCategory = 'educational' | 'promotional' | 'engagement' | 'testimonial' | 'behind_the_scenes' | 'tips' | 'announcement';

export interface ContentIdea {
  id: string;
  title: string;
  description: string;
  contentType: InstagramContentType;
  category: ContentCategory;
  language: SupportedLanguage;
  rationale: string; // Why this is relevant to SSS
  suggestedHashtags: string[];
  estimatedEngagement: 'low' | 'medium' | 'high';
}

export interface WeeklyContentPlan {
  weekStart: number; // Monday timestamp
  accountId: number;
  ideas: ContentIdea[];
  generatedAt: number;
  language: SupportedLanguage;
}

export interface PostContent {
  headline: string;
  caption: string;
  hashtags: string[];
  cta: string;
  language: SupportedLanguage;
  imageBrief?: ImageBrief;
}

export interface ReelScript {
  concept: string;
  hook: string; // First 3 seconds
  scenes: ReelScene[];
  voiceoverScript: string;
  onScreenText: string[]; // Per scene
  caption: string;
  hashtags: string[];
  language: SupportedLanguage;
  estimatedDurationSeconds: number;
  imageBriefs: ImageBrief[]; // Per scene
}

export interface ReelScene {
  sceneNumber: number;
  description: string;
  visualDescription: string;
  durationSeconds: number;
  voiceoverText: string;
  onScreenText: string;
}

export interface StoryContent {
  concept: string;
  frames: StoryFrame[];
  caption: string;
  hashtags: string[];
  language: SupportedLanguage;
  pollQuestions?: string[];
  quizQuestions?: StoryQuizQuestion[];
  cta: string;
}

export interface StoryFrame {
  frameNumber: number;
  text: string;
  visualDescription: string;
  durationSeconds: number;
  interactiveElement?: 'poll' | 'quiz' | 'question' | 'slider' | 'link';
}

export interface StoryQuizQuestion {
  question: string;
  options: string[];
  correctAnswer: number;
}

export interface CarouselContent {
  coverHeadline: string;
  slides: CarouselSlide[];
  finalCTA: string;
  caption: string;
  hashtags: string[];
  language: SupportedLanguage;
}

export interface CarouselSlide {
  slideNumber: number;
  headline: string;
  description: string;
  visualDescription: string;
  onScreenText?: string;
}

export interface ImageBrief {
  visualConcept: string;
  mainSubject: string;
  background: string;
  brandStyle: string;
  textOverlaySuggestions: string[];
  aspectRatio: '1:1' | '4:5' | '9:16' | '16:9';
  imageGenerationPrompt: string;
  contentType: InstagramContentType;
  language: SupportedLanguage;
}

export interface GenerateContentIdeasRequest {
  accountId: number;
  language?: SupportedLanguage;
  category?: ContentCategory;
  count?: number; // 1-20
  includeSeasonal?: boolean;
  includeTrending?: boolean;
}

export interface GenerateWeeklyPlanRequest {
  accountId: number;
  weekStart?: number; // Defaults to upcoming Monday
  language?: SupportedLanguage;
  postsPerWeek?: number; // 1-7
  mixCategories?: boolean;
}

export interface GeneratePostRequest {
  accountId: number;
  idea?: ContentIdea; // Optional: generate from idea
  topic?: string; // Or generate from topic
  language?: SupportedLanguage;
  contentType?: InstagramContentType;
  tone?: 'professional' | 'friendly' | 'enthusiastic' | 'educational';
  includeImageBrief?: boolean;
}

export interface GenerateReelRequest {
  accountId: number;
  idea?: ContentIdea;
  topic?: string;
  language?: SupportedLanguage;
  durationSeconds?: number; // 15-90
  tone?: 'professional' | 'friendly' | 'enthusiastic' | 'educational';
  includeImageBriefs?: boolean;
}

export interface GenerateStoryRequest {
  accountId: number;
  idea?: ContentIdea;
  topic?: string;
  language?: SupportedLanguage;
  frameCount?: number; // 3-10
  includeInteractive?: boolean;
  tone?: 'professional' | 'friendly' | 'enthusiastic' | 'educational';
}

export interface GenerateCarouselRequest {
  accountId: number;
  idea?: ContentIdea;
  topic?: string;
  language?: SupportedLanguage;
  slideCount?: number; // 3-10
  tone?: 'professional' | 'friendly' | 'enthusiastic' | 'educational';
}

export interface GenerateImageBriefRequest {
  accountId: number;
  contentType: InstagramContentType;
  concept: string;
  language?: SupportedLanguage;
  subject?: string;
  stylePreferences?: string;
}

export interface SaveAIDraftRequest {
  accountId: number;
  contentType: InstagramContentType;
  mediaUrls: string[];
  caption: string;
  hashtags: string[];
  scheduledFor?: number;
  generationPrompt: string;
  aiMetadata: Record<string, any>; // Store generation params
}

export interface CalendarEntryRequest {
  accountId: number;
  title: string;
  description?: string;
  contentType: InstagramContentType;
  scheduledFor: number;
  recurrence?: string;
  status?: 'planned' | 'in_progress' | 'ready' | 'published' | 'skipped';
  linkedContentId?: number;
}

export interface CommentModerationItem {
  id: number;
  accountId: number;
  metaCommentId: string;
  mediaId: string;
  authorUsername: string;
  authorId: string;
  text: string;
  sentiment?: 'positive' | 'neutral' | 'negative' | 'spam';
  action: 'pending' | 'approve' | 'hide' | 'delete' | 'report';
  actionedBy?: string;
  actionedAt?: number;
  createdAt: number;
}

export interface AuditLogEntry {
  id: number;
  actorType: 'owner' | 'system' | 'ai';
  actorId: string;
  action: string;
  entityType: string;
  entityId: number;
  details?: string;
  ipAddress?: string;
  createdAt: number;
}

export interface OAuthState {
  state: string;
  ownerId: string;
  redirectUri: string;
  createdAt: number;
}

export interface TokenExchangeResult {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  refreshToken?: string;
}

export interface LongLivedTokenResult {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
}

export interface RefreshTokenResult {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
}