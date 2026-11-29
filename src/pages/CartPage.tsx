import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { StandardCard, SubjectBadge, useUi } from '../components/StandardViews';
import { Badge, Button, Empty, Notice, Select, TeacherLabel, TextArea } from '../components/ui';
import { BAND_LABEL, type Standard } from '../types/curriculum';

type Sort = 'added' | 'subject' | 'band';

export default function CartPage() {
  const { cur, cart, removeFromCart, setCartMemo, clearCart, favorites } = useApp();
  const ui = useUi();
  const [sp] = useSearchParams();
  const [sort, setSort] = useState<Sort>('added');
  const [view, setView] = useState<'list' | 'compare'>(sp.get('compare') ? 'compare' : 'list');
  const [cmp, setCmp] = useState<string[] | null>(null);
  if (!cur) return null;
  const subjOrder = new Map(cur.subjects.map((s, i) => [s.id, i]));
  const items = cart
    .map((c) => ({ c, s: cur.byId(c.id) }))
    .filter((x): x is { c: (typeof cart)[number]; s: Standard } => !!x.s)
    .sort((a, b) =>
      sort === 'subject'
        ? subjOrder.get(a.s.subject)! - subjOrder.get(b.s.subject)! || a.s.code.localeCompare(b.s.code)
        : sort === 'band'
          ? a.s.band.localeCompare(b.s.band) || subjOrder.get(a.s.subject)! - subjOrder.get(b.s.subject)!
          : a.c.addedAt.localeCompare(b.c.addedAt),
    );
  const missing = cart.filter((c) => !cur.byId(c.id));
  const compareIds = cmp ?? items.map((x) => x.s.id);
  const compareItems = items.filter((x) => compareIds.includes(x.s.id));
  const favs = favorites.map((id) => cur.byId(id)).filter(Boolean) as Standard[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">성취기준 장바구니</h1>
        <span className="text-sm text-slate-500">{items.length}개</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Select className="!w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="정렬">
            <option value="added">담은 순</option>
            <option value="subject">교과별 정렬</option>
            <option value="band">학년군별 정렬</option>
          </Select>
          <Button variant={view === 'list' ? 'primary' : 'secondary'} onClick={() => setView('list')}>
            목록
          </Button>
          <Button variant={view === 'compare' ? 'primary' : 'secondary'} onClick={() => setView('compare')} data-testid="cart-compare">
            비교표
          </Button>
          <Button variant="green" disabled={!items.length} onClick={() => ui.openAddToProject(items.map((x) => x.s.id), Object.fromEntries(items.map((x) => [x.s.id, x.c.memo])))} data-testid="cart-to-project">
            프로젝트에 일괄 추가
          </Button>
          <Button variant="danger" disabled={!items.length} onClick={() => confirm('장바구니를 비울까요?') && clearCart()}>
            비우기
          </Button>
        </div>
      </div>
      <Notice>공식 성취기준은 읽기 전용입니다. 교사 메모만 고칠 수 있으며, 메모는 프로젝트에 추가할 때 함께 옮겨집니다.</Notice>
      {missing.length > 0 && <Notice kind="warn">현재 데이터에 없는 성취기준 {missing.length}개가 장바구니에 있습니다(데이터 갱신 등). <button className="underline" onClick={() => missing.forEach((m) => removeFromCart(m.id))}>정리하기</button></Notice>}

      {!items.length ? (
        <Empty>
          장바구니가 비어 있습니다. <Link to="/search" className="text-brand-700 underline">교육과정 검색</Link>에서 성취기준을 담아 보세요.
        </Empty>
      ) : view === 'list' ? (
        <div className="space-y-3">
          {items.map(({ c, s }) => (
            <StandardCard
              key={s.id}
              s={s}
              compact
              hideActions={false}
              extra={
                <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
                  <div>
                    <div className="mb-1 flex items-center gap-1 text-xs text-slate-500">
                      <TeacherLabel /> 메모
                    </div>
                    <TextArea value={c.memo} onChange={(e) => setCartMemo(s.id, e.target.value)} placeholder="이 성취기준을 어떻게 활용할지 메모 (학생 개인정보 입력 금지)" aria-label={`${s.code} 메모`} />
                  </div>
                  <Button variant="danger" className="self-end" onClick={() => removeFromCart(s.id)}>
                    삭제
                  </Button>
                </div>
              }
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="text-slate-500">비교할 항목:</span>
            {items.map(({ s }) => (
              <label key={s.id} className="flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5">
                <input type="checkbox" className="accent-brand-600" checked={compareIds.includes(s.id)} onChange={(e) => setCmp((prev) => { const base = prev ?? items.map((x) => x.s.id); return e.target.checked ? [...base, s.id] : base.filter((x) => x !== s.id); })} />
                {s.code}
              </label>
            ))}
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200" data-testid="compare-table">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <tbody>
                <tr className="bg-slate-50">
                  <th className="sticky left-0 w-28 border-b border-r border-slate-200 bg-slate-50 px-2 py-2 text-left">항목</th>
                  {compareItems.map(({ s }) => (
                    <th key={s.id} className="min-w-[220px] border-b border-r border-slate-200 px-2 py-2 text-left align-top">
                      <div className="flex flex-wrap items-center gap-1">
                        <SubjectBadge subject={s.subject} /> <Badge>{BAND_LABEL[s.band]}</Badge>
                      </div>
                      <div className="mt-1">{s.code}</div>
                    </th>
                  ))}
                </tr>
                <Row label="영역">{compareItems.map(({ s }) => <td key={s.id} className="border-b border-r border-slate-200 px-2 py-2 align-top">{s.domain}</td>)}</Row>
                <Row label="성취기준 원문 (공식)">{compareItems.map(({ s }) => <td key={s.id} className="border-b border-r border-slate-200 bg-brand-50/40 px-2 py-2 align-top">{s.text}</td>)}</Row>
                <Row label="관련 핵심 아이디어 (공식)">
                  {compareItems.map(({ s }) => {
                    const k = cur.keyIdeasFor(s);
                    return (
                      <td key={s.id} className="border-b border-r border-slate-200 px-2 py-2 align-top">
                        {k.length ? <ul className="ml-4 list-disc">{k.map((x, i) => <li key={i}>{x.text}</li>)}</ul> : <span className="text-xs text-slate-500">{s.keyIdeaLink === 'unit-domain' ? '단원형 영역(1:1 대응 없음)' : '연결 없음'}</span>}
                      </td>
                    );
                  })}
                </Row>
                <Row label="내용 체계 (공식)">
                  {compareItems.map(({ s }) => {
                    const ce = cur.contentElementsFor(s);
                    return (
                      <td key={s.id} className="border-b border-r border-slate-200 px-2 py-2 align-top">
                        {ce.length ? ce.map((r, i) => <div key={i}><span className="text-xs text-slate-500">[{r.category}{r.subcategory ? `·${r.subcategory}` : ''}]</span> {r.items.join(', ')}</div>) : <span className="text-xs text-slate-500">연결 없음</span>}
                      </td>
                    );
                  })}
                </Row>
                <Row label="성취기준 해설 (공식)">{compareItems.map(({ s }) => <td key={s.id} className="border-b border-r border-slate-200 px-2 py-2 align-top text-slate-600">{s.explanations.join(' ') || '—'}</td>)}</Row>
                <Row label="교사 메모">
                  {compareItems.map(({ s }) => (
                    <td key={s.id} className="border-b border-r border-slate-200 px-2 py-2 align-top">
                      <TextArea value={cart.find((c) => c.id === s.id)?.memo ?? ''} onChange={(e) => setCartMemo(s.id, e.target.value)} aria-label={`${s.code} 비교 메모`} />
                    </td>
                  ))}
                </Row>
                <Row label="출처">{compareItems.map(({ s }) => <td key={s.id} className="border-r border-slate-200 px-2 py-2 align-top text-xs text-slate-500">{cur.citation(s)}</td>)}</Row>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {favs.length > 0 && (
        <details className="rounded-xl border border-slate-200 p-4">
          <summary className="cursor-pointer font-semibold">즐겨찾기 ({favs.length})</summary>
          <div className="mt-3 space-y-2">
            {favs.map((s) => (
              <StandardCard key={s.id} s={s} compact />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <tr>
      <th className="sticky left-0 border-b border-r border-slate-200 bg-white px-2 py-2 text-left align-top text-xs font-semibold text-slate-600">{label}</th>
      {children}
    </tr>
  );
}
