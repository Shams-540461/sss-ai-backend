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