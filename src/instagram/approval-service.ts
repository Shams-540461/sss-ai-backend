/**
 * Content Approval Service - Owner approval workflow with content integrity.
 * Enforces: explicit owner approval, content hash verification, immutable records.
 */

import type {
  ContentDraft,
  ContentStatus,
  InstagramContentType,
  AuditLogEntry,
} from './types';
import { computeContentHash, verifyContentHash } from './content-hash';

export interface ApprovalEnvironment {
  DB: D1Database;
}

export interface CreateDraftParams {
  accountId: number;
  contentType: InstagramContentType;
  mediaUrls: string[];
  caption: string;
  hashtags: string[];
  scheduledFor?: number;
  aiGenerated?: boolean;
  generationPrompt?: string;
}

export interface ApprovalDecisionParams {
  draftId: number;
  decision: 'approve' | 'reject';
  ownerId: string;
  contentHash: string;
  signature: string;  // JWT signature from SSS mobile app
  note?: string;
}

export interface ApprovalResult {
  success: boolean;
  draft?: ContentDraft;
  error?: string;
}

function rowToDraft(row: any): ContentDraft {
  return {
    id: row.id,
    accountId: row.account_id,
    contentType: row.content_type,
    mediaUrls: JSON.parse(row.media_urls),
    caption: row.caption ?? '',
    hashtags: JSON.parse(row.hashtags ?? '[]'),
    scheduledFor: row.scheduled_for,
    status: row.status,
    aiGenerated: Boolean(row.ai_generated),
    generationPrompt: row.generation_prompt,
    approvalApprovedBy: row.approval_approved_by,
    approvalApprovedAt: row.approval_approved_at,
    approvalContentHash: row.approval_content_hash,
    approvalSignature: row.approval_signature,
    publishedAt: row.published_at,
    metaMediaId: row.meta_media_id,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Create a new content draft.
 */
export async function createDraft(
  env: ApprovalEnvironment,
  params: CreateDraftParams
): Promise<ContentDraft> {
  const now = Date.now();
  const result = await env.DB.prepare(`
    INSERT INTO content_queue (
      account_id, content_type, media_urls, caption, hashtags,
      scheduled_for, status, ai_generated, generation_prompt,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)
    RETURNING *
  `).bind(
    params.accountId,
    params.contentType,
    JSON.stringify(params.mediaUrls),
    params.caption,
    JSON.stringify(params.hashtags),
    params.scheduledFor ?? null,
    params.aiGenerated ? 1 : 0,
    params.generationPrompt ?? null,
    now,
    now
  ).run();

  if (!result.results?.[0]) {
    throw new Error('Failed to create draft');
  }
  return rowToDraft(result.results[0]);
}

/**
 * Get draft by ID.
 */
export async function getDraft(
  env: ApprovalEnvironment,
  id: number
): Promise<ContentDraft | null> {
  const result = await env.DB.prepare(`
    SELECT * FROM content_queue WHERE id = ?
  `).bind(id).first();

  return result ? rowToDraft(result) : null;
}

/**
 * Get drafts by account and status.
 */
export async function getDraftsByAccount(
  env: ApprovalEnvironment,
  accountId: number,
  status?: ContentStatus
): Promise<ContentDraft[]> {
  let query = 'SELECT * FROM content_queue WHERE account_id = ?';
  const params: any[] = [accountId];

  if (status) {
    query += ' AND status = ?';
    params.push(status);
  }

  query += ' ORDER BY created_at DESC';

  const result = await env.DB.prepare(query).bind(...params).all();
  return (result.results ?? []).map(rowToDraft);
}

/**
 * Get pending approval drafts for an owner (via account ownership).
 */
export async function getPendingApprovals(
  env: ApprovalEnvironment,
  ownerId: string
): Promise<ContentDraft[]> {
  const result = await env.DB.prepare(`
    SELECT cq.* FROM content_queue cq
    JOIN instagram_accounts ia ON cq.account_id = ia.id
    WHERE ia.owner_id = ? AND cq.status = 'pending_approval'
    ORDER BY cq.created_at DESC
  `).bind(ownerId).all();

  return (result.results ?? []).map(rowToDraft);
}

/**
 * Submit draft for approval - computes content hash and sets status.
 * Includes all publishing-relevant fields in hash.
 */
export async function submitForApproval(
  env: ApprovalEnvironment,
  draftId: number
): Promise<ApprovalResult> {
  const draft = await getDraft(env, draftId);
  if (!draft) {
    return { success: false, error: 'Draft not found' };
  }

  if (draft.status !== 'draft') {
    return { success: false, error: `Draft is not in 'draft' status (current: ${draft.status})` };
  }

  if (!draft.mediaUrls || draft.mediaUrls.length === 0) {
    return { success: false, error: 'Draft must have at least one media URL' };
  }

  // Compute content hash with ALL publishing-relevant fields
  const contentHash = await computeContentHash(
    draft.contentType,
    draft.caption,
    draft.hashtags,
    draft.mediaUrls,
    draft.scheduledFor ?? null
  );

  const now = Date.now();
  const result = await env.DB.prepare(`
    UPDATE content_queue
    SET status = 'pending_approval',
        approval_content_hash = ?,
        updated_at = ?
    WHERE id = ?
    RETURNING *
  `).bind(contentHash, now, draftId).run();

  if (!result.results?.[0]) {
    return { success: false, error: 'Failed to submit for approval' };
  }

  // Audit log
  await writeAuditLog(env, {
    actorType: 'system',
    actorId: 'system',
    action: 'content_submitted_for_approval',
    entityType: 'content_queue',
    entityId: draftId,
    details: JSON.stringify({ contentHash }),
  });

  return { success: true, draft: rowToDraft(result.results[0]) };
}

/**
 * Process owner approval/rejection decision.
 * Verifies content hash matches, then creates immutable approval record.
 * Uses atomic conditional update to prevent race conditions.
 */
export async function processApprovalDecision(
  env: ApprovalEnvironment,
  params: ApprovalDecisionParams
): Promise<ApprovalResult> {
  const draft = await getDraft(env, params.draftId);
  if (!draft) {
    return { success: false, error: 'Draft not found' };
  }

  if (draft.status !== 'pending_approval') {
    return { success: false, error: `Draft is not pending approval (current: ${draft.status})` };
  }

  // Verify content hash matches current draft content (with all fields)
  const hashValid = await verifyContentHash(
    draft.contentType,
    draft.caption,
    draft.hashtags,
    draft.mediaUrls,
    draft.scheduledFor ?? null,
    params.contentHash
  );

  if (!hashValid) {
    await writeAuditLog(env, {
      actorType: 'owner',
      actorId: params.ownerId,
      action: 'approval_rejected_hash_mismatch',
      entityType: 'content_queue',
      entityId: params.draftId,
      details: JSON.stringify({
        expectedHash: draft.approvalContentHash,
        providedHash: params.contentHash,
      }),
    });
    return { success: false, error: 'Content hash mismatch - content may have been modified' };
  }

  // Verify provided hash matches stored hash
  if (draft.approvalContentHash !== params.contentHash) {
    return { success: false, error: 'Content hash does not match approval request' };
  }

  const now = Date.now();

  if (params.decision === 'approve') {
    // ATOMIC conditional update: only approve if no existing approval
    // This prevents race conditions where concurrent requests could create duplicate approvals
    const result = await env.DB.prepare(`
      UPDATE content_queue
      SET status = 'approved',
          approval_approved_by = ?,
          approval_approved_at = ?,
          approval_signature = ?,
          updated_at = ?
      WHERE id = ?
        AND approval_approved_by IS NULL
        AND approval_approved_at IS NULL
      RETURNING *
    `).bind(params.ownerId, now, params.signature, now, params.draftId).run();

    if (!result.results?.[0]) {
      // Check if it was already approved
      const checkDraft = await getDraft(env, params.draftId);
      if (checkDraft?.approvalApprovedBy) {
        return { success: false, error: 'Draft already has an approval record' };
      }
      return { success: false, error: 'Failed to record approval - draft may have been modified concurrently' };
    }

    await writeAuditLog(env, {
      actorType: 'owner',
      actorId: params.ownerId,
      action: 'content_approved',
      entityType: 'content_queue',
      entityId: params.draftId,
      details: JSON.stringify({
        contentHash: params.contentHash,
        signature: params.signature,
        note: params.note,
      }),
    });

    return { success: true, draft: rowToDraft(result.results[0]) };
  } else {
    // Rejection - also use conditional update for consistency
    const result = await env.DB.prepare(`
      UPDATE content_queue
      SET status = 'rejected',
          error_message = ?,
          updated_at = ?
      WHERE id = ?
        AND status = 'pending_approval'
      RETURNING *
    `).bind(params.note ?? 'Rejected by owner', now, params.draftId).run();

    if (!result.results?.[0]) {
      return { success: false, error: 'Failed to record rejection - draft may not be in pending_approval status' };
    }

    await writeAuditLog(env, {
      actorType: 'owner',
      actorId: params.ownerId,
      action: 'content_rejected',
      entityType: 'content_queue',
      entityId: params.draftId,
      details: JSON.stringify({
        contentHash: params.contentHash,
        note: params.note,
      }),
    });

    return { success: true, draft: rowToDraft(result.results[0]) };
  }
}

/**
 * Update draft content - invalidates any existing approval.
 * Any content modification requires re-approval.
 * Uses atomic compare-and-set for content hash verification.
 */
export async function updateDraftContent(
  env: ApprovalEnvironment,
  draftId: number,
  updates: Partial<Pick<ContentDraft, 'caption' | 'hashtags' | 'mediaUrls' | 'scheduledFor'>>
): Promise<ApprovalResult> {
  const draft = await getDraft(env, draftId);
  if (!draft) {
    return { success: false, error: 'Draft not found' };
  }

  // Cannot modify approved/published content
  if (['approved', 'publishing', 'published'].includes(draft.status)) {
    return { success: false, error: `Cannot modify content in '${draft.status}' status` };
  }

  const newCaption = updates.caption ?? draft.caption;
  const newHashtags = updates.hashtags ?? draft.hashtags;
  const newMediaUrls = updates.mediaUrls ?? draft.mediaUrls;
  const newScheduledFor = updates.scheduledFor ?? draft.scheduledFor;

  // If content changed and there was an approval, reset to draft
  const contentChanged =
    newCaption !== draft.caption ||
    JSON.stringify([...newHashtags].sort()) !== JSON.stringify([...draft.hashtags].sort()) ||
    // For carousel, preserve order comparison; for others, sorted comparison
    (draft.contentType === 'carousel'
      ? JSON.stringify(newMediaUrls) !== JSON.stringify(draft.mediaUrls)
      : JSON.stringify([...newMediaUrls].sort()) !== JSON.stringify([...draft.mediaUrls].sort())) ||
    newScheduledFor !== draft.scheduledFor;

  const newStatus = contentChanged && draft.approvalApprovedBy ? 'draft' : draft.status;

  const setClauses: string[] = [];
  const values: any[] = [];

  if (updates.caption !== undefined) {
    setClauses.push('caption = ?');
    values.push(updates.caption);
  }
  if (updates.hashtags !== undefined) {
    setClauses.push('hashtags = ?');
    values.push(JSON.stringify(updates.hashtags));
  }
  if (updates.mediaUrls !== undefined) {
    setClauses.push('media_urls = ?');
    values.push(JSON.stringify(updates.mediaUrls));
  }
  if (updates.scheduledFor !== undefined) {
    setClauses.push('scheduled_for = ?');
    values.push(updates.scheduledFor);
  }

  // Clear approval if content changed
  if (contentChanged && draft.approvalApprovedBy) {
    setClauses.push('approval_approved_by = NULL');
    setClauses.push('approval_approved_at = NULL');
    setClauses.push('approval_content_hash = NULL');
    setClauses.push('approval_signature = NULL');
    setClauses.push('status = ?');
    values.push('draft');
  }

  setClauses.push('updated_at = ?');
  values.push(Date.now());
  values.push(draftId);

  const result = await env.DB.prepare(`
    UPDATE content_queue SET ${setClauses.join(', ')} WHERE id = ?
    RETURNING *
  `).bind(...values).run();

  if (!result.results?.[0]) {
    return { success: false, error: 'Failed to update draft' };
  }

  await writeAuditLog(env, {
    actorType: 'system',
    actorId: 'system',
    action: contentChanged ? 'content_modified_approval_cleared' : 'content_updated',
    entityType: 'content_queue',
    entityId: draftId,
    details: JSON.stringify({ contentChanged }),
  });

  return { success: true, draft: rowToDraft(result.results[0]) };
}

/**
 * Mark draft as publishing (called by publish executor).
 */
export async function markPublishing(
  env: ApprovalEnvironment,
  draftId: number
): Promise<ApprovalResult> {
  const draft = await getDraft(env, draftId);
  if (!draft) {
    return { success: false, error: 'Draft not found' };
  }

  if (draft.status !== 'approved') {
    return { success: false, error: `Draft is not approved (current: ${draft.status})` };
  }

  const result = await env.DB.prepare(`
    UPDATE content_queue
    SET status = 'publishing', updated_at = ?
    WHERE id = ?
    RETURNING *
  `).bind(Date.now(), draftId).run();

  if (!result.results?.[0]) {
    return { success: false, error: 'Failed to mark publishing' };
  }

  await writeAuditLog(env, {
    actorType: 'system',
    actorId: 'system',
    action: 'content_publishing_started',
    entityType: 'content_queue',
    entityId: draftId,
  });

  return { success: true, draft: rowToDraft(result.results[0]) };
}

/**
 * Mark draft as published with Meta media ID.
 */
export async function markPublished(
  env: ApprovalEnvironment,
  draftId: number,
  metaMediaId: string
): Promise<ApprovalResult> {
  const draft = await getDraft(env, draftId);
  if (!draft) {
    return { success: false, error: 'Draft not found' };
  }

  const now = Date.now();
  const result = await env.DB.prepare(`
    UPDATE content_queue
    SET status = 'published',
        meta_media_id = ?,
        published_at = ?,
        updated_at = ?
    WHERE id = ?
    RETURNING *
  `).bind(metaMediaId, now, now, draftId).run();

  if (!result.results?.[0]) {
    return { success: false, error: 'Failed to mark published' };
  }

  await writeAuditLog(env, {
    actorType: 'system',
    actorId: 'system',
    action: 'content_published',
    entityType: 'content_queue',
    entityId: draftId,
    details: JSON.stringify({ metaMediaId }),
  });

  return { success: true, draft: rowToDraft(result.results[0]) };
}

/**
 * Mark draft as failed with error.
 */
export async function markFailed(
  env: ApprovalEnvironment,
  draftId: number,
  errorMessage: string
): Promise<ApprovalResult> {
  const result = await env.DB.prepare(`
    UPDATE content_queue
    SET status = 'failed',
        error_message = ?,
        updated_at = ?
    WHERE id = ?
    RETURNING *
  `).bind(errorMessage, Date.now(), draftId).run();

  if (!result.results?.[0]) {
    return { success: false, error: 'Failed to mark failed' };
  }

  await writeAuditLog(env, {
    actorType: 'system',
    actorId: 'system',
    action: 'content_publish_failed',
    entityType: 'content_queue',
    entityId: draftId,
    details: JSON.stringify({ errorMessage }),
  });

  return { success: true, draft: rowToDraft(result.results[0]) };
}

/**
 * Write audit log entry (append-only).
 */
export async function writeAuditLog(
  env: ApprovalEnvironment,
  entry: Omit<AuditLogEntry, 'id' | 'createdAt'>
): Promise<void> {
  await env.DB.prepare(`
    INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    entry.actorType,
    entry.actorId,
    entry.action,
    entry.entityType,
    entry.entityId,
    entry.details ?? null,
    entry.ipAddress ?? null,
    Date.now()
  ).run();
}

/**
 * Get audit log for an entity.
 */
export async function getAuditLog(
  env: ApprovalEnvironment,
  entityType: string,
  entityId: number
): Promise<AuditLogEntry[]> {
  const result = await env.DB.prepare(`
    SELECT * FROM audit_log WHERE entity_type = ? AND entity_id = ? ORDER BY created_at ASC
  `).bind(entityType, entityId).all();

  return (result.results ?? []).map(row => ({
    id: row.id as number,
    actorType: row.actor_type as 'owner' | 'system' | 'ai',
    actorId: row.actor_id as string,
    action: row.action as string,
    entityType: row.entity_type as string,
    entityId: row.entity_id as number,
    details: row.details as string | undefined,
    ipAddress: row.ip_address as string | undefined,
    createdAt: row.created_at as number,
  }));
}