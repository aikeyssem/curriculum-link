// 공식 교육과정 데이터 로더와 조회 도우미.
// 버전 프로필(현행/최초 고시/2028 시행 예정)에 따라 교과별 고시본을 골라 '활성 성취기준'을 만든다.
import type { Band, ContentSystem, CurriculumData, Domain, ProfileId, SourceDocument, Standard, Subject, SubjectDetail } from '../types/curriculum';

export class Curriculum {
  readonly raw: CurriculumData;
  readonly subjects: Subject[];
  private subjectById = new Map<string, Subject>();
  private docById = new Map<string, SourceDocument>();
  private domainById = new Map<string, Domain>();
  private csById = new Map<string, ContentSystem>();
  private stdById = new Map<string, Standard>();

  constructor(raw: CurriculumData) {
    this.raw = raw;
    this.subjects = raw.subjects;
    raw.subjects.forEach((s) => this.subjectById.set(s.id, s));
    raw.documents.forEach((d) => this.docById.set(d.id, d));
    raw.domains.forEach((d) => this.domainById.set(d.id, d));
    raw.contentSystems.forEach((c) => this.csById.set(c.id, c));
    raw.standards.forEach((s) => this.stdById.set(s.id, s));
  }

  profile(id: ProfileId) {
    return this.raw.profiles.find((p) => p.id === id) ?? this.raw.profiles[0];
  }

  /** 프로필에서 사용하는 성취기준 목록 */
  standards(profileId: ProfileId): Standard[] {
    const p = this.profile(profileId);
    return this.raw.standards.filter((s) => p.subjectGosi[s.subject] === s.gosi);
  }

  subjectsIn(profileId: ProfileId): Subject[] {
    const p = this.profile(profileId);
    return this.subjects.filter((s) => p.subjectGosi[s.id]);
  }

  subject(id: string) {
    return this.subjectById.get(id);
  }
  subjectName(id: string) {
    return this.subjectById.get(id)?.name ?? id;
  }
  document(id: string) {
    return this.docById.get(id);
  }
  domain(id: string) {
    return this.domainById.get(id);
  }
  contentSystem(id: string | null | undefined) {
    return id ? this.csById.get(id) : undefined;
  }
  byId(id: string) {
    return this.stdById.get(id);
  }
  gosi(id: string) {
    return this.raw.gosi.find((g) => g.id === id);
  }

  /** 코드로 찾기(프로필 우선, 없으면 다른 고시본) */
  byCode(code: string, profileId: ProfileId): Standard | undefined {
    const p = this.profile(profileId);
    const all = this.raw.standards.filter((s) => s.code === code);
    return all.find((s) => p.subjectGosi[s.subject] === s.gosi) ?? all[0];
  }

  contentSystemsOf(subject: string, profileId: ProfileId): ContentSystem[] {
    const g = this.profile(profileId).subjectGosi[subject];
    return this.raw.contentSystems.filter((c) => c.subject === subject && c.gosi === g).sort((a, b) => a.order - b.order);
  }

  /** 성취기준과 연결된 핵심 아이디어(공식 영역 일치 시) */
  keyIdeasFor(s: Standard): { text: string; source: 'official-domain' | 'subject-all' | 'none'; domain?: string }[] {
    const cs = this.contentSystem(s.contentSystemId);
    if (cs) return cs.keyIdeas.map((k) => ({ text: k.text, source: 'official-domain' as const, domain: cs.domain }));
    return [];
  }

  /** 성취기준과 관련된 내용 요소(공식 영역 일치 시, 해당 학년군 열만) */
  contentElementsFor(s: Standard): { category: string; subcategory: string; items: string[] }[] {
    const cs = this.contentSystem(s.contentSystemId);
    if (!cs) return [];
    return cs.rows
      .map((r) => ({ category: r.category, subcategory: r.subcategory, items: (r.elements[s.band as Band] ?? []).map((i) => i.text) }))
      .filter((r) => r.items.length);
  }

  /** 출처 표시 문자열 */
  citation(s: Standard): string {
    const d = this.document(s.documentId);
    const g = this.gosi(s.gosi);
    const page = s.verification.printedPage ? `${s.verification.printedPage}쪽` : s.verification.pdfPage ? `PDF ${s.verification.pdfPage}쪽` : '쪽 미확인';
    return `${g?.label ?? s.gosi} ${d?.book ?? ''} ${this.subjectName(s.subject)}과 교육과정, ${page}`;
  }
}

let cache: Promise<Curriculum> | null = null;

export function loadCurriculum(): Promise<Curriculum> {
  if (!cache) {
    cache = fetch(`${import.meta.env.BASE_URL}data/curriculum.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`교육과정 데이터를 불러오지 못했습니다 (HTTP ${r.status})`);
        return r.json();
      })
      .then((j: CurriculumData) => new Curriculum(j));
    cache.catch(() => (cache = null));
  }
  return cache;
}

const detailCache = new Map<string, Promise<SubjectDetail>>();
export function loadSubjectDetail(subject: string): Promise<SubjectDetail> {
  if (!detailCache.has(subject)) {
    detailCache.set(
      subject,
      fetch(`${import.meta.env.BASE_URL}data/detail/${subject}.json`).then((r) => {
        if (!r.ok) throw new Error('교과 상세 원문이 없습니다.');
        return r.json();
      }),
    );
  }
  return detailCache.get(subject)!;
}
