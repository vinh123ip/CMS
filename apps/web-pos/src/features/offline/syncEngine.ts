import { ApiClientError, cmsApi } from '../../api/client';
import type { ClientSession } from '../../api/types';
import {
  listOutboxForOwner,
  makeOwnerKey,
  markOfflineOrderSynced,
  updateOutboxAndReceiptState,
} from './db';

export interface SyncBatchSummary {
  attempted: number;
  synced: number;
  failedNeedsAttention: number;
  authExpired: boolean;
  networkInterrupted: boolean;
  skippedBecauseLocked: boolean;
}

const LOCK_TTL_MS = 30_000;

async function withOwnerSyncLock<T>(
  ownerKey: string,
  fn: () => Promise<T>,
): Promise<{ executed: true; value: T } | { executed: false }> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav && 'locks' in nav && typeof nav.locks?.request === 'function') {
    let executed = false;
    let value!: T;
    await nav.locks.request(
      `cms-outbox-sync-${ownerKey}`,
      { ifAvailable: true },
      async (lock) => {
        if (!lock) return;
        executed = true;
        value = await fn();
      },
    );
    return executed ? { executed: true, value } : { executed: false };
  }

  const storageKey = `cms_sync_lock:${ownerKey}`;
  const now = Date.now();
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const expiresAt = Number(raw);
      if (!Number.isNaN(expiresAt) && expiresAt > now) {
        return { executed: false };
      }
    }
    localStorage.setItem(storageKey, String(now + LOCK_TTL_MS));
  } catch {
    // Bỏ qua nếu localStorage bị chặn trong môi trường test đặc biệt
  }

  try {
    const value = await fn();
    return { executed: true, value };
  } finally {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  }
}

export async function syncOutboxForSession(
  session: ClientSession,
  options: { includeNeedsAttention?: boolean; onAuthExpired?: () => void } = {},
): Promise<SyncBatchSummary> {
  const ownerKey = makeOwnerKey(session.branch_id, session.username);
  const locked = await withOwnerSyncLock(ownerKey, async () => {
    const queue = await listOutboxForOwner(ownerKey);
    const targets = queue.filter((item) =>
      options.includeNeedsAttention
        ? item.status === 'pending_sync' || item.status === 'needs_attention' || item.status === 'syncing'
        : item.status === 'pending_sync' || item.status === 'syncing',
    );

    const summary: SyncBatchSummary = {
      attempted: targets.length,
      synced: 0,
      failedNeedsAttention: 0,
      authExpired: false,
      networkInterrupted: false,
      skippedBecauseLocked: false,
    };

    for (const item of targets) {
      await updateOutboxAndReceiptState({
        orderId: item.order_id,
        outboxStatus: 'syncing',
        receiptSyncState: 'syncing',
        attempts: item.attempts + 1,
      });

      try {
        const result = await cmsApi.syncOfflineOrder(session.access_token, item.payload);
        if (
          (result.status === 200 || result.status === 201) &&
          result.data.order_id === item.order_id
        ) {
          await markOfflineOrderSynced(item.order_id, result.data);
          summary.synced += 1;
        } else {
          await updateOutboxAndReceiptState({
            orderId: item.order_id,
            outboxStatus: 'needs_attention',
            receiptSyncState: 'needs_attention',
            errorCode: 'receipt_uuid_mismatch',
            errorMessage: 'Phản hồi đồng bộ không khớp UUID đơn hàng gốc.',
            requestId: result.requestId,
          });
          summary.failedNeedsAttention += 1;
        }
      } catch (err) {
        if (err instanceof ApiClientError) {
          if (err.isNetworkError) {
            await updateOutboxAndReceiptState({
              orderId: item.order_id,
              outboxStatus: 'pending_sync',
              receiptSyncState: 'saved_local',
              errorCode: err.code,
              errorMessage: err.message,
            });
            summary.networkInterrupted = true;
            break;
          }

          if (err.status === 401) {
            // Giữ nguyên hàng đợi để thu ngân đăng nhập lại đúng tài khoản.
            await updateOutboxAndReceiptState({
              orderId: item.order_id,
              outboxStatus: 'pending_sync',
              receiptSyncState: 'saved_local',
              errorCode: err.code,
              errorMessage: 'Phiên đăng nhập hết hạn. Hãy đăng nhập lại để tiếp tục đồng bộ.',
              requestId: err.requestId,
            });
            summary.authExpired = true;
            options.onAuthExpired?.();
            break;
          }

          // 409, 422, 403 hoặc lỗi nghiệp vụ: giữ thông tin để xử lý, tránh retry vô hạn.
          await updateOutboxAndReceiptState({
            orderId: item.order_id,
            outboxStatus: 'needs_attention',
            receiptSyncState: 'needs_attention',
            errorCode: err.code,
            errorMessage: err.message,
            requestId: err.requestId,
          });
          summary.failedNeedsAttention += 1;
        } else {
          await updateOutboxAndReceiptState({
            orderId: item.order_id,
            outboxStatus: 'pending_sync',
            receiptSyncState: 'saved_local',
            errorCode: 'unknown_error',
            errorMessage: 'Lỗi không xác định khi đồng bộ.',
          });
          summary.networkInterrupted = true;
          break;
        }
      }
    }

    return summary;
  });

  if (!locked.executed) {
    return {
      attempted: 0,
      synced: 0,
      failedNeedsAttention: 0,
      authExpired: false,
      networkInterrupted: false,
      skippedBecauseLocked: true,
    };
  }
  return locked.value;
}
