// 핵심 기능 B: 성취기준 중심 역방향 교과 융합 추천
//
// 1) 중심 성취기준의 원문과 해설에서 '내용어'를 뽑는다(조사 제거, 교육과정 상투어 제외).
// 2) 내용어마다 희소성(IDF)을 계산한다. 많은 성취기준에 흔히 나오는 말(예: '다양한', '생활')은 거의 점수가 없다.
//    → 단순한 단어 중복만으로 모든 성취기준을 연결하지 않도록 한다.
// 3) 다른 교과 성취기준의 원문·해설·관련 내용 요소에 그 내용어(또는 관련어 사전의 유사어)가 나오면 점수를 준다.
// 4) 채택 조건: 원문/해설에 희소한 내용어가 1개 이상 나오거나, 서로 다른 내용어가 2개 이상 겹쳐야 한다.
//    조건을 넘는 후보가 없으면 결과를 만들지 않는다.
import type { Curriculum } from '../data/curriculum';
import type { Band, ProfileId, Standard } from '../types/curriculum';
import { compact, stripJosa } from '../search/normalize';
import { groups } from '../search/lexicon';
import { classifyFunctions, type LearningFn } from './rules';

const STOP = new Set(
  [
    '이해', '탐구', '태도', '기른다', '할수', '있다', '다양한', '방법', '활동', '생활', '자신', '우리', '여러', '가지', '대한', '통해', '위해', '바탕',
    '관련', '중심', '의미', '중요성', '필요성', '살펴', '알고', '이를', '이러한', '경우', '대해', '사례', '내용', '과정', '결과', '특징', '종류', '모습',
    '관계', '변화', '성취기준', '학생', '학습', '지도', '수업', '설명', '적용', '활용', '표현', '파악', '조사', '탐색', '비교', '실천', '참여',
    '가진다', '지닌다', '한다', '이다', '수있다', '하며', '하고', '함께', '스스로', '서로', '알맞게', '바르게', '주변', '일상', '일상생활', '간단한',
    '대상', '상황', '문제', '해결', '방안', '노력', '자세', '마음', '느낌', '생각', '경험', '관심', '흥미', '이용', '정리', '구분', '분류', '측정',
    '함양', '주안점', '중점', '발전', '건설', '위협', '형성', '제시', '정도', '수준', '능력', '역량', '요소', '측면', '부분', '기본', '기초', '다른',
    '위한', '위하여', '관점', '모든', '새로운', '올바른', '바른', '적절한', '필요한', '중요한', '구체적', '실제', '자료', '작품', '사람', '세계', '사회', '자연',
  ].map(compact),
);

