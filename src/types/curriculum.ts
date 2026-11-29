// A. 공식 교육과정 데이터 타입 (public/data/curriculum.json — 읽기 전용)
// scripts/build_curriculum.py 가 생성한다. 이 데이터는 앱에서 수정하지 않는다.

export type Band = '1-2' | '3-4' | '5-6';
export type GosiId = '2022-33' | '2024-3' | '2026-1';
export type ProfileId = 'current' | 'initial' | 'future2028';

export type VerifyMethod = 'exact' | 'exact-clean' | 'repaired-glyph' | 'corrected' | 'table-chunks' | 'not-found';

export interface ParaVerification {
  status: VerifyMethod;
  pdfPage: number | null;
  printedPage: number | null;
  changes?: { type: string; from: string; to: string | string[] }[];
}

export interface Gosi {
  id: GosiId;
  label: string;
  date: string;
  kind: string;
  elementaryEffective: string;
  noticeUrl: string;
}

export interface Profile {
  id: ProfileId;
  label: string;
  description: string;
  default?: boolean;
  subjectGosi: Record<string, GosiId>;
}

export interface Subject {
  id: string;
  name: string;
  abbr: string;
  book: string;
  group: 'integrated' | null;
  gosiAvailable: GosiId[];
  bands: Band[];
  hasDetail: boolean;
  keyIdeaLinkNote: string | null;
}

export interface SourceDocument {
  id: string;
  book: string;
  gosi: GosiId;
  fileName: string;
  hwpFileName: string;
  downloadUrl: string | null;
  listUrl: string;
  pages: number;
}

export interface Domain {
  id: string;
  subject: string;
  gosi: GosiId;
  order: number;
  title: string;
  heading: string;
  considerations: { codes: string[]; text: string; verification?: ParaVerification }[];
  inquiryActivities: { text: string; verification: ParaVerification }[];
  bands: Band[];
  structured?: boolean;
}

export interface Standard {
  id: string; // "[6사08-01]@2024-3"
  code: string; // "[6사08-01]"
  subject: string;
  gosi: GosiId;
  band: Band;
  domainId: string;
  domain: string;
  domainOrder: number;
  text: string; // 공식 원문
  textSource: string;
  explanations: string[];
  considerations: string[];
  verification: {
    status: 'verified' | 'unverified';
    method: VerifyMethod;
    pdfPage: number | null;
    printedPage: number | null;
    crossCheckCsv: boolean | null;
    notes: string[];
  };
  documentId: string;
  changedFrom2022: string | null;
  contentSystemId: string | null;
  keyIdeaLink: 'official-domain' | 'unit-domain' | 'not-structured' | 'unmatched';
  keyIdeasFromCsv?: string | null;
}

export interface ContentItem {
  text: string;
  v: VerifyMethod;
}

export interface ContentSystem {
  id: string;
  subject: string;
  gosi: GosiId;
  order: number;
  domain: string;
  keyIdeas: { text: string; verification: ParaVerification }[];
  rows: { category: '지식·이해' | '과정·기능' | '가치·태도'; subcategory: string; elements: Partial<Record<Band, ContentItem[]>> }[];
  bands: Band[];
  verifiedRatio: number | null;
}

export interface CurriculumData {
  schema: string;
  dataVersion: string;
  curriculum: string;
  schoolLevel: string;
  license: string;
  sourceNote: string;
  gosi: Gosi[];
  profiles: Profile[];
  subjects: Subject[];
  documents: SourceDocument[];
  domains: Domain[];
  standards: Standard[];
  contentSystems: ContentSystem[];
  summary: Record<string, unknown>;
}

export interface SubjectDetail {
  subject: string;
  gosi: GosiId;
  sections: { title: string; route: string; ncicSeq?: string; blocks: ({ t: 'p'; text: string } | { t: 'table'; rows: string[][] })[] }[];
}

export const BAND_LABEL: Record<Band, string> = { '1-2': '1~2학년군', '3-4': '3~4학년군', '5-6': '5~6학년군' };

export function gradeToBand(grade: number): Band {
  if (grade <= 2) return '1-2';
  if (grade <= 4) return '3-4';
  return '5-6';
}
