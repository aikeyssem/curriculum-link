// DOCX 생성 (브라우저, docx 라이브러리). 한글(HWP) 프로그램에서도 열어 편집할 수 있도록
// 기본 표·문단만 사용하고, 동아시아 글꼴을 '맑은 고딕'으로 지정한다.
import type { Block, Cell, DocModel } from './model';
import { coveredMap, KIND_FILL, LEGEND } from './model';

export async function makeDocxBlob(doc: DocModel): Promise<Blob> {
  const d = await import('docx');
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, AlignmentType, PageOrientation, BorderStyle, HeadingLevel, PageBreak, Footer, PageNumber } = d;
  const portrait = doc.orientation === 'portrait';
  // A4: 11906 x 16838 twip, 여백 15mm ≈ 850
  const margin = 850;
  const pageW = portrait ? 11906 : 16838;
  const avail = pageW - margin * 2;

  const runs = (text: string, opts: { bold?: boolean; size?: number; color?: string } = {}) =>
    text.split('\n').map(
      (line) =>
        new Paragraph({
          spacing: { after: 0, line: 276 },
          children: [new TextRun({ text: line, bold: opts.bold, size: opts.size ?? 18, color: opts.color })],
        }),
    );
  const border = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
  const borders = { top: border, bottom: border, left: border, right: border };
  const fill = (kind?: string) => {
    const f = KIND_FILL[kind ?? 'plain'];
    return f ? { fill: f.replace('#', ''), type: ShadingType.CLEAR, color: 'auto' } : undefined;
  };

  const tableRows = (rows: Cell[][], widthsDxa: number[], header: boolean) => {
    const cov = coveredMap(rows);
    return rows.map(
      (r, i) =>
        new TableRow({
          tableHeader: header,
          cantSplit: false,
          children: r
            .map((cell, j) => {
              if (cov[i][j]) return null;
              const span = cell.colSpan ?? 1;
              const w = widthsDxa.slice(j, j + span).reduce((a, x) => a + x, 0);
              return new TableCell({
                children: runs(cell.text, { bold: cell.bold || cell.kind === 'header', size: 18 }),
                columnSpan: span > 1 ? span : undefined,
                rowSpan: (cell.rowSpan ?? 1) > 1 ? cell.rowSpan : undefined,
                width: { size: w, type: WidthType.DXA },
                shading: fill(cell.kind),
                borders,
                margins: { top: 40, bottom: 40, left: 80, right: 80 },
              });
            })
            .filter(Boolean) as InstanceType<typeof TableCell>[],
        }),
    );
  };

  const blockEls = (b: Block): any[] => {
    switch (b.t) {
      case 'h1':
        return [new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: b.text, bold: true, size: 32 })] })];
      case 'h2':
        return [new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 120 }, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: '333333', space: 2 } }, children: [new TextRun({ text: b.text, bold: true, size: 26 })] })];
      case 'h3':
        return [new Paragraph({ heading: HeadingLevel.HEADING_3, spacing: { before: 160, after: 60 }, children: [new TextRun({ text: b.text, bold: true, size: 22 })] })];
      case 'p':
        return runs(b.text, { size: b.small ? 16 : 20, color: b.small ? '555555' : undefined });
      case 'list':
        return b.items.map((x) => new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: x, size: 20 })] }));
      case 'kv': {
        const w = [Math.round(avail * 0.22), Math.round(avail * 0.78)];
        return [
          new Table({
            width: { size: avail, type: WidthType.DXA },
            columnWidths: w,
            rows: b.rows.map(([k, v, kind]) => new TableRow({ children: [new TableCell({ width: { size: w[0], type: WidthType.DXA }, shading: fill('label'), borders, margins: { top: 40, bottom: 40, left: 80, right: 80 }, children: runs(k, { bold: true }) }), new TableCell({ width: { size: w[1], type: WidthType.DXA }, shading: fill(kind), borders, margins: { top: 40, bottom: 40, left: 80, right: 80 }, children: runs(v ?? '') })] })),
          }),
          new Paragraph({ children: [] }),
        ];
      }
      case 'table': {
        const sum = b.widths.reduce((a, x) => a + x, 0);
        const w = b.widths.map((x) => Math.round((x / sum) * avail));
        const rows = [...tableRows(b.head ?? [], w, true), ...tableRows(b.rows, w, false)];
        if (!rows.length) return [];
        return [new Table({ width: { size: avail, type: WidthType.DXA }, columnWidths: w, rows }), new Paragraph({ children: [] })];
      }
      case 'pagebreak':
        return [new Paragraph({ children: [new PageBreak()] })];
    }
  };

  const document = new Document({
    creator: '교육과정 LINK',
    title: doc.title,
    styles: {
      default: {
        document: { run: { font: { ascii: 'Malgun Gothic', hAnsi: 'Malgun Gothic', eastAsia: '맑은 고딕', cs: 'Malgun Gothic' }, size: 20 } },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838, orientation: portrait ? PageOrientation.PORTRAIT : PageOrientation.LANDSCAPE },
            margin: { top: margin, bottom: margin, left: margin, right: margin },
          },
        },
        footers: {
          default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES], size: 16, color: '777777' })] })] }),
        },
        children: [
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: doc.title, bold: true, size: 32 })] }),
          ...(doc.subtitle ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: doc.subtitle, size: 16, color: '666666' })] })] : []),
          ...(doc.legend ? [new Paragraph({ spacing: { before: 120, after: 120 }, shading: { fill: 'F4F6F8', type: ShadingType.CLEAR, color: 'auto' }, children: [new TextRun({ text: LEGEND, size: 15, color: '444444' })] })] : []),
          ...doc.blocks.flatMap(blockEls),
          new Paragraph({ spacing: { before: 240 }, children: [new TextRun({ text: '공식 원문 출처', bold: true, size: 16 })] }),
          ...doc.sources.map((s) => new Paragraph({ children: [new TextRun({ text: '· ' + s, size: 15, color: '555555' })] })),
        ],
      },
    ],
  });
  return Packer.toBlob(document);
}
