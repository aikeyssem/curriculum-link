// 탐구 질문 추천기 (규칙 기반 · 외부 AI 없음)
//
// 근거: 서울특별시교육청(2025) 「탐구 질문으로 설계하는 교과별 수업·평가 도움자료」의
//   ① 탐구 질문 개발 절차(핵심 아이디어 선정 → 중요 개념 추출 → 학생 수준으로 바꾸기 → 단원 핵심 아이디어 → 단원 탐구 질문 → 소단원 탐구 질문)
//   ② 차시 탐구 질문 설계 절차(개방형 의문사 '어떤·어떻게', 간단·명료한 문장)
//   ③ 사례에 실린 질문 형식(관계형·변화와 영향형·방법형·까닭형·비교형·활용형·과정형 등)
// 생성 문장은 '초안'이며 공식 교육과정 원문이 아니다. 교사가 고쳐 쓰도록 화면에 그렇게 표시한다.
import type { Curriculum } from '../data/curriculum';
import type { Standard } from '../types/curriculum';
import { josa, toCanAsk, toConnective } from './korean';
import { SEOUL_EXAMPLES, type InquiryExample } from './seoulExamples';

export type VerbType = 'understand' | 'explore' | 'compare' | 'relate' | 'procedure' | 'model' | 'express' | 'explain' | 'solve' | 'attitude' | 'other';

export interface Clause {
  object: string; // 대상(목적어 구) 원문
  focus: string; // 질문에 쓸 대상(…을 통해 등 앞부분 제거)
  verb: string; // 서술어
  type: VerbType;
  pair?: [string, string]; // 'A과 B' 구조(비교·관계일 때만)
}

export interface Concept {
  text: string;
  from: string; // 근거
  verb?: string; // 이 개념과 함께 나온 서술어
}

export interface Suggestion {
  text: string;
  kind: 'unitKeyIdea' | 'unitQuestion' | 'lessonQuestion' | 'guideQuestion' | 'essentialQuestion';
  pattern: string; // 질문 형식 이름
  basis: string; // 어디서 나왔는지
  code?: string; // 관련 성취기준
}

// ---------------------------------------------------------------- 문장 분석
const NOT_GWA = new Set(['결과', '효과', '교과', '성과', '통과', '초과', '사과', '학과', '부과', '과정']);

export function classifyVerb(verb: string, object = ''): VerbType {
  const v = verb.replace(/\s/g, '');
  const o = object.replace(/\s/g, '');
  if (/(태도|기른|기르|지닌|지니|가진|갖는|갖고|노력|실천|참여|존중|소중히|즐기|즐긴)/.test(v) || /(태도|관심|흥미|자세)$/.test(o)) return 'attitude';
  if (/방안|대처/.test(o) || /해결|대처|제안/.test(v)) return 'solve';
  if (/관련지|관련짓|연결/.test(v) || /관계$/.test(o)) return 'relate';
  if (/비교|구분|구별|분류/.test(v)) return 'compare';
  if (/모형/.test(v)) return 'model';
  if (/계산|(?<!탐)구하|(?<!탐)구한|측정|어림|그린|그리|만든|만들|설계|제작|연주|노래/.test(v)) return 'procedure';
  if (/설명|추리|추론|예상|해석/.test(v)) return 'explain';
  if (/표현|발표|쓴다|쓰고|쓰며|말한|말하|소개|공유|전달|나타내|나타낸|토론|토의|나눈|나누/.test(v)) return 'express';
  if (/탐구|조사|탐색|관찰|알아보|살펴보|찾/.test(v)) return 'explore';
  if (/이해|알고|안다|알아|파악|인식|인지/.test(v)) return 'understand';
  return 'other';
}

/** 'A과 B (간)의 관계', 'A와 B' 구조 찾기 */
export function splitPair(object: string): [string, string] | undefined {
  const toks = object.split(' ');
  for (let i = 0; i < toks.length - 1; i++) {
    const t = toks[i];
    if (/(과|와)$/.test(t) && !NOT_GWA.has(t) && t.length >= 2) {
      const a = [...toks.slice(0, i), t.slice(0, -1)].join(' ');
      const b = toks.slice(i + 1).join(' ').replace(/\s*(간의|사이의|의)\s*관계$/, '').trim();
      // 'A과 B의 C'(공통 중심어)는 나누지 않는다: 덧셈과 뺄셈의 의미
      if (/의\s/.test(b) && !/의\s/.test(a)) return undefined;
      if (a && b && !/(과|와)$/.test(b)) return [a, b];
    }
  }
  return undefined;
}

