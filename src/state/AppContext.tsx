import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { loadCurriculum, type Curriculum } from '../data/curriculum';
import type { ProfileId } from '../types/curriculum';
import { kvGet, kvSet } from '../store/db';
import { initTelemetry, track } from '../telemetry/client';

export interface CartItem {
  id: string; // Standard.id
  memo: string;
  addedAt: string;
}

interface Toast {
  id: number;
  text: string;
  kind: 'ok' | 'warn' | 'err';
}

interface Ctx {
  cur: Curriculum | null;
  error: string | null;
  profile: ProfileId;
  setProfile: (p: ProfileId) => void;
  favorites: string[];
  toggleFavorite: (id: string) => void;
  cart: CartItem[];
  addToCart: (ids: string[]) => void;
  removeFromCart: (id: string) => void;
  setCartMemo: (id: string, memo: string) => void;
  clearCart: () => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  toasts: Toast[];
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [cur, setCur] = useState<Curriculum | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfileState] = useState<ProfileId>(() => {
    try {
      return (localStorage.getItem('cl.profile') as ProfileId) || 'current';
    } catch {
      return 'current';
    }
  });
  const [favorites, setFavorites] = useState<string[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    loadCurriculum()
      .then((c) => {
        setCur(c);
        initTelemetry(c.raw.dataVersion).then(() => track('visit'));
      })
      .catch((e) => setError(String(e?.message ?? e)));
    Promise.all([kvGet<string[]>('favorites', []), kvGet<CartItem[]>('cart', [])]).then(([f, c]) => {
      setFavorites(f);
      setCart(c);
      loaded.current = true;
    });
  }, []);

  useEffect(() => {
    if (loaded.current) kvSet('favorites', favorites);
  }, [favorites]);
  useEffect(() => {
    if (loaded.current) kvSet('cart', cart);
  }, [cart]);

  const toast = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const setProfile = (p: ProfileId) => {
    setProfileState(p);
    try {
      localStorage.setItem('cl.profile', p);
    } catch {
      /* noop */
    }
  };

  const value = useMemo<Ctx>(
    () => ({
      cur,
      error,
      profile,
      setProfile,
      favorites,
      toggleFavorite: (id) =>
        setFavorites((f) => {
          if (f.includes(id)) return f.filter((x) => x !== id);
          const s = cur?.byId(id);
          track('favorite_add', { standardCodes: s ? [s.code] : [], subjects: s ? [s.subject] : [], band: s?.band });
          return [...f, id];
        }),
      cart,
      addToCart: (ids) =>
        setCart((c) => {
          const add = ids.filter((id) => !c.some((x) => x.id === id));
          if (add.length) {
            const ss = add.map((id) => cur?.byId(id)).filter(Boolean);
            track('cart_add', { standardCodes: ss.map((s) => s!.code), subjects: [...new Set(ss.map((s) => s!.subject))] });
          }
          return [...c, ...add.map((id) => ({ id, memo: '', addedAt: new Date().toISOString() }))];
        }),
      removeFromCart: (id) => setCart((c) => c.filter((x) => x.id !== id)),
      setCartMemo: (id, memo) => setCart((c) => c.map((x) => (x.id === id ? { ...x, memo } : x))),
      clearCart: () => setCart([]),
      toast,
      toasts,
    }),
    [cur, error, profile, favorites, cart, toasts, toast],
  );
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('AppProvider 없음');
  return c;
}

/** 교육과정 데이터가 준비된 뒤에만 쓰는 훅 */
export function useCur(): Curriculum {
  const { cur } = useApp();
  if (!cur) throw new Error('데이터 로딩 전');
  return cur;
}
