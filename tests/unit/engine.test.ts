import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Curriculum } from '../../src/data/curriculum';
import { search } from '../../src/search/engine';
import { recommendForward } from '../../src/recommend/forward';
import { recommendReverse } from '../../src/recommend/reverse';

const cur = new Curriculum(JSON.parse(readFileSync('public/data/curriculum.json', 'utf8')));

describe('데이터', () => {
  it('현행 프로필 성취기준 611개, 모두 원문 대조 일치', () => {
    const s = cur.standards('current');
    expect(s.length).toBe(611);
    expect(s.every((x) => x.verification.status === 'verified')).toBe(true);
    expect(new Set(s.map((x) => x.code)).size).toBe(611);
  });
  it('2028 프로필은 건강한 생활 포함, 즐거운 생활 개편', () => {
    const s = cur.standards('future2028');
    expect(s.some((x) => x.subject === 'health')).toBe(true);
    expect(cur.standards('current').some((x) => x.subject === 'health')).toBe(false);
  });
});

describe('검색', () => {
  it('띄어쓰기 차이: "기후위기"와 "기후 위기" 결과 동일', () => {
    const a = search(cur, { q: '기후위기', bands: [], subjects: [], domains: [], target: 'standard', profile: 'current', useLexicon: true });
    const b = search(cur, { q: '기후 위기', bands: [], subjects: [], domains: [], target: 'standard', profile: 'current', useLexicon: true });
    expect(a.total.standards).toBeGreaterThan(0);
    const bs = new Set(b.hits.map((h) => (h as any).std.id));
    // 붙여 쓴 검색어 결과는 띄어 쓴 검색어 결과에 모두 포함된다(띄어 쓰면 '위기' 단독 일치가 더해질 수 있음)
    expect(a.hits.every((h) => bs.has((h as any).std.id))).toBe(true);
    // 원문에 '기후 위기'처럼 띄어 쓴 표현이 있어도 붙여 쓴 검색어로 찾는다
    const c = search(cur, { q: '생태전환', bands: [], subjects: [], domains: [], target: 'explanation', profile: 'current', useLexicon: false });
    const d = search(cur, { q: '생태 전환', bands: [], subjects: [], domains: [], target: 'explanation', profile: 'current', useLexicon: false });
    expect(c.total.standards).toBeGreaterThan(0);
    expect(d.hits.filter((h) => (h as any).score >= 1).length).toBeGreaterThanOrEqual(c.total.standards);
  });
  it('코드 검색', () => {
    const r = search(cur, { q: '6사08', bands: [], subjects: [], domains: [], target: 'all', profile: 'current', useLexicon: true });
    expect(r.codeQuery).toBe(true);
    expect(r.hits.every((h) => h.kind === 'standard' && h.std.code.startsWith('[6사08'))).toBe(true);
    expect(r.hits.length).toBeGreaterThan(0);
  });
  it('관련어 없이 검색하면 결과가 줄거나 같다', () => {
    const a = search(cur, { q: '기후 위기', bands: ['5-6'], subjects: [], domains: [], target: 'all', profile: 'current', useLexicon: false });
    const b = search(cur, { q: '기후 위기', bands: ['5-6'], subjects: [], domains: [], target: 'all', profile: 'current', useLexicon: true });
    expect(a.hits.length).toBeLessThanOrEqual(b.hits.length);
  });
});

describe('추천', () => {
  it('시나리오1: 5학년 기후 위기 3교과 조합', () => {
    const r = recommendForward(cur, { grade: 5, keyword: '기후 위기', subjectCount: 3, lessonType: '전체', profile: 'current' });
    console.log(r.message, r.combos.map((c) => `${c.name} ${c.subjects.join('+')} ${c.score} | ${c.picks.map((p) => p.std.code).join(' ')}`));
    expect(r.band).toBe('5-6');
    expect(r.combos.length).toBeGreaterThan(0);
    for (const c of r.combos) {
      expect(c.subjects.length).toBe(3);
      for (const p of c.picks) expect(p.std.band).toBe('5-6');
    }
  });
  it('관련 없는 키워드는 조합을 만들지 않는다', () => {
    const r = recommendForward(cur, { grade: 5, keyword: '양자역학', subjectCount: 3, lessonType: '전체', profile: 'current' });
    expect(r.combos.length).toBe(0);
    expect(r.message).toBeTruthy();
  });
  it('시나리오2: 사회 성취기준 역방향', () => {
    const s = cur.byCode('[6사12-02]', 'current')!;
    const r = recommendReverse(cur, s.id, 'current')!;
    console.log(s.text, r.terms.map((t) => t.term).join(','), Object.entries(r.bySubject).map(([k, v]) => k + ':' + v.map((c) => `${c.std.code}(${c.score}) ${c.reasons.join(';')}`).join(' / ')));
    expect(r.total).toBeGreaterThan(0);
    for (const arr of Object.values(r.bySubject)) for (const c of arr) expect(c.std.subject).not.toBe('soc');
  });
});
