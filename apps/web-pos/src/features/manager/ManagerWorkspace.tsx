import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Package,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Wifi,
} from 'lucide-react';
import { ApiClientError, cmsApi } from '../../api/client';
import type {
  AdjustmentResult,
  AttendanceAction,
  AttendanceEvent,
  ClientSession,
  ReconciliationItem,
  SalesReport,
  ShiftItem,
  StockItem,
  WeeklySalesReport,
} from '../../api/types';
import {
  createLowercaseUuid,
  formatQty,
  formatVnDateOnly,
  formatVnDateTime,
  formatVnTimeOnly,
  formatVnd,
  getIngredientLabel,
  getShopTodayIsoDate,
  isoToShopDatetimeLocalInput,
  localInputToShopIso,
} from '../../utils/format';
import { AiAssistantPanel } from '../assistant/AiAssistantPanel';

interface ManagerWorkspaceProps {
  session: ClientSession;
  isOnline: boolean;
  onAuthExpired: () => void;
}

type ManagerTab = 'overview' | 'shifts' | 'assistant';

export function ManagerWorkspace({
  session,
  isOnline,
  onAuthExpired,
}: ManagerWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<ManagerTab>('overview');

  // Sales Report
  const [salesDate, setSalesDate] = useState(() => getShopTodayIsoDate());
  const [sales, setSales] = useState<SalesReport | null>(null);
  const [weeklySales, setWeeklySales] = useState<WeeklySalesReport | null>(null);
  const [salesLoading, setSalesLoading] = useState(false);
  const [salesError, setSalesError] = useState<string | null>(null);

  // Stock & Reconciliations
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [reconciliations, setReconciliations] = useState<ReconciliationItem[]>([]);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);

  // Stock adjustment form
  const [adjIngredientId, setAdjIngredientId] = useState('coffee');
  const [adjCountedQty, setAdjCountedQty] = useState('0');
  const [adjReason, setAdjReason] = useState('');
  const [adjRequestId, setAdjRequestId] = useState(() => createLowercaseUuid());
  const [adjSubmitting, setAdjSubmitting] = useState(false);
  const [adjConflictNotice, setAdjConflictNotice] = useState<string | null>(null);
  const [adjError, setAdjError] = useState<string | null>(null);
  const [adjSuccess, setAdjSuccess] = useState<AdjustmentResult | null>(null);

  // Shifts & Manual Attendance
  const [shifts, setShifts] = useState<ShiftItem[]>([]);
  const [shiftsLoading, setShiftsLoading] = useState(false);
  const [shiftsError, setShiftsError] = useState<string | null>(null);

  const [manualShiftId, setManualShiftId] = useState<number>(0);
  const [manualAction, setManualAction] = useState<AttendanceAction>('check_in');
  const [manualTimeEdited, setManualTimeEdited] = useState<string | null>(null);
  const [manualReason, setManualReason] = useState('');
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualSaved, setManualSaved] = useState<AttendanceEvent | null>(null);

  const loadSales = useCallback(
    async (targetDate = salesDate) => {
      setSalesLoading(true);
      setSalesError(null);
      try {
        const [dailyRes, weeklyRes] = await Promise.all([
          cmsApi.getDailySales(session.access_token, targetDate),
          cmsApi
            .getWeeklySales(session.access_token, getShopTodayIsoDate(), 8)
            .catch(() => null),
        ]);
        setSales(dailyRes.data);
        if (weeklyRes) {
          setWeeklySales(weeklyRes.data);
        }
      } catch (err) {
        if (err instanceof ApiClientError) {
          if (err.status === 401) {
            onAuthExpired();
            return;
          }
          setSalesError(err.message);
        } else {
          setSalesError('Không tải được báo cáo doanh thu.');
        }
      } finally {
        setSalesLoading(false);
      }
    },
    [onAuthExpired, salesDate, session.access_token],
  );

  const loadInventory = useCallback(async () => {
    setStockLoading(true);
    setStockError(null);
    try {
      const [stockRes, recRes] = await Promise.all([
        cmsApi.getStock(session.access_token),
        cmsApi.getReconciliations(session.access_token),
      ]);
      setStockItems(stockRes.data.items);
      setReconciliations(recRes.data.items);
      if (stockRes.data.items.length > 0) {
        setAdjIngredientId((prev) =>
          stockRes.data.items.some((i) => i.ingredient_id === prev)
            ? prev
            : stockRes.data.items[0].ingredient_id,
        );
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          onAuthExpired();
          return;
        }
        setStockError(err.message);
      } else {
        setStockError('Không tải được dữ liệu tồn kho.');
      }
    } finally {
      setStockLoading(false);
    }
  }, [onAuthExpired, session.access_token]);

  const loadShifts = useCallback(async () => {
    setShiftsLoading(true);
    setShiftsError(null);
    try {
      const res = await cmsApi.getAllShifts(session.access_token);
      setShifts(res.data.items);
      if (res.data.items.length > 0) {
        setManualShiftId((prev) =>
          res.data.items.some((s) => s.shift_id === prev)
            ? prev
            : res.data.items[0].shift_id,
        );
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          onAuthExpired();
          return;
        }
        setShiftsError(err.message);
      } else {
        setShiftsError('Không tải được danh sách ca.');
      }
    } finally {
      setShiftsLoading(false);
    }
  }, [onAuthExpired, session.access_token]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadSales(salesDate), loadInventory(), loadShifts()]);
  }, [loadInventory, loadSales, loadShifts, salesDate]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active) {
        void refreshAll();
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [refreshAll]);

  const shiftSummary = useMemo(() => {
    let wifiCount = 0;
    let manualCount = 0;
    let missingCount = 0;
    for (const s of shifts) {
      if (!s.check_in || !s.check_out) missingCount += 1;
      const evs = s.events ?? [];
      if (evs.some((e) => e.source === 'wifi') || s.source === 'wifi') wifiCount += 1;
      if (evs.some((e) => e.source === 'manual') || s.source === 'manual') manualCount += 1;
    }
    return {
      total: shifts.length,
      wifiCount,
      manualCount,
      missingCount,
    };
  }, [shifts]);

  const weeklyMaxRevenue = useMemo(() => {
    const days = Array.isArray(weeklySales?.days) ? weeklySales.days : [];
    if (days.length === 0) return 1;
    return Math.max(1, ...days.map((d) => d.revenue_vnd));
  }, [weeklySales]);

  const yesterdayIso = useMemo(() => {
    const today = new Date(`${getShopTodayIsoDate()}T00:00:00+07:00`);
    today.setDate(today.getDate() - 1);
    return getShopTodayIsoDate(today);
  }, []);

  const selectedStockItem = useMemo(
    () => stockItems.find((i) => i.ingredient_id === adjIngredientId) ?? null,
    [adjIngredientId, stockItems],
  );

  const selectedShift = useMemo(
    () => shifts.find((s) => s.shift_id === manualShiftId) ?? null,
    [manualShiftId, shifts],
  );

  const manualTimeInput = useMemo(() => {
    if (manualTimeEdited !== null) return manualTimeEdited;
    if (!selectedShift) return '';
    const defaultIso =
      manualAction === 'check_in' ? selectedShift.starts_at : selectedShift.ends_at;
    return isoToShopDatetimeLocalInput(defaultIso);
  }, [manualAction, manualTimeEdited, selectedShift]);

  const existingEventForSelectedAction = useMemo(() => {
    if (!selectedShift) return null;
    const list = selectedShift.events ?? [];
    const fromEvents = list.find((e) => e.action === manualAction);
    if (fromEvents) return fromEvents;
    const timestamp =
      manualAction === 'check_in' ? selectedShift.check_in : selectedShift.check_out;
    if (!timestamp) return null;
    return {
      shift_id: selectedShift.shift_id,
      action: manualAction,
      actual_time: timestamp,
      recorded_at: timestamp,
      recorded_by: selectedShift.user_id,
      source: selectedShift.source ?? 'wifi',
      reason: null,
    } satisfies AttendanceEvent;
  }, [manualAction, selectedShift]);

  async function handleStockAdjustmentSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedStockItem || adjSubmitting) return;
    const counted = Number.parseInt(adjCountedQty, 10);
    if (Number.isNaN(counted) || counted < 0) {
      setAdjError('Số lượng kiểm đếm phải là số nguyên không âm.');
      return;
    }
    if (!adjReason.trim()) {
      setAdjError('Vui lòng nhập lý do điều chỉnh kho.');
      return;
    }

    setAdjSubmitting(true);
    setAdjError(null);
    setAdjConflictNotice(null);
    setAdjSuccess(null);

    try {
      const res = await cmsApi.adjustStock(session.access_token, {
        request_id: adjRequestId,
        ingredient_id: selectedStockItem.ingredient_id,
        counted_qty: counted,
        expected_qty: selectedStockItem.on_hand,
        reason: adjReason.trim(),
      });
      setAdjSuccess(res.data);
      // Tạo UUID mới cho phiếu kế tiếp sau khi phiếu hiện tại đã ghi thành công
      setAdjRequestId(createLowercaseUuid());
      await loadInventory();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          onAuthExpired();
          return;
        }
        if (err.status === 409 && err.code === 'stock_changed') {
          // Tồn kho đã thay đổi: tải lại số dư mới và GIỮ NGUYÊN adjRequestId để quản lý xác nhận lại
          const oldExpected = selectedStockItem.on_hand;
          await loadInventory();
          setAdjConflictNotice(
            `Tồn kho đã thay đổi (trước đó ${formatQty(oldExpected, selectedStockItem.unit)}). Số dư mới nhất đã được nạp lại — giữ nguyên mã phiếu ${adjRequestId.slice(0, 8)} để bạn xác nhận lại.`,
          );
          return;
        }
        setAdjError(
          err.requestId ? `${err.message} (Mã: ${err.requestId})` : err.message,
        );
      } else {
        setAdjError('Không ghi được phiếu điều chỉnh kho.');
      }
    } finally {
      setAdjSubmitting(false);
    }
  }

  async function handleManualAttendanceSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedShift || manualSubmitting) return;
    if (!manualTimeInput) {
      setManualError('Vui lòng chọn thời điểm chấm công thực tế.');
      return;
    }
    if (!manualReason.trim()) {
      setManualError('Vui lòng nhập lý do theo phiếu giấy.');
      return;
    }

    setManualSubmitting(true);
    setManualError(null);
    setManualSaved(null);

    try {
      const res = await cmsApi.createManualAttendance(session.access_token, {
        shift_id: selectedShift.shift_id,
        action: manualAction,
        actual_time: localInputToShopIso(manualTimeInput),
        reason: manualReason.trim(),
      });
      setManualSaved(res.data);
      setManualReason('');
      await loadShifts();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          onAuthExpired();
          return;
        }
        setManualError(
          err.requestId ? `${err.message} (Mã: ${err.requestId})` : err.message,
        );
      } else {
        setManualError('Không lưu được bản ghi nhập bù.');
      }
    } finally {
      setManualSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Thanh điều hướng con cho Quản lý */}
      <div className="cms-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`h-10 px-4 cms-pill-btn text-xs sm:text-sm font-semibold inline-flex items-center gap-2 ${
              activeTab === 'overview'
                ? 'bg-[var(--cms-house-green)] text-white'
                : 'bg-[var(--cms-bg-subtle)] text-[var(--cms-ink-primary)] border border-[var(--cms-border)]'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Doanh thu &amp; Kho</span>
            {reconciliations.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[11px] bg-[var(--cms-status-error-border)] text-white tabular-nums">
                {reconciliations.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('shifts')}
            className={`h-10 px-4 cms-pill-btn text-xs sm:text-sm font-semibold inline-flex items-center gap-2 ${
              activeTab === 'shifts'
                ? 'bg-[var(--cms-house-green)] text-white'
                : 'bg-[var(--cms-bg-subtle)] text-[var(--cms-ink-primary)] border border-[var(--cms-border)]'
            }`}
          >
            <CalendarClock className="w-4 h-4" />
            <span>Ca làm &amp; Nhập bù</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('assistant')}
            className={`h-10 px-4 cms-pill-btn text-xs sm:text-sm font-semibold inline-flex items-center gap-2 ${
              activeTab === 'assistant'
                ? 'bg-[var(--cms-house-green)] text-white'
                : 'bg-[var(--cms-bg-subtle)] text-[var(--cms-ink-primary)] border border-[var(--cms-border)]'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Trợ lý Quản lý &amp; SOP</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void refreshAll()}
          className="h-10 px-4 cms-pill-btn bg-white border border-[var(--cms-border-strong)] hover:border-[var(--cms-brand-green)] text-xs font-semibold text-[var(--cms-ink-primary)] inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Làm mới tất cả</span>
        </button>
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Cảnh báo tồn âm / Cần đối soát */}
          {reconciliations.length > 0 && (
            <section
              aria-label="Cần đối soát tồn kho"
              className="cms-card p-5 border-2 border-[var(--cms-status-error-border)] bg-[var(--cms-status-error-bg)]/55 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[var(--cms-status-error-fg)]">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <h2 className="text-base font-bold">
                    Cần đối soát — Phát hiện tồn kho âm ({reconciliations.length})
                  </h2>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {reconciliations.map((item) => {
                  const shortage = Math.abs(item.on_hand);
                  return (
                    <div
                      key={item.ingredient_id}
                      className="rounded-xl bg-white border border-[var(--cms-status-error-border)] p-4 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-[var(--cms-ink-primary)]">
                          {getIngredientLabel(item.ingredient_id)} ({item.ingredient_id})
                        </p>
                        <p className="text-xs text-[var(--cms-status-error-fg)] font-semibold mt-0.5 tabular-nums">
                          Tồn hiện tại: {formatQty(item.on_hand, item.unit)} · Đang thiếu{' '}
                          {formatQty(shortage, item.unit)}
                        </p>
                        <p className="text-[11px] text-[var(--cms-ink-muted)] mt-1 tabular-nums">
                          Phát hiện lúc: {formatVnDateTime(item.first_detected_at)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAdjIngredientId(item.ingredient_id);
                          setAdjCountedQty('0');
                          setAdjRequestId(createLowercaseUuid());
                          setAdjConflictNotice(null);
                          setAdjError(null);
                          setAdjSuccess(null);
                        }}
                        className="h-9 px-3.5 cms-pill-btn bg-[var(--cms-status-error-border)] text-white text-xs font-semibold shrink-0"
                      >
                        Đối soát ngay
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Báo cáo doanh thu ngày */}
          <section className="cms-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--cms-ink-primary)]">
                  Báo cáo doanh thu đã thanh toán
                </h2>
                <p className="text-xs text-[var(--cms-ink-secondary)]">
                  Tính theo ngày quán (Asia/Ho_Chi_Minh), chỉ cộng các đơn trạng thái paid.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const today = getShopTodayIsoDate();
                    setSalesDate(today);
                    void loadSales(today);
                  }}
                  className={`h-9 px-3 cms-pill-btn text-xs font-semibold border ${
                    salesDate === getShopTodayIsoDate()
                      ? 'bg-[var(--cms-green-light)] border-[var(--cms-brand-green)] text-[var(--cms-brand-green)]'
                      : 'bg-white border-[var(--cms-border-strong)] text-[var(--cms-ink-secondary)]'
                  }`}
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSalesDate(yesterdayIso);
                    void loadSales(yesterdayIso);
                  }}
                  className={`h-9 px-3 cms-pill-btn text-xs font-semibold border ${
                    salesDate === yesterdayIso
                      ? 'bg-[var(--cms-green-light)] border-[var(--cms-brand-green)] text-[var(--cms-brand-green)]'
                      : 'bg-white border-[var(--cms-border-strong)] text-[var(--cms-ink-secondary)]'
                  }`}
                >
                  Hôm qua
                </button>
                <label htmlFor="sales-date" className="text-xs font-semibold text-[var(--cms-ink-secondary)]">
                  Ngày:
                </label>
                <input
                  id="sales-date"
                  type="date"
                  value={salesDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setSalesDate(nextDate);
                    void loadSales(nextDate);
                  }}
                  className="h-10 px-3 rounded-[10px] border border-[var(--cms-border-strong)] bg-white text-sm tabular-nums"
                />
                <button
                  type="button"
                  disabled={salesLoading}
                  onClick={() => void loadSales(salesDate)}
                  className="h-10 px-4 cms-pill-btn bg-[var(--cms-cta-green)] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${salesLoading ? 'animate-spin' : ''}`} />
                  <span>Làm mới</span>
                </button>
              </div>
            </div>

            {salesError && (
              <p className="text-sm text-[var(--cms-status-error-fg)] font-medium">
                {salesError}
              </p>
            )}

            {sales && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-xl bg-[var(--cms-bg-subtle)] border border-[var(--cms-border)] p-4">
                  <div className="text-xs font-semibold text-[var(--cms-ink-muted)]">
                    Ngày báo cáo
                  </div>
                  <div className="mt-1 text-xl font-bold text-[var(--cms-ink-primary)] tabular-nums">
                    {sales.date}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--cms-bg-subtle)] border border-[var(--cms-border)] p-4">
                  <div className="text-xs font-semibold text-[var(--cms-ink-muted)]">
                    Số đơn đã thanh toán
                  </div>
                  <div className="mt-1 text-2xl font-bold text-[var(--cms-ink-primary)] tabular-nums">
                    {sales.paid_orders} đơn
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--cms-green-light)]/60 border border-[var(--cms-brand-green)] p-4">
                  <div className="text-xs font-semibold text-[var(--cms-brand-green)]">
                    Tổng doanh thu ({sales.currency})
                  </div>
                  <div className="mt-1 text-2xl font-bold text-[var(--cms-brand-green)] tabular-nums">
                    {formatVnd(sales.revenue_vnd)}
                  </div>
                </div>
              </div>
            )}

            {weeklySales && Array.isArray(weeklySales.days) && weeklySales.days.length > 0 && (
              <div className="rounded-xl border border-[var(--cms-border)] bg-[var(--cms-bg-subtle)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-[var(--cms-ink-primary)]">
                    <TrendingUp className="w-4 h-4 text-[var(--cms-brand-green)]" />
                    <span>Xu hướng doanh thu 7 ngày qua &amp; hôm nay</span>
                  </div>
                  <div className="text-xs font-semibold text-[var(--cms-brand-green)] tabular-nums">
                    Tổng 8 ngày: {weeklySales.paid_orders} đơn · {formatVnd(weeklySales.revenue_vnd)}
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 items-end pt-2">
                  {weeklySales.days.map((day) => {
                    const ratio = day.revenue_vnd / weeklyMaxRevenue;
                    const barHeightPx = day.revenue_vnd > 0 ? Math.max(14, Math.round(ratio * 84)) : 4;
                    const isSelected = day.date === salesDate;
                    const isToday = day.date === getShopTodayIsoDate();
                    const shortLabel = `${day.date.slice(8, 10)}/${day.date.slice(5, 7)}`;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => {
                          setSalesDate(day.date);
                          void loadSales(day.date);
                        }}
                        title={`${day.date}: ${day.paid_orders} đơn · ${formatVnd(day.revenue_vnd)}`}
                        className={`p-2 rounded-xl border text-center transition-colors flex flex-col items-center justify-end gap-1.5 ${
                          isSelected
                            ? 'bg-white border-[var(--cms-brand-green)] ring-1 ring-[var(--cms-brand-green)]'
                            : 'bg-white/60 border-transparent hover:bg-white hover:border-[var(--cms-border)]'
                        }`}
                      >
                        <span className="text-[10px] font-bold text-[var(--cms-ink-secondary)] tabular-nums">
                          {day.revenue_vnd > 0
                            ? `${Math.round(day.revenue_vnd / 1000)}k`
                            : '0 đ'}
                        </span>
                        <div className="w-full h-24 flex items-end justify-center">
                          <div
                            style={{ height: `${barHeightPx}px` }}
                            className={`w-7 sm:w-8 rounded-t-lg transition-all ${
                              day.revenue_vnd === 0
                                ? 'bg-[var(--cms-border-strong)]'
                                : isSelected
                                  ? 'bg-[var(--cms-house-green)]'
                                  : 'bg-[var(--cms-cta-green)]'
                            }`}
                          />
                        </div>
                        <span className="text-[11px] font-semibold text-[var(--cms-ink-primary)] tabular-nums">
                          {isToday ? 'Hôm nay' : shortLabel}
                        </span>
                        <span className="text-[10px] text-[var(--cms-ink-muted)] tabular-nums">
                          {day.paid_orders} đơn
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Tồn kho & Phiếu kiểm kê điều chỉnh */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className="lg:col-span-7 cms-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Package className="w-5 h-5 text-[var(--cms-brand-green)]" />
                  <h2 className="text-base font-bold text-[var(--cms-ink-primary)]">
                    Tồn kho nguyên liệu
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={stockLoading}
                  onClick={() => void loadInventory()}
                  className="text-xs font-semibold text-[var(--cms-brand-green)] hover:underline"
                >
                  {stockLoading ? 'Đang tải...' : 'Cập nhật số dư'}
                </button>
              </div>

              {stockError && (
                <p className="text-sm text-[var(--cms-status-error-fg)]">{stockError}</p>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--cms-border)] bg-[var(--cms-bg-ceramic)] text-[var(--cms-ink-secondary)]">
                      <th className="py-2.5 px-3 text-left font-semibold">Nguyên liệu</th>
                      <th className="py-2.5 px-3 text-left font-semibold">Đơn vị</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Tồn đầu</th>
                      <th className="py-2.5 px-3 text-right font-semibold">Tồn hiện tại</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--cms-border)]">
                    {stockItems.map((item) => {
                      const isNegative = item.on_hand < 0;
                      const pct =
                        item.opening_qty > 0
                          ? Math.max(0, Math.min(100, Math.round((item.on_hand / item.opening_qty) * 100)))
                          : 0;
                      const isLow = !isNegative && pct < 25;
                      return (
                        <tr key={item.ingredient_id}>
                          <td className="py-3 px-3 font-semibold text-[var(--cms-ink-primary)]">
                            <div>{item.name}</div>
                            <div className="mt-1.5 w-36 h-1.5 rounded-full bg-[var(--cms-bg-ceramic)] overflow-hidden">
                              <div
                                style={{ width: `${isNegative ? 100 : pct}%` }}
                                className={`h-full rounded-full ${
                                  isNegative
                                    ? 'bg-[var(--cms-status-error-border)]'
                                    : isLow
                                      ? 'bg-[var(--cms-status-warn-border)]'
                                      : 'bg-[var(--cms-cta-green)]'
                                }`}
                              />
                            </div>
                          </td>
                          <td className="py-3 px-3 text-[var(--cms-ink-secondary)]">
                            {item.unit}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-[var(--cms-ink-secondary)]">
                            {formatQty(item.opening_qty, item.unit)}
                          </td>
                          <td
                            className={`py-3 px-3 text-right tabular-nums font-bold ${
                              isNegative
                                ? 'text-[var(--cms-status-error-fg)]'
                                : 'text-[var(--cms-brand-green)]'
                            }`}
                          >
                            {formatQty(item.on_hand, item.unit)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="lg:col-span-5 cms-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[var(--cms-ink-primary)]">
                  Kiểm kê &amp; Điều chỉnh tồn kho
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setAdjRequestId(createLowercaseUuid());
                    setAdjConflictNotice(null);
                    setAdjError(null);
                    setAdjSuccess(null);
                  }}
                  className="text-xs font-semibold text-[var(--cms-brand-green)] hover:underline"
                >
                  UUID phiếu mới
                </button>
              </div>

              <form onSubmit={handleStockAdjustmentSubmit} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="adj-ingredient"
                    className="block text-xs font-semibold text-[var(--cms-ink-secondary)] mb-1"
                  >
                    Nguyên liệu
                  </label>
                  <select
                    id="adj-ingredient"
                    value={adjIngredientId}
                    onChange={(e) => {
                      setAdjIngredientId(e.target.value);
                      setAdjRequestId(createLowercaseUuid());
                      setAdjConflictNotice(null);
                      setAdjError(null);
                      setAdjSuccess(null);
                    }}
                    className="w-full h-11 px-3 rounded-[10px] border border-[var(--cms-border-strong)] bg-white text-sm"
                  >
                    {stockItems.map((item) => (
                      <option key={item.ingredient_id} value={item.ingredient_id}>
                        {item.name} ({item.unit}) — Hiện có: {item.on_hand} {item.unit}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="block text-xs font-semibold text-[var(--cms-ink-secondary)] mb-1">
                      Số dư máy đang đọc
                    </span>
                    <div className="h-11 px-3 rounded-[10px] border border-[var(--cms-border)] bg-[var(--cms-bg-ceramic)] flex items-center text-sm font-bold tabular-nums">
                      {selectedStockItem
                        ? formatQty(selectedStockItem.on_hand, selectedStockItem.unit)
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="adj-counted"
                      className="block text-xs font-semibold text-[var(--cms-ink-secondary)] mb-1"
                    >
                      Số kiểm thực tế ({selectedStockItem?.unit ?? ''})
                    </label>
                    <input
                      id="adj-counted"
                      type="number"
                      min={0}
                      value={adjCountedQty}
                      onChange={(e) => setAdjCountedQty(e.target.value)}
                      className="w-full h-11 px-3 rounded-[10px] border border-[var(--cms-border-strong)] bg-white text-sm font-bold tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="adj-reason"
                    className="block text-xs font-semibold text-[var(--cms-ink-secondary)] mb-1"
                  >
                    Lý do kiểm đếm / điều chỉnh
                  </label>
                  <input
                    id="adj-reason"
                    type="text"
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder="Ví dụ: Kiểm đếm tồn thực tế cuối ca"
                    className="w-full h-11 px-3 rounded-[10px] border border-[var(--cms-border-strong)] bg-white text-sm"
                  />
                </div>

                <p className="text-[11px] text-[var(--cms-ink-muted)] font-mono break-all">
                  request_id: {adjRequestId}
                </p>

                {adjConflictNotice && (
                  <div
                    role="alert"
                    className="rounded-xl p-3 text-xs bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)] font-medium"
                  >
                    {adjConflictNotice}
                  </div>
                )}

                {adjError && (
                  <div
                    role="alert"
                    className="rounded-xl p-3 text-xs bg-[var(--cms-status-error-bg)] text-[var(--cms-status-error-fg)] border border-[var(--cms-status-error-border)] font-medium"
                  >
                    {adjError}
                  </div>
                )}

                {adjSuccess && (
                  <div className="rounded-xl p-3 text-xs bg-[var(--cms-status-success-bg)] text-[var(--cms-status-success-fg)] border border-[var(--cms-status-success-border)] space-y-1">
                    <p className="font-bold">Đã ghi phiếu điều chỉnh thành công</p>
                    <p className="tabular-nums">
                      {getIngredientLabel(adjSuccess.ingredient_id)}: {adjSuccess.before_qty} →{' '}
                      {adjSuccess.after_qty}
                    </p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={adjSubmitting || !selectedStockItem}
                  className="w-full h-11 cms-pill-btn bg-[var(--cms-cta-green)] hover:bg-[var(--cms-cta-green-hover)] disabled:opacity-50 text-white text-sm font-semibold"
                >
                  {adjSubmitting ? 'Đang lưu...' : 'Xác nhận điều chỉnh kho'}
                </button>
              </form>
            </section>
          </div>
        </div>
      )}

      {activeTab === 'shifts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Danh sách ca làm & lịch sử sự kiện */}
          <section className="lg:col-span-7 cms-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[var(--cms-ink-primary)]">
                  Danh sách ca &amp; Lịch sử chấm công
                </h2>
                <p className="text-xs text-[var(--cms-ink-secondary)]">
                  Phân biệt rõ chấm công từ Wi-Fi thiết bị và Quản lý xác nhận theo phiếu giấy.
                </p>
              </div>
              <button
                type="button"
                disabled={shiftsLoading}
                onClick={() => void loadShifts()}
                className="text-xs font-semibold text-[var(--cms-brand-green)] hover:underline"
              >
                {shiftsLoading ? 'Đang tải...' : 'Tải lại ca'}
              </button>
            </div>

            {shiftsError && (
              <p className="text-sm text-[var(--cms-status-error-fg)]">{shiftsError}</p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl bg-[var(--cms-bg-subtle)] border border-[var(--cms-border)] p-3">
                <div className="text-[11px] text-[var(--cms-ink-muted)]">Tổng ca</div>
                <div className="text-lg font-bold tabular-nums">{shiftSummary.total}</div>
              </div>
              <div className="rounded-xl bg-[var(--cms-status-success-bg)]/50 border border-[var(--cms-status-success-border)]/40 p-3">
                <div className="text-[11px] text-[var(--cms-status-success-fg)]">Qua Wi-Fi</div>
                <div className="text-lg font-bold text-[var(--cms-status-success-fg)] tabular-nums">
                  {shiftSummary.wifiCount}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--cms-gold-soft)] border border-[var(--cms-gold)] p-3">
                <div className="text-[11px] text-[var(--cms-ink-secondary)]">Quản lý nhập bù</div>
                <div className="text-lg font-bold text-[var(--cms-ink-primary)] tabular-nums">
                  {shiftSummary.manualCount}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--cms-status-warn-bg)]/70 border border-[var(--cms-status-warn-border)]/50 p-3">
                <div className="text-[11px] text-[var(--cms-status-warn-fg)]">Thiếu chấm công</div>
                <div className="text-lg font-bold text-[var(--cms-status-warn-fg)] tabular-nums">
                  {shiftSummary.missingCount}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {shifts.map((shift) => {
                const missingCheckIn = !shift.check_in;
                const missingCheckOut = !shift.check_out;
                const events = shift.events ?? [];
                return (
                  <div
                    key={shift.shift_id}
                    className="rounded-xl border border-[var(--cms-border)] bg-[var(--cms-bg-subtle)] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[var(--cms-ink-primary)]">
                          Ca #{shift.shift_id} · Nhân viên #{shift.user_id} ·{' '}
                          <span className="tabular-nums">
                            {formatVnDateOnly(shift.starts_at)}
                          </span>
                        </p>
                        <p className="text-xs text-[var(--cms-ink-secondary)] tabular-nums">
                          Khung giờ: {formatVnTimeOnly(shift.starts_at)} –{' '}
                          {formatVnTimeOnly(shift.ends_at)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {missingCheckIn || missingCheckOut ? (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)]">
                            {missingCheckIn && missingCheckOut
                              ? 'Thiếu chấm công'
                              : missingCheckIn
                                ? 'Thiếu vào ca'
                                : 'Thiếu kết ca'}
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--cms-status-success-bg)] text-[var(--cms-status-success-fg)] border border-[var(--cms-status-success-border)]">
                            Đủ vào &amp; kết ca
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-white p-2.5 border border-[var(--cms-border)]">
                        <span className="text-[var(--cms-ink-muted)]">Giờ vào ca</span>
                        <div className="font-semibold tabular-nums mt-0.5">
                          {formatVnDateTime(shift.check_in)}
                        </div>
                      </div>
                      <div className="rounded-lg bg-white p-2.5 border border-[var(--cms-border)]">
                        <span className="text-[var(--cms-ink-muted)]">Giờ kết ca</span>
                        <div className="font-semibold tabular-nums mt-0.5">
                          {formatVnDateTime(shift.check_out)}
                        </div>
                      </div>
                    </div>

                    {events.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--cms-ink-muted)]">
                          Nhật ký chấm công ({events.length})
                        </p>
                        {events.map((ev) => (
                          <div
                            key={`${ev.shift_id}-${ev.action}-${ev.recorded_at}`}
                            className="rounded-lg bg-white border border-[var(--cms-border)] p-2.5 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-[var(--cms-ink-primary)]">
                                {ev.action === 'check_in' ? 'Vào ca' : 'Kết ca'}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                  ev.source === 'wifi'
                                    ? 'bg-[var(--cms-status-success-bg)] text-[var(--cms-status-success-fg)] border-[var(--cms-status-success-border)]'
                                    : 'bg-[var(--cms-gold-soft)] text-[var(--cms-ink-primary)] border-[var(--cms-gold)]'
                                }`}
                              >
                                {ev.source === 'wifi' ? (
                                  <>
                                    <Wifi className="w-3 h-3" />
                                    <span>Wi-Fi</span>
                                  </>
                                ) : (
                                  <>
                                    <ClipboardCheck className="w-3 h-3" />
                                    <span>Quản lý xác nhận</span>
                                  </>
                                )}
                              </span>
                            </div>
                            <div className="text-[var(--cms-ink-secondary)] tabular-nums">
                              Giờ thực tế: <strong>{formatVnDateTime(ev.actual_time)}</strong> · Giờ ghi:{' '}
                              {formatVnDateTime(ev.recorded_at)} · Người ghi: #{ev.recorded_by}
                            </div>
                            {ev.reason && (
                              <div className="text-[var(--cms-ink-primary)]">
                                Lý do: <strong>{ev.reason}</strong>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Form nhập bù theo phiếu giấy */}
          <section className="lg:col-span-5 cms-card p-5 space-y-4">
            <h2 className="text-base font-bold text-[var(--cms-ink-primary)]">
              Nhập bù chấm công theo phiếu giấy
            </h2>

            <form onSubmit={handleManualAttendanceSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="manual-shift"
                  className="block text-xs font-semibold text-[var(--cms-ink-secondary)] mb-1"
                >
                  Chọn ca làm
                </label>
                <select
                  id="manual-shift"
                  value={manualShiftId}
                  onChange={(e) => {
                    setManualShiftId(Number(e.target.value));
                    setManualTimeEdited(null);
                    setManualError(null);
                    setManualSaved(null);
                  }}
                  className="w-full h-11 px-3 rounded-[10px] border border-[var(--cms-border-strong)] bg-white text-sm"
                >
                  {shifts.map((s) => (
                    <option key={s.shift_id} value={s.shift_id}>
                      Ca #{s.shift_id} · {formatVnDateOnly(s.starts_at)} (
                      {formatVnTimeOnly(s.starts_at)}–{formatVnTimeOnly(s.ends_at)})
                      {s.check_in ? ' [Đã vào]' : ' [Chưa vào]'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[var(--cms-ink-secondary)] mb-1">
                  Hành động
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['check_in', 'Vào ca'],
                      ['check_out', 'Kết ca'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        setManualAction(value);
                        setManualTimeEdited(null);
                        setManualError(null);
                        setManualSaved(null);
                      }}
                      className={`h-11 rounded-xl border text-sm font-semibold ${
                        manualAction === value
                          ? 'bg-[var(--cms-green-light)] border-[var(--cms-brand-green)] text-[var(--cms-brand-green)]'
                          : 'bg-white border-[var(--cms-border-strong)] text-[var(--cms-ink-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {existingEventForSelectedAction && (
                <div className="rounded-xl p-3 text-xs bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)] space-y-1">
                  <p className="font-bold">
                    Ca này đã có bản ghi{' '}
                    {manualAction === 'check_in' ? 'Vào ca' : 'Kết ca'}!
                  </p>
                  <p className="tabular-nums">
                    Nguồn:{' '}
                    {existingEventForSelectedAction.source === 'wifi'
                      ? 'Wi-Fi'
                      : 'Quản lý xác nhận'}{' '}
                    · Lúc {formatVnDateTime(existingEventForSelectedAction.actual_time)}
                  </p>
                </div>
              )}

              <div>
                <label
                  htmlFor="manual-time"
                  className="block text-xs font-semibold text-[var(--cms-ink-secondary)] mb-1"
                >
                  Thời điểm làm thực tế (Giờ quán UTC+7)
                </label>
                <input
                  id="manual-time"
                  type="datetime-local"
                  value={manualTimeInput}
                  onChange={(e) => setManualTimeEdited(e.target.value)}
                  className="w-full h-11 px-3 rounded-[10px] border border-[var(--cms-border-strong)] bg-white text-sm tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="manual-reason"
                  className="block text-xs font-semibold text-[var(--cms-ink-secondary)] mb-1"
                >
                  Lý do theo phiếu giấy
                </label>
                <input
                  id="manual-reason"
                  type="text"
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                  placeholder="Ví dụ: Quên điện thoại"
                  className="w-full h-11 px-3 rounded-[10px] border border-[var(--cms-border-strong)] bg-white text-sm"
                />
              </div>

              {manualError && (
                <div
                  role="alert"
                  className="rounded-xl p-3 text-xs bg-[var(--cms-status-error-bg)] text-[var(--cms-status-error-fg)] border border-[var(--cms-status-error-border)] font-medium"
                >
                  {manualError}
                </div>
              )}

              {manualSaved && (
                <div className="rounded-xl p-3.5 text-xs bg-[var(--cms-status-success-bg)] text-[var(--cms-status-success-fg)] border border-[var(--cms-status-success-border)] space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Đã lưu bản ghi nhập bù</span>
                  </div>
                  <p className="tabular-nums">
                    Giờ thực tế: <strong>{formatVnDateTime(manualSaved.actual_time)}</strong>
                  </p>
                  <p className="tabular-nums">
                    Giờ nhập: {formatVnDateTime(manualSaved.recorded_at)} · Người nhập: #
                    {manualSaved.recorded_by}
                  </p>
                  <p>
                    Nguồn:{' '}
                    <strong>
                      {manualSaved.source === 'manual' ? 'Quản lý xác nhận' : 'Wi-Fi'}
                    </strong>{' '}
                    · Lý do: {manualSaved.reason}
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={manualSubmitting || !selectedShift}
                className="w-full h-11 cms-pill-btn bg-[var(--cms-cta-green)] hover:bg-[var(--cms-cta-green-hover)] disabled:opacity-50 text-white text-sm font-semibold"
              >
                {manualSubmitting ? 'Đang ghi nhận...' : 'Lưu xác nhận nhập bù'}
              </button>
            </form>
          </section>
        </div>
      )}

      {activeTab === 'assistant' && (
        <AiAssistantPanel
          token={session.access_token}
          role={session.role}
          isOnline={isOnline}
          initialFeature="management_assistant"
          onJumpToSalesReport={(date) => {
            setSalesDate(date);
            setActiveTab('overview');
            void loadSales(date);
          }}
          onAuthExpired={onAuthExpired}
        />
      )}
    </div>
  );
}
