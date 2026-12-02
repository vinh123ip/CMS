import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  BookOpen,
  CheckCircle2,
  Clock,
  CloudOff,
  Minus,
  Plus,
  QrCode,
  Receipt as ReceiptIcon,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ApiClientError, cmsApi } from '../../api/client';
import type {
  CheckoutPayload,
  ClientSession,
  OfflineSalePayload,
  Receipt,
  Variant,
} from '../../api/types';
import {
  createLowercaseUuid,
  formatVnDateTime,
  formatVnd,
  getDrinkCategory,
  getDrinkImagePath,
  isSignatureDrink,
  toShopIsoWithOffset,
  type DrinkCategory,
} from '../../utils/format';
import { AiAssistantPanel } from '../assistant/AiAssistantPanel';
import {
  getOfflineCatalog,
  listAllOutboxOrders,
  listInFlightCheckoutsForOwner,
  listOfflineReceiptsForOwner,
  listPendingQrOrdersForOwner,
  makeOwnerKey,
  removeInFlightCheckout,
  removePendingQrOrder,
  saveInFlightCheckout,
  saveOfflineCatalog,
  saveOfflineSaleAtomic,
  savePendingQrOrder,
  type InFlightCheckoutRecord,
  type OfflineReceiptRecord,
  type OutboxOrderRecord,
  type PendingQrRecord,
  type StoredOfflineCatalog,
} from '../offline/db';
import { syncOutboxForSession } from '../offline/syncEngine';
import {
  addVariantToCart,
  calculateCartTotal,
  removeCartLine,
  toCartItemPayloads,
  updateCartLineQty,
  type CartLine,
} from './cart';
import { ReceiptModal } from './ReceiptModal';

interface PosWorkspaceProps {
  session: ClientSession;
  isOnline: boolean;
  onAuthExpired: () => void;
}

interface DrinkGroup {
  name: string;
  imageUrl: string;
  category: DrinkCategory;
  isSignature: boolean;
  variants: Variant[];
}

const SYNC_STATE_BADGE: Record<
  OfflineReceiptRecord['sync_state'],
  { label: string; className: string }
> = {
  saved_local: {
    label: 'Đã lưu trên máy',
    className:
      'bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border-[var(--cms-status-warn-border)]',
  },
  syncing: {
    label: 'Đang đồng bộ',
    className:
      'bg-[var(--cms-gold-soft)] text-[var(--cms-ink-primary)] border-[var(--cms-gold)]',
  },
  synced: {
    label: 'Đã đồng bộ',
    className:
      'bg-[var(--cms-status-success-bg)] text-[var(--cms-status-success-fg)] border-[var(--cms-status-success-border)]',
  },
  needs_attention: {
    label: 'Cần xử lý',
    className:
      'bg-[var(--cms-status-error-bg)] text-[var(--cms-status-error-fg)] border-[var(--cms-status-error-border)]',
  },
};

