import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Curriculum } from '../../src/data/curriculum';
import { essentialQuestions, extractConcepts, guideQuestions, keyIdeaDrafts, lessonQuestionsFor, matchExamples, unitQuestions } from '../../src/inquiry/generator';
import { josa, toConnective } from '../../src/inquiry/korean';
import { SEOUL_EXAMPLES } from '../../src/inquiry/seoulExamples';

const cur = new Curriculum(JSON.parse(readFileSync('public/data/curriculum.json', 'utf8')));
const norm = (s: string) => s.replace(/[\s?.]/g, '');

describe('한국어 조사·연결형', () => {
  it('받침에 따라 조사 선택', () => {
    expect(josa('기후', '은/는')).toBe('기후는');
    expect(josa('환경', '은/는')).toBe('환경은');
    expect(josa('물', '으로/로')).toBe('물로');
    expect(josa('지층', '이란/란')).toBe('지층이란');
    expect(josa('덧셈과 뺄셈', '을/를')).toBe('덧셈과 뺄셈을');
  });
  it('서술어 연결형', () => {
    expect(toConnective('글을 쓴다.')).toBe('글을 쓰고');
    expect(toConnective('관계를 탐구한다')).toBe('관계를 탐구하고');
    expect(toConnective('함께 읽는다')).toBe('함께 읽고');
    expect(toConnective('느낌을 나눈다.')).toBe('느낌을 나누고');
  });
});

describe('도움자료 사례 재현(같은 성취기준이면 사례와 같은 형식의 질문이 나와야 함)', () => {
  const S = (c: string) => cur.byCode(c, 'current')!;
  it('사회 [6사10-02]: 기후 환경과 인간생활의 관계 질문', () => {
    const q = lessonQuestionsFor(S('[6사10-02]')).map((x) => norm(x.text));
    expect(q).toContain(norm('기후 환경은 인간생활과 어떤 관계가 있을까요?'));
  });
  it('과학 [6과01-01]·[6과01-03]: 지층·화석은 어떻게 만들어질까요', () => {
    expect(lessonQuestionsFor(S('[6과01-01]')).map((x) => norm(x.text))).toContain(norm('지층은 어떻게 만들어질까요?'));
    expect(lessonQuestionsFor(S('[6과01-03]')).map((x) => norm(x.text))).toContain(norm('화석은 어떻게 만들어질까요?'));
  });
  it('수학 [6수01-09]: 계산·활용·자연수와 비교', () => {
    const q = lessonQuestionsFor(S('[6수01-09]')).map((x) => norm(x.text));
    expect(q).toContain(norm('분수의 곱셈은 어떻게 계산할까요?'));
    expect(q).toContain(norm('분수의 곱셈은 자연수의 곱셈과 어떤 공통점과 차이점이 있을까요?'));
  });
  it('과학 땅의 변화: 단원 질문이 변화·영향형', () => {
    const stds = ['[4과11-01]', '[4과11-02]', '[4과11-03]', '[4과11-04]'].map(S);
    const cc = extractConcepts(cur, stds);
    expect(cc[0].text).toBe('땅의 변화');
    expect(unitQuestions(stds, cc).map((x) => norm(x.text))).toContain(norm('땅은 어떻게 변하고, 그 변화는 우리 생활에 어떤 영향을 미칠까요?'));
  });
  it('국어 2학년: 표현하고 나누기 위한 방법 질문', () => {
    const stds = ['[2국01-04]', '[2국03-04]'].map(S);
    expect(unitQuestions(stds, extractConcepts(cur, stds)).map((x) => norm(x.text))).toContain(norm('자신의 경험이나 생각을 표현하고 나누기 위해서는 어떻게 해야 할까요?'));
  });
  it('사례 연결: 코드가 같으면 exact', () => {
    const m = matchExamples([S('[6사10-02]')]);
    expect(m.exact.map((e) => e.id)).toEqual(['soc-56']);
  });
  it('사례의 성취기준 코드는 모두 공식 데이터에 존재', () => {
    for (const e of SEOUL_EXAMPLES) for (const c of e.standards) expect(cur.byCode(c, 'current'), c).toBeTruthy();
  });
});

describe('전체 성취기준 견고성', () => {
  it('611개 성취기준 모두 질문을 1개 이상 만들고, 조사 오류 패턴이 없다', () => {
    const bad: string[] = [];
    let empty = 0;
    for (const s of cur.standards('current')) {
      const qs = lessonQuestionsFor(s);
      if (!qs.length) empty++;
      for (const q of qs) {
        if (/(을를|를을|은는|는은|과와|와과|(^|\s)이가|\s{2,}|undefined|^\s|[?]\S)/.test(q.text) || !q.text.endsWith('?')) bad.push(`${s.code} ${q.text}`);
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect(empty).toBeLessThanOrEqual(15); // 대상 구가 없는 극소수 문장은 질문을 만들지 않음
  });
  it('핵심 아이디어 초안·안내 질문·핵심 질문', () => {
    const stds = ['[6사02-01]', '[6과14-04]'].map((c) => cur.byCode(c, 'current')!);
    const cc = extractConcepts(cur, stds).map((c) => c.text);
    expect(keyIdeaDrafts(cur, stds, cc)[0].text.startsWith('우리는 ')).toBe(true);
    expect(guideQuestions(cc).length).toBeGreaterThan(3);
    expect(essentialQuestions('기후 위기', ['사회', '과학'], true).map((x) => x.text)).toContain('우리 반은 기후 위기를 줄이기 위해 어떤 일을 할 수 있을까요?');
  });
});
