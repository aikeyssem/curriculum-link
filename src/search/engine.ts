// 교육과정 통합 검색 엔진 (브라우저 안에서만 동작, 외부 API 없음)
//
// 작동 원리
//  1) 검색어 → 토큰(공백 기준, 조사 제거) + 압축형(공백 제거) 전체 검색어
//  2) (선택) 관련어 사전으로 유사어·상위 주제어 확장 — 가중치를 낮게 준다
//  3) 각 성취기준의 필드(원문, 영역명, 해설·고려 사항, 관련 핵심 아이디어, 관련 내용 요소)를
//     압축형으로 만들어 '부분 일치' 여부를 확인한다 → 띄어쓰기 차이에 강하다
//  4) 점수 = Σ(용어 가중치 × 필드 가중치). 점수는 정렬용이며 교육적 적합성을 뜻하지 않는다
//  5) 일치 근거(어느 필드에서 어떤 단어로 일치했는지)를 함께 돌려준다
import type { Curriculum } from '../data/curriculum';
import type { Band, ContentSystem, ProfileId, Standard } from '../types/curriculum';
import { expandQuery, type ExpandedTerm, type LexGroup } from './lexicon';
import { codeMatches, compact, parseCodeQuery, tokenize } from './normalize';

export type SearchTarget = 'all' | 'standard' | 'keyIdea' | 'content' | 'explanation';

export const TARGET_LABEL: Record<SearchTarget, string> = {
  all: '전체',
  standard: '성취기준 원문',
  explanation: '성취기준 해설·적용 시 고려 사항',
  keyIdea: '핵심 아이디어',
  content: '내용 체계(내용 요소)',
};

export type FieldKey = 'code' | 'text' | 'domain' | 'explanation' | 'keyIdea' | 'content';
export const FIELD_LABEL: Record<FieldKey, string> = {
  code: '코드',
  text: '성취기준 원문',
  domain: '영역명',
  explanation: '해설·고려 사항',
  keyIdea: '관련 핵심 아이디어',
  content: '관련 내용 요소',
};
const FIELD_WEIGHT: Record<FieldKey, number> = { code: 5, text: 3, domain: 1.5, explanation: 1, keyIdea: 1, content: 1.2 };

export interface Evidence {
  field: FieldKey;
  term: string;
  display: string;
  kind: ExpandedTerm['kind'];
}

export interface StandardHit {
  kind: 'standard';
  std: Standard;
  score: number;
  evidence: Evidence[];
}
export interface KeyIdeaHit {
  kind: 'keyIdea';
  cs: ContentSystem;
  text: string;
  score: number;
  evidence: Evidence[];
}
export interface ContentHit {
  kind: 'content';
  cs: ContentSystem;
  category: string;
  subcategory: string;
  band: Band;
  items: string[];
  score: number;
  evidence: Evidence[];
}
export type Hit = StandardHit | KeyIdeaHit | ContentHit;

export interface SearchQuery {
  q: string;
  bands: Band[]; // 비어 있으면 전체
  subjects: string[]; // 비어 있으면 전체
  domains: string[]; // 영역 제목(교과 1개 선택 시)
  target: SearchTarget;
  profile: ProfileId;
  useLexicon: boolean;
}

export interface SearchResult {
  hits: Hit[];
  terms: ExpandedTerm[];
  groups: LexGroup[];
  codeQuery: boolean;
  total: { standards: number; keyIdeas: number; contents: number };
}

interface StdIndex {
  std: Standard;
  f: Record<FieldKey, string>;
}

const indexCache = new WeakMap<Curriculum, Map<ProfileId, StdIndex[]>>();

export function buildIndex(cur: Curriculum, profile: ProfileId): StdIndex[] {
  let m = indexCache.get(cur);
  if (!m) indexCache.set(cur, (m = new Map()));
  const hit = m.get(profile);
  if (hit) return hit;
  const idx = cur.standards(profile).map((std) => {
    const ki = cur.keyIdeasFor(std).map((k) => k.text).join(' ');
    const ce = cur
      .contentElementsFor(std)
      .flatMap((r) => [r.subcategory, ...r.items])
      .join(' ');
    return {
      std,
      f: {
        code: compact(std.code),
        text: compact(std.text),
        domain: compact(std.domain),
        explanation: compact([...std.explanations, ...std.considerations].join(' ')),
        keyIdea: compact(ki),
        content: compact(ce),
      },
    };
  });
  m.set(profile, idx);
  return idx;
}

function scoreFields(f: Partial<Record<FieldKey, string>>, terms: ExpandedTerm[], fields: FieldKey[]) {
  // 용어마다 '가장 잘 맞는 필드' 한 번만 점수로 친다(+다른 필드에도 나오면 조금 가산).
  // 상위 주제어(broad)의 합은 상한을 두어, 넓은 단어가 직접 일치를 앞지르지 않게 한다.
  let score = 0;
  let broad = 0;
  const ev: Evidence[] = [];
  const inputTerms = terms.filter((t) => t.kind === 'input');
  for (const t of terms) {
    if (!t.term) continue;
    let best = 0;
    let extra = 0;
    for (const k of fields) {
      const v = f[k];
      if (v && v.includes(t.term)) {
        const w = FIELD_WEIGHT[k];
        if (w > best) {
          if (best) extra += 0.3;
          best = w;
        } else extra += 0.3;
        ev.push({ field: k, term: t.term, display: t.display, kind: t.kind });
      }
    }
    if (!best) continue;
    const add = t.weight * (best + extra);
    if (t.kind === 'broad') broad += add;
    else score += add;
  }
  score += Math.min(broad, 1.5);
  if (inputTerms.length > 1) {
    const all = inputTerms.every((t) => fields.some((k) => f[k]?.includes(t.term)));
    if (all) score += 2;
  }
  ev.sort((a, b) => (a.kind === b.kind ? FIELD_WEIGHT[b.field] - FIELD_WEIGHT[a.field] : ['input', 'near', 'broad'].indexOf(a.kind) - ['input', 'near', 'broad'].indexOf(b.kind)));
  return { score, ev };
}

