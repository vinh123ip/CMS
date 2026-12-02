import { useEffect, useState } from 'react';
import { Coffee, LogOut, ShieldCheck, Store } from 'lucide-react';
import type { ClientSession } from './api/types';
import {
  clearStoredSession,
  loadStoredSession,
  saveStoredSession,
} from './features/auth/authStorage';
import { LoginScreen } from './features/auth/LoginScreen';
import { ManagerWorkspace } from './features/manager/ManagerWorkspace';
import { PosWorkspace } from './features/pos/PosWorkspace';

export function App() {
  const [session, setSession] = useState<ClientSession | null>(() => loadStoredSession());
  const [expiredMessage, setExpiredMessage] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  function handleLoginSuccess(nextSession: ClientSession) {
    saveStoredSession(nextSession);
    setSession(nextSession);
    setExpiredMessage(null);
  }

  function handleLogout(reason?: string) {
    clearStoredSession();
    setSession(null);
    setExpiredMessage(reason ?? null);
  }

  if (!session) {
    return (
      <LoginScreen
        isOnline={isOnline}
        expiredMessage={expiredMessage}
        onSuccess={handleLoginSuccess}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--cms-bg-canvas)] text-[var(--cms-ink-primary)] flex flex-col">
      <header className="bg-[var(--cms-house-green)] text-white shadow-[var(--cms-shadow-nav)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center">
              <Coffee className="w-5 h-5 text-[var(--cms-gold)]" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold leading-tight">
                {session.role === 'manager'
                  ? 'CMS Quản lý — Điều hành chi nhánh'
                  : 'CMS POS — Quầy thu ngân'}
              </h1>
              <p className="text-xs text-[var(--cms-ink-inverse-soft)] flex items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <Store className="w-3.5 h-3.5" />
                  Chi nhánh #{session.branch_id}
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {session.username} (
                  {session.role === 'manager' ? 'Quản lý' : 'Thu ngân'})
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleLogout()}
            className="h-10 px-4 cms-pill-btn bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5">
        {session.role === 'manager' ? (
          <ManagerWorkspace
            session={session}
            isOnline={isOnline}
            onAuthExpired={() =>
              handleLogout('Phiên quản lý đã hết hạn (401). Vui lòng đăng nhập lại.')
            }
          />
        ) : (
          <PosWorkspace
            session={session}
            isOnline={isOnline}
            onAuthExpired={() =>
              handleLogout(
                'Phiên thu ngân đã hết hạn (401). Hàng đợi offline vẫn được giữ nguyên trên máy — hãy đăng nhập lại để đồng bộ.',
              )
            }
          />
        )}
      </main>
    </div>
  );
}

export default App;
