// PDF 생성 (브라우저, pdfmake). 한글 글꼴(나눔고딕, OFL)을 문서에 포함해 글자 깨짐을 막는다.
// 글꼴 파일은 PDF를 처음 만들 때 한 번 내려받는다(약 9MB, 브라우저 캐시).
import type { Block, Cell, DocModel } from './model';
import { coveredMap, KIND_FILL, LEGEND } from './model';
import regularUrl from '@kfonts/nanum-gothic/src/NanumGothic.ttf?url';
import boldUrl from '@kfonts/nanum-gothic/src/NanumGothicBold.ttf?url';

let fontPromise: Promise<Record<string, string>> | null = null;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

function loadFonts() {
  if (!fontPromise) {
    fontPromise = Promise.all([regularUrl, boldUrl].map((u) => fetch(u).then((r) => {
      if (!r.ok) throw new Error('PDF용 한글 글꼴을 내려받지 못했습니다.');
      return r.arrayBuffer();
    }))).then(([r, b]) => ({ 'NanumGothic.ttf': toBase64(r), 'NanumGothicBold.ttf': toBase64(b) }));
    fontPromise.catch(() => (fontPromise = null));
  }
  return fontPromise;
}

// 나눔고딕에 없는 글자(⋅ U+22C5)는 모양이 같은 가운뎃점(·)으로 바꿔 출력한다(데이터 원문은 그대로).
const fix = (s: string) => (s ?? '').replace(/⋅/g, '·').replace(/[-]/g, '');

function cellDef(cell: Cell, covered: boolean, fontSize: number) {
  if (covered) return {};
  return {
    text: fix(cell.text),
    colSpan: cell.colSpan,
    rowSpan: cell.rowSpan,
    bold: !!cell.bold || cell.kind === 'header',
    alignment: cell.align ?? (cell.kind === 'header' ? 'center' : 'left'),
    fillColor: KIND_FILL[cell.kind ?? 'plain'],
    fontSize,
  };
}

function blockDefs(b: Block, avail: number): any[] {
  const fs = 9;
  switch (b.t) {
    case 'h1':
      return [{ text: fix(b.text), fontSize: 16, bold: true, margin: [0, 6, 0, 6] }];
    case 'h2':
      return [{ text: fix(b.text), fontSize: 13, bold: true, margin: [0, 10, 0, 4] }, { canvas: [{ type: 'line', x1: 0, y1: 0, x2: avail, y2: 0, lineWidth: 1 }], margin: [0, 0, 0, 6] }];
    case 'h3':
      return [{ text: fix(b.text), fontSize: 11, bold: true, margin: [0, 8, 0, 3] }];
    case 'p':
      return [{ text: fix(b.text), fontSize: b.small ? 8 : 10, color: b.small ? '#555555' : '#111111', margin: [0, 2, 0, 4] }];
    case 'list':
      return [{ ul: b.items.map(fix), fontSize: 10, margin: [0, 2, 0, 4] }];
    case 'kv':
      return [
        {
          table: { widths: [avail * 0.22 - 9, avail * 0.78 - 9], body: b.rows.map(([k, v, kind]) => [{ text: fix(k), bold: true, fillColor: KIND_FILL.label, fontSize: fs }, { text: fix(v), fontSize: fs, fillColor: KIND_FILL[kind ?? 'plain'] }]) },
          layout: { hLineColor: '#888888', vLineColor: '#888888', hLineWidth: () => 0.5, vLineWidth: () => 0.5 },
          margin: [0, 0, 0, 6],
        },
      ];
    case 'table': {
      const sum = b.widths.reduce((a, x) => a + x, 0);
      const widths = b.widths.map((w) => Math.max(18, (w / sum) * avail - 9));
      const head = b.head ?? [];
      const hc = coveredMap(head);
      const rc = coveredMap(b.rows);
      const body = [...head.map((r, i) => r.map((cell, j) => cellDef(cell, hc[i][j], fs))), ...b.rows.map((r, i) => r.map((cell, j) => cellDef(cell, rc[i][j], fs)))];
      if (!body.length) return [];
      return [
        {
          table: { headerRows: head.length, widths, body, dontBreakRows: false, keepWithHeaderRows: 1 },
          layout: { hLineColor: '#888888', vLineColor: '#888888', hLineWidth: () => 0.5, vLineWidth: () => 0.5, paddingLeft: () => 3, paddingRight: () => 3, paddingTop: () => 2, paddingBottom: () => 2 },
          margin: [0, 0, 0, 6],
        },
      ];
    }
    case 'pagebreak':
      return [{ text: '', pageBreak: 'after' }];
  }
}

export async function makePdfBlob(doc: DocModel): Promise<Blob> {
  const [{ default: pdfMake }, vfs] = await Promise.all([import('pdfmake/build/pdfmake'), loadFonts()]);
  const portrait = doc.orientation === 'portrait';
  const pageW = portrait ? 595.28 : 841.89;
  const margin = 40;
  const avail = pageW - margin * 2;
  const def: any = {
    pageSize: 'A4',
    pageOrientation: doc.orientation,
    pageMargins: [margin, 46, margin, 46],
    info: { title: fix(doc.title), creator: '교육과정 LINK' },
    defaultStyle: { font: 'NanumGothic', fontSize: 10, lineHeight: 1.2 },
    footer: (page: number, pages: number) => ({ text: `${page} / ${pages}`, alignment: 'center', fontSize: 8, color: '#777777', margin: [0, 16, 0, 0] }),
    content: [
      { text: fix(doc.title), fontSize: 16, bold: true, alignment: 'center', margin: [0, 0, 0, 2] },
      doc.subtitle ? { text: fix(doc.subtitle), fontSize: 8, color: '#666666', alignment: 'center', margin: [0, 0, 0, 6] } : '',
      doc.legend ? { text: LEGEND, fontSize: 7.5, color: '#444444', fillColor: '#F4F6F8', margin: [0, 0, 0, 8] } : '',
      ...doc.blocks.flatMap((b) => blockDefs(b, avail)),
      { text: '공식 원문 출처', fontSize: 8, bold: true, margin: [0, 14, 0, 2] },
      ...doc.sources.map((s) => ({ text: '· ' + fix(s), fontSize: 7.5, color: '#555555' })),
    ],
  };
  const fonts = { NanumGothic: { normal: 'NanumGothic.ttf', bold: 'NanumGothicBold.ttf', italics: 'NanumGothic.ttf', bolditalics: 'NanumGothicBold.ttf' } };
  return new Promise((resolve, reject) => {
    try {
      (pdfMake as any).createPdf(def, undefined, fonts, vfs).getBlob((blob: Blob) => resolve(blob));
    } catch (e) {
      reject(e);
    }
  });
}
