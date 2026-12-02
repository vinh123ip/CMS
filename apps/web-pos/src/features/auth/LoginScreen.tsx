import { useState, type FormEvent } from 'react';
import { Coffee, Lock, LogIn, ShieldAlert, User, WifiOff } from 'lucide-react';
import { ApiClientError, cmsApi } from '../../api/client';
import type { ClientSession } from '../../api/types';

interface LoginScreenProps {
  isOnline: boolean;
  expiredMessage: string | null;
  onSuccess: (session: ClientSession) => void;
}

export function LoginScreen({ isOnline, expiredMessage, onSuccess }: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!username.trim() || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setRequestId(null);

    try {
      const res = await cmsApi.login({
        username: username.trim(),
        password,
      });
      onSuccess({
        ...res.data,
        username: username.trim(),
        issued_at_ms: Date.now(),
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setRequestId(err.requestId);
        if (err.status === 401) {
          setErrorMsg('Sai tên đăng nhập hoặc mật khẩu. Vui lòng kiểm tra lại.');
        } else if (err.status === 403) {
          setErrorMsg('Tài khoản này không được phép truy cập phiên làm việc hiện tại.');
        } else {
          setErrorMsg(err.message);
        }
      } else {
        setErrorMsg('Không thể đăng nhập lúc này.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8 bg-[var(--cms-bg-canvas)]">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 cms-card overflow-hidden">
        {/* Dải thương hiệu House Green bên trái */}
        <div className="md:col-span-5 bg-[var(--cms-house-green)] text-white p-8 flex flex-col justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-white/10 text-xs font-medium tracking-wide uppercase">
              <Coffee className="w-4 h-4 text-[var(--cms-gold)]" />
              <span>Coffee Management System</span>
            </div>
            <h1 className="mt-5 text-2xl font-bold leading-snug">
              Quầy thu ngân &amp; Điều hành quán cà phê
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--cms-ink-inverse-soft)]">
              Đăng nhập bằng tài khoản <strong className="text-white">thu ngân (staff)</strong> để mở quầy bán hàng, hoặc <strong className="text-white">quản lý (manager)</strong> để xem doanh thu, kho và đối soát ca.
            </p>
          </div>

          <div className="rounded-xl bg-white/10 p-4 border border-white/15">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cms-gold)]">
              Quy trình chuẩn tại quầy
            </p>
            <ul className="mt-2 space-y-1.5 text-xs text-[var(--cms-ink-inverse-soft)]">
              <li>• Bán tiền mặt &amp; QR mô phỏng đồng bộ tồn kho tức thời.</li>
              <li>• Mất mạng vẫn bán tiền mặt từ menu đã ký và tự đồng bộ khi có mạng.</li>
              <li>• Trợ lý SOP &amp; Báo cáo quản lý có trích dẫn nguồn.</li>
            </ul>
          </div>
        </div>

        {/* Form đăng nhập bên phải */}
        <div className="md:col-span-7 p-8 md:p-10 bg-[var(--cms-bg-card)] flex flex-col justify-center">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[var(--cms-ink-primary)]">
                Đăng nhập hệ thống
              </h2>
              <p className="mt-1 text-sm text-[var(--cms-ink-secondary)]">
                Chi nhánh mặc định được xác định từ tài khoản đăng nhập.
              </p>
            </div>
            {!isOnline && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)]">
                <WifiOff className="w-3.5 h-3.5" />
                Mất mạng
              </span>
            )}
          </div>

          {expiredMessage && (
            <div
              role="alert"
              className="mt-5 rounded-xl px-4 py-3 text-sm bg-[var(--cms-status-warn-bg)] text-[var(--cms-status-warn-fg)] border border-[var(--cms-status-warn-border)] flex items-start gap-2.5"
            >
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{expiredMessage}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mt-5 rounded-xl px-4 py-3 text-sm bg-[var(--cms-status-error-bg)] text-[var(--cms-status-error-fg)] border border-[var(--cms-status-error-border)]"
            >
              <p className="font-medium">{errorMsg}</p>
              {requestId && (
                <p className="mt-1 text-xs opacity-80 tabular-nums">
                  Mã tra cứu: {requestId}
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="login-username"
                className="block text-sm font-semibold text-[var(--cms-ink-primary)] mb-1.5"
              >
                Tên đăng nhập
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[var(--cms-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Nhập staff hoặc manager"
                  className="w-full h-12 pl-10 pr-4 rounded-[10px] border border-[var(--cms-border-strong)] bg-white text-[var(--cms-ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--cms-brand-green)] focus:border-[var(--cms-brand-green)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-semibold text-[var(--cms-ink-primary)] mb-1.5"
              >
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--cms-ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu tài khoản demo"
                  className="w-full h-12 pl-10 pr-4 rounded-[10px] border border-[var(--cms-border-strong)] bg-white text-[var(--cms-ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--cms-brand-green)] focus:border-[var(--cms-brand-green)]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 cms-pill-btn bg-[var(--cms-cta-green)] hover:bg-[var(--cms-cta-green-hover)] disabled:opacity-60 text-white font-semibold text-base inline-flex items-center justify-center gap-2"
            >
              <LogIn className="w-5 h-5" />
              <span>{submitting ? 'Đang xác thực...' : 'Đăng nhập'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
