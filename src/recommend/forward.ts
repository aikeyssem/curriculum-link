// 핵심 기능 A: 학년·키워드 기반 성취기준 조합 추천 (외부 AI 없이 규칙 기반)
//
// 1단계 주제 및 관련어 탐색: 검색 엔진(search/engine.ts)으로 학년군 안의 성취기준을 찾는다.
//         (원문·해설·핵심 아이디어·내용 요소에서 입력어/관련어 일치)
// 2단계 관련성 분석: 필드별 가중 점수 + 수업 유형 적합도. 근거를 함께 기록한다.
// 3단계 교과 조합: 교과마다 상위 후보를 골라 2~4개 교과 조합을 모두 만들어 보고,
//         관련성 합 + 학습 기능 상호 보완성(탐구·분석·표현·실천) 보너스로 순위를 정한다.
//         서로 겹치지 않는 조합을 최대 5개 제시한다.
// 점수는 정렬용 참고값이며 교육적 적합성 확률이 아니다. 최종 판단은 교사가 한다.
import type { Curriculum } from '../data/curriculum';
import type { Band, ProfileId, Standard } from '../types/curriculum';
import { gradeToBand } from '../types/curriculum';
import { describeEvidence, search, type Evidence } from '../search/engine';
import type { ExpandedTerm } from '../search/lexicon';
import { activityFlow, classifyFunctions, comboName, FN_ORDER, lessonTypeFit, questionExamples, type LearningFn, type LessonType } from './rules';

export interface Candidate {
  std: Standard;
  score: number;
  level: '높음' | '보통' | '참고';
  reasons: string[];
  evidence: Evidence[];
  fns: LearningFn[];
  strongMatch: boolean; // 입력어·유사어가 원문/해설/내용 요소에 직접 나타남
}

export interface Combo {
  id: string;
  name: string; // 시스템 생성
  subjects: string[];
  picks: Candidate[]; // 교과별 대표 성취기준
  alternatives: Record<string, Candidate[]>; // 교과별 교체 후보
  score: number;
  fnCoverage: LearningFn[];
  flow: string; // 시스템 생성
  links: string[]; // 연결 근거(원문 일치 근거로만 구성)
  questions: string[]; // 시스템 생성 예시
}

export interface ForwardInput {
  grade: number;
  keyword: string;
  centerSubject?: string;
  subjectCount: number; // 2~4
  lessonType: LessonType;
  profile: ProfileId;
}

export interface ForwardResult {
  band: Band;
  terms: ExpandedTerm[];
  candidates: Candidate[];
  bySubject: Record<string, Candidate[]>;
  combos: Combo[];
  message?: string;
  gradeNote: string;
}

const MAX_PER_SUBJECT = 4;

export function levelOf(score: number): Candidate['level'] {
  if (score >= 4) return '높음';
  if (score >= 2) return '보통';
  return '참고';
}

