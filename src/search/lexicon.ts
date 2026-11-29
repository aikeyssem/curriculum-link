// B. 관련어·유사어 사전 (자체 작성 — 공식 교육과정 자료가 아님)
//
// 사용 원칙
// 1) 이 사전은 '검색어를 넓혀 볼 후보 단어'만 제공한다. 관련성 판단은 반드시
//    공식 원문(성취기준·해설·내용 요소)에 그 단어가 실제로 나오는지로 한다.
// 2) 관련어로 찾은 결과는 화면에 "관련어 '○○'(으)로 일치"라고 근거를 밝힌다.
// 3) 단어를 추가·수정할 때는 groups 배열만 고치면 된다. (교사·관리자 확장 가능)
//
// weight: 같은 뜻에 가까운 말(near)은 0.8, 넓은 상위 주제(broad)는 0.45
// 검색어가 그룹의 head 또는 near 중 하나와 같거나 포함하면 그룹이 적용된다.

export interface LexGroup {
  id: string;
  head: string;
  near: string[]; // 유사어·표기 변형
  broad: string[]; // 관련 상위 주제어
  tag: string; // 이용 통계용 분류 주제 태그(개인정보 없음)
}

export const LEXICON_VERSION = '2026.11-1';

export const groups: LexGroup[] = [
  { id: 'climate', head: '기후 위기', near: ['기후 변화', '기후', '지구 온난화', '온난화', '온실가스', '온실 기체', '탄소', '이상 기후', '폭염', '기후 위기'], broad: ['환경', '생태', '지속가능', '에너지', '날씨', '자원'], tag: '환경·기후' },
  { id: 'environment', head: '환경', near: ['환경 문제', '환경 보호', '오염', '생태환경', '자연환경', '생태전환'], broad: ['생태', '지속가능', '자원', '재활용', '쓰레기', '기후'], tag: '환경·기후' },
  { id: 'sustain', head: '지속가능', near: ['지속가능한 발전', '지속 가능', '지속가능성', '생태전환'], broad: ['환경', '자원', '미래', '공존', '생태'], tag: '환경·기후' },
  { id: 'waste', head: '쓰레기', near: ['재활용', '자원 순환', '분리배출', '업사이클링', '플라스틱'], broad: ['환경', '자원', '소비', '지속가능'], tag: '환경·기후' },
  { id: 'energy', head: '에너지', near: ['전기', '전기 에너지', '신재생', '에너지 절약', '태양'], broad: ['자원', '환경', '기후', '기술'], tag: '환경·기후' },
  { id: 'water', head: '물', near: ['물 부족', '수자원', '하천', '바다', '물의 순환'], broad: ['환경', '자원', '생태'], tag: '환경·기후' },
  { id: 'eco', head: '생태', near: ['생태계', '생물', '동식물', '생물 다양성'], broad: ['환경', '자연', '지속가능'], tag: '생명·자연' },
  { id: 'plant', head: '식물', near: ['식물의 생활', '꽃', '씨', '잎', '텃밭', '가꾸기', '재배'], broad: ['생태', '생물', '농업'], tag: '생명·자연' },
  { id: 'animal', head: '동물', near: ['동물의 생활', '반려동물', '곤충', '한살이'], broad: ['생태', '생물'], tag: '생명·자연' },
  { id: 'weather', head: '날씨', near: ['기상', '계절', '기온', '구름', '비'], broad: ['기후', '자연'], tag: '생명·자연' },
  { id: 'safety', head: '안전', near: ['안전사고', '재난', '응급', '안전한 생활', '교통안전'], broad: ['건강', '생활 습관'], tag: '안전·건강' },
  { id: 'health', head: '건강', near: ['건강 관리', '체력', '운동', '식습관', '위생', '성장'], broad: ['안전', '생활 습관'], tag: '안전·건강' },
  { id: 'food', head: '음식', near: ['식생활', '식습관', '영양', '음식 만들기', '조리'], broad: ['건강', '생활'], tag: '안전·건강' },
  { id: 'ai', head: '인공지능', near: ['AI', '디지털', '컴퓨터', '정보', '코딩', '프로그래밍', '로봇'], broad: ['기술', '데이터', '매체', '미래'], tag: '디지털·AI' },
  { id: 'digital', head: '디지털', near: ['디지털 매체', '인터넷', '온라인', '누리 소통망', '정보 통신'], broad: ['매체', '정보', '인공지능'], tag: '디지털·AI' },
  { id: 'media', head: '매체', near: ['영상', '광고', '뉴스', '매체 자료', '누리 소통망'], broad: ['표현', '정보', '디지털'], tag: '매체·표현' },
  { id: 'data', head: '데이터', near: ['자료', '통계', '그래프', '표', '자료 수집', '자료 정리'], broad: ['분석', '조사'], tag: '데이터·분석' },
  { id: 'campaign', head: '캠페인', near: ['홍보', '포스터', '광고', '설득', '주장'], broad: ['실천', '표현', '매체', '참여'], tag: '매체·표현' },
  { id: 'persuade', head: '설득', near: ['주장', '근거', '의견', '논설', '토론', '토의'], broad: ['표현', '말하기', '쓰기'], tag: '매체·표현' },
  { id: 'design', head: '디자인', near: ['설계', '제작', '만들기', '시각', '조형'], broad: ['표현', '미술', '기술'], tag: '매체·표현' },
  { id: 'community', head: '마을', near: ['지역', '우리 지역', '고장', '동네', '지역 사회', '공동체'], broad: ['주민', '장소', '생활'], tag: '지역·공동체' },
  { id: 'heritage', head: '문화유산', near: ['국가유산', '전통문화', '전통', '옛날', '역사', '세시 풍속'], broad: ['문화', '지역'], tag: '역사·문화' },
  { id: 'culture', head: '문화', near: ['다문화', '문화 다양성', '세계 여러 나라', '다른 나라'], broad: ['존중', '공존'], tag: '역사·문화' },
  { id: 'democracy', head: '민주주의', near: ['민주', '선거', '참여', '자치', '시민'], broad: ['인권', '공동체', '정치'], tag: '시민·인권' },
  { id: 'rights', head: '인권', near: ['권리', '아동권리', '차별', '편견', '존중'], broad: ['민주', '공동체'], tag: '시민·인권' },
  { id: 'economy', head: '경제', near: ['소비', '생산', '시장', '돈', '용돈', '금융'], broad: ['자원', '생활'], tag: '경제·진로' },
  { id: 'career', head: '진로', near: ['직업', '일과 직업', '꿈', '적성'], broad: ['미래', '자기 이해'], tag: '경제·진로' },
  { id: 'unification', head: '통일', near: ['남북', '북한', '평화'], broad: ['공동체', '역사'], tag: '시민·인권' },
  { id: 'dokdo', head: '독도', near: ['영토', '국토'], broad: ['지리', '우리나라'], tag: '역사·문화' },
  { id: 'friend', head: '친구', near: ['교우', '관계', '배려', '공감', '갈등'], broad: ['공동체', '대화'], tag: '관계·마음' },
  { id: 'emotion', head: '감정', near: ['마음', '느낌', '기분', '정서'], broad: ['공감', '표현'], tag: '관계·마음' },
  { id: 'music-perf', head: '공연', near: ['연주', '노래', '합창', '발표회', '음악회'], broad: ['표현', '음악'], tag: '예술' },
  { id: 'art-exhibit', head: '전시', near: ['작품', '감상', '미술관', '전시회'], broad: ['표현', '미술'], tag: '예술' },
  { id: 'reading', head: '독서', near: ['책', '읽기', '그림책', '이야기', '문학'], broad: ['국어', '표현'], tag: '언어·독서' },
  { id: 'space', head: '우주', near: ['태양계', '행성', '달', '별', '지구'], broad: ['과학', '자연'], tag: '생명·자연' },
];

