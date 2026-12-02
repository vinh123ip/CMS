import type {
  CheckoutPayload,
  OfflineMenuResponse,
  OfflineSalePayload,
  Receipt,
} from '../../api/types';

const DB_NAME = 'cms_web_pos_v1';
const DB_VERSION = 1;

export type SyncState = 'saved_local' | 'syncing' | 'synced' | 'needs_attention';

export interface StoredOfflineCatalog extends OfflineMenuResponse {
  branch_id: number;
  fetched_at: string;
}

export interface OutboxOrderRecord {
  order_id: string;
  owner_key: string;
  branch_id: number;
  username: string;
  payload: OfflineSalePayload;
  status: 'pending_sync' | 'syncing' | 'needs_attention';
  created_at: string;
  attempts: number;
  last_error_code?: string | null;
  last_error_message?: string | null;
  last_request_id?: string | null;
}

export interface OfflineReceiptRecord {
  order_id: string;
  owner_key: string;
  branch_id: number;
  username: string;
  sold_at: string;
  receipt: Receipt;
  sync_state: SyncState;
  error_code?: string | null;
  error_message?: string | null;
  request_id?: string | null;
}

export interface InFlightCheckoutRecord {
  order_id: string;
  owner_key: string;
  payload: CheckoutPayload;
  created_at: string;
}

export interface PendingQrRecord {
  order_id: string;
  owner_key: string;
  receipt: Receipt;
  created_at: string;
}

