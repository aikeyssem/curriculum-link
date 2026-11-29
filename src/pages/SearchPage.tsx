import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { search, TARGET_LABEL, describeEvidence, type SearchTarget } from '../search/engine';
import { topicTags } from '../search/lexicon';
import { StandardCard, SubjectBadge, useUi } from '../components/StandardViews';
import { Badge, Button, Chip, Empty, Highlight, Input, Notice, OfficialText, Select } from '../components/ui';
import { findSpans } from '../search/normalize';
import type { Band } from '../types/curriculum';
import { BAND_LABEL } from '../types/curriculum';
import { track } from '../telemetry/client';

const BANDS: Band[] = ['1-2', '3-4', '5-6'];

export default function SearchPage() {
  const { cur, profile, setProfile, addToCart, toast } = useApp();
  const ui = useUi();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [input, setInput] = useState(sp.get('q') ?? '');
  const q = sp.get('q') ?? '';
  const bands = (sp.get('band') ?? '').split(',').filter(Boolean) as Band[];
  const subjects = (sp.get('subj') ?? '').split(',').filter(Boolean);
  const domains = (sp.get('dom') ?? '').split('|').filter(Boolean);
  const target = (sp.get('target') as SearchTarget) || 'all';
  const useLex = sp.get('lex') !== '0';
  const [limit, setLimit] = useState(30);
  const [selected, setSelected] = useState<string[]>([]);

  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v);
    else n.delete(k);
    if (k === 'subj') n.delete('dom');
    setSp(n, { replace: true });
    setLimit(30);
  };
  const toggleList = (k: string, list: string[], v: string, sep = ',') => setParam(k, (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]).join(sep));

  const res = useMemo(() => (cur ? search(cur, { q, bands, subjects, domains, target, profile, useLexicon: useLex }) : null), [cur, q, sp, profile]); // eslint-disable-line

  useEffect(() => {
    if (!res || !q) return;
    track('search', {
      band: bands.join(','),
      subjects,
      searchType: res.codeQuery ? 'code' : target,
      resultCount: res.hits.length,
      success: res.hits.length > 0,
      topicTags: topicTags(q),
      query: q,
    });
  }, [q]); // eslint-disable-line

  if (!cur || !res) return null;
  const subs = cur.subjectsIn(profile);
  const domainOptions = subjects.length === 1 ? [...new Set(cur.standards(profile).filter((s) => s.subject === subjects[0] && (!bands.length || bands.includes(s.band))).map((s) => s.domain))] : [];
  const terms = res.terms.map((t) => t.term);
  const stdHits = res.hits.filter((h) => h.kind === 'standard');

  return (
    <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
      <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setParam('q', input.trim());
          }}
          className="flex gap-2"
        >
          <Input aria-label="검색어" placeholder="키워드 또는 코드 (예: 기후, 6사08)" value={input} onChange={(e) => setInput(e.target.value)} data-testid="search-input" />
          <Button type="submit" variant="primary">
            검색
          </Button>
        </form>
        <div>
          <div className="mb-1.5 text-sm font-semibold text-slate-700">학년군</div>
          <div className="flex flex-wrap gap-1.5">
            {BANDS.map((b) => (
              <Chip key={b} active={bands.includes(b)} onClick={() => toggleList('band', bands, b)}>
                {BAND_LABEL[b]}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between text-sm font-semibold text-slate-700">
            교과 (복수 선택)
            {subjects.length > 0 && (
              <button className="text-xs font-normal text-brand-700" onClick={() => setParam('subj', '')}>
                전체
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {subs.map((s) => (
              <Chip key={s.id} active={subjects.includes(s.id)} onClick={() => toggleList('subj', subjects, s.id)}>
                {s.name}
              </Chip>
            ))}
          </div>
        </div>
        {domainOptions.length > 0 && (
          <div>
            <div className="mb-1.5 text-sm font-semibold text-slate-700">영역</div>
            <div className="flex flex-wrap gap-1.5">
              {domainOptions.map((d) => (
                <Chip key={d} active={domains.includes(d)} onClick={() => toggleList('dom', domains, d, '|')}>
                  {d}
                </Chip>
              ))}
            </div>
          </div>
        )}
        <div>
          <div className="mb-1.5 text-sm font-semibold text-slate-700">검색 대상</div>
          <Select aria-label="검색 대상" value={target} onChange={(e) => setParam('target', e.target.value === 'all' ? '' : e.target.value)}>
            {(Object.keys(TARGET_LABEL) as SearchTarget[]).map((t) => (
              <option key={t} value={t}>
                {TARGET_LABEL[t]}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <div className="mb-1.5 text-sm font-semibold text-slate-700">교육과정 버전</div>
          <Select aria-label="교육과정 버전 선택" value={profile} onChange={(e) => setProfile(e.target.value as any)}>
            {cur.raw.profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
          <p className="mt-1 text-xs text-slate-500">{cur.profile(profile).description}</p>
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-1 accent-brand-600" checked={useLex} onChange={(e) => setParam('lex', e.target.checked ? '' : '0')} />
          <span>
            관련어 사전 사용
            <span className="block text-xs text-slate-500">유사어·상위 주제어까지 넓혀 찾습니다(자체 작성 사전, 일치 근거 표시).</span>
          </span>
        </label>
      </aside>

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold">교육과정 검색</h1>
          <span className="text-sm text-slate-500" data-testid="result-count">
            {q ? `'${q}' ` : ''}성취기준 {res.total.standards}건{res.total.keyIdeas ? ` · 핵심 아이디어 ${res.total.keyIdeas}건` : ''}
            {res.total.contents ? ` · 내용 요소 ${res.total.contents}건` : ''}
          </span>
          {selected.length > 0 && (
            <div className="ml-auto flex gap-1">
              <Button size="sm" onClick={() => (addToCart(selected), toast(`${selected.length}개를 장바구니에 담았습니다.`), setSelected([]))}>
                선택 {selected.length}개 장바구니
              </Button>
              <Button size="sm" onClick={() => (addToCart(selected), nav('/cart?compare=1'))}>
                선택 항목 비교
              </Button>
              <Button size="sm" variant="primary" onClick={() => ui.openAddToProject(selected)}>
                선택 항목 프로젝트에 추가
              </Button>
            </div>
          )}
        </div>
        {q && res.groups.length > 0 && (
          <Notice className="mb-3">
            관련어 사전 적용: {res.groups.map((g) => g.head).join(', ')} → 유사어 {res.terms.filter((t) => t.kind === 'near').length}개, 상위 주제어 {res.terms.filter((t) => t.kind === 'broad').length}개를 함께 찾았습니다. 관련어로만 일치한 결과는 근거에 표시됩니다.
          </Notice>
        )}
        {!q && <Notice className="mb-3">검색어 없이 필터만으로 성취기준 목록을 볼 수 있습니다. 코드(예: [4과05-02], 6국03)로도 찾을 수 있습니다.</Notice>}

        {res.hits.length === 0 ? (
          <Empty>
            검색 결과가 없습니다. 띄어쓰기·조사를 바꾸거나, 관련어 사전을 켜거나, 더 넓은 주제어로 찾아 보세요.
            <div className="mt-2 text-xs">공식 원문에 없는 내용은 결과로 만들지 않습니다.</div>
          </Empty>
        ) : (
          <div className="space-y-3">
            {res.hits.slice(0, limit).map((h, i) =>
              h.kind === 'standard' ? (
                <StandardCard
                  key={h.std.id}
                  s={h.std}
                  terms={terms}
                  reasons={q ? describeEvidence(h.evidence) : undefined}
                  selectable
                  selected={selected.includes(h.std.id)}
                  onSelect={(v) => setSelected((s) => (v ? [...s, h.std.id] : s.filter((x) => x !== h.std.id)))}
                />
              ) : h.kind === 'keyIdea' ? (
                <div key={`k${i}`} className="rounded-xl border border-slate-200 p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <Badge color="violet">핵심 아이디어</Badge>
                    <SubjectBadge subject={h.cs.subject} />
                    <span className="text-xs text-slate-500">영역 ({h.cs.order}) {h.cs.domain} · 적용 학년군 {h.cs.bands.map((b) => BAND_LABEL[b]).join(', ')}</span>
                  </div>
                  <OfficialText label="핵심 아이디어 (공식 원문)">
                    <Highlight text={h.text} spans={findSpans(h.text, terms)} />
                  </OfficialText>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    <span className="text-slate-500">출처: {cur.gosi(h.cs.gosi)?.label} {cur.subjectName(h.cs.subject)}과 내용 체계</span>
                    <button className="text-brand-700 underline" onClick={() => setSp(new URLSearchParams({ subj: h.cs.subject, dom: h.cs.domain }))}>
                      이 영역 성취기준 보기
                    </button>
                  </div>
                </div>
              ) : (
                <div key={`c${i}`} className="rounded-xl border border-slate-200 p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <Badge color="amber">내용 요소</Badge>
                    <SubjectBadge subject={h.cs.subject} />
                    <Badge>{BAND_LABEL[h.band]}</Badge>
                    <span className="text-xs text-slate-500">
                      영역 {h.cs.domain} · {h.category}
                      {h.subcategory ? ` · ${h.subcategory}` : ''}
                    </span>
                  </div>
                  <OfficialText label="내용 체계 내용 요소 (공식 원문)">
                    {h.items.map((it, k) => (
                      <div key={k}>
                        · <Highlight text={it} spans={findSpans(it, terms)} />
                      </div>
                    ))}
                  </OfficialText>
                  <div className="mt-2 text-xs">
                    <button className="text-brand-700 underline" onClick={() => setSp(new URLSearchParams({ subj: h.cs.subject, band: h.band }))}>
                      이 교과·학년군 성취기준 보기
                    </button>
                  </div>
                </div>
              ),
            )}
            {res.hits.length > limit && (
              <div className="text-center">
                <Button onClick={() => setLimit((l) => l + 30)}>더 보기 ({res.hits.length - limit}건 남음)</Button>
              </div>
            )}
          </div>
        )}
        {stdHits.length > 0 && <p className="mt-4 text-xs text-slate-500">정렬 점수는 검색 우선순위를 위한 참고값이며 교육적 적합성을 뜻하지 않습니다.</p>}
      </section>
    </div>
  );
}
