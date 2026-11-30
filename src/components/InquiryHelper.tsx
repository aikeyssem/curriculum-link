// 탐구 질문 도우미: 서울시교육청 도움자료의 개발 절차(6단계)에 따라
// 핵심 아이디어 선정 → 중요 개념 추출·다듬기 → 단원 핵심 아이디어 초안 → 단원·차시 탐구 질문 → 안내 질문 → 핵심 질문을 추천한다.
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state/AppContext';
import type { Project } from '../types/project';
import type { Standard } from '../types/curriculum';
import { BAND_LABEL } from '../types/curriculum';
import { essentialQuestions, extractConcepts, guideQuestions, keyIdeaDrafts, lessonQuestionsFor, matchExamples, unitQuestions, type Concept, type Suggestion } from '../inquiry/generator';
import { LESSON_STEPS, SELF_CHECK, SEOUL_SOURCE, UNIT_STEPS } from '../inquiry/seoulExamples';
import { classifyFunctions } from '../recommend/rules';
import { track } from '../telemetry/client';
import { Badge, Button, Chip, copyText, Input, Modal, Notice, OfficialText, Select } from './ui';
import { SubjectBadge } from './StandardViews';

type Upd = (fn: (p: Project) => void) => void;
export type HelperFocus = 'all' | 'essential' | 'lesson' | 'plan';

interface Target {
  id: string;
  label: string;
  apply: (p: Project, text: string) => void;
}

function appendLine(prev: string, text: string) {
  const t = (prev ?? '').trim();
  if (t.split('\n').some((l) => l.trim() === text.trim())) return prev;
  return t ? `${t}\n${text}` : text;
}