export function PosWorkspace({ session, isOnline, onAuthExpired }: PosWorkspaceProps) {
  const ownerKey = makeOwnerKey(session.branch_id, session.username);
  const shiftNoticeStorageKey = `cms_shift_notice_dismissed:${ownerKey}`;

  const [menuItems, setMenuItems] = useState<Variant[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [offlineCatalog, setOfflineCatalog] = useState<StoredOfflineCatalog | null>(null);

  const [selectedSizes, setSelectedSizes] = useState<Record<string, 'M' | 'L'>>({});
  const [extraMilkChoices, setExtraMilkChoices] = useState<Record<string, boolean>>({});
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [activeCategory, setActiveCategory] = useState<'Tất cả' | DrinkCategory>('Tất cả');
  const [searchQuery, setSearchQuery] = useState('');
  const [sessionReceipts, setSessionReceipts] = useState<
    Array<{ receipt: Receipt; savedOffline: boolean; at: string }>
  >([]);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'qr'>('cash');
  const [receivedInput, setReceivedInput] = useState<string>('');
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);

  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<{
    message: string;
    requestId: string | null;
  } | null>(null);

  const [activeReceipt, setActiveReceipt] = useState<{
    receipt: Receipt;
    savedOffline: boolean;
    soldAt?: string;
  } | null>(null);
  const [checkingQr, setCheckingQr] = useState(false);
  const [qrStatusNote, setQrStatusNote] = useState<string | null>(null);

  const [showUnclockedBanner, setShowUnclockedBanner] = useState(false);
  const [outboxItems, setOutboxItems] = useState<OutboxOrderRecord[]>([]);
  const [otherAccountOutboxCount, setOtherAccountOutboxCount] = useState(0);
  const [offlineReceipts, setOfflineReceipts] = useState<OfflineReceiptRecord[]>([]);
  const [inFlightCheckouts, setInFlightCheckouts] = useState<InFlightCheckoutRecord[]>([]);
  const [pendingQrOrders, setPendingQrOrders] = useState<PendingQrRecord[]>([]);

  const [syncingOutbox, setSyncingOutbox] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [showOutboxDrawer, setShowOutboxDrawer] = useState(false);
  const [showAssistantDrawer, setShowAssistantDrawer] = useState(false);

  const prevOnlineRef = useRef(isOnline);

  const refreshLocalStores = useCallback(async () => {
    const [catalog, allOutbox, receipts, inFlight, pendingQrs] = await Promise.all([
      getOfflineCatalog(session.branch_id),
      listAllOutboxOrders(),
      listOfflineReceiptsForOwner(ownerKey),
      listInFlightCheckoutsForOwner(ownerKey),
      listPendingQrOrdersForOwner(ownerKey),
    ]);
    setOfflineCatalog(catalog);
    setOutboxItems(allOutbox.filter((o) => o.owner_key === ownerKey));
    setOtherAccountOutboxCount(allOutbox.filter((o) => o.owner_key !== ownerKey).length);
    setOfflineReceipts(receipts);
    setInFlightCheckouts(inFlight);
    setPendingQrOrders(pendingQrs);
  }, [ownerKey, session.branch_id]);

  const loadMenuAndCatalog = useCallback(async () => {
    setMenuLoading(true);
    setMenuError(null);

    if (!isOnline) {
      const cached = await getOfflineCatalog(session.branch_id);
      setOfflineCatalog(cached);
      if (cached && cached.items.length > 0) {
        setMenuItems(cached.items);
      } else {
        setMenuItems([]);
        setMenuError(
          'Chưa có menu offline hợp lệ cho chi nhánh này. Cần kết nối mạng ít nhất một lần để tải menu có chữ ký.',
        );
      }
      setMenuLoading(false);
      return;
    }

    try {
      const [menuRes, offlineRes] = await Promise.all([
        cmsApi.getMenu(session.access_token),
        cmsApi.getOfflineMenu(session.access_token).catch(() => null),
      ]);
      setMenuItems(menuRes.data.items);
      if (offlineRes) {
        const stored: StoredOfflineCatalog = {
          ...offlineRes.data,
          branch_id: session.branch_id,
          fetched_at: new Date().toISOString(),
        };
        await saveOfflineCatalog(stored);
        setOfflineCatalog(stored);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        onAuthExpired();
        return;
      }
      const cached = await getOfflineCatalog(session.branch_id);
      if (cached && cached.items.length > 0) {
        setOfflineCatalog(cached);
        setMenuItems(cached.items);
        setMenuError(
          'Không tải được menu trực tuyến — đang hiển thị menu offline đã lưu gần nhất.',
        );
      } else {
        setMenuError(
          err instanceof ApiClientError
            ? err.message
            : 'Không tải được thực đơn từ máy chủ.',
        );
      }
    } finally {
      setMenuLoading(false);
    }
  }, [isOnline, onAuthExpired, session.access_token, session.branch_id]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active) {
        void refreshLocalStores();
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [refreshLocalStores]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active) {
        void loadMenuAndCatalog();
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadMenuAndCatalog]);

  const effectivePaymentMethod: 'cash' | 'qr' = !isOnline ? 'cash' : paymentMethod;

  // Kiểm tra ca làm một lần đầu phiên để nhắc nhẹ (không chặn bán hàng)
  useEffect(() => {
    if (!isOnline) return;
    try {
      if (sessionStorage.getItem(shiftNoticeStorageKey) === '1') return;
    } catch {
      // ignore
    }
    let cancelled = false;
    cmsApi
      .getTodayShifts(session.access_token)
      .then((res) => {
        if (cancelled) return;
        const shifts = res.data.items;
        const nowMs = Date.now();
        const activeShift = shifts.find((s) => {
          const start = Date.parse(s.starts_at);
          const end = Date.parse(s.ends_at);
          return start <= nowMs && nowMs < end;
        });
        const target = activeShift ?? shifts[0];
        if (!target || !target.check_in) {
          setShowUnclockedBanner(true);
        }
      })
      .catch(() => {
        // Lỗi tải ca tuyệt đối không chặn POS
      });
    return () => {
      cancelled = true;
    };
  }, [isOnline, session.access_token, shiftNoticeStorageKey]);

  const handleSyncOutbox = useCallback(
    async (includeNeedsAttention = false) => {
      if (!isOnline || syncingOutbox) return;
      setSyncingOutbox(true);
      setSyncBanner(null);
      try {
        const result = await syncOutboxForSession(session, {
          includeNeedsAttention,
          onAuthExpired,
        });
        await refreshLocalStores();
        if (result.skippedBecauseLocked) {
          setSyncBanner('Một tab khác đang thực hiện đồng bộ.');
        } else if (result.authExpired) {
          setSyncBanner('Phiên hết hạn — hàng đợi vẫn được giữ nguyên để đăng nhập lại.');
        } else if (result.attempted > 0) {
          const parts: string[] = [];
          if (result.synced > 0) parts.push(`Đã đồng bộ ${result.synced} đơn`);
          if (result.failedNeedsAttention > 0) {
            parts.push(`${result.failedNeedsAttention} đơn cần xử lý`);
          }
          if (result.networkInterrupted) {
            parts.push('Mất mạng giữa chừng, phần còn lại giữ nguyên');
          }
          setSyncBanner(parts.join(' · ') || 'Không có đơn cần đồng bộ.');
        }
      } finally {
        setSyncingOutbox(false);
      }
    },
    [isOnline, onAuthExpired, refreshLocalStores, session, syncingOutbox],
  );

  // Tự động đồng bộ khi kết nối mạng khôi phục
  useEffect(() => {
    const wasOnline = prevOnlineRef.current;
    prevOnlineRef.current = isOnline;
    if (!wasOnline && isOnline && outboxItems.some((i) => i.status === 'pending_sync')) {
      void handleSyncOutbox(false);
    }
  }, [handleSyncOutbox, isOnline, outboxItems]);

  const drinkGroups = useMemo<DrinkGroup[]>(() => {
    const grouped = new Map<string, DrinkGroup>();
    for (const v of menuItems) {
      const existing = grouped.get(v.name);
      if (existing) {
        existing.variants.push(v);
      } else {
        grouped.set(v.name, {
          name: v.name,
          imageUrl: getDrinkImagePath(v.variant_id, v.name),
          category: getDrinkCategory(v.variant_id, v.name),
          isSignature: isSignatureDrink(v.variant_id, v.name),
          variants: [v],
        });
      }
    }
    for (const g of grouped.values()) {
      g.variants.sort((a, b) => a.size.localeCompare(b.size));
    }
    return Array.from(grouped.values());
  }, [menuItems]);

  const filteredDrinkGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return drinkGroups.filter((g) => {
      if (activeCategory !== 'Tất cả' && g.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.variants.some((v) => v.variant_id.toLowerCase().includes(q))
      );
    });
  }, [activeCategory, drinkGroups, searchQuery]);

  const cartTotal = useMemo(() => calculateCartTotal(cart), [cart]);
  const parsedReceived = useMemo(() => {
    const digits = receivedInput.replace(/[^\d]/g, '');
    return digits ? Number.parseInt(digits, 10) : 0;
  }, [receivedInput]);
  const changePreview = parsedReceived - cartTotal;

  function dismissShiftBanner() {
    setShowUnclockedBanner(false);
    try {
      sessionStorage.setItem(shiftNoticeStorageKey, '1');
    } catch {
      // ignore
    }
  }

  function handleAddToCart(group: DrinkGroup) {
    const preferredSize = selectedSizes[group.name] ?? group.variants[0]?.size ?? 'M';
    const variant =
      group.variants.find((v) => v.size === preferredSize) ?? group.variants[0];
    if (!variant) return;
    const extraMilk = variant.allows_extra_milk
      ? Boolean(extraMilkChoices[group.name])
      : false;
    const qty = quantities[group.name] ?? 1;
    setCart((prev) => addVariantToCart(prev, variant, extraMilk, qty));
    setPendingOrderId(null);
    setCheckoutError(null);
  }

  function handleUpdateQty(key: string, delta: number) {
    setCart((prev) => updateCartLineQty(prev, key, delta));
    setPendingOrderId(null);
    setCheckoutError(null);
  }

  function handleRemoveLine(key: string) {
    setCart((prev) => removeCartLine(prev, key));
    setPendingOrderId(null);
    setCheckoutError(null);
  }

  async function executeOnlineCheckout(orderId: string, payload: CheckoutPayload) {
    setSubmittingOrder(true);
    setCheckoutError(null);

    await saveInFlightCheckout({
      order_id: orderId,
      owner_key: ownerKey,
      payload,
      created_at: new Date().toISOString(),
    });
    await refreshLocalStores();

    try {
      const res = await cmsApi.checkout(session.access_token, payload);
      await removeInFlightCheckout(orderId);

      if (res.data.method === 'qr' && res.data.status === 'pending') {
        await savePendingQrOrder({
          order_id: res.data.order_id,
          owner_key: ownerKey,
          receipt: res.data,
          created_at: new Date().toISOString(),
        });
      }

      await refreshLocalStores();
      setCart([]);
      setReceivedInput('');
      setPendingOrderId(null);
      setQrStatusNote(null);
      setActiveReceipt({
        receipt: res.data,
        savedOffline: false,
      });
      setSessionReceipts((prev) => [
        { receipt: res.data, savedOffline: false, at: new Date().toISOString() },
        ...prev.filter((r) => r.receipt.order_id !== res.data.order_id),
      ].slice(0, 5));
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          onAuthExpired();
          return;
        }
        if (err.isNetworkError) {
          // Mất phản hồi giữa chừng: giữ nguyên UUID trong in_flight_checkouts để tra lại hoặc gửi lại
          setCheckoutError({
            message:
              'Mất phản hồi từ máy chủ sau khi gửi đơn. Giữ nguyên mã đơn để kiểm tra trên máy chủ hoặc gửi lại cùng UUID.',
            requestId: null,
          });
          setCart([]);
          setReceivedInput('');
          setPendingOrderId(null);
          await refreshLocalStores();
          return;
        }
        await removeInFlightCheckout(orderId);
        await refreshLocalStores();
        setCheckoutError({
          message: err.message,
          requestId: err.requestId,
        });
      } else {
        setCheckoutError({
          message: 'Không thể gửi đơn thanh toán.',
          requestId: null,
        });
      }
    } finally {
      setSubmittingOrder(false);
    }
  }

  async function handleCheckoutSubmit() {
    if (cart.length === 0 || submittingOrder) return;
    setCheckoutError(null);

    const itemsPayload = toCartItemPayloads(cart);

    if (effectivePaymentMethod === 'cash' && parsedReceived < cartTotal) {
      setCheckoutError({
        message: 'Tiền khách đưa chưa đủ để thanh toán đơn hàng.',
        requestId: null,
      });
      return;
    }

    // Tạo order_id UUID ổn định cho lần checkout này (giữ nguyên nếu người dùng bấm lại sau lỗi)
    const orderId = pendingOrderId ?? createLowercaseUuid();
    if (!pendingOrderId) {
      setPendingOrderId(orderId);
    }

    if (!isOnline) {
      if (effectivePaymentMethod !== 'cash') {
        setCheckoutError({
          message: 'Đang mất mạng — Theo SOP chỉ nhận tiền mặt.',
          requestId: null,
        });
        return;
      }
      if (!offlineCatalog || !offlineCatalog.catalog_token) {
        setCheckoutError({
          message: 'Chưa có menu offline hợp lệ để bán khi mất mạng.',
          requestId: null,
        });
        return;
      }

      setSubmittingOrder(true);
      try {
        const soldAt = toShopIsoWithOffset(new Date());
        const offlinePayload: OfflineSalePayload = {
          order_id: orderId,
          method: 'cash',
          items: itemsPayload,
          received_vnd: parsedReceived,
          catalog_token: offlineCatalog.catalog_token,
          sold_at: soldAt,
        };
        const localReceipt: Receipt = {
          order_id: orderId,
          method: 'cash',
          status: 'paid',
          total_vnd: cartTotal,
          received_vnd: parsedReceived,
          change_vnd: parsedReceived - cartTotal,
          items: cart.map((line) => ({
            variant_id: line.variant.variant_id,
            name: line.variant.name,
            size: line.variant.size,
            extra_milk: line.extraMilk,
            qty: line.qty,
            unit_price_vnd: line.variant.unit_price_vnd,
          })),
        };

        await saveOfflineSaleAtomic({
          outbox: {
            order_id: orderId,
            owner_key: ownerKey,
            branch_id: session.branch_id,
            username: session.username,
            payload: offlinePayload,
            status: 'pending_sync',
            created_at: soldAt,
            attempts: 0,
          },
          receiptRecord: {
            order_id: orderId,
            owner_key: ownerKey,
            branch_id: session.branch_id,
            username: session.username,
            sold_at: soldAt,
            receipt: localReceipt,
            sync_state: 'saved_local',
          },
        });

        await refreshLocalStores();
        setCart([]);
        setReceivedInput('');
        setPendingOrderId(null);
        setActiveReceipt({
          receipt: localReceipt,
          savedOffline: true,
          soldAt,
        });
        setSessionReceipts((prev) => [
          { receipt: localReceipt, savedOffline: true, at: soldAt },
          ...prev.filter((r) => r.receipt.order_id !== localReceipt.order_id),
        ].slice(0, 5));
      } catch (err) {
        setCheckoutError({
          message:
            err instanceof Error
              ? err.message
              : 'Không lưu được giao dịch vào bộ nhớ máy.',
          requestId: null,
        });
      } finally {
        setSubmittingOrder(false);
      }
      return;
    }

    // Online checkout (QR phải bỏ hoàn toàn received_vnd theo OpenAPI)
    const payload: CheckoutPayload =
      effectivePaymentMethod === 'cash'
        ? {
            order_id: orderId,
            method: 'cash',
            items: itemsPayload,
            received_vnd: parsedReceived,
          }
        : {
            order_id: orderId,
            method: 'qr',
            items: itemsPayload,
          };

    await executeOnlineCheckout(orderId, payload);
  }

  async function handleRecoverCheckServer(record: InFlightCheckoutRecord) {
    setSubmittingOrder(true);
    setCheckoutError(null);
    try {
      const res = await cmsApi.getOrder(session.access_token, record.order_id);
      await removeInFlightCheckout(record.order_id);
      if (res.data.method === 'qr' && res.data.status === 'pending') {
        await savePendingQrOrder({
          order_id: res.data.order_id,
          owner_key: ownerKey,
          receipt: res.data,
          created_at: new Date().toISOString(),
        });
      }
      await refreshLocalStores();
      setActiveReceipt({
        receipt: res.data,
        savedOffline: false,
      });
      setSessionReceipts((prev) => [
        { receipt: res.data, savedOffline: false, at: new Date().toISOString() },
        ...prev.filter((r) => r.receipt.order_id !== res.data.order_id),
      ].slice(0, 5));
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          onAuthExpired();
          return;
        }
        if (err.status === 404) {
          setCheckoutError({
            message: `Đơn ${record.order_id.slice(0, 8)} chưa có trên máy chủ (404). Hãy bấm "Gửi lại cùng UUID".`,
            requestId: err.requestId,
          });
        } else {
          setCheckoutError({
            message: err.message,
            requestId: err.requestId,
          });
        }
      }
    } finally {
      setSubmittingOrder(false);
    }
  }

  async function handleRecoverRetryPayload(record: InFlightCheckoutRecord) {
    await executeOnlineCheckout(record.order_id, record.payload);
  }

  async function handleRefreshQrStatus(orderId: string) {
    setCheckingQr(true);
    setQrStatusNote(null);
    try {
      const res = await cmsApi.getOrder(session.access_token, orderId);
      if (res.data.status === 'paid') {
        await removePendingQrOrder(orderId);
        await refreshLocalStores();
        setQrStatusNote('Cổng QR đã xác nhận thanh toán thành công.');
      } else {
        await savePendingQrOrder({
          order_id: res.data.order_id,
          owner_key: ownerKey,
          receipt: res.data,
          created_at: new Date().toISOString(),
        });
        await refreshLocalStores();
        setQrStatusNote('Đơn vẫn đang ở trạng thái chờ thanh toán.');
      }
      setActiveReceipt((prev) =>
        prev && prev.receipt.order_id === orderId
          ? { receipt: res.data, savedOffline: false }
          : prev,
      );
      setSessionReceipts((prev) =>
        prev.map((item) =>
          item.receipt.order_id === orderId
            ? { ...item, receipt: res.data }
            : item,
        ),
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          onAuthExpired();
          return;
        }
        setQrStatusNote(err.message);
      } else {
        setQrStatusNote('Không kiểm tra được trạng thái đơn QR.');
      }
    } finally {
      setCheckingQr(false);
    }
  }

  const pendingSyncCount = outboxItems.length;

  return (
    <div className="space-y-4">
      {/* Thanh trạng thái POS / Offline / Outbox */}
      <div className="cms-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {isOnline ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--cms-status-success-bg)] text-[var(--cms-status-success-fg)] border border-[var(--cms-status-success-border)]">
              <Wifi className="w-3.5 h-3.5" />
              Online · Kết nối trực tiếp
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)]">
              <WifiOff className="w-3.5 h-3.5" />
              Offline — Chỉ tiền mặt
            </span>
          )}

          {offlineCatalog ? (
            <span className="text-xs text-[var(--cms-ink-secondary)]">
              Menu offline sẵn sàng ({offlineCatalog.items.length} món)
            </span>
          ) : (
            <span className="text-xs text-[var(--cms-status-error-fg)] font-medium">
              Chưa có menu offline đã ký
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowOutboxDrawer(true)}
            className={`h-10 px-3.5 cms-pill-btn text-xs font-semibold border inline-flex items-center gap-2 ${
              pendingSyncCount > 0
                ? 'bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border-[var(--cms-status-warn-border)]'
                : 'bg-[var(--cms-bg-subtle)] text-[var(--cms-ink-primary)] border-[var(--cms-border-strong)]'
            }`}
          >
            <CloudOff className="w-4 h-4" />
            <span className="tabular-nums">Hàng đợi đồng bộ ({pendingSyncCount})</span>
          </button>

          {pendingSyncCount > 0 && isOnline && (
            <button
              type="button"
              disabled={syncingOutbox}
              onClick={() => void handleSyncOutbox(true)}
              className="h-10 px-4 cms-pill-btn bg-[var(--cms-cta-green)] hover:bg-[var(--cms-cta-green-hover)] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingOutbox ? 'animate-spin' : ''}`} />
              <span>{syncingOutbox ? 'Đang đồng bộ...' : 'Đồng bộ lại'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAssistantDrawer((v) => !v)}
            className="h-10 px-4 cms-pill-btn bg-white border border-[var(--cms-brand-green)] text-[var(--cms-brand-green)] hover:bg-[var(--cms-green-light)] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <BookOpen className="w-4 h-4" />
            <span>Trợ lý SOP</span>
          </button>
        </div>
      </div>

      {/* Thông báo đồng bộ */}
      {syncBanner && (
        <div className="rounded-xl px-4 py-2.5 text-sm bg-[var(--cms-green-light)] text-[var(--cms-brand-green)] border border-[var(--cms-brand-green)] flex items-center justify-between gap-2">
          <span className="font-medium">{syncBanner}</span>
          <button
            type="button"
            onClick={() => setSyncBanner(null)}
            aria-label="Đóng thông báo đồng bộ"
            className="p-1 rounded-full hover:bg-black/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Nhắc chưa chấm công không chặn bán */}
      {showUnclockedBanner && (
        <div className="rounded-xl px-4 py-2.5 text-sm bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              <strong>Bạn chưa chấm công</strong> — Bạn vẫn được phép bán hàng bình thường tại quầy.
            </span>
          </div>
          <button
            type="button"
            onClick={dismissShiftBanner}
            className="text-xs font-semibold underline shrink-0"
          >
            Đã hiểu
          </button>
        </div>
      )}

      {/* Cảnh báo outbox thuộc tài khoản khác */}
      {otherAccountOutboxCount > 0 && (
        <div className="rounded-xl px-4 py-2.5 text-xs bg-[var(--cms-bg-ceramic)] text-[var(--cms-ink-secondary)] border border-[var(--cms-border-strong)]">
          Lưu ý: Trên trình duyệt này có <strong className="tabular-nums">{otherAccountOutboxCount}</strong> đơn ngoại tuyến của tài khoản khác đang chờ. Hệ thống giữ riêng biệt và không gửi bằng token hiện tại.
        </div>
      )}

      {/* Drawer trợ lý SOP khi thu ngân mở */}
      {showAssistantDrawer && (
        <AiAssistantPanel
          token={session.access_token}
          role={session.role}
          isOnline={isOnline}
          initialFeature="knowledge_assistant"
          onAuthExpired={onAuthExpired}
        />
      )}

      {/* Giao dịch chưa rõ kết quả sau khi mất mạng giữa checkout */}
      {inFlightCheckouts.length > 0 && (
        <div className="cms-card p-4 border-[var(--cms-status-error-border)] bg-[var(--cms-status-error-bg)]/40 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--cms-status-error-fg)]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Giao dịch online chưa rõ kết quả ({inFlightCheckouts.length})</span>
          </div>
          <p className="text-xs text-[var(--cms-ink-secondary)]">
            Không tạo đơn offline mới cho các giao dịch này để tránh ghi trùng. Hãy kiểm tra trên máy chủ hoặc gửi lại đúng UUID gốc.
          </p>
          <div className="space-y-2">
            {inFlightCheckouts.map((record) => (
              <div
                key={record.order_id}
                className="rounded-xl bg-white border border-[var(--cms-border)] p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="font-mono text-xs text-[var(--cms-ink-primary)]">
                    {record.order_id}
                  </p>
                  <p className="text-xs text-[var(--cms-ink-secondary)]">
                    Phương thức: {record.payload.method === 'qr' ? 'QR' : 'Tiền mặt'} ·{' '}
                    {record.payload.items.length} dòng
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!isOnline || submittingOrder}
                    onClick={() => void handleRecoverCheckServer(record)}
                    className="h-9 px-3.5 cms-pill-btn bg-white border border-[var(--cms-brand-green)] text-[var(--cms-brand-green)] text-xs font-semibold"
                  >
                    Kiểm tra đơn trên máy chủ
                  </button>
                  <button
                    type="button"
                    disabled={!isOnline || submittingOrder}
                    onClick={() => void handleRecoverRetryPayload(record)}
                    className="h-9 px-3.5 cms-pill-btn bg-[var(--cms-cta-green)] text-white text-xs font-semibold"
                  >
                    Gửi lại cùng UUID
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Đơn QR đang chờ thanh toán */}
      {pendingQrOrders.length > 0 && (
        <div className="cms-card p-4 bg-[var(--cms-gold-soft)] border-[var(--cms-gold)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-[var(--cms-ink-primary)] inline-flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[var(--cms-brand-green)]" />
              Đơn QR đang chờ xác nhận ({pendingQrOrders.length})
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {pendingQrOrders.map((item) => (
              <button
                key={item.order_id}
                type="button"
                onClick={() => {
                  setQrStatusNote(null);
                  setActiveReceipt({ receipt: item.receipt, savedOffline: false });
                }}
                className="px-3.5 py-2 rounded-xl bg-white border border-[var(--cms-border-strong)] hover:border-[var(--cms-brand-green)] text-left text-xs space-y-0.5"
              >
                <div className="font-semibold text-[var(--cms-ink-primary)] tabular-nums">
                  {formatVnd(item.receipt.total_vnd)} · Chờ thanh toán
                </div>
                <div className="font-mono text-[11px] text-[var(--cms-ink-muted)]">
                  {item.order_id.slice(0, 13)}…
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bố cục chính 2 cột POS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Cột trái: Thực đơn */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          {menuLoading ? (
            <div className="cms-card p-8 text-center text-sm text-[var(--cms-ink-secondary)]">
              Đang tải thực đơn quầy...
            </div>
          ) : menuError && drinkGroups.length === 0 ? (
            <div className="cms-card p-6 border-[var(--cms-status-error-border)] space-y-3">
              <p className="text-sm font-semibold text-[var(--cms-status-error-fg)]">
                {menuError}
              </p>
              <button
                type="button"
                onClick={() => void loadMenuAndCatalog()}
                className="h-10 px-4 cms-pill-btn bg-[var(--cms-cta-green)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Thử tải lại</span>
              </button>
            </div>
          ) : (
            <>
              {menuError && (
                <div className="rounded-xl px-4 py-2.5 text-xs bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)]">
                  {menuError}
                </div>
              )}

              {/* Thanh lọc danh mục & tìm kiếm món */}
              <div className="cms-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                  {(['Tất cả', 'Cà phê Việt', 'Espresso & Ý', 'Trà & Matcha'] as const).map(
                    (cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setActiveCategory(cat)}
                        className={`h-9 px-3.5 cms-pill-btn text-xs font-semibold transition-colors ${
                          activeCategory === cat
                            ? 'bg-[var(--cms-house-green)] text-white'
                            : 'bg-[var(--cms-bg-subtle)] text-[var(--cms-ink-secondary)] border border-[var(--cms-border)] hover:text-[var(--cms-ink-primary)]'
                        }`}
                      >
                        {cat}
                      </button>
                    ),
                  )}
                </div>

                <div className="relative w-full sm:w-56">
                  <Search className="w-4 h-4 text-[var(--cms-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm nhanh đồ uống..."
                    className="w-full h-9 pl-9 pr-3 rounded-full border border-[var(--cms-border-strong)] bg-white text-xs text-[var(--cms-ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--cms-brand-green)]"
                  />
                </div>
              </div>

              {filteredDrinkGroups.length === 0 ? (
                <div className="cms-card p-8 text-center text-sm text-[var(--cms-ink-muted)]">
                  Không tìm thấy đồ uống phù hợp với bộ lọc hiện tại.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredDrinkGroups.map((group) => {
                  const activeSize =
                    selectedSizes[group.name] ?? group.variants[0]?.size ?? 'M';
                  const activeVariant =
                    group.variants.find((v) => v.size === activeSize) ??
                    group.variants[0];
                  const isExtraMilk = activeVariant.allows_extra_milk
                    ? Boolean(extraMilkChoices[group.name])
                    : false;
                  const qty = quantities[group.name] ?? 1;

                  return (
                    <article
                      key={group.name}
                      className="cms-card overflow-hidden flex flex-col justify-between transition-shadow hover:shadow-md"
                    >
                      <div>
                        <div className="relative aspect-[4/3] w-full bg-[var(--cms-bg-ceramic)] overflow-hidden">
                          <img
                            src={group.imageUrl}
                            alt={group.name}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/90 text-[var(--cms-ink-primary)] border border-[var(--cms-border)] backdrop-blur-xs">
                            {group.category}
                          </span>
                          {group.isSignature && (
                            <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--cms-house-green)] text-[var(--cms-gold)] border border-[var(--cms-gold)] inline-flex items-center gap-1">
                              <Sparkles className="w-3 h-3" />
                              <span>Signature</span>
                            </span>
                          )}
                        </div>
                        <div className="p-4 space-y-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="text-lg font-bold text-[var(--cms-ink-primary)]">
                                {group.name}
                              </h3>
                              <p className="text-xs text-[var(--cms-ink-muted)]">
                                Mã: {activeVariant.variant_id}
                              </p>
                            </div>
                            <span className="text-lg font-bold text-[var(--cms-brand-green)] tabular-nums">
                              {formatVnd(activeVariant.unit_price_vnd)}
                            </span>
                          </div>

                          {/* Chọn Size M / L */}
                          <div>
                            <p className="text-xs font-semibold text-[var(--cms-ink-secondary)] mb-1.5">
                              Kích cỡ
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                              {group.variants.map((variant) => {
                                const selected = variant.variant_id === activeVariant.variant_id;
                                return (
                                  <button
                                    key={variant.variant_id}
                                    type="button"
                                    onClick={() =>
                                      setSelectedSizes((prev) => ({
                                        ...prev,
                                        [group.name]: variant.size,
                                      }))
                                    }
                                    className={`h-11 px-3 rounded-xl border text-sm font-semibold flex items-center justify-between transition-colors ${
                                      selected
                                        ? 'bg-[var(--cms-green-light)] border-[var(--cms-brand-green)] text-[var(--cms-brand-green)]'
                                        : 'bg-white border-[var(--cms-border-strong)] text-[var(--cms-ink-primary)] hover:bg-[var(--cms-bg-subtle)]'
                                    }`}
                                  >
                                    <span>Size {variant.size}</span>
                                    <span className="tabular-nums text-xs">
                                      {formatVnd(variant.unit_price_vnd)}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Tùy chọn Nhiều sữa miễn phí */}
                          {activeVariant.allows_extra_milk && (
                            <button
                              type="button"
                              aria-pressed={isExtraMilk}
                              onClick={() =>
                                setExtraMilkChoices((prev) => ({
                                  ...prev,
                                  [group.name]: !prev[group.name],
                                }))
                              }
                              className={`w-full h-11 px-3.5 rounded-xl border text-sm font-semibold flex items-center justify-between transition-colors ${
                                isExtraMilk
                                  ? 'bg-[var(--cms-gold-soft)] border-[var(--cms-gold)] text-[var(--cms-ink-primary)]'
                                  : 'bg-white border-[var(--cms-border)] text-[var(--cms-ink-secondary)] hover:bg-[var(--cms-bg-subtle)]'
                              }`}
                            >
                              <span>Nhiều sữa (Miễn phí)</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-xs ${
                                  isExtraMilk
                                    ? 'bg-[var(--cms-brand-green)] text-white'
                                    : 'bg-[var(--cms-bg-ceramic)] text-[var(--cms-ink-muted)]'
                                }`}
                              >
                                {isExtraMilk ? 'Đang chọn' : 'Không'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Số lượng & Thêm vào giỏ */}
                      <div className="px-4 pb-4 pt-1 flex items-center gap-2.5">
                        <div className="inline-flex items-center rounded-full border border-[var(--cms-border-strong)] bg-white h-11 px-1">
                          <button
                            type="button"
                            aria-label={`Giảm số lượng ${group.name}`}
                            onClick={() =>
                              setQuantities((prev) => ({
                                ...prev,
                                [group.name]: Math.max(1, (prev[group.name] ?? 1) - 1),
                              }))
                            }
                            className="w-9 h-9 rounded-full hover:bg-[var(--cms-bg-ceramic)] flex items-center justify-center"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="w-8 text-center font-bold text-sm tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            aria-label={`Tăng số lượng ${group.name}`}
                            onClick={() =>
                              setQuantities((prev) => ({
                                ...prev,
                                [group.name]: Math.min(20, (prev[group.name] ?? 1) + 1),
                              }))
                            }
                            className="w-9 h-9 rounded-full hover:bg-[var(--cms-bg-ceramic)] flex items-center justify-center"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleAddToCart(group)}
                          className="flex-1 h-11 px-4 cms-pill-btn bg-[var(--cms-cta-green)] hover:bg-[var(--cms-cta-green-hover)] text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Thêm vào giỏ</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Cột phải (Sticky): Giỏ hàng & Thanh toán */}
        <aside className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-4 cms-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--cms-border)] pb-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-[var(--cms-brand-green)]" />
              <h2 className="text-base font-bold text-[var(--cms-ink-primary)]">
                Giỏ hàng hiện tại
              </h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setPendingOrderId(null);
                  setCheckoutError(null);
                }}
                className="text-xs font-semibold text-[var(--cms-status-error-fg)] hover:underline"
              >
                Xóa hết
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="py-8 text-center text-sm text-[var(--cms-ink-muted)]">
              Chưa có món nào trong giỏ. Chọn size và tùy chọn bên trái để thêm món.
            </div>
          ) : (
            <div className="divide-y divide-[var(--cms-border)] max-h-64 overflow-y-auto pr-1">
              {cart.map((line) => (
                <div key={line.key} className="py-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--cms-ink-primary)]">
                      {line.variant.name} ({line.variant.size})
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          line.extraMilk
                            ? 'bg-[var(--cms-gold-soft)] text-[var(--cms-ink-primary)] border border-[var(--cms-gold)]'
                            : 'bg-[var(--cms-bg-ceramic)] text-[var(--cms-ink-secondary)]'
                        }`}
                      >
                        {line.extraMilk ? 'Nhiều sữa · Miễn phí' : 'Chuẩn'}
                      </span>
                      <span className="text-xs text-[var(--cms-ink-muted)] tabular-nums">
                        {formatVnd(line.variant.unit_price_vnd)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span className="text-sm font-bold text-[var(--cms-brand-green)] tabular-nums">
                      {formatVnd(line.variant.unit_price_vnd * line.qty)}
                    </span>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Giảm 1"
                        onClick={() => handleUpdateQty(line.key, -1)}
                        className="w-7 h-7 rounded-full border border-[var(--cms-border-strong)] flex items-center justify-center hover:bg-[var(--cms-bg-ceramic)]"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-bold tabular-nums">
                        {line.qty}
                      </span>
                      <button
                        type="button"
                        aria-label="Tăng 1"
                        onClick={() => handleUpdateQty(line.key, 1)}
                        className="w-7 h-7 rounded-full border border-[var(--cms-border-strong)] flex items-center justify-center hover:bg-[var(--cms-bg-ceramic)]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Xóa dòng"
                        onClick={() => handleRemoveLine(line.key)}
                        className="w-7 h-7 rounded-full text-[var(--cms-ink-muted)] hover:text-[var(--cms-status-error-fg)] flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Tổng tiền */}
          <div className="pt-2 border-t border-[var(--cms-border)] flex items-center justify-between">
            <span className="text-sm font-semibold text-[var(--cms-ink-secondary)]">
              Tổng cộng (tạm tính)
            </span>
            <span className="text-2xl font-bold text-[var(--cms-brand-green)] tabular-nums">
              {formatVnd(cartTotal)}
            </span>
          </div>

          {/* Chọn phương thức thanh toán */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--cms-ink-muted)]">
              Phương thức thanh toán
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPaymentMethod('cash');
                  setPendingOrderId(null);
                  setCheckoutError(null);
                }}
                className={`h-11 px-3 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 ${
                  effectivePaymentMethod === 'cash'
                    ? 'bg-[var(--cms-green-light)] border-[var(--cms-brand-green)] text-[var(--cms-brand-green)]'
                    : 'bg-white border-[var(--cms-border-strong)] text-[var(--cms-ink-primary)]'
                }`}
              >
                <Banknote className="w-4 h-4" />
                <span>Tiền mặt</span>
              </button>

              <button
                type="button"
                disabled={!isOnline}
                onClick={() => {
                  setPaymentMethod('qr');
                  setPendingOrderId(null);
                  setCheckoutError(null);
                }}
                className={`h-11 px-3 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 ${
                  !isOnline
                    ? 'bg-[var(--cms-bg-ceramic)] border-[var(--cms-border)] text-[var(--cms-ink-muted)] opacity-60'
                    : effectivePaymentMethod === 'qr'
                      ? 'bg-[var(--cms-green-light)] border-[var(--cms-brand-green)] text-[var(--cms-brand-green)]'
                      : 'bg-white border-[var(--cms-border-strong)] text-[var(--cms-ink-primary)]'
                }`}
              >
                <QrCode className="w-4 h-4" />
                <span>QR mô phỏng</span>
              </button>
            </div>
            {!isOnline && (
              <p className="text-xs text-[var(--cms-status-warn-fg)]">
                Đang mất mạng — Khóa thanh toán QR, chỉ nhận tiền mặt từ menu đã lưu.
              </p>
            )}
          </div>

          {/* Nhập tiền mặt */}
          {effectivePaymentMethod === 'cash' && (
            <div className="space-y-2.5 rounded-xl bg-[var(--cms-bg-subtle)] p-3.5 border border-[var(--cms-border)]">
              <label
                htmlFor="cash-received"
                className="block text-xs font-bold text-[var(--cms-ink-secondary)]"
              >
                Tiền khách đưa (VND)
              </label>
              <input
                id="cash-received"
                type="number"
                min={0}
                step={1000}
                value={receivedInput}
                onChange={(e) => {
                  setReceivedInput(e.target.value);
                  setPendingOrderId(null);
                  setCheckoutError(null);
                }}
                placeholder="Ví dụ: 100000"
                className="w-full h-11 px-3.5 rounded-[10px] border border-[var(--cms-border-strong)] bg-white text-base font-bold text-[var(--cms-ink-primary)] tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--cms-brand-green)]"
              />
              <div className="flex flex-wrap gap-1.5">
                {cartTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setReceivedInput(String(cartTotal));
                      setPendingOrderId(null);
                    }}
                    className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white border border-[var(--cms-brand-green)] text-[var(--cms-brand-green)]"
                  >
                    Vừa đủ
                  </button>
                )}
                {[50000, 100000, 200000, 500000].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setReceivedInput(String(val));
                      setPendingOrderId(null);
                    }}
                    className="px-2.5 py-1 rounded-full text-xs font-semibold bg-white border border-[var(--cms-border-strong)] text-[var(--cms-ink-primary)] tabular-nums"
                  >
                    {formatVnd(val)}
                  </button>
                ))}
              </div>
              {cartTotal > 0 && parsedReceived > 0 && (
                <div className="flex items-center justify-between pt-1 text-sm font-semibold">
                  <span className="text-[var(--cms-ink-secondary)]">Tiền thừa:</span>
                  <span
                    className={`tabular-nums ${
                      changePreview >= 0
                        ? 'text-[var(--cms-brand-green)]'
                        : 'text-[var(--cms-status-error-fg)]'
                    }`}
                  >
                    {changePreview >= 0
                      ? formatVnd(changePreview)
                      : `Còn thiếu ${formatVnd(Math.abs(changePreview))}`}
                  </span>
                </div>
              )}
            </div>
          )}

          {checkoutError && (
            <div
              role="alert"
              className="rounded-xl p-3 bg-[var(--cms-status-error-bg)] text-[var(--cms-status-error-fg)] border border-[var(--cms-status-error-border)] text-xs space-y-1"
            >
              <p className="font-semibold">{checkoutError.message}</p>
              {checkoutError.requestId && (
                <p className="opacity-80 tabular-nums">
                  Mã tra cứu: {checkoutError.requestId}
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={
              cart.length === 0 ||
              submittingOrder ||
              (!isOnline && !offlineCatalog) ||
              (effectivePaymentMethod === 'cash' && parsedReceived < cartTotal)
            }
            onClick={() => void handleCheckoutSubmit()}
            className="w-full h-12 cms-pill-btn bg-[var(--cms-cta-green)] hover:bg-[var(--cms-cta-green-hover)] disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2"
          >
            {submittingOrder ? (
              <span>Đang xử lý...</span>
            ) : !isOnline ? (
              <span>Xác nhận thu tiền mặt (Lưu máy)</span>
            ) : effectivePaymentMethod === 'qr' ? (
              <span>Tạo đơn QR chờ thanh toán</span>
            ) : (
              <span>Xác nhận đã nhận tiền mặt</span>
            )}
          </button>

          {sessionReceipts.length > 0 && (
            <div className="pt-3 border-t border-[var(--cms-border)] space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[var(--cms-ink-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <ReceiptIcon className="w-3.5 h-3.5 text-[var(--cms-brand-green)]" />
                  Đơn vừa tạo trong phiên ({sessionReceipts.length})
                </span>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {sessionReceipts.map((item) => (
                  <button
                    key={item.receipt.order_id}
                    type="button"
                    onClick={() =>
                      setActiveReceipt({
                        receipt: item.receipt,
                        savedOffline: item.savedOffline,
                        soldAt: item.savedOffline ? item.at : undefined,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[var(--cms-bg-subtle)] hover:bg-[var(--cms-bg-ceramic)] border border-[var(--cms-border)] flex items-center justify-between text-xs"
                  >
                    <span className="font-mono text-[var(--cms-ink-secondary)]">
                      {item.receipt.order_id.slice(0, 8)}… ·{' '}
                      {item.receipt.method === 'qr' ? 'QR' : 'Tiền mặt'}
                    </span>
                    <span className="font-bold text-[var(--cms-brand-green)] tabular-nums">
                      {formatVnd(item.receipt.total_vnd)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Modal phiếu bán */}
      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt.receipt}
          savedOffline={activeReceipt.savedOffline}
          soldAt={activeReceipt.soldAt}
          checkingStatus={checkingQr}
          statusNote={qrStatusNote}
          onRefreshQrStatus={handleRefreshQrStatus}
          onClose={() => setActiveReceipt(null)}
        />
      )}

      {/* Drawer hàng đợi Outbox & Phiếu offline */}
      {showOutboxDrawer && (
        <div
          className="fixed inset-0 z-40 bg-black/40 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Hàng đợi đồng bộ offline"
        >
          <div className="w-full max-w-lg bg-[var(--cms-bg-canvas)] h-full flex flex-col shadow-2xl border-l border-[var(--cms-border)]">
            <div className="px-5 py-4 bg-[var(--cms-house-green)] text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Hàng đợi &amp; Phiếu offline</h3>
                <p className="text-xs text-[var(--cms-ink-inverse-soft)]">
                  Tài khoản: {session.username} · Chi nhánh #{session.branch_id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOutboxDrawer(false)}
                aria-label="Đóng hàng đợi"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-[var(--cms-border)] bg-white flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--cms-ink-secondary)] tabular-nums">
                Đang chờ gửi: {outboxItems.length} đơn · Lịch sử offline: {offlineReceipts.length} đơn
              </span>
              <button
                type="button"
                disabled={!isOnline || syncingOutbox || outboxItems.length === 0}
                onClick={() => void handleSyncOutbox(true)}
                className="h-9 px-4 cms-pill-btn bg-[var(--cms-cta-green)] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingOutbox ? 'animate-spin' : ''}`} />
                <span>Đồng bộ lại</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {offlineReceipts.length === 0 ? (
                <div className="cms-card p-6 text-center text-sm text-[var(--cms-ink-muted)]">
                  Chưa có giao dịch bán offline nào cho tài khoản này.
                </div>
              ) : (
                offlineReceipts.map((rec) => {
                  const meta = SYNC_STATE_BADGE[rec.sync_state];
                  return (
                    <div key={rec.order_id} className="cms-card p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${meta.className}`}
                        >
                          {rec.sync_state === 'synced' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          {meta.label}
                        </span>
                        <span className="text-xs text-[var(--cms-ink-muted)] tabular-nums">
                          {formatVnDateTime(rec.sold_at)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs text-[var(--cms-ink-secondary)]">
                          {rec.order_id}
                        </span>
                        <span className="text-sm font-bold text-[var(--cms-brand-green)] tabular-nums">
                          {formatVnd(rec.receipt.total_vnd)}
                        </span>
                      </div>
                      {rec.error_message && (
                        <div className="rounded-lg p-2.5 text-xs bg-[var(--cms-status-error-bg)] text-[var(--cms-status-error-fg)]">
                          <p className="font-semibold">{rec.error_message}</p>
                          {rec.request_id && (
                            <p className="opacity-80 tabular-nums mt-0.5">
                              Mã tra cứu: {rec.request_id}
                            </p>
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveReceipt({
                            receipt: rec.receipt,
                            savedOffline: rec.sync_state !== 'synced',
                            soldAt: rec.sold_at,
                          });
                        }}
                        className="text-xs font-semibold text-[var(--cms-brand-green)] hover:underline"
                      >
                        Xem phiếu bán
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
