import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { saveAs } from 'file-saver';
import { useApp } from '../state/AppContext';
import { exportProjectJson, useProject, validateProject } from '../store/projects';
import { ContentTable, SubjectBadge, useUi, VerifyBadge } from '../components/StandardViews';
import { Badge, Button, Card, Chip, Empty, Field, fmtTime, Input, Notice, OfficialText, Select, Tabs, TeacherLabel, TextArea } from '../components/ui';
import { newAssessment, newLesson, type AssessCategory, type Project } from '../types/project';
import { BAND_LABEL, gradeToBand } from '../types/curriculum';
import { track } from '../telemetry/client';
import InquiryHelper, { type HelperFocus } from '../components/InquiryHelper';

type Tab = 'info' | 'analysis' | 'redesign' | 'lessons' | 'assessment';

export function SaveStatus({ status, savedAt }: { status: string; savedAt: string | null }) {
  const t = { loading: '불러오는 중', saved: '저장됨', saving: '저장 중…', dirty: '변경됨(곧 자동 저장)', missing: '', error: '저장 실패' }[status] ?? '';
  return (
    <span className={`text-xs ${status === 'error' ? 'text-red-600' : 'text-slate-500'}`} data-testid="save-status">
      {t}
      {savedAt && status !== 'loading' ? ` · 마지막 저장 ${fmtTime(savedAt)}` : ''}
    </span>
  );
}