/** 목적격 조사로 끝나는 낱말인지(… 관련지을 수, 읽을 수 같은 용언 '-을'은 제외) */
function isObjectTok(tok: string, next?: string) {
  const t = tok.replace(/,$/, '');
  return /(을|를)$/.test(t) && t.length > 1 && next !== '수';
}

/** 성취기준 문장을 절로 나눈다 */
export function parseStandard(text: string): Clause[] {
  const toks = text.replace(/[.]$/, '').split(/\s+/).filter(Boolean);
  const raw: string[][] = [];
  let cur: string[] = [];
  toks.forEach((t, i) => {
    cur.push(t);
    const bare = t.replace(/,$/, '');
    const hasObj = cur.some((x, k) => k < cur.length - 1 && isObjectTok(x, cur[k + 1]));
    const verbEnd = /(하고|하며|하여)$/.test(bare) || (/(고|며)$/.test(bare) && bare.length >= 2 && hasObj);
    if ((t.endsWith(',') || verbEnd) && i < toks.length - 1) {
      raw.push(cur);
      cur = [];
    }
  });
  if (cur.length) raw.push(cur);
  const out: Clause[] = [];
  let lastObject = '';
  for (const c of raw) {
    let idx = -1;
    for (let i = c.length - 1; i >= 0; i--) if (isObjectTok(c[i], c[i + 1])) { idx = i; break; }
    let object: string;
    let verb: string;
    if (idx >= 0) {
      const ot = c.slice(0, idx + 1);
      ot[ot.length - 1] = ot[ot.length - 1].replace(/,$/, '').replace(/(을|를)$/, '');
      object = ot.join(' ').trim();
      verb = c.slice(idx + 1).join(' ').replace(/,$/, '').trim();
    } else if (lastObject) {
      // '화성암을 관찰하고 분류할 수 있다'처럼 앞 절의 대상을 함께 쓰는 경우
      object = lastObject;
      verb = c.join(' ').replace(/,$/, '').trim();
    } else {
      continue;
    }
    if (/^(그|이)\s\S+$/.test(object) || /(^|\s)(이|그|이것|그것)$/.test(object)) continue; // '그 계산', '이를' 같은 대용 표현
    lastObject = object;
    const focus = object.replace(/^.*\s(통해|바탕으로)\s+/, '').replace(/^(이를|이러한)\s*/, '');
    const type = classifyVerb(verb, object);
    const pair = type === 'compare' || type === 'relate' || /관계$/.test(focus) ? splitPair(focus) : undefined;
    out.push({ object, focus, verb, type, pair });
  }
  return out;
}

/** 질문에 쓰기 좋게: 앞의 수식어 일부 제거 */
export function simplify(phrase: string): string {
  return phrase
    .replace(/^(다양한|여러 가지|여러|간단한|기본적인|일상생활의|생활 속의|주변의)\s+/, '')
    .replace(/\s+등$/, '')
    .trim();
}
/** 개념의 중심어: '…의 계산 원리/특징/형성 과정' 등을 떼어 낸다 */
export function core(phrase: string): string {
  return simplify(phrase)
    .replace(/^.{0,15}범위에서\s+/, '').replace(/의 (계산 원리|계산|특징|의미|개념|원리|형성 과정|생성 과정|변화)$/, '').replace(/에 따른 변화$/, '');
}
const isNominalized = (s: string) => /(짐|함|됨|음|있음|없음)$/.test(s);

