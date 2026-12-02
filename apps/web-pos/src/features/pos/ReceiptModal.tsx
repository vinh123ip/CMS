import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react';
import type { Receipt } from '../../api/types';
import { formatVnDateTime, formatVnd } from '../../utils/format';

interface ReceiptModalProps {
  receipt: Receipt;
  savedOffline?: boolean;
  soldAt?: string;
  checkingStatus?: boolean;
  statusNote?: string | null;
  onRefreshQrStatus?: (orderId: string) => void;
  onClose: () => void;
}

export function ReceiptModal({
  receipt,
  savedOffline = false,
  soldAt,
  checkingStatus = false,
  statusNote,
  onRefreshQrStatus,
  onClose,
}: ReceiptModalProps) {
  const [copiedId, setCopiedId] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const isPaid = receipt.status === 'paid';
  const isQrPending = receipt.method === 'qr' && receipt.status === 'pending';

  async function copyOrderId() {
    try {
      await navigator.clipboard.writeText(receipt.order_id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Fallback: không làm gián đoạn giao diện nếu clipboard bị chặn
    }
  }

  async function copyConfirmCommand() {
    const cmd = `.\\.venv\\Scripts\\python scripts/confirm_qr.py ${receipt.order_id} ${receipt.total_vnd} <EVENT_UUID>`;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // ignore
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Phiếu bán hàng"
    >
      <div className="w-full max-w-lg cms-card bg-white overflow-hidden shadow-[var(--cms-shadow-modal)]">
        <div className="px-6 py-4 bg-[var(--cms-house-green)] text-white flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-[var(--cms-ink-inverse-soft)]">
              {savedOffline ? 'Phiếu bán lưu ngoại tuyến' : 'Phiếu bán hàng chính thức'}
            </p>
            <h3 className="text-lg font-bold">
              {isQrPending
                ? 'Chờ thanh toán QR'
                : savedOffline
                  ? 'Đã lưu trên máy (Chờ đồng bộ)'
                  : 'Đã thanh toán'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng phiếu bán"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Trạng thái thanh toán */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {savedOffline ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)]">
                <Clock className="w-4 h-4" />
                Đã lưu trên máy · Chờ đồng bộ
              </span>
            ) : isPaid ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--cms-status-success-bg)] text-[var(--cms-status-success-fg)] border border-[var(--cms-status-success-border)]">
                <CheckCircle2 className="w-4 h-4" />
                Đã thanh toán ({receipt.method === 'qr' ? 'QR' : 'Tiền mặt'})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)]">
                <Clock className="w-4 h-4" />
                Chờ thanh toán
              </span>
            )}

            {soldAt && (
              <span className="text-xs text-[var(--cms-ink-muted)] tabular-nums">
                {formatVnDateTime(soldAt)}
              </span>
            )}
          </div>

          {/* Mã đơn + nút sao chép */}
          <div className="rounded-xl bg-[var(--cms-bg-subtle)] border border-[var(--cms-border)] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--cms-ink-secondary)]">
                Mã đơn (order_id)
              </span>
              <button
                type="button"
                onClick={() => void copyOrderId()}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-white border border-[var(--cms-border-strong)] hover:border-[var(--cms-brand-green)] text-[var(--cms-brand-green)] inline-flex items-center gap-1.5"
              >
                {copiedId ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Đã sao chép</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Sao chép mã đơn</span>
                  </>
                )}
              </button>
            </div>
            <p className="font-mono text-xs sm:text-sm text-[var(--cms-ink-primary)] break-all select-all">
              {receipt.order_id}
            </p>
          </div>

          {isQrPending && (
            <div className="rounded-xl bg-[var(--cms-status-warn-bg)]/60 border border-[var(--cms-status-warn-border)] p-4 space-y-2.5">
              <p className="text-sm font-semibold text-[var(--cms-status-warn-fg)]">
                Đơn QR đang ở trạng thái chờ xác nhận từ cổng thanh toán.
              </p>
              <p className="text-xs text-[var(--cms-ink-secondary)] leading-relaxed">
                Người diễn tập sao chép mã đơn ở trên rồi chạy{' '}
                <code className="px-1.5 py-0.5 rounded bg-white/80 font-mono">
                  scripts/confirm_qr.py
                </code>{' '}
                (không chứa khóa bí mật trên client), sau đó bấm &ldquo;Kiểm tra trạng thái&rdquo;.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {onRefreshQrStatus && (
                  <button
                    type="button"
                    disabled={checkingStatus}
                    onClick={() => onRefreshQrStatus(receipt.order_id)}
                    className="h-10 px-4 cms-pill-btn bg-[var(--cms-cta-green)] hover:bg-[var(--cms-cta-green-hover)] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-4 h-4 ${checkingStatus ? 'animate-spin' : ''}`} />
                    <span>{checkingStatus ? 'Đang kiểm tra...' : 'Kiểm tra trạng thái'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void copyConfirmCommand()}
                  className="h-10 px-3.5 cms-pill-btn bg-white border border-[var(--cms-border-strong)] text-xs font-semibold text-[var(--cms-ink-primary)] inline-flex items-center gap-1.5"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>{copiedCmd ? 'Đã sao chép lệnh mẫu' : 'Sao chép lệnh diễn tập'}</span>
                </button>
              </div>
              {statusNote && (
                <p className="text-xs font-medium text-[var(--cms-ink-primary)]">
                  {statusNote}
                </p>
              )}
            </div>
          )}

          {/* Danh sách món */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--cms-ink-muted)] mb-2">
              Chi tiết món ({receipt.items.length} dòng)
            </h4>
            <div className="divide-y divide-[var(--cms-border)] border-y border-[var(--cms-border)]">
              {receipt.items.map((item, idx) => (
                <div
                  key={`${item.variant_id}-${item.extra_milk ? 'extra' : 'std'}-${idx}`}
                  className="py-2.5 flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-[var(--cms-ink-primary)]">
                      {item.name} ({item.size}) × {item.qty}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          item.extra_milk
                            ? 'bg-[var(--cms-gold-soft)] text-[var(--cms-ink-primary)] border border-[var(--cms-gold)]'
                            : 'bg-[var(--cms-bg-ceramic)] text-[var(--cms-ink-secondary)]'
                        }`}
                      >
                        {item.extra_milk ? 'Nhiều sữa (Miễn phí)' : 'Chuẩn'}
                      </span>
                      <span className="text-xs text-[var(--cms-ink-muted)] tabular-nums">
                        {formatVnd(item.unit_price_vnd)} / ly
                      </span>
                    </div>
                  </div>
                  <div className="text-sm font-bold text-[var(--cms-ink-primary)] tabular-nums">
                    {formatVnd(item.unit_price_vnd * item.qty)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tổng kết tiền */}
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between font-bold text-base">
              <span>Tổng thanh toán</span>
              <span className="text-[var(--cms-brand-green)] tabular-nums">
                {formatVnd(receipt.total_vnd)}
              </span>
            </div>
            {receipt.method === 'cash' && (
              <>
                <div className="flex items-center justify-between text-[var(--cms-ink-secondary)]">
                  <span>Tiền khách đưa</span>
                  <span className="tabular-nums font-medium">
                    {formatVnd(receipt.received_vnd)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[var(--cms-ink-primary)] font-semibold">
                  <span>Tiền thừa trả khách</span>
                  <span className="tabular-nums">{formatVnd(receipt.change_vnd)}</span>
                </div>
              </>
            )}
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="h-11 px-6 cms-pill-btn bg-[var(--cms-house-green)] hover:opacity-95 text-white text-sm font-semibold"
            >
              Hoàn tất
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
