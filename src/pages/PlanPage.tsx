import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { useProject } from '../store/projects';
import { AssessmentEditor, GraspsEditor, SaveStatus } from './DesignPage';
import { Badge, Button, Card, Empty, Field, Input, Notice, OfficialText, Select, TeacherLabel, TextArea } from '../components/ui';
import { DETAILED_SECTIONS, newActivity, newSurveyItem, uid, type DetailedSectionKey, type Project } from '../types/project';
import { BAND_LABEL } from '../types/curriculum';
import { useState } from 'react';
import InquiryHelper from '../components/InquiryHelper';

type Upd = (fn: (p: Project) => void) => void;

export default function PlanPage() {
  const { id } = useParams();
  const { cur } = useApp();
  const nav = useNavigate();
  const { project: p, update, status, savedAt, flush } = useProject(id);
  if (!cur) return null;
  if (status === 'missing') return <Empty>프로젝트를 찾을 수 없습니다. <Link to="/projects" className="underline">내 프로젝트</Link></Empty>;
  if (!p) return <div className="py-20 text-center text-slate-500">불러오는 중…</div>;
  const plan = p.plan;
  const has = (k: DetailedSectionKey) => plan.mode === 'detailed' && plan.sections.includes(k);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-slate-500">교수·학습 과정안</div>
          <h1 className="truncate text-xl font-bold">{p.name}</h1>
          <SaveStatus status={status} savedAt={savedAt} />
        </div>
        <div className="flex rounded-lg border border-slate-300 p-0.5" role="radiogroup" aria-label="작성 모드">
          {(['simple', 'detailed'] as const).map((m) => (
            <button key={m} role="radio" aria-checked={plan.mode === m} className={`rounded-md px-3 py-1.5 text-sm font-medium ${plan.mode === m ? 'bg-brand-600 text-white' : 'text-slate-600'}`} onClick={() => update((x) => void (x.plan.mode = m))} data-testid={`mode-${m}`}>
              {m === 'simple' ? '간편 지도안' : '상세 지도안'}
            </button>
          ))}
        </div>
        <Button onClick={() => nav(`/design/${p.id}`)}>재구성 화면</Button>
        <Button variant="primary" onClick={async () => (await flush(), nav(`/export/${p.id}?doc=plan`))} data-testid="plan-export">
          미리보기·다운로드
        </Button>
      </div>
      <Notice kind="warn">학생 실명, 연락처 등 개인정보는 입력하지 마세요. 학습자 정보는 ‘인원·비율’ 같은 집계 형태로만 적어 주세요.</Notice>

      {plan.mode === 'detailed' && (
        <Card>
          <div className="mb-2 text-sm font-semibold">작성할 항목 선택</div>
          <div className="flex flex-wrap gap-2">
            {DETAILED_SECTIONS.map(([k, label]) => (
              <label key={k} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-sm">
                <input type="checkbox" className="accent-brand-600" checked={plan.sections.includes(k)} onChange={(e) => update((x) => void (x.plan.sections = e.target.checked ? [...x.plan.sections, k] : x.plan.sections.filter((v) => v !== k)))} />
                {label}
              </label>
            ))}
          </div>
        </Card>
      )}

      {plan.mode === 'detailed' && (
        <div className="space-y-4">
          {has('unitOverview') && <TextSection p={p} update={update} k="unitOverview" />}
          {has('unitGoals') && <TextSection p={p} update={update} k="unitGoals" />}
          {has('unitStandards') && (
            <Card>
              <h3 className="mb-2 font-semibold">성취기준</h3>
              <ProjectStandardsList p={p} />
            </Card>
          )}
          {has('unitElements') && <TextSection p={p} update={update} k="unitElements" />}
          {has('unitPlan') && (
            <Card>
              <h3 className="mb-2 font-semibold">단원 지도 계획</h3>
              <LessonSummary p={p} />
              <TextSection p={p} update={update} k="unitPlan" bare label="지도 계획 보충 설명" />
            </Card>
          )}
          {has('topicOverview') && <TextSection p={p} update={update} k="topicOverview" />}
          {has('topicStructure') && <TextSection p={p} update={update} k="topicStructure" />}
          {has('guidance') && <TextSection p={p} update={update} k="guidance" />}
          {has('unitAssessment') && <TextSection p={p} update={update} k="unitAssessment" hint="성취기준별 평가 계획 개요. 세부 평가 기준은 ‘루브릭 및 피드백 계획’에서 작성합니다." />}
          {has('curriculumAnalysis') && (
            <Card>
              <h3 className="mb-2 font-semibold">교육과정 분석</h3>
              <CurriculumAnalysis p={p} />
              <TextSection p={p} update={update} k="curriculumAnalysis" bare label="교사 분석(단원의 이해)" />
            </Card>
          )}
          {has('elementAnalysis') && <TextSection p={p} update={update} k="elementAnalysis" hint="성취기준별 지식·이해 / 과정·기능 / 가치·태도 학습 요소를 정리" />}
          {has('crossSubject') && <TextSection p={p} update={update} k="crossSubject" />}
          {has('realLife') && <TextSection p={p} update={update} k="realLife" />}
          {has('keyIdeaRestatement') && <TextSection p={p} update={update} k="keyIdeaRestatement" hint="공식 핵심 아이디어를 단원 맥락에 맞게 재진술(교사 작성)" />}
          {has('inquiryQuestions') && <TextSection p={p} update={update} k="inquiryQuestions" hint="단원 탐구 질문 / 차시 탐구 질문 / 본시 탐구 질문" />}
          {has('grasps') && (
            <Card>
              <h3 className="mb-2 font-semibold">GRASPS 평가 설계</h3>
              <GraspsEditor p={p} update={update} />
            </Card>
          )}
          {has('rubric') && (
            <Card>
              <h3 className="mb-2 font-semibold">루브릭 및 피드백 계획</h3>
              <AssessmentEditor p={p} update={update} />
            </Card>
          )}
          {has('learnerAnalysis') && (
            <Card>
              <h3 className="mb-2 font-semibold">학습자 실태 분석</h3>
              <SurveyEditor p={p} update={update} />
              <TextSection p={p} update={update} k="learnerAnalysis" bare label="학습자 지원 방안" />
            </Card>
          )}
        </div>
      )}

      {(plan.mode === 'simple' || plan.sections.includes('lesson')) && <LessonBlock p={p} update={update} />}
    </div>
  );
}

