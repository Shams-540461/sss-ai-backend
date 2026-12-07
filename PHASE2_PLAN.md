# Phase 2: AI Content Creation Engine - Implementation Plan

## Overview
Build an AI-powered content planning and creation engine for Shams Smart Services (SSS), Instagram account @sss.mobile.app.

## Existing Architecture (Phase 1)
- ✅ Instagram account management (token vault, OAuth adapter - disabled)
- ✅ Content queue with approval workflow (draft → pending_approval → approved → published)
- ✅ Content hash integrity (SHA-256)
- ✅ Audit logging
- ✅ Rate limiting
- ✅ Authentication (fail-closed - JWT verification stubs)
- ✅ AI Provider abstraction (Gemini/OpenAI)
- ✅ Database schema: content_queue, content_calendar, instagram_accounts, audit_log

## Phase 2 Components

### 1. Content Strategy Service (`src/instagram/content-strategy.ts`)
- Generate content ideas for SSS
- Educational, promotional, engagement-focused ideas
- Weekly content plans
- Post format suggestions
- Relevance explanations
- Multilingual support (en, ur, ar, hi)

### 2. Content Generation Services
#### A. Post Generator (`src/instagram/post-generator.ts`)
- Captions, headlines, CTAs, hashtag suggestions
- Language selection

#### B. Reel Generator (`src/instagram/reel-generator.ts`)
- Reel concepts
- Video scripts (scene-by-scene)
- Storyboards
- On-screen text
- Voiceover scripts
- Captions and hashtags

#### C. Story Generator (`src/instagram/story-generator.ts`)
- Story concepts
- Short text
- Poll/question suggestions
- CTAs

#### D. Carousel Generator (`src/instagram/carousel-generator.ts`)
- Slide-by-slide content
- Cover headline
- Slide descriptions
- Final CTA

### 3. Image Brief Generator (`src/instagram/image-brief.ts`)
- Visual concept
- Main subject
- Background
- Brand style
- Text overlay suggestions
- Aspect ratio
- Image generation prompt (modular for future provider integration)

### 4. Content Calendar Service (`src/instagram/calendar-service.ts`)
- Draft publishing dates
- Content type
- Language
- Campaign/category
- Draft status
- Editing and rescheduling

### 5. Draft Management (reuses Phase 1)
- Save generated content as drafts
- AI-generated metadata
- Content type and language
- Caption, hashtags, content brief
- Editable before submission
- Approval invalidation on edits

### 6. API Endpoints (`src/index.ts` additions)
- POST `/api/instagram/ai/content-ideas` - Generate content ideas
- POST `/api/instagram/ai/weekly-plan` - Generate weekly plan
- POST `/api/instagram/ai/generate-post` - Generate post content
- POST `/api/instagram/ai/generate-reel` - Generate Reel script
- POST `/api/instagram/ai/generate-story` - Generate Story content
- POST `/api/instagram/ai/generate-carousel` - Generate Carousel content
- POST `/api/instagram/ai/image-brief` - Generate image brief
- POST `/api/instagram/ai/save-draft` - Save generated content as draft
- GET `/api/instagram/calendar` - View calendar entries
- POST `/api/instagram/calendar` - Create calendar entry
- PUT `/api/instagram/calendar/:id` - Update calendar entry

### 7. Types (`src/instagram/types.ts` additions)
- ContentIdea, WeeklyPlan, PostContent, ReelScript, StoryContent, CarouselContent, ImageBrief
- ContentCalendarEntry (already exists)

### 8. Tests
- Unit tests for each generator
- Integration tests for API endpoints
- Mock AI providers

## Implementation Order
1. Types and interfaces
2. AI provider service extension (structured outputs)
3. Content Strategy Service
4. Post Generator
5. Reel Generator
6. Story Generator
7. Carousel Generator
8. Image Brief Generator
9. Calendar Service
10. API endpoints
11. Tests

## Authentication Note
- All endpoints require authentication (existing fail-closed implementation)
- Document that JWT verification is stubbed
- Endpoints return 401 until real auth is configured

## Constraints
- No new dependencies
- Reuse existing AI provider abstraction
- No Instagram API calls
- No automatic publishing
- All content saved as drafts requiring explicit approval