export function contentTerms(text: string): string[] {
  const out = new Set<string>();
  for (const raw of text.split(/[\s,.·⋅()'‘’“”"\[\]~∼/]+/)) {
    if (!/[가-힣]/.test(raw)) continue;
    let t = stripJosa(compact(raw));
    t = t.replace(/(하기|하여|하는|하고|하며|한다|된다|되는|적인|적으로|하게|에서|으로)$/, '').replace(/들$/, '');
    // 용언 활용형(…도록, …려, …야, …며 등)은 내용어가 아니므로 제외
    if (/(도록|려|야|며|고|게|지|던|된|할|함|해야|있다|없다|다)$/.test(t)) continue;
    if (t.length < 2 || STOP.has(t) || /^\d/.test(t)) continue;
    out.add(t);
  }
  return [...out];
}

interface Df {
  n: number;
  df: Map<string, number>;
}
const dfCache = new WeakMap<Curriculum, Map<ProfileId, { docs: { s: Standard; text: string; expl: string; content: string }[]; df: Df }>>();

function prepared(cur: Curriculum, profile: ProfileId) {
  let m = dfCache.get(cur);
  if (!m) dfCache.set(cur, (m = new Map()));
  const hit = m.get(profile);
  if (hit) return hit;
  const docs = cur.standards(profile).map((s) => ({
    s,
    text: compact(s.text),
    expl: compact([...s.explanations, ...s.considerations].join(' ')),
    content: compact(cur.contentElementsFor(s).flatMap((r) => r.items).join(' ')),
  }));
  const df = new Map<string, number>();
  const vocab = new Set<string>();
  docs.forEach((d) => contentTerms(d.s.text + ' ' + d.s.explanations.join(' ')).forEach((t) => vocab.add(t)));
  for (const t of vocab) {
    let c = 0;
    for (const d of docs) if (d.text.includes(t) || d.expl.includes(t)) c++;
    df.set(t, c);
  }
  const v = { docs, df: { n: docs.length, df } };
  m.set(profile, v);
  return v;
}

export interface ReverseCandidate {
  std: Standard;
  score: number;
  level: '높음' | '보통' | '참고';
  shared: { term: string; field: 'text' | 'expl' | 'content'; via?: string; idf: number }[];
  reasons: string[];
  fns: LearningFn[];
  activityHint: string; // 시스템 생성
}

export interface ReverseResult {
  center: Standard;
  terms: { term: string; idf: number; w: number }[];
  bySubject: Record<string, ReverseCandidate[]>;
  total: number;
  message?: string;
  direction: string; // 시스템 생성 융합 방향
}

export function recommendReverse(cur: Curriculum, centerId: string, profile: ProfileId, opts: { includeAdjacentBands?: boolean; perSubject?: number } = {}): ReverseResult | null {
  const center = cur.byId(centerId);
  if (!center) return null;
  const { docs, df } = prepared(cur, profile);
  const idf = (t: string) => Math.log((df.n + 1) / ((df.df.get(t) ?? 0) + 1));
  const rareCut = Math.log((df.n + 1) / (Math.max(3, df.n * 0.03) + 1)); // 전체의 3% 이하에 나오는 말
  // 원문의 내용어를 우선하고, 해설의 내용어는 희소한 것만 보탠다
  const fromText = contentTerms(center.text);
  const fromExpl = contentTerms(center.explanations.join(' ')).filter((t) => !fromText.includes(t));
  const baseTerms = [
    ...fromText.map((t) => ({ term: t, idf: idf(t), w: 1 })),
    ...fromExpl.map((t) => ({ term: t, idf: idf(t), w: 0.5 })).filter((x) => x.idf >= rareCut),
  ]
    .filter((x) => x.idf > 1.2)
    .sort((a, b) => b.idf * b.w - a.idf * a.w)
    .slice(0, 12);
  // 관련어 사전 확장(유사어만)
  const via = new Map<string, string>();
  for (const bt of baseTerms) {
    for (const g of groups) {
      const keys = [g.head, ...g.near].map(compact);
      if (keys.includes(bt.term)) keys.filter((k) => k !== bt.term && k.length >= 2).forEach((k) => via.set(k, bt.term));
    }
  }
  const bands: Band[] = [center.band];
  if (opts.includeAdjacentBands) {
    if (center.band === '3-4') bands.push('1-2', '5-6');
    if (center.band === '5-6') bands.push('3-4');
    if (center.band === '1-2') bands.push('3-4');
  }
  const out: ReverseCandidate[] = [];
  for (const d of docs) {
    const s = d.s;
    if (s.subject === center.subject || !bands.includes(s.band)) continue;
    const shared: ReverseCandidate['shared'] = [];
    let score = 0;
    const check = (term: string, w: number, viaTerm?: string) => {
      const ti = idf(viaTerm ?? term);
      if (d.text.includes(term)) {
        shared.push({ term, field: 'text', via: viaTerm, idf: ti });
        score += ti * 1.5 * w;
      } else if (d.expl.includes(term)) {
        shared.push({ term, field: 'expl', via: viaTerm, idf: ti });
        score += ti * 0.8 * w;
      } else if (d.content.includes(term)) {
        shared.push({ term, field: 'content', via: viaTerm, idf: ti });
        score += ti * 0.4 * w;
      }
    };
    baseTerms.forEach((bt) => check(bt.term, bt.w));
    via.forEach((orig, t) => {
      if (!shared.some((x) => x.term === t || x.term === orig)) check(t, 0.6, orig);
    });
    if (!shared.length) continue;
    const distinct = new Set(shared.filter((x) => x.field !== 'content').map((x) => x.via ?? x.term)).size;
    const strong = shared.some((x) => x.field !== 'content' && x.idf >= rareCut);
    if (!(strong || distinct >= 2)) continue; // 흔한 단어 하나만 겹치면 제외
    if (s.band !== center.band) score *= 0.7;
    score = Math.round(score * 10) / 10;
    const fns = classifyFunctions(s.text);
    const fieldName = { text: '성취기준 원문', expl: '해설·고려 사항', content: '관련 내용 요소' } as const;
    out.push({
      std: s,
      score,
      level: score >= 6 ? '높음' : score >= 3.5 ? '보통' : '참고',
      shared,
      reasons: shared.map((x) => `${fieldName[x.field]}에 '${x.term}'${x.via ? `(중심 성취기준의 '${x.via}'의 관련어)` : ''}`),
      fns,
      activityHint: hint(cur, center, s, fns),
    });
  }
  out.sort((a, b) => b.score - a.score);
  const per = opts.perSubject ?? 3;
  const bySubject: Record<string, ReverseCandidate[]> = {};
  for (const c of out) {
    const arr = (bySubject[c.std.subject] ??= []);
    if (arr.length < per) arr.push(c);
  }
  const total = Object.values(bySubject).reduce((a, b) => a + b.length, 0);
  const subjNames = Object.keys(bySubject).map((s) => cur.subjectName(s));
  return {
    center,
    terms: baseTerms,
    bySubject,
    total,
    message: total === 0 ? '공식 원문에서 충분한 연결 근거(희소한 내용어 1개 이상 또는 서로 다른 내용어 2개 이상)를 가진 다른 교과 성취기준을 찾지 못했습니다. 무리하게 추천하지 않습니다.' : undefined,
    direction: total
      ? `${cur.subjectName(center.subject)} ${center.code}를 중심으로 ${subjNames.slice(0, 4).join('·')} 교과의 관련 내용을 연결해 볼 수 있습니다. (시스템이 만든 방향 예시 — 교사가 판단)`
      : '',
  };
}

function hint(cur: Curriculum, center: Standard, s: Standard, fns: LearningFn[]): string {
  const sn = cur.subjectName(s.subject);
  if (fns.includes('분석')) return `${sn}에서 관련 자료를 수집·분석하여 ${cur.subjectName(center.subject)} 학습의 근거로 활용`;
  if (fns.includes('표현')) return `${cur.subjectName(center.subject)}에서 배운 내용을 ${sn} 방식으로 표현·공유`;
  if (fns.includes('실천')) return `${sn}와(과) 연계하여 생활 속 실천 활동으로 확장`;
  if (fns.includes('탐구')) return `${sn}의 탐구 활동으로 주제를 다른 관점에서 조사`;
  return `${sn}와(과) 공통 주제로 연결`;
}