export default function DesignPage() {
  const { id } = useParams();
  const { cur } = useApp();
  const nav = useNavigate();
  const { project: p, update, status, savedAt, flush } = useProject(id);
  const [tab, setTab] = useState<Tab>('info');
  if (!cur) return null;
  if (status === 'missing') return <Empty>프로젝트를 찾을 수 없습니다. <Link to="/projects" className="underline">내 프로젝트</Link></Empty>;
  if (!p) return <div className="py-20 text-center text-slate-500">불러오는 중…</div>;
  const issues = validateProject(cur, p);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-slate-500">교육과정 재구성 · 프로젝트 수업 설계</div>
          <h1 className="truncate text-xl font-bold" data-testid="project-title">
            {p.name}
          </h1>
          <SaveStatus status={status} savedAt={savedAt} />
        </div>
        <Button onClick={async () => (await flush(), track('project_save', { subjects: p.info.subjects }))}>지금 저장</Button>
        <Button onClick={() => saveAs(exportProjectJson(p), `${p.name.replace(/[\\/:*?"<>|]/g, '_')}.curriculum-link.json`)}>JSON 백업</Button>
        <Button variant="green" onClick={async () => (await flush(), nav(`/plan/${p.id}`))} data-testid="go-plan">
          과정안 작성
        </Button>
        <Button variant="primary" onClick={async () => (await flush(), nav(`/export/${p.id}`))} data-testid="go-export">
          문서 미리보기·다운로드
        </Button>
      </div>
      {issues.length > 0 && (
        <Notice kind={issues.some((i) => i.level === 'error') ? 'err' : 'warn'}>
          <b>프로젝트 검증</b>
          <ul className="ml-4 list-disc">
            {issues.map((i, k) => (
              <li key={k}>{i.message}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Tabs<Tab>
        tabs={[
          { id: 'info', label: '① 기본 정보' },
          { id: 'analysis', label: `② 성취기준·교육과정 분석 (${p.standards.length})` },
          { id: 'redesign', label: '③ 재구성·탐구 질문' },
          { id: 'lessons', label: `④ 차시 계획 (${p.lessons.reduce((a, l) => a + (Number(l.hours) || 0), 0)}/${p.info.totalHours})` },
          { id: 'assessment', label: '⑤ 평가 계획' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'info' && <InfoTab p={p} update={update} />}
      {tab === 'analysis' && <AnalysisTab p={p} update={update} />}
      {tab === 'redesign' && <RedesignTab p={p} update={update} />}
      {tab === 'lessons' && <LessonsTab p={p} update={update} />}
      {tab === 'assessment' && <AssessmentTab p={p} update={update} />}
    </div>
  );
}

type Upd = (fn: (p: Project) => void) => void;

function InfoTab({ p, update }: { p: Project; update: Upd }) {
  const { cur } = useApp();
  const [helper, setHelper] = useState<HelperFocus | null>(null);
  if (!cur) return null;
  const subs = cur.subjectsIn(p.profile);
  const band = gradeToBand(p.info.grade);
  return (
    <Card>
      <div className="mb-2 flex items-center gap-2">
        <TeacherLabel /> <span className="text-sm text-slate-500">프로젝트 기본 정보</span>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="프로젝트명">
          <Input value={p.name} onChange={(e) => update((x) => void (x.name = e.target.value))} data-testid="info-name" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="대상 학년" hint={`${BAND_LABEL[band]} 성취기준 대상`}>
            <Select value={p.info.grade} onChange={(e) => update((x) => void (x.info.grade = Number(e.target.value)))}>
              {[1, 2, 3, 4, 5, 6].map((g) => (
                <option key={g} value={g}>
                  {g}학년
                </option>
              ))}
            </Select>
          </Field>
          <Field label="총 차시">
            <Input type="number" min={1} value={p.info.totalHours} onChange={(e) => update((x) => void (x.info.totalHours = Math.max(0, Number(e.target.value))))} data-testid="info-hours" />
          </Field>
        </div>
        <Field label="중심 교과">
          <Select value={p.info.centerSubject} onChange={(e) => update((x) => void (x.info.centerSubject = e.target.value))}>
            <option value="">선택</option>
            {subs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="융합 교과">
          <div className="flex flex-wrap gap-1.5">
            {subs.map((s) => (
              <Chip key={s.id} active={p.info.subjects.includes(s.id)} onClick={() => update((x) => void (x.info.subjects = x.info.subjects.includes(s.id) ? x.info.subjects.filter((v) => v !== s.id) : [...x.info.subjects, s.id]))}>
                {s.name}
              </Chip>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="운영 기간 시작">
            <Input type="date" value={p.info.periodStart} onChange={(e) => update((x) => void (x.info.periodStart = e.target.value))} />
          </Field>
          <Field label="운영 기간 종료">
            <Input type="date" value={p.info.periodEnd} onChange={(e) => update((x) => void (x.info.periodEnd = e.target.value))} />
          </Field>
        </div>
        <Field label="프로젝트 주제">
          <Input value={p.info.topic} onChange={(e) => update((x) => void (x.info.topic = e.target.value))} />
        </Field>
        <Field label="프로젝트 목표" className="md:col-span-2">
          <TextArea value={p.info.goals} onChange={(e) => update((x) => void (x.info.goals = e.target.value))} />
        </Field>
        <Field label="프로젝트 설명" className="md:col-span-2">
          <TextArea value={p.info.description} onChange={(e) => update((x) => void (x.info.description = e.target.value))} />
        </Field>
        <Field
          label={
            <span className="flex items-center gap-2">
              핵심 질문
              <Button size="sm" variant="green" onClick={(e) => (e.preventDefault(), setHelper('essential'))} data-testid="eq-suggest">
                핵심 질문 추천
              </Button>
            </span>
          }
          className="md:col-span-2"
        >
          <TextArea value={p.info.essentialQuestion} onChange={(e) => update((x) => void (x.info.essentialQuestion = e.target.value))} placeholder="프로젝트 전체를 이끄는 질문" data-testid="info-eq" />
        </Field>
      </div>
      {helper && <InquiryHelper p={p} update={update} open onClose={() => setHelper(null)} focus={helper} />}
      {p.origin?.type && p.origin.type !== 'manual' && (
        <p className="mt-3 text-xs text-slate-500">
          출발: {p.origin.type === 'forward' ? `키워드 추천 '${p.origin.keyword}' · ${p.origin.comboName}` : `역방향 추천 (중심 ${p.origin.centerCode})`}
        </p>
      )}
    </Card>
  );
}

function AnalysisTab({ p, update }: { p: Project; update: Upd }) {
  const { cur } = useApp();
  const ui = useUi();
  if (!cur) return null;
  const bySubj = new Map<string, typeof p.standards>();
  p.standards.forEach((s) => bySubj.set(s.subject, [...(bySubj.get(s.subject) ?? []), s]));
  if (!p.standards.length)
    return (
      <Empty>
        아직 성취기준이 없습니다. <Link to="/search" className="text-brand-700 underline">검색</Link>이나 <Link to="/recommend" className="text-brand-700 underline">융합 추천</Link>에서 [프로젝트에 추가]를 누르세요.
      </Empty>
    );
  return (
    <div className="space-y-5">
      <Notice>
        파란 상자는 <b>공식 교육과정 원문(읽기 전용)</b>, 초록 표시는 <b>교사 작성</b> 내용입니다. 핵심 아이디어와 지식·이해/과정·기능/가치·태도는 성취기준의 영역과 같은 내용 체계에서 불러옵니다.
      </Notice>
      {[...bySubj.entries()].map(([sid, list]) => {
        const real = list.map((s) => cur.byId(s.id)).filter(Boolean);
        const csIds = [...new Set(real.map((s) => s!.contentSystemId).filter(Boolean))] as string[];
        const unit = real.some((s) => s!.keyIdeaLink === 'unit-domain');
        return (
          <Card key={sid}>
            <div className="mb-3 flex items-center gap-2">
              <SubjectBadge subject={sid} />
              <span className="text-sm text-slate-500">영역: {[...new Set(real.map((s) => s!.domain))].join(', ')}</span>
            </div>
            <h3 className="mb-1 text-sm font-semibold">성취기준</h3>
            <div className="space-y-2">
              {list.map((ps) => {
                const s = cur.byId(ps.id);
                return (
                  <div key={ps.id} className="rounded-lg border border-slate-200 p-2">
                    <OfficialText label={`${ps.code} · 공식 원문${s ? '' : ' (현재 데이터에 없음)'}`}>
                      <span className="font-semibold">{ps.code}</span> {ps.snapshot}
                    </OfficialText>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {s && <VerifyBadge s={s} />}
                      {s && <span className="text-xs text-slate-500">{cur.citation(s)}</span>}
                      <span className="ml-auto" />
                      {s && (
                        <Button size="sm" variant="ghost" onClick={() => ui.openDetail(s.id)}>
                          상세
                        </Button>
                      )}
                      <Button size="sm" variant="danger" onClick={() => confirm(`${ps.code}을(를) 프로젝트에서 뺄까요?`) && update((x) => void (x.standards = x.standards.filter((v) => v.id !== ps.id)))}>
                        빼기
                      </Button>
                    </div>
                    <div className="mt-1">
                      <div className="mb-0.5 flex items-center gap-1 text-xs text-slate-500">
                        <TeacherLabel /> 교사 메모
                      </div>
                      <TextArea value={ps.memo} onChange={(e) => update((x) => void (x.standards.find((v) => v.id === ps.id)!.memo = e.target.value))} aria-label={`${ps.code} 교사 메모`} />
                    </div>
                  </div>
                );
              })}
            </div>
            {csIds.map((cid) => {
              const cs = cur.contentSystem(cid)!;
              const bands = [...new Set(real.filter((s) => s!.contentSystemId === cid).map((s) => s!.band))];
              return (
                <div key={cid} className="mt-4">
                  <h3 className="mb-1 text-sm font-semibold">영역 ‘{cs.domain}’ 핵심 아이디어 · 내용 체계</h3>
                  <OfficialText label="핵심 아이디어 (공식 원문)">
                    <ul className="ml-4 list-disc">
                      {cs.keyIdeas.map((k, i) => (
                        <li key={i}>{k.text}</li>
                      ))}
                    </ul>
                  </OfficialText>
                  {bands.map((b) => (
                    <div key={b} className="mt-2">
                      <ContentTable csId={cid} band={b} />
                    </div>
                  ))}
                </div>
              );
            })}
            {unit && (
              <Notice className="mt-3">
                {cur.subject(sid)?.keyIdeaLinkNote} <span className="text-xs">(성취기준 [상세]에서 교과 전체 핵심 아이디어를 볼 수 있습니다.)</span>
              </Notice>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function RedesignTab({ p, update }: { p: Project; update: Upd }) {
  const { cur } = useApp();
  const [helper, setHelper] = useState(false);
  if (!cur) return null;
  const kiIds = [...new Set(p.standards.map((s) => cur.byId(s.id)?.contentSystemId).filter(Boolean))] as string[];
  const officialKi = kiIds.map((id) => cur.contentSystem(id)!).filter(Boolean);
  const F = (k: keyof Project['redesign'], label: string, ph?: string, testid?: string) => (
    <Field label={label}>
      <TextArea value={p.redesign[k]} onChange={(e) => update((x) => void (x.redesign[k] = e.target.value))} placeholder={ph} data-testid={testid} />
    </Field>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <Card>
        <div className="mb-2 text-sm font-semibold text-slate-600">참고: 공식 핵심 아이디어 (읽기 전용)</div>
        {officialKi.length ? (
          officialKi.map((cs) => (
            <OfficialText key={cs.id} label={`${cur.subjectName(cs.subject)} · ${cs.domain}`} className="mb-2">
              <ul className="ml-4 list-disc text-sm">
                {cs.keyIdeas.map((k, i) => (
                  <li key={i}>{k.text}</li>
                ))}
              </ul>
            </OfficialText>
          ))
        ) : (
          <p className="text-sm text-slate-500">연결된 공식 핵심 아이디어가 없습니다(성취기준 추가 필요 또는 단원형 영역).</p>
        )}
      </Card>
      <Card>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <TeacherLabel /> <span className="text-sm text-slate-500">교사가 재구성한 내용 — 공식 원문과 구분되어 문서에 표시됩니다.</span>
        </div>
        <div className="mb-3 rounded-lg border border-leaf-200 bg-leaf-50 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 text-sm text-leaf-700">핵심 아이디어나 탐구 질문을 정하기 어렵다면, 성취기준을 바탕으로 초안과 도움자료 사례를 추천받아 보세요.</div>
            <Button variant="green" onClick={() => setHelper(true)} data-testid="open-inquiry-helper">
              탐구 질문 도우미
            </Button>
          </div>
        </div>
        {helper && <InquiryHelper p={p} update={update} open onClose={() => setHelper(false)} />}
        <div className="space-y-3">
          {F('keyIdeas', '재구성한 핵심 아이디어', '여러 교과의 핵심 아이디어를 프로젝트 맥락으로 재진술', 'rd-keyidea')}
          {F('unitQuestion', '단원(프로젝트) 탐구 질문', '예: 기후 위기를 줄이기 위해 우리 학교는 무엇을 할 수 있을까?', 'rd-unitq')}
          {F('projectQuestions', '프로젝트 탐구 질문(세부)', '한 줄에 하나씩')}
          {F('learningGoals', '학습 목표')}
          {F('competencies', '관련 교과 역량')}
          {F('crossLinks', '교과 간 연계 내용')}
          {F('realLife', '실생활 연계')}
          <div className="grid gap-3 md:grid-cols-2">
            {F('prior', '선수 학습')}
            {F('followUp', '후속 학습')}
          </div>
          <p className="text-xs text-slate-500">차시별 탐구 질문은 ④ 차시 계획 표에서 작성합니다.</p>
        </div>
      </Card>
    </div>
  );
}

function LessonsTab({ p, update }: { p: Project; update: Upd }) {
  const { cur } = useApp();
  const [helper, setHelper] = useState(false);
  if (!cur) return null;
  const planned = p.lessons.reduce((a, l) => a + (Number(l.hours) || 0), 0);
  let cum = 0;
  const move = (i: number, d: number) =>
    update((x) => {
      const j = i + d;
      if (j < 0 || j >= x.lessons.length) return;
      [x.lessons[i], x.lessons[j]] = [x.lessons[j], x.lessons[i]];
    });
  const cell = 'border border-slate-200 p-1 align-top';
  const ta = (i: number, k: 'title' | 'topic' | 'goal' | 'question' | 'activities' | 'assessment' | 'materials' | 'note', label: string) => (
    <TextArea className="!px-2 !py-1 text-sm" value={p.lessons[i][k]} aria-label={`${i + 1}행 ${label}`} onChange={(e) => update((x) => void (x.lessons[i][k] = e.target.value))} />
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Notice kind={planned === p.info.totalHours ? 'ok' : 'warn'} className="flex-1">
          총 차시 {p.info.totalHours} / 실제 편성 {planned}차시 {planned === p.info.totalHours ? '— 일치합니다.' : `— ${planned > p.info.totalHours ? planned - p.info.totalHours + '차시 초과' : p.info.totalHours - planned + '차시 부족'}`}
        </Notice>
        <Button variant="green" onClick={() => setHelper(true)} data-testid="lesson-suggest">
          차시 탐구 질문 추천
        </Button>
        <Button variant="primary" onClick={() => update((x) => void x.lessons.push(newLesson(x.info.centerSubject)))} data-testid="add-lesson">
          차시 추가
        </Button>
      </div>
      {helper && <InquiryHelper p={p} update={update} open onClose={() => setHelper(false)} focus="lesson" />}
      {p.lessons.length === 0 ? (
        <Empty>[차시 추가]를 눌러 차시 지도 계획을 작성하세요.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[1400px] border-collapse text-sm" data-testid="lesson-table">
            <thead className="bg-slate-50 text-left text-xs text-slate-600">
              <tr>
                {['차시', '교과', '차시명', '학습 주제', '탐구 질문', '학습 목표', '학습 활동', '관련 성취기준', '평가 요소', '준비물', '비고', ''].map((h) => (
                  <th key={h} className="border border-slate-200 px-2 py-1.5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.lessons.map((l, i) => {
                const start = cum + 1;
                cum += Number(l.hours) || 0;
                return (
                  <tr key={l.id}>
                    <td className={cell + ' w-20'}>
                      <div className="text-center font-semibold">{l.hours > 1 ? `${start}~${cum}` : start}</div>
                      <Input type="number" min={1} className="!mt-1 !px-1 !py-0.5 text-center text-xs" value={l.hours} aria-label={`${i + 1}행 차시 수`} onChange={(e) => update((x) => void (x.lessons[i].hours = Math.max(1, Number(e.target.value) || 1)))} />
                    </td>
                    <td className={cell + ' w-28'}>
                      <Select className="!px-1 !py-1 text-sm" value={l.subject} aria-label={`${i + 1}행 교과`} onChange={(e) => update((x) => void (x.lessons[i].subject = e.target.value))}>
                        <option value="">-</option>
                        {(p.info.subjects.length ? p.info.subjects : cur.subjectsIn(p.profile).map((s) => s.id)).map((s) => (
                          <option key={s} value={s}>
                            {cur.subjectName(s)}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className={cell + ' w-36'}>{ta(i, 'title', '차시명')}</td>
                    <td className={cell + ' w-36'}>{ta(i, 'topic', '학습 주제')}</td>
                    <td className={cell + ' w-40'}>{ta(i, 'question', '탐구 질문')}</td>
                    <td className={cell + ' w-40'}>{ta(i, 'goal', '학습 목표')}</td>
                    <td className={cell + ' w-56'}>{ta(i, 'activities', '학습 활동')}</td>
                    <td className={cell + ' w-40'}>
                      <div className="flex flex-wrap gap-1">
                        {p.standards.map((s) => (
                          <button
                            key={s.id}
                            className={`rounded border px-1 text-xs ${l.standards.includes(s.id) ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500'}`}
                            title={s.snapshot}
                            onClick={() => update((x) => void (x.lessons[i].standards = l.standards.includes(s.id) ? l.standards.filter((v) => v !== s.id) : [...l.standards, s.id]))}
                          >
                            {s.code}
                          </button>
                        ))}
                        {!p.standards.length && <span className="text-xs text-slate-400">프로젝트 성취기준 없음</span>}
                      </div>
                    </td>
                    <td className={cell + ' w-32'}>{ta(i, 'assessment', '평가 요소')}</td>
                    <td className={cell + ' w-28'}>{ta(i, 'materials', '준비물')}</td>
                    <td className={cell + ' w-28'}>{ta(i, 'note', '비고')}</td>
                    <td className={cell + ' w-20'}>
                      <div className="flex flex-col gap-1">
                        <Button size="sm" variant="ghost" onClick={() => move(i, -1)} aria-label={`${i + 1}행 위로`} disabled={i === 0}>
                          ▲
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => move(i, 1)} aria-label={`${i + 1}행 아래로`} disabled={i === p.lessons.length - 1}>
                          ▼
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => update((x) => void x.lessons.splice(i, 1))} aria-label={`${i + 1}행 삭제`}>
                          삭제
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const CATS: AssessCategory[] = ['지식·이해', '과정·기능', '가치·태도'];
export function AssessmentEditor({ p, update }: { p: Project; update: Upd }) {
  const ta = (i: number, k: 'area' | 'element' | 'method' | 'high' | 'mid' | 'low' | 'feedback', label: string) => (
    <TextArea className="!px-2 !py-1 text-sm" value={p.assessment.items[i][k]} aria-label={`평가 ${i + 1} ${label}`} onChange={(e) => update((x) => void (x.assessment.items[i][k] = e.target.value))} />
  );
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <TeacherLabel /> <span className="text-sm text-slate-500">평가 계획 및 루브릭 (상·중·하 기준)</span>
        <Button className="ml-auto" variant="primary" onClick={() => update((x) => void x.assessment.items.push(newAssessment()))} data-testid="add-assess">
          평가 항목 추가
        </Button>
      </div>
      {p.assessment.items.length === 0 ? (
        <Empty>[평가 항목 추가]로 지식·이해, 과정·기능, 가치·태도 범주별 평가를 계획하세요.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[1200px] border-collapse text-sm" data-testid="assess-table">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                {['범주', '평가 영역', '평가 요소', '평가 방법', '상', '중', '하', '피드백 계획', '관련 성취기준', ''].map((h) => (
                  <th key={h} className="border border-slate-200 px-2 py-1.5 text-left">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.assessment.items.map((a, i) => (
                <tr key={a.id}>
                  <td className="w-28 border border-slate-200 p-1 align-top">
                    <Select className="!px-1 !py-1 text-sm" value={a.category} aria-label={`평가 ${i + 1} 범주`} onChange={(e) => update((x) => void (x.assessment.items[i].category = e.target.value as AssessCategory))}>
                      {CATS.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </Select>
                  </td>
                  <td className="w-28 border border-slate-200 p-1 align-top">{ta(i, 'area', '평가 영역')}</td>
                  <td className="w-36 border border-slate-200 p-1 align-top">{ta(i, 'element', '평가 요소')}</td>
                  <td className="w-28 border border-slate-200 p-1 align-top">{ta(i, 'method', '평가 방법')}</td>
                  <td className="w-40 border border-slate-200 p-1 align-top">{ta(i, 'high', '상')}</td>
                  <td className="w-40 border border-slate-200 p-1 align-top">{ta(i, 'mid', '중')}</td>
                  <td className="w-40 border border-slate-200 p-1 align-top">{ta(i, 'low', '하')}</td>
                  <td className="w-40 border border-slate-200 p-1 align-top">{ta(i, 'feedback', '피드백')}</td>
                  <td className="w-32 border border-slate-200 p-1 align-top">
                    <div className="flex flex-wrap gap-1">
                      {p.standards.map((s) => (
                        <button
                          key={s.id}
                          title={s.snapshot}
                          className={`rounded border px-1 text-xs ${a.standards.includes(s.id) ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500'}`}
                          onClick={() => update((x) => void (x.assessment.items[i].standards = a.standards.includes(s.id) ? a.standards.filter((v) => v !== s.id) : [...a.standards, s.id]))}
                        >
                          {s.code}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="w-16 border border-slate-200 p-1 align-top">
                    <Button size="sm" variant="danger" onClick={() => update((x) => void x.assessment.items.splice(i, 1))}>
                      삭제
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Field label="피드백 계획(전체)">
        <TextArea value={p.assessment.feedbackPlan} onChange={(e) => update((x) => void (x.assessment.feedbackPlan = e.target.value))} />
      </Field>
      <p className="text-xs text-slate-500">
        상·중·하 기준 작성 시 한국교육과정평가원 『2022 개정 교육과정에 따른 초등학교 학년군별 성취수준』 자료를 참고할 수 있습니다(고시문이 아닌 평가 참고 자료이며, 이 앱에는 아직 구조화하지 않았습니다).
      </p>
    </div>
  );
}

export function GraspsEditor({ p, update }: { p: Project; update: Upd }) {
  const g = p.grasps;
  const F = (k: Exclude<keyof Project['grasps'], 'enabled'>, label: string, ph: string) => (
    <Field label={label}>
      <TextArea value={g[k]} placeholder={ph} onChange={(e) => update((x) => void (x.grasps[k] = e.target.value))} />
    </Field>
  );
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="accent-brand-600" checked={g.enabled} onChange={(e) => update((x) => void (x.grasps.enabled = e.target.checked))} data-testid="grasps-toggle" /> GRASPS 수행 과제 설계 사용(선택)
      </label>
      {g.enabled && (
        <div className="grid gap-3 md:grid-cols-2">
          {F('goal', 'G 목표(Goal)', '학생이 수행 과제에서 달성할 목표')}
          {F('role', 'R 역할(Role)', '학생이 맡는 역할')}
          {F('audience', 'A 청중(Audience)', '결과물을 보거나 듣는 대상')}
          {F('situation', 'S 상황(Situation)', '과제가 놓인 실제적 상황')}
          {F('product', 'P 수행·결과물(Product/Performance)', '만들어 낼 결과물')}
          {F('standards', 'S 기준(Standards)', '결과물을 평가할 기준')}
        </div>
      )}
    </div>
  );
}

function AssessmentTab({ p, update }: { p: Project; update: Upd }) {
  return (
    <div className="space-y-6">
      <Card>
        <AssessmentEditor p={p} update={update} />
      </Card>
      <Card>
        <GraspsEditor p={p} update={update} />
      </Card>
      <p className="text-xs text-slate-500">
        평가 계획은 과정안 화면의 ‘평가 계획’과 문서 ‘평가 계획 및 루브릭’에 그대로 쓰입니다. <Badge>공식 원문 아님 · 교사 작성</Badge>
      </p>
    </div>
  );
}
