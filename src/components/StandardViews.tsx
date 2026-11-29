import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import type { Standard } from '../types/curriculum';
import { BAND_LABEL } from '../types/curriculum';
import { findSpans } from '../search/normalize';
import { addStandardsToProject, createProject } from '../store/projects';
import { listProjects } from '../store/db';
import type { Project } from '../types/project';
import { track } from '../telemetry/client';
import { Badge, Button, copyText, cx, Field, Highlight, Input, Modal, Notice, OfficialText } from './ui';

// ---------------------------------------------------------------- 공용 모달 호스트
interface UiCtx {
  openDetail: (id: string) => void;
  openAddToProject: (ids: string[], memos?: Record<string, string>) => void;
}
const Ui = createContext<UiCtx | null>(null);
export function useUi() {
  const c = useContext(Ui);
  if (!c) throw new Error('UiProvider 없음');
  return c;
}

export function UiProvider({ children }: { children: ReactNode }) {
  const [detail, setDetail] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ ids: string[]; memos?: Record<string, string> } | null>(null);
  const v = useMemo(() => ({ openDetail: (id: string) => setDetail(id), openAddToProject: (ids: string[], memos?: Record<string, string>) => setAdding({ ids, memos }) }), []);
  return (
    <Ui.Provider value={v}>
      {children}
      {detail && <StandardDetailModal id={detail} onClose={() => setDetail(null)} />}
      {adding && <AddToProjectDialog ids={adding.ids} memos={adding.memos} onClose={() => setAdding(null)} />}
    </Ui.Provider>
  );
}

// ---------------------------------------------------------------- 표시 조각
export function SubjectBadge({ subject }: { subject: string }) {
  const { cur } = useApp();
  const colors: Record<string, string> = {
    kor: 'bg-rose-50 text-rose-700', mor: 'bg-orange-50 text-orange-700', soc: 'bg-amber-50 text-amber-800', math: 'bg-sky-50 text-sky-700',
    sci: 'bg-emerald-50 text-emerald-700', prac: 'bg-lime-50 text-lime-800', pe: 'bg-cyan-50 text-cyan-800', music: 'bg-fuchsia-50 text-fuchsia-700',
    art: 'bg-pink-50 text-pink-700', eng: 'bg-indigo-50 text-indigo-700', right: 'bg-teal-50 text-teal-700', wise: 'bg-teal-50 text-teal-700',
    joy: 'bg-teal-50 text-teal-700', health: 'bg-teal-50 text-teal-700',
  };
  return <span className={cx('inline-flex rounded-md px-2 py-0.5 text-xs font-semibold', colors[subject] ?? 'bg-slate-100 text-slate-700')}>{cur?.subjectName(subject) ?? subject}</span>;
}

export function VerifyBadge({ s }: { s: Standard }) {
  if (s.verification.status !== 'verified') return <Badge color="red">원문 대조 필요</Badge>;
  const corrected = s.verification.method === 'corrected' || s.verification.notes.length > 0;
  return (
    <Badge color={corrected ? 'amber' : 'green'} title={corrected ? s.verification.notes.join(' ') : '공식 PDF 본문과 공백·기호를 제외하고 일치함을 확인'}>
      {corrected ? '원문 대조 일치(정정본 반영)' : '원문 대조 일치'}
    </Badge>
  );
}

export function Citation({ s }: { s: Standard }) {
  const { cur } = useApp();
  if (!cur) return null;
  const d = cur.document(s.documentId);
  return (
    <div className="text-xs text-slate-500">
      출처: {cur.citation(s)}
      {d?.downloadUrl && (
        <>
          {' · '}
          <a className="text-brand-700 underline" href={d.downloadUrl} target="_blank" rel="noreferrer">
            NCIC 원문 PDF
          </a>
        </>
      )}
    </div>
  );
}

