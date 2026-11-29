import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'green';
export function Button({ variant = 'secondary', size = 'md', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' }) {
  const v: Record<BtnVariant, string> = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 border-brand-600',
    green: 'bg-leaf-600 text-white hover:bg-leaf-700 border-leaf-600',
    secondary: 'bg-white text-slate-700 hover:bg-slate-50 border-slate-300',
    ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 border-transparent',
    danger: 'bg-white text-red-600 hover:bg-red-50 border-red-200',
  };
  return (
    <button
      type="button"
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-1 rounded-lg border font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'px-2.5 py-1 text-sm' : 'px-4 py-2 text-[15px]',
        v[variant],
        className,
      )}
    />
  );
}

export function Badge({ children, color = 'slate', className, title }: { children: ReactNode; color?: 'slate' | 'blue' | 'green' | 'amber' | 'red' | 'violet'; className?: string; title?: string }) {
  const c = {
    slate: 'bg-slate-100 text-slate-700',
    blue: 'bg-brand-50 text-brand-700',
    green: 'bg-leaf-50 text-leaf-700',
    amber: 'bg-amber-50 text-amber-800',
    red: 'bg-red-50 text-red-700',
    violet: 'bg-violet-50 text-violet-700',
  }[color];
  return (
    <span title={title} className={cx('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium', c, className)}>
      {children}
    </span>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-xl border border-slate-200 bg-white p-4 shadow-sm', className)}>{children}</div>;
}

export function SectionTitle({ children, sub, right }: { children: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="text-lg font-bold text-slate-800">{children}</h2>
        {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Notice({ kind = 'info', children, className }: { kind?: 'info' | 'warn' | 'ok' | 'err'; children: ReactNode; className?: string }) {
  const c = { info: 'border-brand-200 bg-brand-50 text-brand-900', warn: 'border-amber-200 bg-amber-50 text-amber-900', ok: 'border-leaf-200 bg-leaf-50 text-leaf-700', err: 'border-red-200 bg-red-50 text-red-800' }[kind];
  return <div className={cx('rounded-lg border px-3 py-2 text-sm leading-relaxed', c, className)}>{children}</div>;
}

/** 공식 교육과정 원문 표시 상자(읽기 전용) */
export function OfficialText({ children, label = '공식 원문', className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div className={cx('rounded-r-lg border-l-4 border-brand-500 bg-brand-50/60 px-3 py-2', className)}>
      <div className="mb-0.5 text-[11px] font-semibold tracking-wide text-brand-700">{label}</div>
      <div className="text-[15px] leading-relaxed text-slate-800">{children}</div>
    </div>
  );
}
/** 시스템이 만든 예시(공식 원문 아님) */
export function SystemText({ children, label = '시스템 생성 예시 · 공식 원문 아님', className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <div className={cx('rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2', className)}>
      <div className="mb-0.5 text-[11px] font-semibold text-slate-500">{label}</div>
      <div className="text-sm leading-relaxed text-slate-700">{children}</div>
    </div>
  );
}
export function TeacherLabel() {
  return <Badge color="green">교사 작성</Badge>;
}

export function Field({ label, children, hint, className }: { label: ReactNode; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

const inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[15px] text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100';
export function Input(p: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(inputCls, p.className)} />;
}
export function Select(p: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(inputCls, 'pr-8', p.className)} />;
}
export function TextArea({ autoGrow = true, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { autoGrow?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoGrow && ref.current) {
      ref.current.style.height = 'auto';
      ref.current.style.height = Math.min(ref.current.scrollHeight + 2, 520) + 'px';
    }
  }, [p.value, autoGrow]);
  return <textarea ref={ref} rows={p.rows ?? 2} {...p} className={cx(inputCls, 'resize-y leading-relaxed', p.className)} />;
}

export function Chip({ active, children, onClick, title }: { active: boolean; children: ReactNode; onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      onClick={onClick}
      className={cx('rounded-full border px-3 py-1 text-sm transition', active ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-brand-400')}
    >
      {children}
    </button>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx('whitespace-nowrap border-b-2 px-3 py-2 text-[15px] font-medium transition', value === t.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800')}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-3 sm:p-8" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={cx('w-full rounded-2xl bg-white shadow-xl', wide ? 'max-w-5xl' : 'max-w-xl')}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h3 className="text-lg font-bold text-slate-800">{title}</h3>
          <button aria-label="닫기" className="rounded p-1 text-2xl leading-none text-slate-400 hover:bg-slate-100" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-slate-500">{children}</div>;
}

export function Highlight({ text, spans }: { text: string; spans: [number, number][] }) {
  if (!spans.length) return <>{text}</>;
  const out: ReactNode[] = [];
  let last = 0;
  spans.forEach(([a, b], i) => {
    if (a > last) out.push(text.slice(last, a));
    out.push(
      <mark key={i} className="rounded bg-amber-100 px-0.5 text-slate-900">
        {text.slice(a, b)}
      </mark>,
    );
    last = b;
  });
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function fmtTime(iso: string) {
  try {
    const d = new Date(iso);
    return d.toLocaleString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}