const SECTION_LABEL = Object.fromEntries(DETAILED_SECTIONS) as Record<DetailedSectionKey, string>;

function TextSection({ p, update, k, hint, bare, label }: { p: Project; update: Upd; k: DetailedSectionKey; hint?: string; bare?: boolean; label?: string }) {
  const body = (
    <Field label={<span className="flex items-center gap-2">{label ?? SECTION_LABEL[k]} <TeacherLabel /></span>} hint={hint}>
      <TextArea value={p.plan.text[k] ?? ''} rows={3} onChange={(e) => update((x) => void (x.plan.text[k] = e.target.value))} aria-label={label ?? SECTION_LABEL[k]} />
    </Field>
  );
  return bare ? <div className="mt-3">{body}</div> : <Card>{body}</Card>;
}

export function ProjectStandardsList({ p }: { p: Project }) {
  const { cur } = useApp();
  if (!p.standards.length) return <p className="text-sm text-slate-500">프로젝트에 성취기준이 없습니다.</p>;
  return (
    <div className="space-y-1">
      {p.standards.map((s) => (
        <OfficialText key={s.id} label={`${cur?.subjectName(s.subject)} · ${BAND_LABEL[s.band]} · 공식 원문`}>
          <b>{s.code}</b> {s.snapshot}
        </OfficialText>
      ))}
    </div>
  );
}

