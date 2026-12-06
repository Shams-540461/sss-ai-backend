/**
 * SSS Instagram Agent domain contracts.
 * Never put access tokens or app secrets in these types.
 */
export type InstagramMediaKind = "IMAGE" | "VIDEO" | "CAROUSEL" | "REEL";
export type DraftStatus = "draft" | "pending_approval" | "approved" | "rejected" | "publishing" | "published" | "failed";

export interface InstagramContentDraft {
  id: string;
  accountId: string;
  kind: InstagramMediaKind;
  caption: string;
  hashtags: string[];
  mediaUrls: string[];
  scheduledAt?: string;
  status: DraftStatus;
  createdAt: string;
  updatedAt: string;
  approval?: { approvedBy: string; approvedAt: string; contentHash: string };
  publishedAt?: string;
  instagramMediaId?: string;
}
export interface ApprovalDecision {
  draftId: string;
  decision: "approve" | "reject";
  actorId: string;
  decidedAt: string;
  contentHash: string;
  note?: string;
}
export interface InstagramAccountSummary {
  accountId: string;
  username: string;
  connectedAt: string;
  tokenExpiresAt?: string;
}
export interface InstagramAgentPlan {
  date: string;
  audience: string;
  goals: string[];
  contentIdeas: Array<{
    title: string;
    format: InstagramMediaKind;
    rationale: string;
    suggestedCaption: string;
    suggestedHashtags: string[];
  }>;
}
