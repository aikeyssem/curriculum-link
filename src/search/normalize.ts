// 한국어 검색 정규화 도우미
// - 띄어쓰기 차이: 공백을 모두 지운 '압축 문자열'끼리 부분 일치로 비교한다. ("기후위기" ↔ "기후 위기")
// - 조사·어미: 검색어 끝의 흔한 조사를 떼어 낸 형태도 함께 찾는다. ("환경을" → "환경")

const PUNCT = /[\s.,·⋅ㆍ∙'"‘’“”()\[\]{}<>「」『』!?~∼\-–—/:;]+/g;

export function compact(s: string): string {
  return s.toLowerCase().replace(PUNCT, '');
}

const JOSA = [
  '에서는', '으로써', '으로서', '에게서', '이라는', '이라고', '에서', '에게', '으로', '라는', '하기', '하는', '하고', '하며', '했다', '한다',
  '이다', '은', '는', '이', '가', '을', '를', '의', '에', '로', '와', '과', '도', '만', '랑',
];

/** 검색어 토큰의 조사 제거 형태(2글자 이상일 때만) */
export function stripJosa(token: string): string {
  for (const j of JOSA) {
    if (token.length - j.length >= 2 && token.endsWith(j)) return token.slice(0, -j.length);
  }
  return token;
}

/** 검색어를 토큰으로 나눈다. 공백 기준 + 조사 제거. */
export function tokenize(q: string): string[] {
  return q
    .split(/[\s,·⋅]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => stripJosa(compact(t)))
    .filter((t) => t.length >= 1);
}

/** 성취기준 코드 패턴: [6사08-01], 6사08-01, 6사08, 4과 등 */
const CODE_Q = /^\[?\s*(\d)\s*([가-힣]{1,3})\s*(\d{2})?\s*(?:[-–]\s*(\d{1,2}))?\s*\]?$/;
export function parseCodeQuery(q: string): { band: string; abbr: string; dom?: string; num?: string } | null {
  const m = q.trim().match(CODE_Q);
  if (!m) return null;
  return { band: m[1], abbr: m[2], dom: m[3], num: m[4] ? m[4].padStart(2, '0') : undefined };
}

export function codeMatches(code: string, p: { band: string; abbr: string; dom?: string; num?: string }): boolean {
  const m = code.match(/^\[(\d)([가-힣]+)(\d{2})-(\d{2})\]$/);
  if (!m) return false;
  if (m[1] !== p.band || m[2] !== p.abbr) return false;
  if (p.dom && m[3] !== p.dom) return false;
  if (p.num && m[4] !== p.num) return false;
  return true;
}

/** 원문에서 압축 위치를 원래 위치로 되돌려 강조 구간을 찾는다. */
export function findSpans(text: string, terms: string[]): [number, number][] {
  const map: number[] = [];
  let c = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i].toLowerCase();
    if (ch.replace(PUNCT, '') === '') continue;
    c += ch;
    map.push(i);
  }
  const spans: [number, number][] = [];
  for (const t of terms) {
    if (!t) continue;
    let from = 0;
    for (;;) {
      const i = c.indexOf(t, from);
      if (i < 0) break;
      spans.push([map[i], map[i + t.length - 1] + 1]);
      from = i + t.length;
    }
  }
  spans.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else merged.push([s[0], s[1]]);
  }
  return merged;
}
