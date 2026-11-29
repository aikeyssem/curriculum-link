// C. 교사 프로젝트 데이터 (IndexedDB에 저장, JSON으로 내보내기/불러오기)
// 공식 성취기준은 id/코드로만 참조하고, 문서 출력 안정성을 위해 저장 시점의 원문 사본(snapshot)을 함께 둔다.
// 사본은 읽기 전용이며, 교사가 고칠 수 있는 것은 memo 뿐이다.
import type { Band, GosiId, ProfileId } from './curriculum';

export const PROJECT_SCHEMA_VERSION = 1;

export interface ProjectStandard {
  id: string; // Standard.id
  code: string;
  subject: string;
  gosi: GosiId;
  band: Band;
  snapshot: string; // 공식 원문 사본(읽기 전용)
  memo: string; // 교사 메모
}

export interface LessonRow {
  id: string;
  subject: string;
  title: string; // 차시명
  topic: string; // 학습 주제
  goal: string; // 학습 목표
  question: string; // 차시별 탐구 질문
  activities: string;
  standards: string[]; // Standard.id
  assessment: string; // 평가 요소
  materials: string;
  note: string;
  hours: number; // 이 행이 차지하는 차시 수(기본 1)
}

export type AssessCategory = '지식·이해' | '과정·기능' | '가치·태도';
export interface AssessmentItem {
  id: string;
  category: AssessCategory;
  area: string; // 평가 영역(교과/영역)
  element: string; // 평가 요소
  method: string; // 평가 방법
  high: string;
  mid: string;
  low: string;
  feedback: string;
  standards: string[];
}

export interface Grasps {
  enabled: boolean;
  goal: string;
  role: string;
  audience: string;
  situation: string;
  product: string;
  standards: string;
}

export interface SurveyOption {
  id: string;
  label: string;
  count: number;
}
export interface SurveyItem {
  id: string;
  question: string;
  options: SurveyOption[];
  result: string; // 조사 결과 해석
  reflection: string; // 수업 설계 반영 내용
}

export interface ActivityRow {
  id: string;
  stage: string; // 학습 단계
  form: string; // 학습 형태
  teacher: string; // 교사 발문·활동
  student: string; // 학생 예상 반응·활동
  time: string; // 분
  materials: string; // 자료(㉶)
  cautions: string; // 유의점(㉲)
  assessment: string; // 평가(㉳)
}

export type PlanMode = 'simple' | 'detailed';

// 상세 지도안 항목 키 (교사가 필요한 항목만 선택)
export const DETAILED_SECTIONS = [
  ['unitOverview', '단원 개관'],
  ['unitGoals', '단원 학습 목표'],
  ['unitStandards', '성취기준'],
  ['unitElements', '단원 학습 요소'],
  ['unitPlan', '단원 지도 계획'],
  ['topicOverview', '주제 개관 및 목표'],
  ['topicStructure', '주제 구조화'],
  ['guidance', '지도상 유의점'],
  ['unitAssessment', '단원 평가 계획'],
  ['curriculumAnalysis', '교육과정 분석'],
  ['elementAnalysis', '성취기준별 학습 요소 분석'],
  ['crossSubject', '타 교과 연계'],
  ['realLife', '실생활 연계'],
  ['keyIdeaRestatement', '핵심 아이디어 재진술'],
  ['inquiryQuestions', '탐구 질문 개발'],
  ['grasps', 'GRASPS 평가 설계'],
  ['rubric', '루브릭 및 피드백 계획'],
  ['learnerAnalysis', '학습자 실태 분석'],
  ['lesson', '본시 교수·학습 과정안'],
] as const;
export type DetailedSectionKey = (typeof DETAILED_SECTIONS)[number][0];

export interface LessonPlan {
  mode: PlanMode;
  sections: DetailedSectionKey[];
  header: {
    unit: string;
    grade: string;
    className: string; // 대상 학급(인원 등) — 학생 실명 입력 금지
    date: string;
    lessonNo: string; // 차시(예: 4/14)
    textbookPages: string;
    model: string; // 교수·학습 모형
    competencies: string; // 교과 역량
    domain: string; // 영역
    place: string;
  };
  standards: string[]; // 본시 성취기준 (Standard.id)
  keyIdea: string; // 본시 관련 핵심 아이디어(교사 재진술)
  inquiryQuestion: string;
  goal: string;
  topic: string;
  intent: string; // 수업자의 의도(수업·평가 주안점)
  activities: ActivityRow[];
  assessmentIds: string[]; // 본시 평가(project.assessment.items 중)
  // 상세 지도안 서술 항목
  text: Partial<Record<DetailedSectionKey, string>>;
}

export interface Redesign {
  keyIdeas: string; // 재구성한 핵심 아이디어
  unitQuestion: string;
  projectQuestions: string;
  learningGoals: string;
  competencies: string;
  crossLinks: string;
  realLife: string;
  prior: string;
  followUp: string;
}

