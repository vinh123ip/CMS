import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  ExternalLink,
  HelpCircle,
  Send,
  Sparkles,
} from 'lucide-react';
import { ApiClientError, cmsApi } from '../../api/client';
import type { AiAnswer, AiCitation, AiFeature, AiStatus, UserRole } from '../../api/types';
import { formatVnDateTime, formatVnd } from '../../utils/format';

interface AiAssistantPanelProps {
  token: string;
  role: UserRole;
  isOnline: boolean;
  initialFeature?: AiFeature;
  onJumpToSalesReport?: (date: string) => void;
  onAuthExpired: () => void;
}

const STATUS_META: Record<
  AiStatus,
  { label: string; className: string }
> = {
  answered: {
    label: 'Đã trả lời (AI)',
    className:
      'bg-[var(--cms-status-success-bg)] text-[var(--cms-status-success-fg)] border-[var(--cms-status-success-border)]',
  },
  source_only: {
    label: 'Nguồn / Báo cáo trực tiếp',
    className:
      'bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border-[var(--cms-status-warn-border)]',
  },
  no_evidence: {
    label: 'Không có bằng chứng SOP',
    className:
      'bg-[var(--cms-bg-ceramic)] text-[var(--cms-ink-secondary)] border-[var(--cms-border-strong)]',
  },
  clarification_required: {
    label: 'Cần làm rõ ngày',
    className:
      'bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border-[var(--cms-status-warn-border)]',
  },
  unavailable: {
    label: 'Tạm chưa khả dụng',
    className:
      'bg-[var(--cms-status-error-bg)] text-[var(--cms-status-error-fg)] border-[var(--cms-status-error-border)]',
  },
  rejected: {
    label: 'Bị từ chối',
    className:
      'bg-[var(--cms-status-error-bg)] text-[var(--cms-status-error-fg)] border-[var(--cms-status-error-border)]',
  },
};

const SOP_SUGGESTIONS = [
  'Mất mạng lúc bán thì làm gì?',
  'Khách quét QR xong khi nào đơn đã trả tiền?',
  'Quên điện thoại thì vào ca thế nào?',
];

const MANAGER_SUGGESTIONS = [
  'Doanh thu hôm nay bao nhiêu?',
  'Doanh thu hôm qua bao nhiêu?',
  'Doanh thu 7 ngày qua bao nhiêu?',
  'Thống kê doanh thu 1 tuần qua',
  'Doanh thu bao nhiêu?',
];