// ---------------------------------------------------------------- 질문 틀
const ask = {
  relate: (a: string, b: string) => `${josa(a, '은/는')} ${josa(b, '과/와')} 어떤 관계가 있을까요?`,
  influence: (a: string, b: string) => `${josa(a, '은/는')} ${b}에 어떤 영향을 미칠까요?`,
  changeInfluence: (x: string) => `${josa(x, '은/는')} 어떻게 변하고, 그 변화는 우리 생활에 어떤 영향을 미칠까요?`,
  lifeRelation: (x: string) => `${josa(x, '은/는')} 우리 생활과 어떤 관계가 있을까요?`,
  how: (x: string, doing: string) => `${josa(x, '을/를')} 잘 ${doing}려면 어떻게 해야 할까요?`,
  doReason: (x: string, doing: string) => `${josa(x, '을/를')} ${doing}는 까닭은 무엇일까요?`,
  shareHow: (x: string) => `${josa(x, '을/를')} 표현하고 나누기 위해서는 어떻게 해야 할까요?`,
  why: (x: string) => `${josa(x, '이/가')} 왜 필요할까요?`,
  practice: (x: string) => `${josa(x, '을/를')} 생활에서 어떻게 실천할 수 있을까요?`,
  what: (x: string) => `${josa(x, '이란/란')} 무엇일까요?`,
  feature: (x: string) => `${josa(x, '은/는')} 어떤 특징이 있을까요?`,
  howKnow: (x: string) => `${josa(x, '을/를')} 어떻게 알 수 있을까요?`,
  diff: (a: string, b: string) => `${josa(a, '과/와')} ${josa(b, '은/는')} 어떻게 다를까요?`,
  sameDiff: (a: string, b: string) => `${josa(a, '은/는')} ${josa(b, '과/와')} 어떤 공통점과 차이점이 있을까요?`,
  criteria: (x: string) => `${josa(x, '을/를')} 어떤 기준으로 나눌 수 있을까요?`,
  compute: (x: string) => `${josa(x, '은/는')} 어떻게 계산할까요?`,
  use: (x: string) => `${josa(x, '은/는')} 우리 생활 속에서 어떻게 사용될까요?`,
  made: (x: string) => `${josa(x, '은/는')} 어떻게 만들어질까요?`,
  happen: (x: string) => `${josa(x, '은/는')} 어떻게 일어날까요?`,
  modelHow: (x: string) => `${josa(x, '을/를')} 모형으로 어떻게 나타낼 수 있을까요?`,
  explainWhy: (x: string) => `${josa(x, '은/는')} 왜 그렇게 될까요?`,
  evidence: (x: string) => `${josa(x, '을/를')} 통해 우리는 무엇을 알 수 있을까요?`,
  purpose: (p: string) => `${josa(p, '을/를')} 위해 우리는 무엇을 할 수 있을까요?`,
  solveIt: (x: string) => `${josa(x, '을/를')} 해결하기 위해 우리는 무엇을 할 수 있을까요?`,
  meaning: (x: string) => `${josa(x, '은/는')} 우리에게 어떤 의미가 있을까요?`,
  together: (x: string) => `${josa(x, '과/와')} 관련하여 우리는 무엇을 할 수 있을까요?`,
  debateHow: (x: string) => `${josa(x, '을/를')} 들어 토론하려면 어떻게 해야 할까요?`,
  debateWhy: (x: string) => `토론할 때 ${josa(x, '이/가')} 필요한 까닭은 무엇일까요?`,
  keepWhy: (x: string) => `${josa(x, '을/를')} 지켜야 하는 까닭은 무엇일까요?`,
  useHow: (x: string) => `${josa(x, '을/를')} 어떻게 활용할 수 있을까요?`,
  revealWhy: (x: string) => `${josa(x, '을/를')} 밝혀야 하는 까닭은 무엇일까요?`,
  distinguishWhy: (x: string) => `${josa(x, '을/를')} 구별해야 하는 까닭은 무엇일까요?`,
  changeBy: (x: string) => `${x}에 따라 어떤 변화가 나타날까요?`,
};

function doingFromVerb(verb: string): string {
  const v = verb.replace(/\s/g, '');
  if (/쓴|쓰/.test(v)) return '쓰';
  if (/발표/.test(v)) return '발표하';
  if (/토론/.test(v)) return '토론하';
  if (/토의/.test(v)) return '토의하';
  if (/소개/.test(v)) return '소개하';
  if (/나누|나눈/.test(v)) return '나누';
  if (/말하|말한/.test(v)) return '말하';
  if (/연주/.test(v)) return '연주하';
  if (/노래/.test(v)) return '노래하';
  return '표현하';
}