export function StandardCard({
  s,
  terms = [],
  reasons,
  extra,
  compact: isCompact,
  selectable,
  selected,
  onSelect,
  hideActions,
}: {
  s: Standard;
  terms?: string[];
  reasons?: string[];
  extra?: ReactNode;
  compact?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onSelect?: (v: boolean) => void;
  hideActions?: boolean;
}) {
  const { cur, favorites, toggleFavorite, cart, addToCart, toast } = useApp();
  const ui = useUi();
  const fav = favorites.includes(s.id);
  const inCart = cart.some((c) => c.id === s.id);
  const kis = cur?.keyIdeasFor(s) ?? [];
  const ces = cur?.contentElementsFor(s) ?? [];
  return (
    <div className={cx('rounded-xl border bg-white p-4 shadow-sm transition', selected ? 'border-brand-400 ring-2 ring-brand-100' : 'border-slate-200')} data-testid="standard-card" data-code={s.code}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {selectable && <input type="checkbox" aria-label={`${s.code} 선택`} className="mr-1 h-4 w-4 accent-brand-600" checked={!!selected} onChange={(e) => onSelect?.(e.target.checked)} />}
        <SubjectBadge subject={s.subject} />
        <Badge>{BAND_LABEL[s.band]}</Badge>
        <span className="text-xs text-slate-500">영역: {s.domain}</span>
        <span className="ml-auto" />
        <VerifyBadge s={s} />
      </div>
      <OfficialText label={`${s.code} · 공식 원문`}>
        <span className="font-semibold text-brand-800">{s.code}</span> <Highlight text={s.text} spans={findSpans(s.text, terms)} />
      </OfficialText>
      {s.changedFrom2022 && <div className="mt-1 text-xs text-amber-700">2022-33호 원문과 다름: “{s.changedFrom2022}”</div>}
      {!isCompact && (
        <div className="mt-2 grid gap-2 text-sm md:grid-cols-2">
          <div>
            <div className="text-xs font-semibold text-slate-500">관련 핵심 아이디어</div>
            {kis.length ? (
              <ul className="ml-4 list-disc text-slate-700">
                {kis.slice(0, 2).map((k, i) => (
                  <li key={i} className="line-clamp-2">
                    <Highlight text={k.text} spans={findSpans(k.text, terms)} />
                  </li>
                ))}
                {kis.length > 2 && <li className="list-none text-xs text-slate-400">외 {kis.length - 2}개 (상세 보기)</li>}
              </ul>
            ) : (
              <div className="text-xs text-slate-500">{s.keyIdeaLink === 'unit-domain' ? '단원형 영역 — 영역별 핵심 아이디어와 1:1 대응 없음(상세 보기에서 교과 전체 확인)' : s.keyIdeaLink === 'not-structured' ? '2026-1호 개정본: 핵심 아이디어 구조화 전(원문 PDF 참조)' : '연결된 핵심 아이디어 없음'}</div>
            )}
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-500">관련 내용 요소 ({BAND_LABEL[s.band]})</div>
            {ces.length ? (
              <div className="text-slate-700">
                {ces.slice(0, 3).map((r, i) => (
                  <div key={i} className="line-clamp-1">
                    <span className="text-xs text-slate-400">[{r.category}]</span> <Highlight text={r.items.join(', ')} spans={findSpans(r.items.join(', '), terms)} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500">연결된 내용 요소 없음(상세 보기 참조)</div>
            )}
          </div>
        </div>
      )}
      {reasons && reasons.length > 0 && (
        <details className="mt-2 text-xs text-slate-600">
          <summary className="cursor-pointer text-slate-500">일치 근거 {reasons.length}개</summary>
          <ul className="ml-4 mt-1 list-disc">
            {reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </details>
      )}
      {extra}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Citation s={s} />
        {!hideActions && (
          <div className="ml-auto flex flex-wrap gap-1">
            <Button size="sm" variant="ghost" onClick={async () => toast((await copyText(`${s.code} ${s.text}`)) ? '원문을 복사했습니다.' : '복사하지 못했습니다.', 'ok')}>
              복사
            </Button>
            <Button size="sm" variant="ghost" aria-pressed={fav} onClick={() => toggleFavorite(s.id)} title="즐겨찾기">
              {fav ? '★ 즐겨찾기' : '☆ 즐겨찾기'}
            </Button>
            <Button size="sm" variant={inCart ? 'green' : 'secondary'} onClick={() => (inCart ? toast('이미 장바구니에 있습니다.', 'warn') : (addToCart([s.id]), toast('장바구니에 담았습니다.')))}>
              {inCart ? '담김' : '장바구니'}
            </Button>
            <Button size="sm" onClick={() => ui.openDetail(s.id)}>
              상세
            </Button>
            <Button size="sm" variant="primary" onClick={() => ui.openAddToProject([s.id])}>
              프로젝트에 추가
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 상세 모달
export function StandardDetailModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { cur, profile, addToCart, toast } = useApp();
  const ui = useUi();
  const nav = useNavigate();
  const s = cur?.byId(id);
  useEffect(() => {
    if (s) track('standard_view', { standardCodes: [s.code], subjects: [s.subject], band: s.band });
  }, [s]);
  if (!cur || !s) return null;
  const dom = cur.domain(s.domainId);
  const cs = cur.contentSystem(s.contentSystemId);
  const doc = cur.document(s.documentId);
  const gosi = cur.gosi(s.gosi);
  const subj = cur.subject(s.subject);
  const allCs = !cs && s.keyIdeaLink === 'unit-domain' ? cur.contentSystemsOf(s.subject, profile) : [];
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={
        <span className="flex flex-wrap items-center gap-2">
          <SubjectBadge subject={s.subject} /> {s.code} <Badge>{BAND_LABEL[s.band]}</Badge>
        </span>
      }
      footer={
        <>
          <Button onClick={async () => toast((await copyText(`${s.code} ${s.text}`)) ? '원문을 복사했습니다.' : '복사 실패', 'ok')}>원문 복사</Button>
          <Button onClick={() => (addToCart([s.id]), toast('장바구니에 담았습니다.'))}>장바구니</Button>
          <Button variant="green" onClick={() => (onClose(), nav(`/recommend?mode=reverse&std=${encodeURIComponent(s.id)}`))} data-testid="find-fusion">
            함께 융합할 성취기준 찾기
          </Button>
          <Button variant="primary" onClick={() => (onClose(), ui.openAddToProject([s.id]))}>
            프로젝트에 추가
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="text-sm text-slate-600">
          {subj?.name} · {BAND_LABEL[s.band]} · 영역 {dom?.heading ?? s.domain}
        </div>
        <OfficialText label="성취기준 공식 원문">
          <span className="font-semibold">{s.code}</span> {s.text}
        </OfficialText>
        {s.changedFrom2022 && <Notice kind="warn">2022-33호 최초 고시 원문: “{s.changedFrom2022}” → {gosi?.label}에서 변경됨</Notice>}
        {s.verification.notes.map((n, i) => (
          <Notice key={i} kind="warn">
            {n}
          </Notice>
        ))}

        <section>
          <h4 className="mb-1 font-semibold text-slate-800">관련 핵심 아이디어</h4>
          {cs ? (
            <OfficialText label={`핵심 아이디어 · 영역 '${cs.domain}' (공식 원문)`}>
              <ul className="ml-4 list-disc">
                {cs.keyIdeas.map((k, i) => (
                  <li key={i}>
                    {k.text}
                    {k.verification.status === 'not-found' && <Badge color="amber" className="ml-1">자동 대조 미확인</Badge>}
                    {k.verification.status === 'table-chunks' && <Badge className="ml-1">표 조각 단위 확인</Badge>}
                  </li>
                ))}
              </ul>
            </OfficialText>
          ) : s.keyIdeaLink === 'unit-domain' ? (
            <div className="space-y-2">
              <Notice>{subj?.keyIdeaLinkNote}</Notice>
              {allCs.map((c) => (
                <details key={c.id} className="rounded-lg border border-slate-200 px-3 py-2">
                  <summary className="cursor-pointer text-sm font-medium">영역 ({c.order}) {c.domain}</summary>
                  <ul className="ml-4 mt-1 list-disc text-sm">
                    {c.keyIdeas.map((k, i) => (
                      <li key={i}>{k.text}</li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          ) : (
            <Notice kind="warn">이 고시본은 내용 체계·핵심 아이디어를 아직 구조화하지 못했습니다(데이터 미완성). 원문 PDF를 확인하세요.{s.keyIdeasFromCsv && <div className="mt-1 whitespace-pre-line text-slate-700">참고(자체추출본, 검증 전): {s.keyIdeasFromCsv}</div>}</Notice>
          )}
        </section>

        {cs && (
          <section>
            <h4 className="mb-1 font-semibold text-slate-800">내용 체계 — {BAND_LABEL[s.band]} 내용 요소</h4>
            <ContentTable csId={cs.id} band={s.band} />
          </section>
        )}

        <section>
          <h4 className="mb-1 font-semibold text-slate-800">성취기준 해설</h4>
          {s.explanations.length ? (
            <OfficialText label="성취기준 해설 (공식 원문)">
              {s.explanations.map((e, i) => (
                <p key={i} className="mb-1">
                  {e}
                </p>
              ))}
            </OfficialText>
          ) : (
            <p className="text-sm text-slate-500">{dom?.structured === false ? '2026-1호 개정본은 해설을 아직 구조화하지 못했습니다(원문 PDF 참조).' : '이 성취기준에 대한 별도 해설은 원문에 없습니다.'}</p>
          )}
        </section>

        <section>
          <h4 className="mb-1 font-semibold text-slate-800">성취기준 적용 시 고려 사항 (영역 전체)</h4>
          {dom?.considerations.length ? (
            <OfficialText label="적용 시 고려 사항 (공식 원문)">
              <ul className="ml-4 list-disc">
                {dom.considerations.map((c, i) => (
                  <li key={i} className={c.codes.includes(s.code) ? 'font-medium text-brand-900' : ''}>
                    {c.text}
                    {c.verification?.status === 'not-found' && <Badge color="amber" className="ml-1">자동 대조 미확인</Badge>}
                  </li>
                ))}
              </ul>
            </OfficialText>
          ) : (
            <p className="text-sm text-slate-500">구조화된 고려 사항이 없습니다.</p>
          )}
        </section>

        {dom && dom.inquiryActivities.length > 0 && (
          <section>
            <h4 className="mb-1 font-semibold text-slate-800">탐구 활동 (영역)</h4>
            <OfficialText label="탐구 활동 (공식 원문)">
              <ul className="ml-4 list-disc">
                {dom.inquiryActivities.map((a, i) => (
                  <li key={i}>{a.text}</li>
                ))}
              </ul>
            </OfficialText>
          </section>
        )}

        <section className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
          <h4 className="mb-1 font-semibold text-slate-800">출처 및 검증 정보</h4>
          <div>고시: {gosi?.label} ({gosi?.date}) · 초등 시행 {gosi?.elementaryEffective}</div>
          <div>
            원문 파일: {doc?.fileName} · {s.verification.printedPage ? `인쇄 쪽 ${s.verification.printedPage}쪽 / ` : ''}PDF {s.verification.pdfPage}쪽
          </div>
          <div>문구 출처: {s.textSource}</div>
          <div>
            검증: {s.verification.status === 'verified' ? '공식 PDF 본문과 대조하여 일치(공백·가운뎃점·따옴표 차이 무시)' : '원문 대조 필요'}
            {s.verification.crossCheckCsv === false && ' · 자체추출본과 차이 있음'}
          </div>
          <div className="mt-1 flex flex-wrap gap-3">
            {doc?.downloadUrl && (
              <a className="text-brand-700 underline" href={doc.downloadUrl} target="_blank" rel="noreferrer">
                NCIC 원문 PDF 내려받기
              </a>
            )}
            <a className="text-brand-700 underline" href={doc?.listUrl ?? 'https://ncic.re.kr/inv/org/list.do'} target="_blank" rel="noreferrer">
              NCIC 원문 인벤토리
            </a>
          </div>
          <Notice className="mt-2">국가 교육과정은 학년군 단위입니다. 이 성취기준이 특정 학년·학기에 편성되는지는 학교 교육과정과 교과서에서 확인하세요.</Notice>
        </section>
      </div>
    </Modal>
  );
}

export function ContentTable({ csId, band }: { csId: string; band?: string }) {
  const { cur } = useApp();
  const cs = cur?.contentSystem(csId);
  if (!cs) return null;
  const bands = band ? [band] : cs.bands;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] border-collapse text-sm">
        <thead>
          <tr className="bg-slate-50">
            <th className="border border-slate-200 px-2 py-1 text-left">범주</th>
            <th className="border border-slate-200 px-2 py-1 text-left">구분</th>
            {bands.map((b) => (
              <th key={b} className="border border-slate-200 px-2 py-1 text-left">
                {BAND_LABEL[b as keyof typeof BAND_LABEL]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cs.rows.map((r, i) => (
            <tr key={i}>
              <td className="whitespace-nowrap border border-slate-200 px-2 py-1 align-top font-medium">{r.category}</td>
              <td className="border border-slate-200 px-2 py-1 align-top text-slate-600">{r.subcategory}</td>
              {bands.map((b) => (
                <td key={b} className="border border-slate-200 px-2 py-1 align-top">
                  {(r.elements[b as keyof typeof r.elements] ?? []).map((it, k) => (
                    <div key={k} className={it.v === 'not-found' ? 'text-amber-700' : ''} title={it.v === 'not-found' ? '자동 대조 미확인 항목' : undefined}>
                      · {it.text}
                    </div>
                  ))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-slate-500">
        내용 체계표는 NCIC 웹 원문의 표 구조(범주·구분·학년군)를 유지합니다. 자동 대조 일치율 {cs.verifiedRatio != null ? Math.round(cs.verifiedRatio * 100) : '-'}% (표 안 글은 PDF에서 칸이 섞여 추출되어 일부만 자동 확인됨, 주황색 항목은 수동 확인 권장)
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- 프로젝트에 추가
export function AddToProjectDialog({ ids, memos, onClose }: { ids: string[]; memos?: Record<string, string>; onClose: () => void }) {
  const { cur, profile, toast } = useApp();
  const nav = useNavigate();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [target, setTarget] = useState<string>('__new');
  const [name, setName] = useState('');
  useEffect(() => {
    listProjects().then((p) => {
      setProjects(p);
      if (p.length) setTarget(p[0].id);
    });
  }, []);
  if (!cur) return null;
  const stds = ids.map((i) => cur.byId(i)).filter(Boolean) as Standard[];
  const go = async (open: boolean) => {
    try {
      let pid: string;
      if (target === '__new') {
        const p = await createProject(cur, profile, { name: name.trim() || `${stds.map((s) => cur.subjectName(s.subject)).filter((v, i, a) => a.indexOf(v) === i).join('·')} 프로젝트`, standards: stds, memos, origin: { type: 'manual' } });
        pid = p.id;
        toast(`새 프로젝트를 만들고 성취기준 ${stds.length}개를 넣었습니다.`);
      } else {
        const r = await addStandardsToProject(target, stds, memos);
        pid = target;
        toast(r.added ? `성취기준 ${r.added}개를 추가했습니다.` : '이미 모두 들어 있는 성취기준입니다.', r.added ? 'ok' : 'warn');
      }
      onClose();
      if (open) nav(`/design/${pid}`);
    } catch (e: any) {
      toast(e?.message ?? '추가하지 못했습니다.', 'err');
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="프로젝트에 추가"
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button onClick={() => go(false)} data-testid="add-confirm">
            추가
          </Button>
          <Button variant="primary" onClick={() => go(true)} data-testid="add-confirm-open">
            추가 후 재구성 화면 열기
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="text-sm text-slate-600">
          추가할 성취기준 {stds.length}개: {stds.map((s) => s.code).join(', ')}
        </div>
        <Field label="대상 프로젝트">
          <div className="space-y-1">
            {projects?.map((p) => (
              <label key={p.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <input type="radio" name="tp" checked={target === p.id} onChange={() => setTarget(p.id)} /> {p.name}
                <span className="ml-auto text-xs text-slate-400">성취기준 {p.standards.length}개</span>
              </label>
            ))}
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <input type="radio" name="tp" checked={target === '__new'} onChange={() => setTarget('__new')} /> 새 프로젝트 만들기
            </label>
          </div>
        </Field>
        {target === '__new' && (
          <Field label="새 프로젝트 이름">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 기후 위기 대응 프로젝트" />
          </Field>
        )}
      </div>
    </Modal>
  );
}