export function makeOwnerKey(branchId: number, username: string): string {
  return `${branchId}:${username.trim().toLowerCase()}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('offline_catalogs')) {
        db.createObjectStore('offline_catalogs', { keyPath: 'branch_id' });
      }
      if (!db.objectStoreNames.contains('outbox_orders')) {
        const store = db.createObjectStore('outbox_orders', { keyPath: 'order_id' });
        store.createIndex('owner_key', 'owner_key', { unique: false });
      }
      if (!db.objectStoreNames.contains('offline_receipts')) {
        const store = db.createObjectStore('offline_receipts', { keyPath: 'order_id' });
        store.createIndex('owner_key', 'owner_key', { unique: false });
      }
      if (!db.objectStoreNames.contains('in_flight_checkouts')) {
        const store = db.createObjectStore('in_flight_checkouts', { keyPath: 'order_id' });
        store.createIndex('owner_key', 'owner_key', { unique: false });
      }
      if (!db.objectStoreNames.contains('pending_qr_orders')) {
        const store = db.createObjectStore('pending_qr_orders', { keyPath: 'order_id' });
        store.createIndex('owner_key', 'owner_key', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Không mở được IndexedDB.'));
  });
}

function wrapRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Lỗi thao tác IndexedDB.'));
  });
}

function waitTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Giao dịch IndexedDB thất bại.'));
    tx.onabort = () => reject(tx.error ?? new Error('Giao dịch IndexedDB bị hủy.'));
  });
}

export async function saveOfflineCatalog(catalog: StoredOfflineCatalog): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction('offline_catalogs', 'readwrite');
    tx.objectStore('offline_catalogs').put(catalog);
    await waitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function getOfflineCatalog(branchId: number): Promise<StoredOfflineCatalog | null> {
  const db = await openDb();
  try {
    const tx = db.transaction('offline_catalogs', 'readonly');
    const result = await wrapRequest(tx.objectStore('offline_catalogs').get(branchId));
    return (result as StoredOfflineCatalog | undefined) ?? null;
  } finally {
    db.close();
  }
}

/**
 * Lưu đồng thời phiếu bán và mục outbox trong CÙNG MỘT transaction IndexedDB.
 * Chỉ resolve khi transaction commit hoàn tất.
 */
export async function saveOfflineSaleAtomic(params: {
  outbox: OutboxOrderRecord;
  receiptRecord: OfflineReceiptRecord;
}): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(['outbox_orders', 'offline_receipts'], 'readwrite');
    tx.objectStore('outbox_orders').put(params.outbox);
    tx.objectStore('offline_receipts').put(params.receiptRecord);
    await waitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function listAllOutboxOrders(): Promise<OutboxOrderRecord[]> {
  const db = await openDb();
  try {
    const tx = db.transaction('outbox_orders', 'readonly');
    const all = (await wrapRequest(tx.objectStore('outbox_orders').getAll())) as OutboxOrderRecord[];
    return all.sort((a, b) => a.created_at.localeCompare(b.created_at));
  } finally {
    db.close();
  }
}

export async function listOutboxForOwner(ownerKey: string): Promise<OutboxOrderRecord[]> {
  const all = await listAllOutboxOrders();
  return all.filter((item) => item.owner_key === ownerKey);
}

export async function listOfflineReceiptsForOwner(ownerKey: string): Promise<OfflineReceiptRecord[]> {
  const db = await openDb();
  try {
    const tx = db.transaction('offline_receipts', 'readonly');
    const all = (await wrapRequest(
      tx.objectStore('offline_receipts').getAll(),
    )) as OfflineReceiptRecord[];
    return all
      .filter((r) => r.owner_key === ownerKey)
      .sort((a, b) => b.sold_at.localeCompare(a.sold_at));
  } finally {
    db.close();
  }
}

export async function updateOutboxAndReceiptState(params: {
  orderId: string;
  outboxStatus: OutboxOrderRecord['status'];
  receiptSyncState: SyncState;
  attempts?: number;
  errorCode?: string | null;
  errorMessage?: string | null;
  requestId?: string | null;
}): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(['outbox_orders', 'offline_receipts'], 'readwrite');
    const outboxStore = tx.objectStore('outbox_orders');
    const receiptStore = tx.objectStore('offline_receipts');
    const existingOutbox = (await wrapRequest(outboxStore.get(params.orderId))) as
      | OutboxOrderRecord
      | undefined;
    const existingReceipt = (await wrapRequest(receiptStore.get(params.orderId))) as
      | OfflineReceiptRecord
      | undefined;

    if (existingOutbox) {
      outboxStore.put({
        ...existingOutbox,
        status: params.outboxStatus,
        attempts: params.attempts ?? existingOutbox.attempts,
        last_error_code: params.errorCode ?? null,
        last_error_message: params.errorMessage ?? null,
        last_request_id: params.requestId ?? null,
      });
    }
    if (existingReceipt) {
      receiptStore.put({
        ...existingReceipt,
        sync_state: params.receiptSyncState,
        error_code: params.errorCode ?? null,
        error_message: params.errorMessage ?? null,
        request_id: params.requestId ?? null,
      });
    }
    await waitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function markOfflineOrderSynced(orderId: string, serverReceipt: Receipt): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(['outbox_orders', 'offline_receipts'], 'readwrite');
    tx.objectStore('outbox_orders').delete(orderId);
    const receiptStore = tx.objectStore('offline_receipts');
    const existingReceipt = (await wrapRequest(receiptStore.get(orderId))) as
      | OfflineReceiptRecord
      | undefined;
    if (existingReceipt) {
      receiptStore.put({
        ...existingReceipt,
        receipt: serverReceipt,
        sync_state: 'synced',
        error_code: null,
        error_message: null,
      });
    }
    await waitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function saveInFlightCheckout(record: InFlightCheckoutRecord): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction('in_flight_checkouts', 'readwrite');
    tx.objectStore('in_flight_checkouts').put(record);
    await waitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function removeInFlightCheckout(orderId: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction('in_flight_checkouts', 'readwrite');
    tx.objectStore('in_flight_checkouts').delete(orderId);
    await waitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function listInFlightCheckoutsForOwner(
  ownerKey: string,
): Promise<InFlightCheckoutRecord[]> {
  const db = await openDb();
  try {
    const tx = db.transaction('in_flight_checkouts', 'readonly');
    const all = (await wrapRequest(
      tx.objectStore('in_flight_checkouts').getAll(),
    )) as InFlightCheckoutRecord[];
    return all
      .filter((item) => item.owner_key === ownerKey)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  } finally {
    db.close();
  }
}

export async function savePendingQrOrder(record: PendingQrRecord): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction('pending_qr_orders', 'readwrite');
    tx.objectStore('pending_qr_orders').put(record);
    await waitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function removePendingQrOrder(orderId: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction('pending_qr_orders', 'readwrite');
    tx.objectStore('pending_qr_orders').delete(orderId);
    await waitTransaction(tx);
  } finally {
    db.close();
  }
}

export async function listPendingQrOrdersForOwner(ownerKey: string): Promise<PendingQrRecord[]> {
  const db = await openDb();
  try {
    const tx = db.transaction('pending_qr_orders', 'readonly');
    const all = (await wrapRequest(
      tx.objectStore('pending_qr_orders').getAll(),
    )) as PendingQrRecord[];
    return all
      .filter((item) => item.owner_key === ownerKey)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  } finally {
    db.close();
  }
}