/** 성취기준 하나 → 차시(소단원) 탐구 질문 후보 */
export function lessonQuestionsFor(s: Standard): Suggestion[] {
  const out: Suggestion[] = [];
  const add = (text: string, pattern: string, basis: string) => out.push({ text, kind: 'lessonQuestion', pattern, basis, code: s.code });
  const clauses = parseStandard(s.text);
  if (!clauses.length) {
    // 목적어가 없는 문장: '어떻게 하면 …ㄹ 수 있을까요?'
    const can = toCanAsk(s.text);
    if (can) add(`어떻게 하면 ${can}?`, '실천 방법형', `성취기준 ${s.code} 문장 전체`);
    return dedupe(out);
  }
  for (const c of clauses) {
    const before = out.length;
    lessonForClause(s, c, add);
    if (out.length === before) {
      // 정해진 틀이 없는 서술어: '대상을 어떻게 …ㄹ 수 있을까요?'
      const can = toCanAsk(c.verb);
      if (can && simplify(c.focus).length <= 34) add(`${josa(simplify(c.focus), '을/를')} 어떻게 ${can}?`, '방법형', `성취기준 ${s.code}의 '${c.object} ${c.verb}'`);
    }
  }
  return dedupe(out);
}

function lessonForClause(s: Standard, c: Clause, add: (text: string, pattern: string, basis: string) => void) {
  {
    const x = simplify(c.focus);
    const k = core(c.focus);
    const basis = `성취기준 ${s.code}의 '${c.object} ${c.verb}'`;
    const inf = c.focus.match(/^(.+?)(이|가) (.+?)에 미치는 영향$/);
    if (inf) {
      add(ask.influence(inf[1], inf[3]), '영향형', basis);
      return;
    }
    const pur = c.focus.match(/^(.+?)(을|를)? 위한 (해결 )?방안$/);
    if (pur) {
      add(ask.purpose(pur[1]), '해결형', basis);
      return;
    }
    if (isNominalized(x)) {
      add(ask.howKnow(x), '탐구 방법형', basis);
      return;
    }
    const by = c.focus.match(/^(.+?)에 따른 변화$/);
    if (by) {
      add(ask.changeBy(by[1]), '변화형', basis);
      return;
    }
    if (s.subject === 'math' && /계산/.test(c.focus)) {
      add(ask.compute(k), '과정형', basis);
      add(ask.use(k), '활용형', basis);
      if (/^(분수|소수)/.test(k)) add(ask.sameDiff(k, k.replace(/^(분수|소수)/, '자연수')), '비교형', basis);
      return;
    }
    if (/지키|지켜/.test(c.verb)) {
      add(ask.keepWhy(x), '까닭형', basis);
      return;
    }
    if (/사용하|활용하|이용하/.test(c.verb) && c.type === 'other') {
      add(ask.useHow(x), '방법형', basis);
      return;
    }
    if (/밝히|밝혀/.test(c.verb) && c.type === 'other') {
      add(ask.revealWhy(x), '까닭형', basis);
      return;
    }
    switch (c.type) {
      case 'relate':
        if (c.pair) add(ask.relate(simplify(c.pair[0]), c.pair[1]), '관계형', basis);
        else add(ask.lifeRelation(k), '관계형', basis);
        break;
      case 'compare':
        if (c.pair) {
          add(ask.diff(simplify(c.pair[0]), c.pair[1]), '비교형', basis);
          if (s.subject === 'math') add(ask.sameDiff(simplify(c.pair[0]), c.pair[1]), '비교형', basis);
        } else add(ask.criteria(x), '분류 기준형', basis);
        break;
      case 'model':
        if (/과정$/.test(x)) add(ask.made(k), '과정형', basis);
        else if (/(활동|현상)$/.test(x)) add(ask.happen(x), '과정형', basis);
        else add(ask.modelHow(x), '표현형', basis);
        break;
      case 'procedure':
        if (s.subject === 'math' || /계산/.test(c.verb + c.object)) {
          add(ask.compute(k), '과정형', basis);
          add(ask.use(k), '활용형', basis);
          if (/^(분수|소수)/.test(k)) add(ask.sameDiff(k, k.replace(/^(분수|소수)/, '자연수')), '비교형', basis);
        } else add(ask.made(k), '과정형', basis);
        break;
      case 'express':
        if (/토론|토의/.test(c.verb)) {
          add(ask.debateHow(x), '방법형', basis);
          add(ask.debateWhy(x), '까닭형', basis);
        } else {
          add(ask.how(x, doingFromVerb(c.verb)), '방법형', basis);
          add(ask.doReason(x, doingFromVerb(c.verb)), '까닭형', basis);
        }
        break;
      case 'explain':
        if (/과정$/.test(x)) add(ask.made(k), '과정형', basis);
        else add(ask.explainWhy(k), '이유형', basis);
        break;
      case 'solve':
        add(ask.solveIt(x), '해결형', basis);
        break;
      case 'attitude': {
        const target = simplify(c.focus.replace(/에\s*(대한\s*)?(관심과\s*)?(흥미|관심|태도|자세).*$/, '').replace(/(하는|하려는)\s*(태도|자세)$/, ''));
        if (/가치$/.test(target)) add(ask.meaning(target), '가치형', basis);
        else {
          add(ask.why(target), '가치형', basis);
          add(ask.practice(target), '실천형', basis);
        }
        break;
      }
      case 'explore':
        if (/특징$/.test(x)) add(ask.feature(k), '특징 탐구형', basis);
        else if (/변화$/.test(x)) add(ask.changeInfluence(k), '변화·영향형', basis);
        else add(ask.feature(x), '특징 탐구형', basis);
        break;
      case 'understand': {
        const pr = splitPair(c.focus);
        if (pr && pr[0].length <= 14 && pr[1].length <= 16) {
          for (const part of pr) {
            if (/의 의미$/.test(part)) add(ask.what(core(part.replace(/의 의미$/, ''))), '개념형', basis);
            else add(ask.feature(core(part)), '특징 탐구형', basis);
          }
          break;
        }
        if (/특징$/.test(x)) add(ask.feature(k), '특징 탐구형', basis);
        else if (/(가치|중요성|필요성)$/.test(x)) add(ask.meaning(k.replace(/의 (가치|중요성|필요성)$/, '')), '가치형', basis);
        else {
          if (k.length <= 10) add(ask.what(k), '개념형', basis);
          add(ask.meaning(k), '의미형', basis);
        }
        break;
      }
      default:
        if (x.length <= 16 && /하고|하며|한다|이다/.test(c.verb) === false) add(ask.lifeRelation(k), '관계형', basis);
    }
  }
}

