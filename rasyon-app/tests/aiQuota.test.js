import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../src/data/sync/supabaseClient.js', () => ({
  getSupabaseClient: vi.fn(),
}));

vi.mock('../src/data/sync/syncManager.js', () => ({
  getSyncState: vi.fn(),
}));

import { getSupabaseClient } from '../src/data/sync/supabaseClient.js';
import { getSyncState } from '../src/data/sync/syncManager.js';
import {
  DAILY_AI_LIMIT,
  fetchAiQuota,
  getCachedAiQuota,
  _resetAiQuotaCache,
  askGemini,
} from '../src/core/aiService.js';

describe('AI Assistant Daily Quota (10 Questions / User / Day)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetAiQuotaCache();
  });

  it('uses DAILY_AI_LIMIT of 10 questions per user per day', () => {
    expect(DAILY_AI_LIMIT).toBe(10);
    expect(getCachedAiQuota()).toMatchObject({
      daily_ai_count: 0,
      ai_limit: 10,
      remaining: 10,
      can_ask_ai: true,
    });
  });

  it('fetches daily AI usage via get_daily_usage RPC without license checks', async () => {
    const fakeUser = { id: 'user-123', email: 'farmer@example.com' };
    getSyncState.mockReturnValue({ user: fakeUser });

    const rpc = vi.fn().mockResolvedValue({
      data: {
        success: true,
        usage_date: '2026-12-27',
        daily_ai_count: 7,
        ai_limit: 10,
        remaining: 3,
        can_ask_ai: true,
      },
      error: null,
    });

    getSupabaseClient.mockResolvedValue({ rpc });

    const quota = await fetchAiQuota();

    expect(rpc).toHaveBeenCalledWith('get_daily_usage');
    expect(quota).toEqual({
      daily_ai_count: 7,
      ai_limit: 10,
      remaining: 3,
      can_ask_ai: true,
      usage_date: '2026-12-27',
    });
  });

  it('returns default 0/10 quota when no user is signed in', async () => {
    getSyncState.mockReturnValue({ user: null });
    getSupabaseClient.mockResolvedValue({
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      },
      rpc: vi.fn(),
    });

    const quota = await fetchAiQuota();
    expect(quota.daily_ai_count).toBe(0);
    expect(quota.ai_limit).toBe(10);
    expect(quota.remaining).toBe(10);
    expect(quota.can_ask_ai).toBe(true);
  });

  it('updates cached quota from ask-ai response after answering a question', async () => {
    const fakeUser = { id: 'user-456', email: 'vet@example.com' };
    getSyncState.mockReturnValue({ user: fakeUser });

    const invoke = vi.fn().mockResolvedValue({
      data: {
        reply: 'Rasyon dengeli görünüyor.',
        quota: {
          daily_ai_count: 5,
          limit: 10,
          remaining: 5,
        },
      },
      error: null,
    });

    getSupabaseClient.mockResolvedValue({
      functions: { invoke },
    });

    const reply = await askGemini([{ role: 'user', content: 'Rasyonum nasıl?' }]);
    expect(reply).toBe('Rasyon dengeli görünüyor.');
    expect(invoke).toHaveBeenCalledWith('ask-ai', expect.objectContaining({
      body: expect.objectContaining({
        messages: [{ role: 'user', content: 'Rasyonum nasıl?' }],
      }),
    }));
    expect(getCachedAiQuota()).toMatchObject({
      daily_ai_count: 5,
      ai_limit: 10,
      remaining: 5,
      can_ask_ai: true,
    });
  });

  it('throws AI_QUOTA_EXCEEDED and marks 10/10 exhausted on 403 without PRO modal', async () => {
    const fakeUser = { id: 'user-789', email: 'dairy@example.com' };
    getSyncState.mockReturnValue({ user: fakeUser });

    const invoke = vi.fn().mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: {
          status: 403,
          json: async () => ({
            error: 'Bugünkü yapay zeka soru hakkınız doldu (Günlük limit: 10 soru). Limitiniz yarın otomatik olarak yenilenecektir.',
            code: 'AI_QUOTA_EXCEEDED',
            daily_ai_count: 10,
            limit: 10,
            remaining: 0,
          }),
        },
      },
    });

    getSupabaseClient.mockResolvedValue({
      functions: { invoke },
    });

    await expect(askGemini([{ role: 'user', content: '11. soru' }])).rejects.toMatchObject({
      code: 'AI_QUOTA_EXCEEDED',
    });

    expect(getCachedAiQuota()).toMatchObject({
      daily_ai_count: 10,
      ai_limit: 10,
      remaining: 0,
      can_ask_ai: false,
    });
  });

  it('requires authentication before invoking ask-ai', async () => {
    getSyncState.mockReturnValue({ user: null });
    getSupabaseClient.mockResolvedValue({
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      },
    });

    await expect(askGemini([{ role: 'user', content: 'Merhaba' }])).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
  });

  it('forwards server-signed continuation_token on tool call follow-ups', async () => {
    const fakeUser = { id: 'user-tool', email: 'tool@example.com' };
    getSyncState.mockReturnValue({ user: fakeUser });

    const invoke = vi.fn()
      .mockResolvedValueOnce({
        data: {
          reply: null,
          tool_calls: [{ id: 'tc-1', function: { name: 'get_system_settings', arguments: '{}' } }],
          continuation_token: 'signed.hmac.token',
          quota: { daily_ai_count: 3, limit: 10, remaining: 7 },
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          reply: 'NASEM 2021 aktif.',
          quota: { daily_ai_count: 3, limit: 10, remaining: 7 },
        },
        error: null,
      });

    getSupabaseClient.mockResolvedValue({ functions: { invoke } });

    const reply = await askGemini([{ role: 'user', content: 'Hangi sistem aktif?' }]);
    expect(reply).toBe('NASEM 2021 aktif.');
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke.mock.calls[0][1].body.continuation_token).toBeUndefined();
    expect(invoke.mock.calls[1][1].body.continuation_token).toBe('signed.hmac.token');
  });

  it('throws RATE_LIMITED on HTTP 429 burst response', async () => {
    const fakeUser = { id: 'user-burst', email: 'burst@example.com' };
    getSyncState.mockReturnValue({ user: fakeUser });

    const invoke = vi.fn().mockResolvedValue({
      data: null,
      error: {
        message: 'Too Many Requests',
        context: {
          status: 429,
          json: async () => ({ code: 'RATE_LIMITED', error: 'Çok hızlı istek gönderdiniz.' }),
        },
      },
    });

    getSupabaseClient.mockResolvedValue({ functions: { invoke } });

    await expect(askGemini([{ role: 'user', content: 'Hızlı istek' }])).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
  });

  it('restores cached quota when ask-ai refunds quota on upstream 502 error', async () => {
    const fakeUser = { id: 'user-refund', email: 'refund@example.com' };
    getSyncState.mockReturnValue({ user: fakeUser });

    const invoke = vi.fn().mockResolvedValue({
      data: null,
      error: {
        message: 'Bad Gateway',
        context: {
          status: 502,
          json: async () => ({
            code: 'UPSTREAM_ERROR',
            error: 'Yapay zeka yanıt üretirken bir sorun oluştu.',
            quota: { daily_ai_count: 2, limit: 10, remaining: 8 },
          }),
        },
      },
    });

    getSupabaseClient.mockResolvedValue({ functions: { invoke } });

    await expect(askGemini([{ role: 'user', content: 'Hatalı deneme' }])).rejects.toThrow(
      'AI İletişim Hatası',
    );
    expect(getCachedAiQuota()).toMatchObject({
      daily_ai_count: 2,
      ai_limit: 10,
      remaining: 8,
      can_ask_ai: true,
    });
  });
});