export function search(cur: Curriculum, query: SearchQuery): SearchResult {
  const q = query.q.trim();
  const tokens = tokenize(q);
  const codeQ = parseCodeQuery(q);
  const { terms, groups } = expandQuery(tokens, q, { useLexicon: query.useLexicon && !codeQ });
  const bandOk = (b: Band) => query.bands.length === 0 || query.bands.includes(b);
  const subjOk = (s: string) => query.subjects.length === 0 || query.subjects.includes(s);
  const hits: Hit[] = [];

  const target = query.target;
  // ----- 성취기준
  if (target === 'all' || target === 'standard' || target === 'explanation') {
    const fields: FieldKey[] =
      target === 'standard' ? ['code', 'text'] : target === 'explanation' ? ['explanation'] : ['code', 'text', 'domain', 'explanation', 'keyIdea', 'content'];
    for (const it of buildIndex(cur, query.profile)) {
      const s = it.std;
      if (!bandOk(s.band) || !subjOk(s.subject)) continue;
      if (query.domains.length && !query.domains.includes(s.domain)) continue;
      if (!q) {
        hits.push({ kind: 'standard', std: s, score: 0, evidence: [] });
        continue;
      }
      if (codeQ) {
        if (codeMatches(s.code, codeQ)) hits.push({ kind: 'standard', std: s, score: 10, evidence: [{ field: 'code', term: q, display: q, kind: 'input' }] });
        continue;
      }
      const { score, ev } = scoreFields(it.f, terms, fields);
      if (score > 0) hits.push({ kind: 'standard', std: s, score, evidence: ev });
    }
  }
  // ----- 핵심 아이디어 / 내용 요소 (내용 체계표)
  if (!codeQ && q && (target === 'all' || target === 'keyIdea' || target === 'content')) {
    const p = cur.profile(query.profile);
    const css = cur.raw.contentSystems.filter((c) => p.subjectGosi[c.subject] === c.gosi && subjOk(c.subject));
    for (const cs of css) {
      if (query.domains.length && !query.domains.some((d) => compact(d) === compact(cs.domain))) {
        // 영역 필터가 성취기준 영역명 기준이므로, 내용 체계 영역명과 다르면 건너뜀
        continue;
      }
      if (target !== 'content') {
        for (const k of cs.keyIdeas) {
          if (query.bands.length && !cs.bands.some((b) => query.bands.includes(b))) continue;
          const { score, ev } = scoreFields({ keyIdea: compact(k.text) }, terms, ['keyIdea']);
          if (score > 0) hits.push({ kind: 'keyIdea', cs, text: k.text, score, evidence: ev });
        }
      }
      if (target !== 'keyIdea') {
        for (const r of cs.rows) {
          for (const [band, items] of Object.entries(r.elements) as [Band, { text: string }[]][]) {
            if (!bandOk(band) || !items?.length) continue;
            const matchedItems: string[] = [];
            let sc = 0;
            const evs: Evidence[] = [];
            for (const it of items) {
              const { score, ev } = scoreFields({ content: compact(it.text) }, terms, ['content']);
              if (score > 0) {
                matchedItems.push(it.text);
                sc += score;
                evs.push(...ev);
              }
            }
            if (matchedItems.length)
              hits.push({ kind: 'content', cs, category: r.category, subcategory: r.subcategory, band, items: matchedItems, score: sc * 0.8, evidence: evs });
          }
        }
      }
    }
  }

  const subjOrder = new Map(cur.subjects.map((s, i) => [s.id, i]));
  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.kind === 'standard' && b.kind === 'standard') {
      return (subjOrder.get(a.std.subject)! - subjOrder.get(b.std.subject)!) || a.std.code.localeCompare(b.std.code, 'ko');
    }
    return 0;
  });
  return {
    hits,
    terms,
    groups,
    codeQuery: !!codeQ,
    total: {
      standards: hits.filter((h) => h.kind === 'standard').length,
      keyIdeas: hits.filter((h) => h.kind === 'keyIdea').length,
      contents: hits.filter((h) => h.kind === 'content').length,
    },
  };
}

/** 근거를 사람이 읽을 문장으로 */
export function describeEvidence(ev: Evidence[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of ev) {
    const k = `${e.field}|${e.display}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const how = e.kind === 'input' ? `검색어 '${e.display}'` : e.kind === 'near' ? `관련어 '${e.display}'(유사어)` : `관련어 '${e.display}'(상위 주제)`;
    out.push(`${FIELD_LABEL[e.field]}에서 ${how} 일치`);
  }
  return out;
}