export default function InquiryHelper({ p, update, open, onClose, focus = 'all' }: { p: Project; update: Upd; open: boolean; onClose: () => void; focus?: HelperFocus }) {
  const { cur, toast } = useApp();
  const stdsAll = useMemo(() => (cur ? (p.standards.map((s) => cur.byId(s.id)).filter(Boolean) as Standard[]) : []), [cur, p.standards]);
  const [useIds, setUseIds] = useState<string[]>(() => stdsAll.map((s) => s.id));
  const stds = stdsAll.filter((s) => useIds.includes(s.id));
  const autoConcepts = useMemo(() => (cur ? extractConcepts(cur, stds) : []), [cur, useIds.join('|')]); // eslint-disable-line
  const [concepts, setConcepts] = useState<Concept[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [newConcept, setNewConcept] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [topic, setTopic] = useState(p.info.topic || p.origin?.keyword || '');

  useEffect(() => {
    setConcepts(autoConcepts);
    setChosen(autoConcepts.slice(0, 2).map((c) => c.text));
  }, [autoConcepts]);
  useEffect(() => {
    if (open) track('inquiry_suggest', { standardCodes: stds.map((s) => s.code), subjects: [...new Set(stds.map((s) => s.subject))] });
  }, [open]); // eslint-disable-line

  if (!cur || !open) return null;

  const chosenConcepts = chosen.map((t) => concepts.find((c) => c.text === t) ?? { text: t, from: '교사 입력' });
  const officialKis = [...new Map(stds.flatMap((s) => cur.keyIdeasFor(s).map((k) => [k.text, { text: k.text, domain: k.domain, subject: s.subject }] as const))).values()];
  const kiDrafts = keyIdeaDrafts(cur, stds, chosen);
  const unitQs = unitQuestions(stds, chosenConcepts);
  const guideQs = guideQuestions(chosen);
  const hasExpress = stds.some((s) => classifyFunctions(s.text).includes('표현'));
  const essQs = essentialQuestions(topic, [...new Set(stds.map((s) => cur.subjectName(s.subject)))], hasExpress);
  const ex = matchExamples(stds);

  // 넣을 곳
  const targets: Target[] = [
    { id: 'rd.keyIdeas', label: '재구성 핵심 아이디어', apply: (x, t) => (x.redesign.keyIdeas = appendLine(x.redesign.keyIdeas, t)) },
    { id: 'rd.unitQuestion', label: '단원(프로젝트) 탐구 질문', apply: (x, t) => (x.redesign.unitQuestion = appendLine(x.redesign.unitQuestion, t)) },
    { id: 'rd.projectQuestions', label: '프로젝트 탐구 질문(세부)', apply: (x, t) => (x.redesign.projectQuestions = appendLine(x.redesign.projectQuestions, t)) },
    { id: 'info.eq', label: '핵심 질문(기본 정보)', apply: (x, t) => (x.info.essentialQuestion = appendLine(x.info.essentialQuestion, t)) },
    { id: 'plan.keyIdea', label: '과정안 핵심 아이디어', apply: (x, t) => (x.plan.keyIdea = appendLine(x.plan.keyIdea, t)) },
    { id: 'plan.iq', label: '과정안 탐구 질문', apply: (x, t) => (x.plan.inquiryQuestion = appendLine(x.plan.inquiryQuestion, t)) },
    { id: 'plan.text.inquiryQuestions', label: '상세 지도안 ‘탐구 질문 개발’', apply: (x, t) => (x.plan.text.inquiryQuestions = appendLine(x.plan.text.inquiryQuestions ?? '', t)) },
    ...p.lessons.map((l, i) => ({ id: `lesson:${l.id}`, label: `차시 표 ${i + 1}행 탐구 질문${l.title ? ` (${l.title})` : ''}`, apply: (x: Project, t: string) => {
      const row = x.lessons.find((r) => r.id === l.id);
      if (row) row.question = appendLine(row.question, t);
    } })),
  ];
  const defaultTarget = (s: Suggestion): string => {
    if (s.kind === 'unitKeyIdea') return focus === 'plan' ? 'plan.keyIdea' : 'rd.keyIdeas';
    if (s.kind === 'essentialQuestion') return 'info.eq';
    if (s.kind === 'unitQuestion') return focus === 'plan' ? 'plan.iq' : 'rd.unitQuestion';
    if (s.kind === 'lessonQuestion') {
      const row = p.lessons.find((l) => s.code && l.standards.some((id) => cur.byId(id)?.code === s.code) && !l.question.trim());
      if (focus === 'plan') return 'plan.iq';
      return row ? `lesson:${row.id}` : 'rd.projectQuestions';
    }
    return 'plan.text.inquiryQuestions';
  };
  const insert = (targetId: string, text: string) => {
    const t = targets.find((x) => x.id === targetId);
    if (!t) return;
    update((x) => t.apply(x, text));
    toast(`‘${t.label}’에 넣었습니다.`);
  };

  const Row = ({ s, system = true }: { s: Suggestion; system?: boolean }) => (
    <SuggestionRow s={s} system={system} targets={targets} initial={defaultTarget(s)} onInsert={insert} onCopy={async (t) => toast((await copyText(t)) ? '복사했습니다.' : '복사 실패')} />
  );
  const exampleSugs = (kind: Suggestion['kind'], texts: string[], basis: string, pattern = '도움자료 사례') => texts.map((t) => ({ text: t, kind, pattern, basis }) as Suggestion);

  const essentialBlock = (
    <Step n="★" title="프로젝트 핵심 질문(교과 융합)" hint="프로젝트 전체를 이끄는 질문입니다. 주제를 바꾸면 후보가 달라집니다.">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-sm text-slate-600">프로젝트 주제</span>
        <Input className="!w-64 !py-1" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="예: 기후 위기" aria-label="핵심 질문 주제" />
      </div>
      {essQs.length ? (
        <ul className="space-y-1.5">
          {essQs.map((s) => (
            <Row key={s.text} s={s} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">주제를 입력하면 핵심 질문 후보가 나옵니다.</p>
      )}
    </Step>
  );

  return (
    <Modal open wide onClose={onClose} title="탐구 질문 도우미">
      <div className="space-y-4" data-testid="inquiry-helper">
        <Notice>
          서울특별시교육청 「탐구 질문으로 설계하는 교과별 수업·평가 도움자료」(2025)의 <b>개발 절차와 질문 형식</b>을 바탕으로, 프로젝트 성취기준에서 추천 문장을 만듭니다. <b>생성형 AI가 아닌 규칙 기반 초안</b>이므로 학생 수준과 단원 맥락에 맞게 고쳐 쓰세요. 보라색 표시는 도움자료에 실린 실제 사례입니다.
        </Notice>
        {!stdsAll.length ? (
          <Notice kind="warn">프로젝트에 성취기준이 없습니다. 검색·추천 화면에서 성취기준을 먼저 추가하세요. (핵심 질문은 주제만으로도 추천됩니다.)</Notice>
        ) : (
          <div>
            <div className="mb-1 text-sm font-semibold text-slate-700">대상 성취기준 (단원별로 골라 보세요)</div>
            <div className="flex flex-wrap gap-1.5">
              {stdsAll.map((s) => (
                <Chip key={s.id} active={useIds.includes(s.id)} onClick={() => setUseIds((u) => (u.includes(s.id) ? u.filter((x) => x !== s.id) : [...u, s.id]))} title={s.text}>
                  {s.code}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {focus === 'essential' && essentialBlock}

        {(ex.exact.length > 0 || ex.similar.length > 0) && (
          <section className="rounded-xl border border-violet-200 bg-violet-50/50 p-3">
            <h4 className="mb-1 font-semibold text-violet-900">도움자료 사례 {ex.exact.length ? '(같은 성취기준)' : '(같은 교과·학년군 참고 사례)'}</h4>
            {[...ex.exact, ...ex.similar].map((e) => (
              <details key={e.id} open={ex.exact.includes(e)} className="mb-2 rounded-lg border border-violet-100 bg-white p-2">
                <summary className="cursor-pointer text-sm">
                  <SubjectBadge subject={e.subject} /> {BAND_LABEL[e.band]} · {e.gradeTerm} · {e.unit} <span className="text-xs text-slate-500">({e.standards.join(', ')} · {e.pages})</span>
                </summary>
                <ul className="mt-2 space-y-1.5">
                  {exampleSugs('unitKeyIdea', e.unitKeyIdea, `${SEOUL_SOURCE} ${e.pages} — 단원 핵심 아이디어`, '사례: 단원 핵심 아이디어').map((s) => <Row key={s.text} s={s} system={false} />)}
                  {exampleSugs('unitQuestion', e.unitQuestions, `${e.pages} — 단원 탐구 질문`, '사례: 단원 탐구 질문').map((s) => <Row key={s.text} s={s} system={false} />)}
                  {(e.subQuestions ?? []).map((q) => <Row key={q.question} s={{ text: q.question, kind: 'lessonQuestion', pattern: '사례: 소단원 탐구 질문', basis: `${q.code} · ${e.pages}`, code: q.code }} system={false} />)}
                  {exampleSugs('lessonQuestion', e.lessonQuestions, `${e.pages} — 차시 탐구 질문`, '사례: 차시 탐구 질문').map((s) => <Row key={s.text} s={s} system={false} />)}
                  {exampleSugs('guideQuestion', e.guideQuestions, `${e.pages} — 안내 질문`, '사례: 안내 질문').map((s) => <Row key={s.text} s={s} system={false} />)}
                </ul>
              </details>
            ))}
          </section>
        )}

        {stds.length > 0 && (
          <>
            <Step n="1" title="핵심 아이디어 확인하기" hint="영역의 핵심 아이디어 중 학습 내용과 관련된 것을 고릅니다(공식 원문).">
              {officialKis.length ? (
                <OfficialText label="관련 공식 핵심 아이디어">
                  <ul className="ml-4 list-disc text-sm">
                    {officialKis.map((k) => (
                      <li key={k.text}>
                        {k.text} <span className="text-xs text-slate-500">({cur.subjectName(k.subject)} · {k.domain})</span>
                      </li>
                    ))}
                  </ul>
                </OfficialText>
              ) : (
                <p className="text-sm text-slate-500">사회·과학처럼 단원형 영역이면 핵심 아이디어가 1:1로 연결되지 않습니다. 성취기준 [상세]에서 교과 핵심 아이디어를 확인하세요.</p>
              )}
            </Step>

            <Step n="2·3" title="중요 개념 고르고 학생 수준으로 다듬기" hint="성취기준과 내용 요소에서 뽑은 개념입니다. 눌러서 고르고(최대 4개), ✎로 학생이 이해하기 쉬운 말로 바꾸세요.">
              <div className="flex flex-wrap gap-1.5" data-testid="concept-chips">
                {concepts.map((c) =>
                  editing === c.text ? (
                    <span key={c.text} className="flex items-center gap-1">
                      <Input className="!w-48 !py-1 text-sm" value={editText} onChange={(e) => setEditText(e.target.value)} autoFocus aria-label="개념 고치기" />
                      <Button
                        size="sm"
                        onClick={() => {
                          const t = editText.trim();
                          if (t) {
                            setConcepts((cs) => cs.map((x) => (x.text === c.text ? { ...x, text: t, from: `${x.from} → 교사 수정` } : x)));
                            setChosen((ch) => ch.map((x) => (x === c.text ? t : x)));
                          }
                          setEditing(null);
                        }}
                      >
                        확인
                      </Button>
                    </span>
                  ) : (
                    <span key={c.text} className="inline-flex items-center">
                      <Chip active={chosen.includes(c.text)} title={`출처: ${c.from}`} onClick={() => setChosen((ch) => (ch.includes(c.text) ? ch.filter((x) => x !== c.text) : [...ch, c.text].slice(-4)))}>
                        {c.text}
                      </Chip>
                      <button className="ml-0.5 px-1 text-slate-400 hover:text-brand-700" aria-label={`${c.text} 고치기`} onClick={() => (setEditing(c.text), setEditText(c.text))}>
                        ✎
                      </button>
                    </span>
                  ),
                )}
              </div>
              <form
                className="mt-2 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const t = newConcept.trim();
                  if (!t) return;
                  setConcepts((cs) => (cs.some((x) => x.text === t) ? cs : [{ text: t, from: '교사 입력' }, ...cs]));
                  setChosen((ch) => [t, ...ch.filter((x) => x !== t)].slice(0, 4));
                  setNewConcept('');
                }}
              >
                <Input className="!w-64 !py-1" value={newConcept} onChange={(e) => setNewConcept(e.target.value)} placeholder="개념 직접 추가 (예: 땅의 모습)" aria-label="개념 추가" />
                <Button size="sm" type="submit">
                  추가
                </Button>
              </form>
            </Step>

            <Step n="4" title="단원 핵심 아이디어 초안" hint="단원 학습 이후 학생이 도달할 지향점이자, 탐구 질문에 대한 학생의 답이 되는 문장입니다.">
              <ul className="space-y-1.5">
                {kiDrafts.map((s) => (
                  <Row key={s.text} s={s} />
                ))}
              </ul>
            </Step>

            <Step n="5" title="단원 탐구 질문 후보" hint="단원 핵심 아이디어로 답할 수 있는 질문입니다. 정답 하나가 아닌 여러 관점의 답을 이끄는지 점검하세요.">
              <ul className="space-y-1.5" data-testid="unit-questions">
                {unitQs.map((s) => (
                  <Row key={s.text} s={s} />
                ))}
              </ul>
            </Step>

            <Step n="6" title="성취기준별(소단원·차시) 탐구 질문" hint={`차시 탐구 질문 설계 절차: ${LESSON_STEPS.join(' → ')}`}>
              <div className="space-y-2">
                {stds.map((s) => (
                  <div key={s.id}>
                    <div className="mb-1 text-sm">
                      <b>{s.code}</b> <span className="text-slate-600">{s.text}</span>
                    </div>
                    <ul className="space-y-1.5">
                      {lessonQuestionsFor(s).map((q) => (
                        <Row key={q.text} s={q} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Step>

            <Step n="+" title="안내 질문" hint="학생들의 사고를 촉진해 탐구 질문의 답을 찾도록 돕는 질문입니다(활동 표의 교사 발문에 활용).">
              <ul className="space-y-1.5">
                {guideQs.map((s) => (
                  <Row key={s.text} s={s} />
                ))}
              </ul>
            </Step>
          </>
        )}

        {focus !== 'essential' && essentialBlock}

        <section className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
          <h4 className="mb-1 font-semibold text-amber-900">만든 질문 점검하기 (도움자료 제안)</h4>
          <ul className="ml-4 list-disc text-amber-900">
            {SELF_CHECK.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
          <details className="mt-2 text-amber-900">
            <summary className="cursor-pointer">탐구 질문 개발 6단계 보기</summary>
            <ol className="ml-5 mt-1 list-decimal">
              {UNIT_STEPS.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ol>
          </details>
          <p className="mt-2 text-xs text-amber-800">출처: {SEOUL_SOURCE} (국어과 6~7·15쪽, 사회과 35쪽). 탐구 질문에 정답은 하나가 아니며, 동학년 선생님들과 함께 다듬는 과정이 중요합니다.</p>
        </section>
      </div>
    </Modal>
  );
}

function SuggestionRow({ s, system, targets, initial, onInsert, onCopy }: { s: Suggestion; system: boolean; targets: Target[]; initial: string; onInsert: (target: string, text: string) => void; onCopy: (t: string) => void }) {
  const [tg, setTg] = useState(initial);
  return (
    <li className="rounded-lg border border-slate-200 bg-white p-2" data-testid="inquiry-suggestion">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] text-slate-800">{s.text}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-slate-500">
            <Badge color={system ? 'slate' : 'violet'}>{s.pattern}</Badge>
            <span>{s.basis}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Select className="!w-auto !py-1 text-xs" value={tg} onChange={(e) => setTg(e.target.value)} aria-label="넣을 곳">
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="primary" onClick={() => onInsert(tg, s.text)} data-testid="inquiry-insert">
            넣기
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onCopy(s.text)}>
            복사
          </Button>
        </div>
      </div>
    </li>
  );
}

function Step({ n, title, children, hint }: { n: string; title: string; children: React.ReactNode; hint?: string }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
      <h4 className="mb-1 flex items-center gap-2 font-semibold text-slate-800">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-xs text-white">{n}</span>
        {title}
      </h4>
      {hint && <p className="mb-2 text-xs text-slate-500">{hint}</p>}
      {children}
    </section>
  );
}
