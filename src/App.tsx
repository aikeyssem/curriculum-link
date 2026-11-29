import { useState } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './state/AppContext';
import { UiProvider } from './components/StandardViews';
import { cx } from './components/ui';
import HomePage from './pages/HomePage';
import SearchPage from './pages/SearchPage';
import RecommendPage from './pages/RecommendPage';
import CartPage from './pages/CartPage';
import ProjectsPage from './pages/ProjectsPage';
import DesignPage from './pages/DesignPage';
import PlanPage from './pages/PlanPage';
import ExportPage from './pages/ExportPage';
import SettingsPage from './pages/SettingsPage';
import DataPage from './pages/DataPage';
import ProjectPicker from './pages/ProjectPicker';
import PrivacyNotice from './components/PrivacyNotice';

const NAV = [
  { to: '/', label: '홈', end: true },
  { to: '/search', label: '교육과정 검색' },
  { to: '/recommend', label: '교과 융합 추천' },
  { to: '/design', label: '교육과정 재구성' },
  { to: '/plan', label: '교수·학습 과정안' },
  { to: '/projects', label: '내 프로젝트' },
];

function Shell() {
  const { cur, error, cart, toasts, profile, setProfile } = useApp();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur no-print">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
          <NavLink to="/" className="flex items-center gap-2 font-bold text-slate-900">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-sm text-white">LINK</span>
            <span className="text-lg">교육과정 LINK</span>
          </NavLink>
          <nav className="ml-4 hidden flex-1 items-center gap-1 lg:flex" aria-label="주 메뉴">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('rounded-lg px-3 py-1.5 text-[15px] font-medium', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100')}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <NavLink to="/cart" className={({ isActive }) => cx('relative rounded-lg px-3 py-1.5 text-sm font-medium', isActive ? 'bg-leaf-50 text-leaf-700' : 'text-slate-600 hover:bg-slate-100')} data-testid="nav-cart">
              장바구니 <span className="ml-0.5 rounded-full bg-leaf-600 px-1.5 text-xs text-white">{cart.length}</span>
            </NavLink>
            <button className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label="메뉴 열기">
              메뉴
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-slate-100 px-4 pb-3 lg:hidden" onClick={() => setOpen(false)}>
            {[...NAV, { to: '/settings', label: '설정·개인정보' }, { to: '/data', label: '데이터 출처·검증' }].map((n) => (
              <NavLink key={n.to} to={n.to} end={(n as any).end} className={({ isActive }) => cx('block rounded-lg px-3 py-2', isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-700')}>
                {n.label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6" key={loc.pathname.split('/')[1]}>
        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-800">
            교육과정 데이터를 불러오지 못했습니다: {error}
            <div className="mt-2 text-sm">인터넷 연결을 확인하고 새로고침해 주세요.</div>
          </div>
        ) : !cur ? (
          <div className="py-24 text-center text-slate-500">교육과정 데이터를 불러오는 중…</div>
        ) : (
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/recommend" element={<RecommendPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/design" element={<ProjectPicker target="design" />} />
            <Route path="/design/:id" element={<DesignPage />} />
            <Route path="/plan" element={<ProjectPicker target="plan" />} />
            <Route path="/plan/:id" element={<PlanPage />} />
            <Route path="/export/:id" element={<ExportPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/data" element={<DataPage />} />
            <Route path="*" element={<div className="py-20 text-center text-slate-500">페이지를 찾을 수 없습니다.</div>} />
          </Routes>
        )}
      </main>

      <footer className="mt-10 border-t border-slate-200 bg-slate-50 no-print">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-4 text-xs text-slate-500">
          <span>교육과정 원문 출처: 국가교육과정정보센터(NCIC) · 공공누리 제2유형(출처표시·상업적 이용금지)</span>
          <NavLink to="/data" className="underline">
            데이터 출처·검증
          </NavLink>
          <NavLink to="/settings" className="underline">
            설정·개인정보 처리 안내
          </NavLink>
          {cur && (
            <label className="ml-auto flex items-center gap-1">
              교육과정 버전
              <select aria-label="교육과정 버전" className="rounded border border-slate-300 bg-white px-1 py-0.5" value={profile} onChange={(e) => setProfile(e.target.value as any)}>
                {cur.raw.profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </footer>

      <PrivacyNotice />
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={cx('pointer-events-auto rounded-lg px-4 py-2 text-sm text-white shadow-lg', t.kind === 'err' ? 'bg-red-600' : t.kind === 'warn' ? 'bg-amber-600' : 'bg-slate-800')}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <UiProvider>
        <Shell />
      </UiProvider>
    </AppProvider>
  );
}