function LessonSummary({ p }: { p: Project }) {
  const { cur } = useApp();
  if (!p.lessons.length) return <p className="text-sm text-slate-500">차시 계획이 없습니다. 재구성 화면의 ④ 차시 계획에서 작성하세요.</p>;
  let cum = 0;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] border-collapse text-sm">
        <thead className="bg-slate-50 text-xs">
          <tr>
            {['차시', '교과', '차시명', '학습 주제', '관련 성취기준'].map((h) => (
              <th key={h} className="border border-slate-200 px-2 py-1 text-left">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {p.lessons.map((l) => {
            const a = cum + 1;
            cum += Number(l.hours) || 0;
            return (
              <tr key={l.id}>
                <td className="border border-slate-200 px-2 py-1">{l.hours > 1 ? `${a}~${cum}` : a}</td>
                <td className="border border-slate-200 px-2 py-1">{cur?.subjectName(l.subject)}</td>
                <td className="border border-slate-200 px-2 py-1">{l.title}</td>
                <td className="border border-slate-200 px-2 py-1">{l.topic}</td>
                <td className="border border-slate-200 px-2 py-1 text-xs">{l.standards.map((id) => p.standards.find((s) => s.id === id)?.code ?? '?').join(', ')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CurriculumAnalysis({ p }: { p: Project }) {
  const { cur } = useApp();
  if (!cur) return null;
  const css = [...new Set(p.standards.map((s) => cur.byId(s.id)?.contentSystemId).filter(Boolean))] as string[];
  return (
    <div className="space-y-2">
      {css.map((id) => {
        const cs = cur.contentSystem(id)!;
        return (
          <OfficialText key={id} label={`${cur.subjectName(cs.subject)} · 영역 ${cs.domain} · 핵심 아이디어 (공식 원문)`}>
            <ul className="ml-4 list-disc text-sm">
              {cs.keyIdeas.map((k, i) => (
                <li key={i}>{k.text}</li>
              ))}
            </ul>
          </OfficialText>
        );
      })}
      {!css.length && <p className="text-sm text-slate-500">연결된 내용 체계가 없습니다.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- 학습자 실태
export function surveyStats(p: Project, itemIdx: number) {
  const it = p.survey.items[itemIdx];
  const sum = it.options.reduce((a, o) => a + (Number(o.count) || 0), 0);
  const base = p.survey.respondents || sum;
  return { sum, base, rows: it.options.map((o) => ({ ...o, pct: base ? Math.round(((Number(o.count) || 0) / base) * 1000) / 10 : 0 })) };
}

function SurveyEditor({ p, update }: { p: Project; update: Upd }) {
  return (
    <div className="space-y-3">
      <Notice kind="warn">설문 결과는 인원·비율만 적습니다. 학생 이름 등 개인을 알아볼 수 있는 정보는 입력하지 마세요.</Notice>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="응답 인원(명)">
          <Input type="number" min={0} className="!w-32" value={p.survey.respondents} onChange={(e) => update((x) => void (x.survey.respondents = Math.max(0, Number(e.target.value) || 0)))} data-testid="survey-respondents" />
        </Field>
        <Button onClick={() => update((x) => void x.survey.items.push(newSurveyItem()))} data-testid="add-survey">
          설문 문항 추가
        </Button>
      </div>
      {p.survey.items.map((it, i) => {
        const st = surveyStats(p, i);
        return (
          <div key={it.id} className="rounded-lg border border-slate-200 p-3">
            <div className="flex gap-2">
              <Input value={it.question} placeholder={`문항 ${i + 1}`} onChange={(e) => update((x) => void (x.survey.items[i].question = e.target.value))} aria-label={`설문 문항 ${i + 1}`} />
              <Button variant="danger" onClick={() => update((x) => void x.survey.items.splice(i, 1))}>
                삭제
              </Button>
            </div>
            <table className="mt-2 w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs">
                <tr>
                  <th className="border border-slate-200 px-2 py-1 text-left">응답 보기</th>
                  <th className="w-28 border border-slate-200 px-2 py-1">인원</th>
                  <th className="w-24 border border-slate-200 px-2 py-1">비율</th>
                  <th className="w-12 border border-slate-200" />
                </tr>
              </thead>
              <tbody>
                {st.rows.map((o, j) => (
                  <tr key={o.id}>
                    <td className="border border-slate-200 p-1">
                      <Input className="!py-1" value={o.label} placeholder="보기" onChange={(e) => update((x) => void (x.survey.items[i].options[j].label = e.target.value))} aria-label={`문항 ${i + 1} 보기 ${j + 1}`} />
                    </td>
                    <td className="border border-slate-200 p-1">
                      <Input className="!py-1 text-right" type="number" min={0} value={o.count} onChange={(e) => update((x) => void (x.survey.items[i].options[j].count = Math.max(0, Number(e.target.value) || 0)))} aria-label={`문항 ${i + 1} 보기 ${j + 1} 인원`} data-testid={`survey-count-${i}-${j}`} />
                    </td>
                    <td className="border border-slate-200 px-2 py-1 text-right" data-testid={`survey-pct-${i}-${j}`}>
                      {o.pct}%
                    </td>
                    <td className="border border-slate-200 p-1 text-center">
                      <button className="text-red-500" aria-label="보기 삭제" onClick={() => update((x) => void x.survey.items[i].options.splice(j, 1))}>
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-medium">
                  <td className="border border-slate-200 px-2 py-1">
                    합계{' '}
                    <button className="ml-2 text-xs text-brand-700 underline" onClick={() => update((x) => void x.survey.items[i].options.push({ id: uid(), label: '', count: 0 }))}>
                      + 보기 추가
                    </button>
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right" data-testid={`survey-sum-${i}`}>
                    {st.sum}명
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right">{st.base ? Math.round((st.sum / st.base) * 1000) / 10 : 0}%</td>
                  <td className="border border-slate-200" />
                </tr>
              </tbody>
            </table>
            {p.survey.respondents > 0 && st.sum !== p.survey.respondents && (
              <p className="mt-1 text-xs text-amber-700">보기 인원 합계({st.sum}명)가 응답 인원({p.survey.respondents}명)과 다릅니다. 복수 응답 문항이면 그대로 두어도 됩니다.</p>
            )}
            <div className="mt-2 grid gap-2 md:grid-cols-2">
              <Field label="조사 결과">
                <TextArea value={it.result} onChange={(e) => update((x) => void (x.survey.items[i].result = e.target.value))} />
              </Field>
              <Field label="수업 설계 반영 내용">
                <TextArea value={it.reflection} onChange={(e) => update((x) => void (x.survey.items[i].reflection = e.target.value))} />
              </Field>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- 본시 과정안
const STAGE_PRESETS: Record<string, string[]> = {
  '도입-전개-정리': ['도입', '전개', '전개', '정리'],
  '탐구 질문 기반': ['탐구 질문 만나기', '탐구 실행', '탐구 적용', '탐구 결과 공유', '정리 및 성찰'],
};

function LessonBlock({ p, update }: { p: Project; update: Upd }) {
  const { cur } = useApp();
  const [helper, setHelper] = useState(false);
  const plan = p.plan;
  const H = (k: keyof Project['plan']['header'], label: string, ph?: string) => (
    <Field label={label}>
      <Input value={plan.header[k]} placeholder={ph} onChange={(e) => update((x) => void (x.plan.header[k] = e.target.value))} aria-label={label} />
    </Field>
  );
  const totalMin = plan.activities.reduce((a, r) => a + (parseInt(r.time) || 0), 0);
  const move = (i: number, d: number) =>
    update((x) => {
      const j = i + d;
      if (j < 0 || j >= x.plan.activities.length) return;
      [x.plan.activities[i], x.plan.activities[j]] = [x.plan.activities[j], x.plan.activities[i]];
    });
  const actTa = (i: number, k: 'stage' | 'form' | 'teacher' | 'student' | 'time' | 'materials' | 'cautions' | 'assessment', label: string, rows = 2) => (
    <TextArea rows={rows} className="!px-2 !py-1 text-sm" value={plan.activities[i][k]} aria-label={`활동 ${i + 1} ${label}`} onChange={(e) => update((x) => void (x.plan.activities[i][k] = e.target.value))} />
  );
  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-bold">{plan.mode === 'simple' ? '간편 지도안' : '본시 교수·학습 과정안'}</h2>
      <div className="grid gap-3 md:grid-cols-3">
        {H('unit', '단원', '예: 2. 올바른 문장으로 글을 써요')}
        {H('grade', '학년', '예: 5학년')}
        {H('className', '대상 학급(인원)', '예: 5-3 (22명)')}
        {H('date', '일시', '예: 2026.11.16.(월) 4교시')}
        {H('lessonNo', '차시', '예: 4/14차시')}
        {H('textbookPages', '교과서 쪽수')}
        {H('model', '교수·학습 모형')}
        {H('competencies', '교과 역량')}
        {H('domain', '영역')}
      </div>
      <div>
        <div className="mb-1 text-sm font-medium">본시 성취기준 (프로젝트 성취기준 중 선택)</div>
        <div className="flex flex-wrap gap-1">
          {p.standards.map((s) => (
            <button
              key={s.id}
              title={s.snapshot}
              className={`rounded border px-2 py-0.5 text-sm ${plan.standards.includes(s.id) ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500'}`}
              onClick={() => update((x) => void (x.plan.standards = plan.standards.includes(s.id) ? plan.standards.filter((v) => v !== s.id) : [...plan.standards, s.id]))}
            >
              {s.code}
            </button>
          ))}
          {!p.standards.length && <span className="text-sm text-slate-500">프로젝트에 성취기준을 먼저 추가하세요.</span>}
        </div>
        <div className="mt-2 space-y-1">
          {plan.standards.map((id) => {
            const s = p.standards.find((x) => x.id === id);
            return s ? (
              <OfficialText key={id} label="성취기준 (공식 원문)">
                <b>{s.code}</b> {s.snapshot}
              </OfficialText>
            ) : null;
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-leaf-200 bg-leaf-50 p-3">
        <div className="flex-1 text-sm text-leaf-700">본시 핵심 아이디어·탐구 질문·안내 질문을 성취기준에서 추천받을 수 있습니다.</div>
        <Button variant="green" onClick={() => setHelper(true)} data-testid="plan-suggest">
          탐구 질문 도우미
        </Button>
      </div>
      {helper && <InquiryHelper p={p} update={update} open onClose={() => setHelper(false)} focus="plan" />}
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={<span className="flex items-center gap-2">핵심 아이디어(교사 재진술) <TeacherLabel /></span>} hint="공식 핵심 아이디어를 본시 맥락에 맞게 진술">
          <TextArea value={plan.keyIdea} onChange={(e) => update((x) => void (x.plan.keyIdea = e.target.value))} />
        </Field>
        <Field label="탐구 질문">
          <TextArea value={plan.inquiryQuestion} onChange={(e) => update((x) => void (x.plan.inquiryQuestion = e.target.value))} data-testid="plan-iq" />
        </Field>
        <Field label="학습 목표">
          <TextArea value={plan.goal} onChange={(e) => update((x) => void (x.plan.goal = e.target.value))} data-testid="plan-goal" />
        </Field>
        <Field label="학습 주제">
          <TextArea value={plan.topic} onChange={(e) => update((x) => void (x.plan.topic = e.target.value))} />
        </Field>
        <Field label="수업자의 의도(수업·평가 주안점)" className="md:col-span-2">
          <TextArea rows={3} value={plan.intent} onChange={(e) => update((x) => void (x.plan.intent = e.target.value))} />
        </Field>
      </div>

      <div>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">평가 계획</h3>
          <span className="text-xs text-slate-500">프로젝트 평가 항목 중 본시에 쓸 항목을 고르세요(편집은 재구성 화면 ⑤ 또는 상세 지도안 ‘루브릭’).</span>
        </div>
        {p.assessment.items.length ? (
          <div className="flex flex-wrap gap-2">
            {p.assessment.items.map((a, i) => (
              <label key={a.id} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-sm">
                <input type="checkbox" className="accent-brand-600" checked={plan.assessmentIds.includes(a.id)} onChange={(e) => update((x) => void (x.plan.assessmentIds = e.target.checked ? [...x.plan.assessmentIds, a.id] : x.plan.assessmentIds.filter((v) => v !== a.id)))} />
                {i + 1}. [{a.category}] {a.element || '(평가 요소 미작성)'}
              </label>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            평가 항목이 없습니다. <Link className="text-brand-700 underline" to={`/design/${p.id}`}>재구성 화면 ⑤ 평가 계획</Link>에서 추가하세요.
          </p>
        )}
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">교수·학습 활동</h3>
          <Badge>총 {totalMin}분</Badge>
          <span className="ml-auto" />
          <Select
            className="!w-auto"
            value=""
            aria-label="단계 틀 넣기"
            onChange={(e) => {
              const st = STAGE_PRESETS[e.target.value];
              if (st) update((x) => void x.plan.activities.push(...st.map((s) => newActivity(s))));
            }}
          >
            <option value="">단계 틀 넣기…</option>
            {Object.keys(STAGE_PRESETS).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </Select>
          <Button variant="primary" onClick={() => update((x) => void x.plan.activities.push(newActivity()))} data-testid="add-activity">
            행 추가
          </Button>
        </div>
        <p className="mb-2 text-xs text-slate-500">교사 칸에는 발문·안내를, 학생 칸에는 예상 반응·활동을 적습니다. (문서에서 교사 / 학생 열로 구분되어 출력됩니다)</p>
        {plan.activities.length === 0 ? (
          <Empty>[행 추가] 또는 [단계 틀 넣기]로 활동 표를 시작하세요.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[1150px] border-collapse text-sm" data-testid="activity-table">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th className="border border-slate-200 px-2 py-1" rowSpan={2}>학습 단계</th>
                  <th className="border border-slate-200 px-2 py-1" rowSpan={2}>학습 형태</th>
                  <th className="border border-slate-200 px-2 py-1" colSpan={2}>교수·학습 활동</th>
                  <th className="border border-slate-200 px-2 py-1" rowSpan={2}>시간(분)</th>
                  <th className="border border-slate-200 px-2 py-1" rowSpan={2}>자료(㉶)</th>
                  <th className="border border-slate-200 px-2 py-1" rowSpan={2}>유의점(㉲)</th>
                  <th className="border border-slate-200 px-2 py-1" rowSpan={2}>평가(㉳)</th>
                  <th className="border border-slate-200 px-2 py-1" rowSpan={2} />
                </tr>
                <tr>
                  <th className="border border-slate-200 px-2 py-1">교사 (발문)</th>
                  <th className="border border-slate-200 px-2 py-1">학생 (예상 반응)</th>
                </tr>
              </thead>
              <tbody>
                {plan.activities.map((r, i) => (
                  <tr key={r.id}>
                    <td className="w-28 border border-slate-200 p-1 align-top">{actTa(i, 'stage', '학습 단계', 1)}</td>
                    <td className="w-24 border border-slate-200 p-1 align-top">{actTa(i, 'form', '학습 형태', 1)}</td>
                    <td className="w-72 border border-slate-200 p-1 align-top">{actTa(i, 'teacher', '교사 발문', 3)}</td>
                    <td className="w-64 border border-slate-200 p-1 align-top">{actTa(i, 'student', '학생 예상 반응', 3)}</td>
                    <td className="w-20 border border-slate-200 p-1 align-top">
                      <Input className="!px-1 !py-1 text-center text-sm" value={r.time} aria-label={`활동 ${i + 1} 시간`} onChange={(e) => update((x) => void (x.plan.activities[i].time = e.target.value.replace(/[^\d]/g, '')))} />
                    </td>
                    <td className="w-36 border border-slate-200 p-1 align-top">{actTa(i, 'materials', '자료')}</td>
                    <td className="w-36 border border-slate-200 p-1 align-top">{actTa(i, 'cautions', '유의점')}</td>
                    <td className="w-36 border border-slate-200 p-1 align-top">{actTa(i, 'assessment', '평가')}</td>
                    <td className="w-16 border border-slate-200 p-1 align-top">
                      <div className="flex flex-col gap-1">
                        <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`활동 ${i + 1} 위로`}>
                          ▲
                        </Button>
                        <Button size="sm" variant="ghost" disabled={i === plan.activities.length - 1} onClick={() => move(i, 1)} aria-label={`활동 ${i + 1} 아래로`}>
                          ▼
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => update((x) => void x.plan.activities.splice(i, 1))} aria-label={`활동 ${i + 1} 삭제`}>
                          삭제
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="text-xs text-slate-500">{cur?.raw && '과정안 양식은 학교 임상장학 과정안(서식1, 상세형)의 구성을 참고했습니다.'}</p>
    </Card>
  );
}