export interface Project {
  id: string;
  schema: 'curriculum-link/project';
  schemaVersion: number;
  dataVersion: string; // 만들 때 사용한 교육과정 데이터 버전
  profile: ProfileId;
  name: string;
  createdAt: string;
  updatedAt: string;
  info: {
    grade: number;
    centerSubject: string;
    subjects: string[];
    periodStart: string;
    periodEnd: string;
    totalHours: number;
    topic: string;
    goals: string;
    description: string;
    essentialQuestion: string;
  };
  origin?: { type: 'forward' | 'reverse' | 'manual'; keyword?: string; comboName?: string; centerCode?: string };
  standards: ProjectStandard[];
  redesign: Redesign;
  lessons: LessonRow[];
  assessment: { items: AssessmentItem[]; feedbackPlan: string };
  grasps: Grasps;
  survey: { respondents: number; items: SurveyItem[] };
  plan: LessonPlan;
}

export const uid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function emptyProject(dataVersion: string, profile: ProfileId, name = '새 프로젝트'): Project {
  const now = new Date().toISOString();
  return {
    id: uid(),
    schema: 'curriculum-link/project',
    schemaVersion: PROJECT_SCHEMA_VERSION,
    dataVersion,
    profile,
    name,
    createdAt: now,
    updatedAt: now,
    info: { grade: 5, centerSubject: '', subjects: [], periodStart: '', periodEnd: '', totalHours: 10, topic: '', goals: '', description: '', essentialQuestion: '' },
    standards: [],
    redesign: { keyIdeas: '', unitQuestion: '', projectQuestions: '', learningGoals: '', competencies: '', crossLinks: '', realLife: '', prior: '', followUp: '' },
    lessons: [],
    assessment: { items: [], feedbackPlan: '' },
    grasps: { enabled: false, goal: '', role: '', audience: '', situation: '', product: '', standards: '' },
    survey: { respondents: 0, items: [] },
    plan: {
      mode: 'simple',
      sections: ['unitOverview', 'unitGoals', 'unitStandards', 'unitPlan', 'inquiryQuestions', 'rubric', 'learnerAnalysis', 'lesson'],
      header: { unit: '', grade: '', className: '', date: '', lessonNo: '', textbookPages: '', model: '', competencies: '', domain: '', place: '' },
      standards: [],
      keyIdea: '',
      inquiryQuestion: '',
      goal: '',
      topic: '',
      intent: '',
      activities: [],
      assessmentIds: [],
      text: {},
    },
  };
}

export function newLesson(subject = ''): LessonRow {
  return { id: uid(), subject, title: '', topic: '', goal: '', question: '', activities: '', standards: [], assessment: '', materials: '', note: '', hours: 1 };
}
export function newActivity(stage = ''): ActivityRow {
  return { id: uid(), stage, form: '', teacher: '', student: '', time: '', materials: '', cautions: '', assessment: '' };
}
export function newAssessment(category: AssessCategory = '지식·이해'): AssessmentItem {
  return { id: uid(), category, area: '', element: '', method: '', high: '', mid: '', low: '', feedback: '', standards: [] };
}
export function newSurveyItem(): SurveyItem {
  return { id: uid(), question: '', options: [{ id: uid(), label: '', count: 0 }, { id: uid(), label: '', count: 0 }], result: '', reflection: '' };
}

/** 이전 버전 프로젝트 파일을 현재 구조로 맞춘다(없는 필드는 기본값으로 채움). */
export function migrateProject(p: any, dataVersion: string): Project {
  if (!p || p.schema !== 'curriculum-link/project') throw new Error('교육과정 LINK 프로젝트 파일이 아닙니다.');
  if (typeof p.schemaVersion !== 'number' || p.schemaVersion > PROJECT_SCHEMA_VERSION)
    throw new Error(`지원하지 않는 프로젝트 데이터 버전입니다(파일: ${p.schemaVersion}, 앱: ${PROJECT_SCHEMA_VERSION}). 앱을 최신으로 업데이트하세요.`);
  const base = emptyProject(p.dataVersion ?? dataVersion, p.profile ?? 'current', p.name ?? '불러온 프로젝트');
  const merged: Project = {
    ...base,
    ...p,
    info: { ...base.info, ...(p.info ?? {}) },
    redesign: { ...base.redesign, ...(p.redesign ?? {}) },
    assessment: { ...base.assessment, ...(p.assessment ?? {}) },
    grasps: { ...base.grasps, ...(p.grasps ?? {}) },
    survey: { ...base.survey, ...(p.survey ?? {}) },
    plan: { ...base.plan, ...(p.plan ?? {}), header: { ...base.plan.header, ...(p.plan?.header ?? {}) }, text: { ...(p.plan?.text ?? {}) } },
    standards: Array.isArray(p.standards) ? p.standards : [],
    lessons: Array.isArray(p.lessons) ? p.lessons.map((l: any) => ({ ...newLesson(), ...l })) : [],
  };
  merged.schemaVersion = PROJECT_SCHEMA_VERSION;
  return merged;
}
