/**
 * Dashboard counts (opt-in, FocusFlow server only): after each sync, a device
 * sends the account's Today/Overdue/Flagged counts when they changed, or at
 * least every 15 minutes so their time stays fresh. React-free (tested with
 * the real server); the controller keeps one publisher per sign-in token.
 */
import type { DashboardCounts } from '../domain/perspectives';
import type { AccountInfo } from './serverClient';

/** How often a device re-checks whether dashboard counts are on, and re-sends unchanged counts. */
export const DASHBOARD_EVERY_MS = 15 * 60_000;

export interface DashboardAccount {
  info(): Promise<AccountInfo>;
  publishDashboard(counts: DashboardCounts): Promise<boolean>;
}

export type PublishResult = 'off' | 'unchanged' | 'sent';

export class DashboardPublisher {
  private enabled = false;
  private checkedAt = -Infinity;
  private sent: string | null = null;
  private sentAt = -Infinity;

  /** Dashboard counts were just turned on or off on this device: act on it at the next sync. */
  changed(enabled: boolean, nowMs: number) {
    this.enabled = enabled;
    this.checkedAt = nowMs;
    this.sent = null;
    this.sentAt = -Infinity;
  }

  /** Call after a successful sync. `counts` is only computed when they'll be sent. Throws on network errors (the next sync retries). */
  async afterSync(account: DashboardAccount, counts: () => DashboardCounts, nowMs: number): Promise<PublishResult> {
    if (nowMs - this.checkedAt >= DASHBOARD_EVERY_MS) {
      // Set first, so a server without dashboard counts isn't asked after every sync.
      this.checkedAt = nowMs;
      this.enabled = !!(await account.info()).dashboard?.enabled;
    }
    if (!this.enabled) return 'off';
    const value = counts();
    const key = JSON.stringify(value);
    if (key === this.sent && nowMs - this.sentAt < DASHBOARD_EVERY_MS) return 'unchanged';
    if (!(await account.publishDashboard(value))) {
      // Turned off on another device (or the server doesn't have it).
      this.enabled = false;
      return 'off';
    }
    this.sent = key;
    this.sentAt = nowMs;
    return 'sent';
  }
}