/** 중요 개념 후보 추출: (사회·과학) 단원형 영역명 → 성취기준의 대상 → 관련 내용 요소(성취기준과 낱말이 겹치는 것만) */
export function extractConcepts(cur: Curriculum, stds: Standard[]): Concept[] {
  const out: Concept[] = [];
  const seen = new Set<string>();
  const add = (t: string, from: string, verb?: string) => {
    const k = t.replace(/\s/g, '');
    if (!t || k.length < 2 || seen.has(k) || t.length > 20 || isNominalized(t)) return;
    seen.add(k);
    out.push({ text: t, from, verb });
  };
  for (const s of stds) if (s.keyIdeaLink === 'unit-domain') add(s.domain.replace(/\s*(탐구하기|탐구|알아보기|살펴보기)$/, ''), `${s.code}의 단원형 영역명`);
  for (const s of stds) {
    for (const c of parseStandard(s.text)) {
      add(core(c.focus), s.code, c.verb);
      if (c.pair) {
        add(core(c.pair[0]), s.code, c.verb);
        add(core(c.pair[1]), s.code, c.verb);
      }
    }
  }
  const words = new Set(stds.flatMap((s) => s.text.split(/[\s,.]+/).map((w) => w.replace(/(을|를|이|가|은|는|의|과|와|에|에서|으로|로)$/, '')).filter((w) => w.length >= 2)));
  for (const s of stds)
    for (const r of cur.contentElementsFor(s))
      if (r.category === '지식·이해')
        r.items.filter((it) => it.split(/[\s,·⋅]+/).some((w) => w.length >= 2 && [...words].some((x) => x.includes(w) || w.includes(x)))).forEach((it) => add(it, `${s.code} 관련 내용 요소(지식·이해)`));
  return out;
}

