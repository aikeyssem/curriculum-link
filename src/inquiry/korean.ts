// 한국어 문장 도우미: 받침에 따른 조사 선택, 용언 연결형 만들기
const HANGUL_BASE = 0xac00;
const DIGIT_JONG: Record<string, number> = { '0': 21, '1': 8, '2': 0, '3': 16, '4': 0, '5': 0, '6': 1, '7': 8, '8': 8, '9': 0 }; // 영·일·이·삼·사·오·육·칠·팔·구

/** 마지막 글자의 받침 번호(0이면 받침 없음, 8 = ㄹ). 괄호·따옴표·마침표는 건너뜀. */
export function lastJong(word: string): number {
  const w = word.replace(/[\s.,!?'"’”)\]』」]+$/u, '');
  const ch = w[w.length - 1];
  if (!ch) return 0;
  const code = ch.charCodeAt(0);
  if (code >= HANGUL_BASE && code <= 0xd7a3) return (code - HANGUL_BASE) % 28;
  if (ch in DIGIT_JONG) return DIGIT_JONG[ch];
  return 0;
}

type Pair = '은/는' | '이/가' | '을/를' | '과/와' | '으로/로' | '이나/나' | '이란/란';
/** 낱말 + 알맞은 조사 */
export function josa(word: string, pair: Pair): string {
  const j = lastJong(word);
  const [a, b] = pair.split('/');
  if (pair === '으로/로') return word + (j === 0 || j === 8 ? '로' : '으로');
  return word + (j ? a : b);
}

/** 문장 끝 서술어(…한다/…쓴다/…있다/…읽는다)를 연결형(…하고/…쓰고/…있고/…읽고)으로 */
export function toConnective(sentence: string): string {
  const s = sentence.trim().replace(/[.。]$/, '');
  if (/는다$/.test(s)) return s.replace(/는다$/, '고');
  if (/다$/.test(s)) {
    const body = s.slice(0, -1);
    const last = body[body.length - 1];
    const code = last?.charCodeAt(0) ?? 0;
    if (code >= HANGUL_BASE && code <= 0xd7a3 && (code - HANGUL_BASE) % 28 === 4) {
      // 받침 ㄴ 제거: 한다→하고, 쓴다→쓰고, 나눈다→나누고
      const noJong = String.fromCharCode(code - 4);
      return body.slice(0, -1) + noJong + '고';
    }
    return body + '고';
  }
  return s;
}

/** 문장 앞뒤 공백·마침표 정리 */
export function sentence(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return /[.?!]$/.test(t) ? t : t + '.';
}

/** 서술어를 '…ㄹ 수 있을까요' 꼴로: 읽는다→읽을 수 있을까요, 감상한다→감상할 수 있을까요, 어울린다→어울릴 수 있을까요, 나타낼 수 있다→나타낼 수 있을까요 */
export function toCanAsk(predicate: string): string | null {
  let p = predicate.trim().replace(/[.。,]$/, '');
  if (/(고|며)$/.test(p) && p.length >= 2) p = p.slice(0, -1) + '다'; // 읽고→읽다, 점검하고→점검하다
  if (/수 있다$/.test(p)) return p.replace(/있다$/, '있을까요');
  const withJong = (stem: string) => {
    const last = stem[stem.length - 1];
    const code = last?.charCodeAt(0) ?? 0;
    if (code < HANGUL_BASE || code > 0xd7a3) return null;
    const jong = (code - HANGUL_BASE) % 28;
    return jong ? `${stem}을 수 있을까요` : `${stem.slice(0, -1)}${String.fromCharCode(code + 8)} 수 있을까요`;
  };
  if (/는다$/.test(p)) return withJong(p.slice(0, -2));
  if (/다$/.test(p)) {
    const body = p.slice(0, -1);
    const last = body[body.length - 1];
    const code = last?.charCodeAt(0) ?? 0;
    if (code >= HANGUL_BASE && code <= 0xd7a3 && (code - HANGUL_BASE) % 28 === 4) {
      return `${body.slice(0, -1)}${String.fromCharCode(code - 4 + 8)} 수 있을까요`; // 한다→할, 어울린다→어울릴
    }
    return withJong(body);
  }
  return null;
}
