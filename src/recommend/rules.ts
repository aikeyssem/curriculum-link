// B. 추천 규칙 데이터 (자체 작성 — 공식 교육과정이 아님)
// 성취기준 원문의 서술어·핵심어를 보고 '학습 기능'을 자동 분류한다.
// 분류는 조합의 상호 보완성(탐구→분석→표현→실천)을 따지는 참고 정보일 뿐이며,
// 화면에는 "자동 분류(서술어 기준)"라고 표시한다.
import { compact } from '../search/normalize';

export type LearningFn = '탐구' | '분석' | '표현' | '실천';
export const FN_ORDER: LearningFn[] = ['탐구', '분석', '표현', '실천'];

const FN_PATTERNS: Record<LearningFn, string[]> = {
  탐구: ['탐구', '조사', '관찰', '탐색', '실험', '알아보', '살펴보', '찾아보', '파악', '이해한다', '이해할', '알고', '안다'],
  분석: ['분석', '비교', '해석', '그래프', '자료', '측정', '분류', '추론', '예상', '어림', '계산', '통계', '평가', '판단', '구분'],
  표현: ['표현', '발표', '쓴다', '쓰기', '글을', '말한다', '말하', '만든다', '만들', '제작', '설계', '그리', '연주', '노래', '소개', '공유', '전달', '구성', '창작', '꾸미', '나타내', '이야기'],
  실천: ['실천', '참여', '태도', '노력', '기른다', '존중', '협력', '지닌다', '가진다', '갖는다', '생활한다', '습관', '해결', '방안', '책임', '배려', '보호'],
};

export function classifyFunctions(text: string): LearningFn[] {
  const c = compact(text);
  return FN_ORDER.filter((fn) => FN_PATTERNS[fn].some((p) => c.includes(compact(p))));
}

// 수업 유형 → 선호 학습 기능 (가중치)
export type LessonType = '전체' | '탐구형' | '문제 해결형' | '제작형' | '실천형';
export const LESSON_TYPES: LessonType[] = ['전체', '탐구형', '문제 해결형', '제작형', '실천형'];
export const LESSON_TYPE_FN: Record<LessonType, Partial<Record<LearningFn, number>>> = {
  전체: {},
  탐구형: { 탐구: 1, 분석: 0.8 },
  '문제 해결형': { 분석: 0.6, 실천: 1, 탐구: 0.4 },
  제작형: { 표현: 1, 탐구: 0.3 },
  실천형: { 실천: 1, 표현: 0.4 },
};
const LESSON_TYPE_WORDS: Record<LessonType, string[]> = {
  전체: [],
  탐구형: ['탐구', '조사', '관찰', '실험'],
  '문제 해결형': ['문제', '해결', '방안'],
  제작형: ['만들', '제작', '설계', '표현', '창작'],
  실천형: ['실천', '참여', '캠페인', '생활'],
};
export function lessonTypeFit(text: string, type: LessonType): number {
  if (type === '전체') return 0;
  const c = compact(text);
  const fns = classifyFunctions(text);
  let s = 0;
  for (const fn of fns) s += LESSON_TYPE_FN[type][fn] ?? 0;
  if (LESSON_TYPE_WORDS[type].some((w) => c.includes(compact(w)))) s += 0.5;
  return s;
}

// 조합 이름(시스템 생성) 템플릿: 학습 기능 흐름에 따라
export function comboName(fns: LearningFn[], type: LessonType): string {
  const set = new Set(fns);
  if (type !== '전체') {
    const map: Record<string, string> = { 탐구형: '탐구 중심', '문제 해결형': '문제 해결 중심', 제작형: '제작·표현 중심', 실천형: '실천 중심' };
    return `${map[type]} 조합`;
  }
  if (set.has('분석') && set.has('탐구') && !set.has('표현')) return '자료 탐구·분석형';
  if (set.has('표현') && set.has('실천')) return '표현·실천형';
  if (set.has('탐구') && set.has('표현')) return '탐구·표현형';
  if (set.has('분석') && set.has('표현')) return '분석·표현형';
  if (set.has('실천')) return '실천 중심형';
  return '주제 연계형';
}

// 탐구 질문·활동 방향 예시(시스템 생성 템플릿) — 교사가 고쳐 쓰도록 '예시'로만 제공
export function questionExamples(topic: string, fns: LearningFn[]): string[] {
  const t = topic.trim() || '이 주제';
  const out: string[] = [];
  if (fns.includes('탐구')) out.push(`${t}은(는) 우리 생활과 어떤 관계가 있을까?`);
  if (fns.includes('분석')) out.push(`${t}에 관한 자료를 모으고 정리하면 무엇을 알 수 있을까?`);
  if (fns.includes('표현')) out.push(`${t}에 대해 알게 된 것을 다른 사람에게 어떻게 효과적으로 전할 수 있을까?`);
  if (fns.includes('실천')) out.push(`${t}와(과) 관련하여 우리가 실천할 수 있는 일은 무엇일까?`);
  if (!out.length) out.push(`${t}을(를) 여러 교과의 관점으로 살펴보면 무엇을 새롭게 알 수 있을까?`);
  return out;
}

export function activityFlow(parts: { subject: string; fns: LearningFn[] }[]): string {
  // 학습 기능 순서(탐구→분석→표현→실천)에 따라 교과를 배열한 흐름
  const steps: string[] = [];
  for (const fn of FN_ORDER) {
    const subs = parts.filter((p) => p.fns.includes(fn)).map((p) => p.subject);
    if (subs.length) steps.push(`${fn}(${[...new Set(subs)].join('·')})`);
  }
  return steps.join(' → ');
}