/** 단원 핵심 아이디어 초안 */
export function keyIdeaDrafts(cur: Curriculum, stds: Standard[], concepts: string[]): Suggestion[] {
  const out: Suggestion[] = [];
  // 1) 성취기준 문장을 학생의 말('우리는 …')로 이어 붙인 초안 (도움자료 국어 1~2학년군 사례 방식)
  if (stds.length) {
    const parts = stds.slice(0, 3).map((s) => s.text.replace(/\s+할 수 있다\.?$/, ' 한다.').replace(/을 할 수 있다\.?$/, '을 한다.').replace(/\.$/, ''));
    const joined = parts.map((p, i) => (i < parts.length - 1 ? toConnective(p) : p)).join(', ');
    out.push({ text: `우리는 ${joined}.`, kind: 'unitKeyIdea', pattern: '성취기준을 학생의 말로', basis: `성취기준 ${stds.slice(0, 3).map((s) => s.code).join(', ')}을(를) 이어 쓴 초안 — 핵심만 남기고 학생 눈높이 낱말로 줄이세요` });
  }
  // 2) 수학: 공식 핵심 아이디어의 주어(사칙계산 등)를 단원 개념으로 바꾼 초안 (도움자료 수학과 사례 방식)
  const c0 = concepts[0];
  if (c0 && stds.some((s) => s.subject === 'math')) {
    const kis = new Set<string>();
    stds.forEach((s) => cur.keyIdeasFor(s).forEach((k) => kis.add(k.text)));
    for (const ki of kis) {
      const m = ki.match(/^(사칙계산|수와 사칙계산|평면도형과 입체도형|도형|측정|자료)(은|는|이|가)\s(.+)$/);
      if (!m) continue;
      out.push({ text: `${josa(c0, m[2] === '은' || m[2] === '는' ? '은/는' : '이/가')} ${m[3]}`, kind: 'unitKeyIdea', pattern: '공식 핵심 아이디어 재진술', basis: `공식 핵심 아이디어 “${ki}”의 주어 '${m[1]}'을(를) 단원 개념 '${c0}'(으)로 바꾼 초안 — 뜻이 맞는지 확인하세요` });
    }
  }
  return dedupe(out);
}

/** 단원 탐구 질문 후보 */
export function unitQuestions(stds: Standard[], concepts: Concept[], subjectId?: string): Suggestion[] {
  const out: Suggestion[] = [];
  const add = (text: string, pattern: string, basis: string) => out.push({ text, kind: 'unitQuestion', pattern, basis });
  const subj = subjectId ?? stds[0]?.subject;
  const allText = stds.map((s) => s.text).join(' ');
  const hasChange = /변화|변하/.test(allText) || concepts.some((c) => /변화/.test(c.text));
  const hasEffect = /영향/.test(allText);
  const shares = /나누|나눈|공유|함께 읽/.test(allText);
  for (const s of stds)
    for (const c of parseStandard(s.text))
      if (c.pair && (c.type === 'relate' || /관계/.test(c.focus))) {
        add(ask.relate(simplify(c.pair[1]), simplify(c.pair[0])), '관계형', `성취기준 ${s.code}의 관계 구조`);
        add(ask.relate(simplify(c.pair[0]), simplify(c.pair[1])), '관계형', `성취기준 ${s.code}의 관계 구조`);
      }
  for (const cc of concepts.slice(0, 4)) {
    const x = cc.text;
    const k = core(x);
    const basis = `선택한 개념 '${x}'`;
    if (subj === 'math') {
      add(ask.compute(k), '과정형', basis);
      add(ask.use(k), '활용형', basis);
      if (/^(분수|소수)/.test(k)) add(ask.sameDiff(k, k.replace(/^(분수|소수)/, '자연수')), '비교형', basis);
    } else if (subj === 'sci') {
      if ((hasChange || hasEffect) && /변화$/.test(x)) add(ask.changeInfluence(k), '변화·영향형', basis);
      add(ask.evidence(x), '증거 탐구형', basis);
      add(ask.lifeRelation(x), '관계형', basis);
    } else if (subj === 'soc') {
      add(ask.lifeRelation(x), '관계형', basis);
      if (hasChange && /변화$/.test(x)) add(ask.changeInfluence(k), '변화·영향형', basis);
      add(ask.together(x), '실천형', basis);
    } else if (subj === 'kor' || subj === 'eng') {
      const vt = classifyVerb(cc.verb ?? '', x);
      if (vt === 'compare') {
        add(ask.distinguishWhy(x), '까닭형', basis);
      } else if (/토론|토의/.test(cc.verb ?? '')) {
        add(ask.debateHow(x), '방법형', basis);
      } else {
        if (shares) add(ask.shareHow(x), '방법형', basis);
        add(ask.how(x, doingFromVerb(cc.verb ?? allText)), '방법형', basis);
        add(ask.doReason(x, doingFromVerb(cc.verb ?? allText)), '까닭형', basis);
      }
    } else if (subj === 'mor' || subj === 'right') {
      add(ask.why(x), '가치형', basis);
      add(ask.practice(x), '실천형', basis);
    } else {
      add(ask.how(x, doingFromVerb(cc.verb ?? allText)), '방법형', basis);
      add(ask.meaning(x), '의미형', basis);
    }
  }
  return dedupe(out);
}

