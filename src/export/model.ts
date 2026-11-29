// 문서 공통 모델: 같은 프로젝트 데이터 → 같은 DocModel → (미리보기 HTML / PDF / DOCX)
// 공식 원문 칸은 kind:'official'(연한 파란 음영 + [공식] 표시), 교사 작성은 'teacher', 시스템 예시는 'system'으로 구분한다.

export type CellKind = 'header' | 'official' | 'teacher' | 'system' | 'plain' | 'label';
export interface Cell {
  text: string;
  kind?: CellKind;
  colSpan?: number;
  rowSpan?: number;
  bold?: boolean;
  align?: 'left' | 'center';
}
export type Block =
  | { t: 'h1' | 'h2' | 'h3'; text: string }
  | { t: 'p'; text: string; kind?: CellKind; small?: boolean }
  | { t: 'list'; items: string[]; kind?: CellKind }
  | { t: 'table'; widths: number[]; head?: Cell[][]; rows: Cell[][] }
  | { t: 'kv'; rows: [string, string, CellKind?][] } // 2열 기본 정보 표
  | { t: 'pagebreak' };

export interface DocModel {
  title: string;
  subtitle?: string;
  orientation: 'portrait' | 'landscape';
  blocks: Block[];
  sources: string[]; // 공식 원문 출처 목록
  legend: boolean;
}

export const LEGEND = '표기: [공식] 음영 칸 = 2022 개정 교육과정 공식 원문(수정하지 않음) · [교사] = 교사 작성 · [예시] = 시스템이 만든 참고 예시';

export const c = (text: string | number | undefined | null, kind: CellKind = 'plain', extra: Partial<Cell> = {}): Cell => ({ text: text == null ? '' : String(text), kind, ...extra });
export const h = (text: string, extra: Partial<Cell> = {}): Cell => ({ text, kind: 'header', bold: true, align: 'center', ...extra });

/** 병합(colSpan/rowSpan)으로 가려지는 자리 표시 칸을 찾는다. 행마다 전체 열 수만큼 칸이 있다고 가정. */
export function coveredMap(rows: Cell[][]): boolean[][] {
  const cov = rows.map((r) => r.map(() => false));
  rows.forEach((r, i) =>
    r.forEach((cell, j) => {
      if (cov[i][j]) return;
      const cs = cell.colSpan ?? 1;
      const rs = cell.rowSpan ?? 1;
      for (let a = 0; a < rs; a++)
        for (let b = 0; b < cs; b++) {
          if (a === 0 && b === 0) continue;
          if (cov[i + a] && cov[i + a][j + b] !== undefined) cov[i + a][j + b] = true;
        }
    }),
  );
  return cov;
}

export const KIND_FILL: Record<string, string | undefined> = { header: '#E8EEF6', official: '#EEF5FF', label: '#F4F6F8', system: '#F7F7F7' };

/** 파일 이름에 쓸 수 없는 문자 정리 */
export function safeFileName(s: string) {
  return s.replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
}