export function recommendForward(cur: Curriculum, input: ForwardInput): ForwardResult {
  const band = gradeToBand(input.grade);
  const gradeNote = `${input.grade}학년 → ${band.replace('-', '~')}학년군 성취기준을 찾았습니다. 국가 교육과정은 학년군 단위로 제시되므로, 실제 ${input.grade}학년 몇 학기에 편성되는지는 학교 교육과정·교과서에서 확인이 필요합니다.`;
  const res = search(cur, { q: input.keyword, bands: [band], subjects: [], domains: [], target: 'all', profile: input.profile, useLexicon: true });
  const stdHits = res.hits.filter((h) => h.kind === 'standard') as Extract<(typeof res.hits)[number], { kind: 'standard' }>[];

  const candidates: Candidate[] = [];
  for (const h of stdHits) {
    const strong = h.evidence.some((e) => (e.kind === 'input' || e.kind === 'near') && ['text', 'explanation', 'content', 'keyIdea'].includes(e.field));
    const inText = h.evidence.some((e) => e.field === 'text');
    // 상위 주제어로만, 그것도 원문이 아닌 곳에서만 일치하면 제외(무리한 연결 방지)
    if (!strong && !inText) continue;
    const fit = lessonTypeFit(h.std.text, input.lessonType);
    const score = Math.round((h.score + fit) * 10) / 10;
    candidates.push({
      std: h.std,
      score,
      level: levelOf(score),
      reasons: describeEvidence(h.evidence),
      evidence: h.evidence,
      fns: classifyFunctions(h.std.text),
      strongMatch: strong,
    });
  }
  candidates.sort((a, b) => b.score - a.score);

  const bySubject: Record<string, Candidate[]> = {};
  for (const c of candidates) {
    (bySubject[c.std.subject] ??= []).push(c);
  }
  Object.keys(bySubject).forEach((k) => (bySubject[k] = bySubject[k].slice(0, 8)));

  const subjects = Object.keys(bySubject).filter((s) => bySubject[s][0].score >= 1.2);
  const k = Math.min(Math.max(input.subjectCount, 2), 4);
  let message: string | undefined;
  if (subjects.length < 2) {
    message =
      subjects.length === 0
        ? `'${input.keyword}'와(과) 관련된 ${band.replace('-', '~')}학년군 성취기준을 공식 원문에서 찾지 못했습니다. 다른 표현(예: 상위 주제어)으로 검색해 보세요.`
        : `'${input.keyword}'와(과) 관련된 성취기준이 ${cur.subjectName(subjects[0])} 한 교과에서만 확인되어 교과 융합 조합을 만들지 않았습니다. 무리하게 조합을 만들지 않습니다.`;
    return { band, terms: res.terms, candidates, bySubject, combos: [], message, gradeNote };
  }
  if (input.centerSubject && !subjects.includes(input.centerSubject)) {
    message = `중심 교과(${cur.subjectName(input.centerSubject)})에서 관련 성취기준을 찾지 못해, 중심 교과 없이 조합을 만들었습니다.`;
  }
  const useK = Math.min(k, subjects.length);
  if (useK < k) message = (message ? message + ' ' : '') + `관련 교과가 ${subjects.length}개뿐이라 ${useK}개 교과 조합으로 제시합니다.`;

  // 조합 열거
  const pool = subjects.sort((a, b) => bySubject[b][0].score - bySubject[a][0].score).slice(0, 9);
  const combos: Combo[] = [];
  const chooseK = (arr: string[], n: number, start = 0, acc: string[] = []): string[][] => {
    if (acc.length === n) return [acc];
    const out: string[][] = [];
    for (let i = start; i < arr.length; i++) out.push(...chooseK(arr, n, i + 1, [...acc, arr[i]]));
    return out;
  };
  const center = input.centerSubject && subjects.includes(input.centerSubject) ? input.centerSubject : undefined;
  for (const set of chooseK(pool, useK)) {
    if (center && !set.includes(center)) continue;
    // 교과별 대표 = 수업 유형·기능 보완을 고려해 선택 (먼저 최고 점수)
    const picks = set.map((s) => bySubject[s][0]);
    const fnCov = new Set<LearningFn>();
    picks.forEach((p) => p.fns.forEach((f) => fnCov.add(f)));
    // 같은 기능만 반복되면, 대체 후보 중 빠진 기능을 채우는 것으로 교체 시도
    for (let i = 0; i < picks.length; i++) {
      const missing = FN_ORDER.filter((f) => !fnCov.has(f));
      if (!missing.length) break;
      const alt = bySubject[set[i]].slice(1, MAX_PER_SUBJECT).find((c) => c.fns.some((f) => missing.includes(f)) && c.score >= picks[i].score * 0.7);
      if (alt) {
        picks[i] = alt;
        fnCov.clear();
        picks.forEach((p) => p.fns.forEach((f) => fnCov.add(f)));
      }
    }
    const rel = picks.reduce((a, p) => a + p.score, 0) / picks.length;
    const comp = fnCov.size * 0.6;
    const score = Math.round((rel + comp) * 10) / 10;
    combos.push({
      id: set.join('+'),
      name: '',
      subjects: set,
      picks,
      alternatives: Object.fromEntries(set.map((s) => [s, bySubject[s].slice(0, MAX_PER_SUBJECT)])),
      score,
      fnCoverage: FN_ORDER.filter((f) => fnCov.has(f)),
      flow: '',
      links: [],
      questions: [],
    });
  }
  combos.sort((a, b) => b.score - a.score);
  // 다양성: 앞서 고른 조합과 교과 구성이 같은 비율이 높으면 건너뜀
  const chosen: Combo[] = [];
  for (const c of combos) {
    if (chosen.length >= 5) break;
    const tooSimilar = chosen.some((x) => x.subjects.filter((s) => c.subjects.includes(s)).length >= Math.max(useK - 1, 2) && x.subjects.length === c.subjects.length && useK > 2);
    if (tooSimilar && combos.length > 5) continue;
    chosen.push(c);
  }
  if (chosen.length < Math.min(5, combos.length)) {
    for (const c of combos) {
      if (chosen.length >= 5) break;
      if (!chosen.includes(c)) chosen.push(c);
    }
  }
  chosen.sort((a, b) => b.score - a.score);
  const names = new Map<string, number>();
  chosen.forEach((c, i) => {
    const base = comboName(c.fnCoverage, input.lessonType);
    const n = (names.get(base) ?? 0) + 1;
    names.set(base, n);
    c.name = `조합 ${String.fromCharCode(65 + i)}: ${base}${n > 1 ? ` ${n}` : ''}`;
    c.flow = activityFlow(c.picks.map((p) => ({ subject: cur.subjectName(p.std.subject), fns: p.fns })));
    c.links = linkReasons(cur, c.picks);
    c.questions = questionExamples(input.keyword, c.fnCoverage);
  });
  return { band, terms: res.terms, candidates, bySubject, combos: chosen, message, gradeNote };
}

/** 연결 근거: 조합의 성취기준들이 공통으로 일치한 검색어/관련어 + 기능 보완 관계 (원문 일치 사실만 서술) */
export function linkReasons(cur: Curriculum, picks: Candidate[]): string[] {
  const out: string[] = [];
  const termSets = picks.map((p) => new Map(p.evidence.map((e) => [e.term, e.display])));
  const common = [...termSets[0].keys()].filter((t) => termSets.every((m) => m.has(t)));
  if (common.length) {
    out.push(`모든 성취기준의 공식 원문(원문·해설·관련 내용 요소 중)에 '${common.map((t) => termSets[0].get(t)).slice(0, 4).join("', '")}'이(가) 나타납니다.`);
  } else {
    for (const p of picks) {
      const ds = [...new Set(p.evidence.filter((e) => e.kind !== 'broad').map((e) => e.display))].slice(0, 3);
      if (ds.length) out.push(`${p.std.code}(${cur.subjectName(p.std.subject)}): '${ds.join("', '")}' 관련 내용`);
    }
  }
  const fnText = picks.map((p) => `${cur.subjectName(p.std.subject)}=${p.fns.length ? p.fns.join('·') : '분류 없음'}`).join(', ');
  out.push(`학습 기능(서술어 기준 자동 분류): ${fnText}`);
  return out;
}