/** 안내 질문(사고를 촉진해 탐구 질문의 답을 찾도록 돕는 질문) */
export function guideQuestions(concepts: string[]): Suggestion[] {
  const out: Suggestion[] = [];
  for (const x of concepts.slice(0, 3)) {
    const basis = `개념 '${x}' — 도움자료 안내 질문 형식(경험·관찰·기준·가정)`;
    out.push({ text: `${josa(x, '과/와')} 관련된 경험이 있나요?`, kind: 'guideQuestion', pattern: '경험 떠올리기', basis });
    out.push({ text: `사진(자료)에서 ${josa(x, '과/와')} 관련하여 무엇이 보이나요?`, kind: 'guideQuestion', pattern: '관찰하기', basis });
    out.push({ text: `${josa(x, '을/를')} 어떤 기준으로 나눌 수 있을까요?`, kind: 'guideQuestion', pattern: '분류 기준', basis });
    out.push({ text: `만약 ${josa(x, '이/가')} 없다면 어떤 일이 벌어질까요?`, kind: 'guideQuestion', pattern: '가정하기', basis });
  }
  out.push({ text: '왜 그렇게 생각하나요? 궁금한 점은 무엇인가요?', kind: 'guideQuestion', pattern: '이유·궁금증', basis: '도움자료 안내 질문 형식' });
  return dedupe(out);
}

/** 프로젝트(융합) 핵심 질문 후보 */
export function essentialQuestions(topic: string, subjectNames: string[], hasExpress: boolean): Suggestion[] {
  const t = topic.trim();
  if (!t) return [];
  const basis = `프로젝트 주제 '${t}'${subjectNames.length ? ` · 융합 교과 ${subjectNames.join('·')}` : ''}`;
  const out: Suggestion[] = [
    { text: `${josa(t, '은/는')} 우리 생활과 어떤 관계가 있으며, 우리는 무엇을 할 수 있을까요?`, kind: 'essentialQuestion', pattern: '관계·실천형', basis },
    { text: `${t}에 대해 여러 교과로 탐구하면 무엇을 새롭게 알 수 있을까요?`, kind: 'essentialQuestion', pattern: '융합 탐구형', basis },
    /문제|위기|오염|재해|부족/.test(t)
      ? { text: `우리 반은 ${josa(t, '을/를')} 줄이기 위해 어떤 일을 할 수 있을까요?`, kind: 'essentialQuestion', pattern: '실천형', basis }
      : { text: `${josa(t, '을/를')} 위해 우리 반은 어떤 일을 할 수 있을까요?`, kind: 'essentialQuestion', pattern: '실천형', basis },
  ];
  if (hasExpress) out.push({ text: `${t}에 대해 알게 된 것을 다른 사람에게 어떻게 효과적으로 전할 수 있을까요?`, kind: 'essentialQuestion', pattern: '표현·공유형', basis });
  return dedupe(out);
}

function dedupe(a: Suggestion[]): Suggestion[] {
  const seen = new Set<string>();
  return a.filter((s) => {
    const k = s.text.replace(/\s/g, '');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** 프로젝트 성취기준과 관련된 도움자료 사례 */
export function matchExamples(stds: Standard[]): { exact: InquiryExample[]; similar: InquiryExample[] } {
  const codes = new Set(stds.map((s) => s.code));
  const exact = SEOUL_EXAMPLES.filter((e) => e.standards.some((c) => codes.has(c)));
  const keys = new Set(stds.map((s) => `${s.subject}|${s.band}`));
  const similar = SEOUL_EXAMPLES.filter((e) => !exact.includes(e) && keys.has(`${e.subject}|${e.band}`));
  return { exact, similar };
}
