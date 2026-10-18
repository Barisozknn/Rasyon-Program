import { describe, it, expect, beforeEach, vi } from 'vitest';

const storageMap = new Map();
globalThis.localStorage = {
  getItem: (key) => storageMap.get(key) ?? null,
  setItem: (key, val) => storageMap.set(key, String(val)),
  removeItem: (key) => storageMap.delete(key),
  clear: () => storageMap.clear(),
};

vi.mock('../src/data/sync/supabaseClient.js', () => ({
  getSupabaseClient: vi.fn(),
}));

vi.mock('../src/data/sync/syncManager.js', () => ({
  getSyncState: vi.fn(),
  onSyncStatus: vi.fn(),
}));

import { getSupabaseClient } from '../src/data/sync/supabaseClient.js';
import { getSyncState } from '../src/data/sync/syncManager.js';
import { activateLicenseCode, getLicenseState } from '../src/core/licenseManager.js';
import { shouldShowTrialReadyModal } from '../src/ui/components/trialReadyModal.js';

describe('Trial License Code & Email Reuse Protection', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('marks trial as used when server returns email-already-used message', async () => {
    const fakeUser = { id: 'new-user-uuid', email: 'test@farm.com' };
    getSyncState.mockReturnValue({ user: fakeUser });

    const fakeRpc = vi.fn().mockResolvedValue({
      data: {
        success: false,
        message: 'Bu e-posta adresi ile deneme kodu daha önce kullanılmıştır. Her e-posta adresi yalnızca 1 kez deneme kodundan faydalanabilir.',
      },
      error: null,
    });

    getSupabaseClient.mockResolvedValue({
      rpc: fakeRpc,
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { user: fakeUser } } }),
      },
    });

    const res = await activateLicenseCode('RASYOMETRİ7');

    expect(res.success).toBe(false);
    expect(res.isTrialAlreadyUsed).toBe(true);
    expect(res.message).toContain('e-posta adresi ile deneme kodu daha önce kullanılmıştır');
    expect(getLicenseState().hasUsedTrial).toBe(true);
    expect(localStorage.getItem('rasyometri_trial_used')).toBe('true');
    expect(localStorage.getItem('rasyometri_trial_used_new-user-uuid')).toBe('true');
    expect(localStorage.getItem('rasyometri_trial_used_email_test@farm.com')).toBe('true');
  });

  it('marks trial as used with lowercase / whitespace variations of the code', async () => {
    const fakeUser = { id: 'user-uuid-variations', email: 'var@farm.com' };
    getSyncState.mockReturnValue({ user: fakeUser });

    const fakeRpc = vi.fn().mockResolvedValue({
      data: {
        success: false,
        message: 'Bu deneme kodunu hesabınızda daha önce kullandınız. Her hesap yalnızca 1 kez faydalanabilir.',
      },
      error: null,
    });

    getSupabaseClient.mockResolvedValue({
      rpc: fakeRpc,
    });

    const res = await activateLicenseCode('  rasyometri7  ');

    expect(res.success).toBe(false);
    expect(res.isTrialAlreadyUsed).toBe(true);
    expect(getLicenseState().hasUsedTrial).toBe(true);
    expect(localStorage.getItem('rasyometri_trial_used')).toBe('true');
    expect(localStorage.getItem('rasyometri_trial_used_email_var@farm.com')).toBe('true');
  });

  it('marks trial as used when server returns account-already-used message', async () => {
    const fakeUser = { id: 'user-uuid-1', email: 'user1@farm.com' };
    getSyncState.mockReturnValue({ user: fakeUser });

    const fakeRpc = vi.fn().mockResolvedValue({
      data: {
        success: false,
        message: 'Bu deneme kodunu hesabınızda daha önce kullandınız. Her hesap yalnızca 1 kez faydalanabilir.',
      },
      error: null,
    });

    getSupabaseClient.mockResolvedValue({
      rpc: fakeRpc,
    });

    const res = await activateLicenseCode('RASYOMETRI7');

    expect(res.success).toBe(false);
    expect(res.isTrialAlreadyUsed).toBe(true);
    expect(getLicenseState().hasUsedTrial).toBe(true);
    expect(localStorage.getItem('rasyometri_trial_used')).toBe('true');
  });

  it('shouldShowTrialReadyModal returns false when email trial key is set', () => {
    const fakeUser = { id: 'brand-new-uuid', email: 'test@farm.com' };
    getSyncState.mockReturnValue({ user: fakeUser });

    localStorage.setItem('rasyometri_trial_used_email_test@farm.com', 'true');
    expect(shouldShowTrialReadyModal()).toBe(false);
  });
});