export function AiAssistantPanel({
  token,
  role,
  isOnline,
  initialFeature = 'knowledge_assistant',
  onJumpToSalesReport,
  onAuthExpired,
}: AiAssistantPanelProps) {
  const [feature, setFeature] = useState<AiFeature>(
    role === 'manager' ? initialFeature : 'knowledge_assistant',
  );
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const [errorInfo, setErrorInfo] = useState<{
    status: number;
    message: string;
    requestId: string | null;
  } | null>(null);

  const [selectedSource, setSelectedSource] = useState<AiCitation | null>(null);
  const [sourceLoading, setSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);

  async function submitQuestion(text: string, targetFeature = feature) {
    const trimmed = text.trim();
    if (!trimmed) return;
    setQuestion(trimmed);
    setLoading(true);
    setErrorInfo(null);
    setSelectedSource(null);
    setSourceError(null);

    try {
      const res = await cmsApi.askAi(token, {
        feature: targetFeature,
        question: trimmed,
      });
      setAnswer(res.data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          onAuthExpired();
          return;
        }
        setErrorInfo({
          status: err.status,
          message: err.message,
          requestId: err.requestId,
        });
      } else {
        setErrorInfo({
          status: 0,
          message: 'Không thể gửi câu hỏi tới trợ lý.',
          requestId: null,
        });
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleOpenCitation(chunkId: string) {
    setSourceLoading(true);
    setSourceError(null);
    try {
      const res = await cmsApi.openAiSource(token, chunkId);
      setSelectedSource(res.data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          onAuthExpired();
          return;
        }
        setSourceError(err.message);
      } else {
        setSourceError('Không tải được đoạn SOP gốc.');
      }
    } finally {
      setSourceLoading(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  const suggestions =
    feature === 'management_assistant' ? MANAGER_SUGGESTIONS : SOP_SUGGESTIONS;

  return (
    <section className="cms-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-[var(--cms-green-light)] text-[var(--cms-brand-green)] flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[var(--cms-ink-primary)]">
              Trợ lý thông minh CMS
            </h2>
            <p className="text-xs text-[var(--cms-ink-secondary)]">
              Mọi câu trả lời đều qua kiểm tra quyền và trích dẫn nguồn từ backend.
            </p>
          </div>
        </div>

        {role === 'manager' && (
          <div className="inline-flex rounded-full p-1 bg-[var(--cms-bg-ceramic)] border border-[var(--cms-border)]">
            <button
              type="button"
              onClick={() => {
                setFeature('knowledge_assistant');
                setAnswer(null);
                setErrorInfo(null);
                setSelectedSource(null);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                feature === 'knowledge_assistant'
                  ? 'bg-[var(--cms-house-green)] text-white'
                  : 'text-[var(--cms-ink-secondary)] hover:text-[var(--cms-ink-primary)]'
              }`}
            >
              Tra cứu SOP
            </button>
            <button
              type="button"
              onClick={() => {
                setFeature('management_assistant');
                setAnswer(null);
                setErrorInfo(null);
                setSelectedSource(null);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                feature === 'management_assistant'
                  ? 'bg-[var(--cms-house-green)] text-white'
                  : 'text-[var(--cms-ink-secondary)] hover:text-[var(--cms-ink-primary)]'
              }`}
            >
              Doanh thu quản lý
            </button>
          </div>
        )}
      </div>

      {!isOnline && (
        <div className="rounded-xl px-4 py-3 text-xs bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)]">
          Trình duyệt đang mất mạng. Trợ lý AI cần kết nối tới máy chủ CMS.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {suggestions.map((item) => (
          <button
            key={item}
            type="button"
            disabled={loading}
            onClick={() => void submitQuestion(item)}
            className="px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--cms-bg-subtle)] hover:bg-[var(--cms-bg-ceramic)] text-[var(--cms-ink-primary)] border border-[var(--cms-border)] transition-colors"
          >
            {item}
          </button>
        ))}
      </div>

      <form onSubmit={handleFormSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            feature === 'management_assistant'
              ? 'Ví dụ: Doanh thu hôm nay bao nhiêu? hoặc ngày YYYY-MM-DD'
              : 'Ví dụ: Mất mạng lúc bán thì làm gì?'
          }
          className="flex-1 h-11 px-4 rounded-full border border-[var(--cms-border-strong)] bg-white text-sm text-[var(--cms-ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--cms-brand-green)]"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="h-11 px-5 cms-pill-btn bg-[var(--cms-cta-green)] hover:bg-[var(--cms-cta-green-hover)] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0"
        >
          <Send className="w-4 h-4" />
          <span>{loading ? 'Đang hỏi...' : 'Gửi câu hỏi'}</span>
        </button>
      </form>

      {errorInfo && (
        <div
          role="alert"
          className="rounded-xl p-4 bg-[var(--cms-status-error-bg)] text-[var(--cms-status-error-fg)] border border-[var(--cms-status-error-border)] text-sm space-y-1"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {errorInfo.status === 403
                ? 'Không có quyền truy cập (403)'
                : 'Không thể tra cứu'}
            </span>
          </div>
          <p>{errorInfo.message}</p>
          {errorInfo.requestId && (
            <p className="text-xs opacity-80 tabular-nums">
              Mã tra cứu: {errorInfo.requestId}
            </p>
          )}
        </div>
      )}

      {answer && (
        <div className="rounded-xl border border-[var(--cms-border)] bg-[var(--cms-bg-subtle)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${STATUS_META[answer.status].className}`}
            >
              {STATUS_META[answer.status].label}
            </span>
            <span className="text-xs text-[var(--cms-ink-muted)] tabular-nums">
              {answer.model_version ? `Model: ${answer.model_version}` : 'Chế độ dự phòng / không dùng LLM'}
              {' · '}
              Mã: {answer.request_id.slice(0, 8)}
            </span>
          </div>

          {answer.status === 'source_only' && (
            <p className="text-xs font-medium text-[var(--cms-status-warn-fg)] bg-[var(--cms-status-warn-bg)] border border-[var(--cms-status-warn-border)] rounded-lg px-3 py-2">
              {answer.feature === 'management_assistant'
                ? 'Dịch vụ AI đang gián đoạn — Đang hiển thị số liệu báo cáo trực tiếp từ MySQL.'
                : 'Dịch vụ AI đang gián đoạn — Đang hiển thị nguyên văn đoạn SOP đã duyệt.'}
            </p>
          )}

          <p className="text-sm leading-relaxed text-[var(--cms-ink-primary)] font-medium">
            {answer.answer}
          </p>

          {answer.status === 'clarification_required' && (
            <div className="rounded-lg bg-white border border-[var(--cms-border)] p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cms-ink-secondary)]">
                <HelpCircle className="w-4 h-4 text-[var(--cms-status-warn-fg)]" />
                <span>Hãy chọn kỳ báo cáo cụ thể: hôm nay, hôm qua, 7 ngày qua hoặc ngày YYYY-MM-DD</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  'Doanh thu hôm nay bao nhiêu?',
                  'Doanh thu hôm qua bao nhiêu?',
                  'Doanh thu 7 ngày qua bao nhiêu?',
                ].map(
                  (hint) => (
                    <button
                      key={hint}
                      type="button"
                      onClick={() => void submitQuestion(hint, 'management_assistant')}
                      className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--cms-green-light)] text-[var(--cms-brand-green)] hover:opacity-90"
                    >
                      {hint}
                    </button>
                  ),
                )}
              </div>
            </div>
          )}

          {answer.report && (
            <div className="rounded-xl bg-white border border-[var(--cms-border)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--cms-brand-green)]">
                  <BarChart3 className="w-4 h-4" />
                  <span>Số liệu doanh thu từ báo cáo ({answer.report.date})</span>
                </div>
                {onJumpToSalesReport && (
                  <button
                    type="button"
                    onClick={() => onJumpToSalesReport(answer.report!.date)}
                    className="text-xs font-semibold text-[var(--cms-brand-green)] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Đối chiếu trên màn hình Báo cáo</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-2.5 rounded-lg bg-[var(--cms-bg-canvas)]">
                  <div className="text-xs text-[var(--cms-ink-muted)]">Số đơn đã trả</div>
                  <div className="text-lg font-bold text-[var(--cms-ink-primary)] tabular-nums">
                    {answer.report.paid_orders} đơn
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--cms-bg-canvas)]">
                  <div className="text-xs text-[var(--cms-ink-muted)]">Doanh thu</div>
                  <div className="text-lg font-bold text-[var(--cms-brand-green)] tabular-nums">
                    {formatVnd(answer.report.revenue_vnd)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[var(--cms-bg-canvas)] col-span-2 sm:col-span-1">
                  <div className="text-xs text-[var(--cms-ink-muted)]">Dữ liệu tính đến</div>
                  <div className="text-xs font-semibold text-[var(--cms-ink-primary)] tabular-nums mt-1">
                    {formatVnDateTime(answer.data_as_of)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {answer.citations.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--cms-ink-secondary)]">
                Nguồn SOP trích dẫn (bấm để mở văn bản đã duyệt):
              </p>
              <div className="flex flex-wrap gap-2">
                {answer.citations.map((c) => (
                  <button
                    key={c.chunk_id}
                    type="button"
                    onClick={() => void handleOpenCitation(c.chunk_id)}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white border border-[var(--cms-brand-green)] text-[var(--cms-brand-green)] hover:bg-[var(--cms-green-light)] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span className="tabular-nums">{c.chunk_id}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {sourceLoading && (
            <p className="text-xs text-[var(--cms-ink-secondary)]">
              Đang tải đoạn SOP đã duyệt...
            </p>
          )}

          {sourceError && (
            <p className="text-xs text-[var(--cms-status-error-fg)]">{sourceError}</p>
          )}

          {selectedSource && (
            <div className="rounded-xl bg-white border border-[var(--cms-brand-green)] p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--cms-brand-green)]">
                  Tài liệu: {selectedSource.document_id} · Phiên bản {selectedSource.version}
                </span>
                <span className="text-xs text-[var(--cms-ink-muted)] tabular-nums">
                  chunk_id: {selectedSource.chunk_id}
                </span>
              </div>
              <p className="text-sm text-[var(--cms-ink-primary)] leading-relaxed">
                {selectedSource.excerpt}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
