/**
 * Content Calendar Service - Manages content calendar entries for SSS Instagram.
 * Supports drafting, scheduling, editing, and rescheduling.
 */

import type {
  ContentCalendarEntry,
  CalendarEntryRequest,
  InstagramContentType,
} from './types';

export interface CalendarEnvironment {
  DB: D1Database;
}

function rowToCalendarEntry(row: any): ContentCalendarEntry {
  return {
    id: row.id,
    accountId: row.account_id,
    title: row.title,
    description: row.description,
    contentType: row.content_type,
    scheduledFor: row.scheduled_for,
    recurrence: row.recurrence,
    status: row.status,
    linkedContentId: row.linked_content_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Create a new calendar entry.
 */
export async function createCalendarEntry(
  env: CalendarEnvironment,
  params: CalendarEntryRequest
): Promise<ContentCalendarEntry> {
  const now = Date.now();
  const result = await env.DB.prepare(`
    INSERT INTO content_calendar (
      account_id, title, description, content_type, scheduled_for,
      recurrence, status, linked_content_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    RETURNING *
  `).bind(
    params.accountId,
    params.title,
    params.description ?? null,
    params.contentType,
    params.scheduledFor,
    params.recurrence ?? 'none',
    params.status ?? 'planned',
    params.linkedContentId ?? null,
    now,
    now
  ).run();

  if (!result.results?.[0]) {
    throw new Error('Failed to create calendar entry');
  }
  return rowToCalendarEntry(result.results[0]);
}

/**
 * Get calendar entry by ID.
 */
export async function getCalendarEntry(
  env: CalendarEnvironment,
  id: number
): Promise<ContentCalendarEntry | null> {
  const result = await env.DB.prepare(`
    SELECT * FROM content_calendar WHERE id = ?
  `).bind(id).first();

  return result ? rowToCalendarEntry(result) : null;
}

/**
 * Get calendar entries for an account within a date range.
 */
export async function getCalendarEntries(
  env: CalendarEnvironment,
  accountId: number,
  options?: {
    startDate?: number;
    endDate?: number;
    status?: ContentCalendarEntry['status'];
    contentType?: InstagramContentType;
    limit?: number;
    offset?: number;
  }
): Promise<ContentCalendarEntry[]> {
  let query = 'SELECT * FROM content_calendar WHERE account_id = ?';
  const params: any[] = [accountId];

  if (options?.startDate) {
    query += ' AND scheduled_for >= ?';
    params.push(options.startDate);
  }
  if (options?.endDate) {
    query += ' AND scheduled_for <= ?';
    params.push(options.endDate);
  }
  if (options?.status) {
    query += ' AND status = ?';
    params.push(options.status);
  }
  if (options?.contentType) {
    query += ' AND content_type = ?';
    params.push(options.contentType);
  }

  query += ' ORDER BY scheduled_for ASC';

  if (options?.limit) {
    query += ' LIMIT ?';
    params.push(options.limit);
  }
  if (options?.offset) {
    query += ' OFFSET ?';
    params.push(options.offset);
  }

  const result = await env.DB.prepare(query).bind(...params).all();
  return (result.results ?? []).map(rowToCalendarEntry);
}

/**
 * Get calendar entries for a week (Monday-Sunday).
 */
export async function getWeekCalendar(
  env: CalendarEnvironment,
  accountId: number,
  weekStart: number
): Promise<ContentCalendarEntry[]> {
  const weekEnd = weekStart + 7 * 24 * 60 * 60 * 1000 - 1; // Sunday 23:59:59.999
  return getCalendarEntries(env, accountId, {
    startDate: weekStart,
    endDate: weekEnd,
  });
}

/**
 * Get calendar entries for a month.
 */
export async function getMonthCalendar(
  env: CalendarEnvironment,
  accountId: number,
  monthStart: number
): Promise<ContentCalendarEntry[]> {
  const date = new Date(monthStart);
  const nextMonth = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  const monthEnd = nextMonth.getTime() - 1;
  return getCalendarEntries(env, accountId, {
    startDate: monthStart,
    endDate: monthEnd,
  });
}

/**
 * Update a calendar entry.
 * Returns the updated entry.
 */
export async function updateCalendarEntry(
  env: CalendarEnvironment,
  id: number,
  updates: Partial<Pick<ContentCalendarEntry, 'title' | 'description' | 'contentType' | 'scheduledFor' | 'recurrence' | 'status' | 'linkedContentId'>>
): Promise<ContentCalendarEntry | null> {
  const entry = await getCalendarEntry(env, id);
  if (!entry) {
    return null;
  }

  const setClauses: string[] = [];
  const values: any[] = [];

  if (updates.title !== undefined) {
    setClauses.push('title = ?');
    values.push(updates.title);
  }
  if (updates.description !== undefined) {
    setClauses.push('description = ?');
    values.push(updates.description);
  }
  if (updates.contentType !== undefined) {
    setClauses.push('content_type = ?');
    values.push(updates.contentType);
  }
  if (updates.scheduledFor !== undefined) {
    setClauses.push('scheduled_for = ?');
    values.push(updates.scheduledFor);
  }
  if (updates.recurrence !== undefined) {
    setClauses.push('recurrence = ?');
    values.push(updates.recurrence);
  }
  if (updates.status !== undefined) {
    setClauses.push('status = ?');
    values.push(updates.status);
  }
  if (updates.linkedContentId !== undefined) {
    setClauses.push('linked_content_id = ?');
    values.push(updates.linkedContentId);
  }

  if (setClauses.length === 0) {
    return entry;
  }

  setClauses.push('updated_at = ?');
  values.push(Date.now());
  values.push(id);

  const result = await env.DB.prepare(`
    UPDATE content_calendar SET ${setClauses.join(', ')} WHERE id = ?
    RETURNING *
  `).bind(...values).run();

  if (!result.results?.[0]) {
    return null;
  }
  return rowToCalendarEntry(result.results[0]);
}

/**
 * Delete a calendar entry.
 */
export async function deleteCalendarEntry(
  env: CalendarEnvironment,
  id: number
): Promise<boolean> {
  const result = await env.DB.prepare(`
    DELETE FROM content_calendar WHERE id = ?
  `).bind(id).run();

  return (result.meta?.changes ?? 0) > 0;
}

/**
 * Link a content draft to a calendar entry.
 */
export async function linkContentToCalendar(
  env: CalendarEnvironment,
  calendarId: number,
  contentId: number
): Promise<ContentCalendarEntry | null> {
  return updateCalendarEntry(env, calendarId, {
    linkedContentId: contentId,
    status: 'ready',
  });
}

/**
 * Unlink content from calendar entry.
 */
export async function unlinkContentFromCalendar(
  env: CalendarEnvironment,
  calendarId: number
): Promise<ContentCalendarEntry | null> {
  return updateCalendarEntry(env, calendarId, {
    linkedContentId: undefined,
    status: 'planned',
  });
}

/**
 * Reschedule a calendar entry (and linked content if any).
 */
export async function rescheduleCalendarEntry(
  env: CalendarEnvironment,
  id: number,
  newScheduledFor: number
): Promise<ContentCalendarEntry | null> {
  const entry = await updateCalendarEntry(env, id, { scheduledFor: newScheduledFor });

  // If linked content exists, update its scheduledFor too
  if (entry?.linkedContentId) {
    const { updateDraftContent } = await import('./approval-service');
    await updateDraftContent(env as any, entry.linkedContentId, { scheduledFor: newScheduledFor });
  }

  return entry;
}

/**
 * Get calendar statistics for an account.
 */
export async function getCalendarStats(
  env: CalendarEnvironment,
  accountId: number,
  startDate: number,
  endDate: number
): Promise<{
  total: number;
  byStatus: Record<string, number>;
  byType: Record<string, number>;
  linkedCount: number;
}> {
  const result = await env.DB.prepare(`
    SELECT
      status,
      content_type,
      CASE WHEN linked_content_id IS NOT NULL THEN 1 ELSE 0 END as is_linked
    FROM content_calendar
    WHERE account_id = ? AND scheduled_for >= ? AND scheduled_for <= ?
  `).bind(accountId, startDate, endDate).all<CalendarStatsRow>();

  const stats = {
    total: 0,
    byStatus: {} as Record<string, number>,
    byType: {} as Record<string, number>,
    linkedCount: 0,
  };

  interface CalendarStatsRow {
    status: string;
    content_type: string;
    is_linked: number;
  }

  for (const row of result.results ?? []) {
    stats.total++;
    stats.byStatus[row.status] = (stats.byStatus[row.status] || 0) + 1;
    stats.byType[row.content_type] = (stats.byType[row.content_type] || 0) + 1;
    if (row.is_linked) stats.linkedCount++;
  }

  return stats;
}

/**
 * Bulk create calendar entries from a weekly plan.
 */
export async function createCalendarFromWeeklyPlan(
  env: CalendarEnvironment,
  accountId: number,
  weeklyPlan: { weekStart: number; ideas: Array<{
    title: string;
    description: string;
    contentType: InstagramContentType;
    suggestedDay?: string;
    rationale?: string;
  }> }
): Promise<ContentCalendarEntry[]> {
  const dayOffsets: Record<string, number> = {
    Monday: 0,
    Tuesday: 1,
    Wednesday: 2,
    Thursday: 3,
    Friday: 4,
    Saturday: 5,
    Sunday: 6,
  };

  const entries: ContentCalendarEntry[] = [];

  for (const idea of weeklyPlan.ideas) {
    const dayOffset = idea.suggestedDay ? dayOffsets[idea.suggestedDay] ?? 0 : 0;
    const scheduledFor = weeklyPlan.weekStart + dayOffset * 24 * 60 * 60 * 1000 + 10 * 60 * 60 * 1000; // 10 AM default

    const entry = await createCalendarEntry(env, {
      accountId,
      title: idea.title,
      description: idea.description,
      contentType: idea.contentType,
      scheduledFor,
      status: 'planned',
    });
    entries.push(entry);
  }

  return entries;
}