export interface ExpandedTerm {
  term: string; // 압축형(공백 없음)
  display: string;
  weight: number; // 1(입력어) / 0.8(유사어) / 0.45(상위 주제)
  kind: 'input' | 'near' | 'broad';
  groupId?: string;
}

const c = (s: string) => s.toLowerCase().replace(/\s+/g, '');

/** 검색어를 관련어 사전으로 확장한다. 입력어 자체는 항상 weight 1. */
export function expandQuery(tokens: string[], fullQuery: string, opts: { useLexicon: boolean } = { useLexicon: true }): { terms: ExpandedTerm[]; groups: LexGroup[] } {
  const terms = new Map<string, ExpandedTerm>();
  const add = (t: ExpandedTerm) => {
    const prev = terms.get(t.term);
    if (!prev || prev.weight < t.weight) terms.set(t.term, t);
  };
  const fq = c(fullQuery);
  if (fq) add({ term: fq, display: fullQuery.trim(), weight: 1, kind: 'input' });
  // 여러 낱말로 된 검색어는 낱말 하나하나의 일치를 조금 낮게 본다(전체 구절 일치가 더 강한 근거)
  const partW = tokens.length > 1 ? 0.7 : 1;
  tokens.forEach((t) => add({ term: t, display: t, weight: partW, kind: 'input' }));
  const matched: LexGroup[] = [];
  if (opts.useLexicon) {
    for (const g of groups) {
      const keys = [g.head, ...g.near].map(c);
      const hit = keys.some((k) => k === fq || tokens.includes(k) || (fq.length >= 2 && (k.includes(fq) && fq.length >= k.length - 1)));
      if (!hit) continue;
      matched.push(g);
      [g.head, ...g.near].forEach((w) => add({ term: c(w), display: w, weight: 0.8, kind: 'near', groupId: g.id }));
      g.broad.forEach((w) => add({ term: c(w), display: w, weight: 0.45, kind: 'broad', groupId: g.id }));
    }
  }
  // 1글자 관련어(예: '물', '비')는 오탐이 많아 입력어가 아니면 제외
  const out = [...terms.values()].filter((t) => t.kind === 'input' || t.term.length >= 2);
  return { terms: out, groups: matched };
}

/** 검색어 원문을 수집하지 않을 때 쓰는 '분류된 주제 태그' */
export function topicTags(query: string): string[] {
  const fq = c(query);
  if (!fq) return [];
  const tags = new Set<string>();
  for (const g of groups) {
    if ([g.head, ...g.near].map(c).some((k) => (k.length >= 2 && fq.includes(k)) || (fq.length >= 2 && k.includes(fq)))) tags.add(g.tag);
  }
  return [...tags];
}
