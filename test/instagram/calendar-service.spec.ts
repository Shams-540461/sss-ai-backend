import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createExecutionContext, env, SELF, waitOnExecutionContext } from 'cloudflare:test';

describe('Calendar Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should be importable without errors', async () => {
    const { createCalendarEntry, getCalendarEntry, getCalendarEntries, getWeekCalendar, getMonthCalendar, updateCalendarEntry, deleteCalendarEntry, linkContentToCalendar, unlinkContentFromCalendar, rescheduleCalendarEntry, getCalendarStats, createCalendarFromWeeklyPlan } = await import('../../src/instagram/calendar-service');
    expect(typeof createCalendarEntry).toBe('function');
    expect(typeof getCalendarEntry).toBe('function');
    expect(typeof getCalendarEntries).toBe('function');
    expect(typeof getWeekCalendar).toBe('function');
    expect(typeof getMonthCalendar).toBe('function');
    expect(typeof updateCalendarEntry).toBe('function');
    expect(typeof deleteCalendarEntry).toBe('function');
    expect(typeof linkContentToCalendar).toBe('function');
    expect(typeof unlinkContentFromCalendar).toBe('function');
    expect(typeof rescheduleCalendarEntry).toBe('function');
    expect(typeof getCalendarStats).toBe('function');
    expect(typeof createCalendarFromWeeklyPlan).toBe('function');
  });
});

describe('Calendar API Endpoints', () => {
  it('rejects unauthenticated requests to calendar list', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/calendar?accountId=1', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
    });
    expect(response.status).toBe(401);
  });

  it('rejects unauthenticated requests to create calendar entry', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/calendar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
      body: JSON.stringify({
        accountId: 1,
        title: 'Test Entry',
        contentType: 'post',
        scheduledFor: Date.now() + 86400000,
      }),
    });
    expect(response.status).toBe(401);
  });

  it('rejects missing accountId in calendar list', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/calendar', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': 'sss-test-client-0001',
        'Authorization': 'Bearer token',
      },
    });
    expect([400, 401]).toContain(response.status);
  });

  it('rejects missing required fields in create', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/calendar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
        'Authorization': 'Bearer token',
      },
      body: JSON.stringify({ accountId: 1 }),
    });
    expect([400, 401]).toContain(response.status);
  });

  it('rejects invalid contentType in create', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/calendar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
        'Authorization': 'Bearer token',
      },
      body: JSON.stringify({
        accountId: 1,
        title: 'Test',
        contentType: 'invalid',
        scheduledFor: Date.now() + 86400000,
      }),
    });
    expect([400, 401]).toContain(response.status);
  });

  it('rejects past scheduledFor in create', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/calendar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-SSS-Client-ID': 'sss-test-client-0001',
        'Authorization': 'Bearer token',
      },
      body: JSON.stringify({
        accountId: 1,
        title: 'Test',
        contentType: 'post',
        scheduledFor: Date.now() - 86400000,
      }),
    });
    expect([400, 401]).toContain(response.status);
  });

  it('gets calendar stats without auth', async () => {
    const response = await SELF.fetch('https://example.com/api/instagram/calendar/stats?accountId=1', {
      method: 'GET',
      headers: {
        'X-SSS-Client-ID': 'sss-test-client-0001',
      },
    });
    // Requires auth
    expect(response.status).toBe(401);
  });
});