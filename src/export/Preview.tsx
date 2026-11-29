import type { Block, Cell, DocModel } from './model';
import { coveredMap, KIND_FILL, LEGEND } from './model';

function Cells({ rows, head }: { rows: Cell[][]; head?: boolean }) {
  const cov = coveredMap(rows);
  return (
    <>
      {rows.map((r, i) => (
        <tr key={i}>
          {r.map((cell, j) => {
            if (cov[i][j]) return null;
            const Tag = head || cell.kind === 'header' ? 'th' : 'td';
            return (
              <Tag
                key={j}
                colSpan={cell.colSpan}
                rowSpan={cell.rowSpan}
                style={{ background: KIND_FILL[cell.kind ?? 'plain'], textAlign: cell.align ?? 'left', fontWeight: cell.bold ? 600 : undefined, whiteSpace: 'pre-wrap' }}
              >
                {cell.text}
              </Tag>
            );
          })}
        </tr>
      ))}
    </>
  );
}

function BlockView({ b }: { b: Block }) {
  switch (b.t) {
    case 'h1':
      return <h1 className="mb-2 text-xl font-bold">{b.text}</h1>;
    case 'h2':
      return <h2 className="mb-2 mt-4 border-b-2 border-slate-700 pb-1 text-lg font-bold">{b.text}</h2>;
    case 'h3':
      return <h3 className="mb-1 mt-3 text-[15px] font-bold">{b.text}</h3>;
    case 'p':
      return <p className={`whitespace-pre-wrap ${b.small ? 'text-xs text-slate-500' : 'text-sm'} ${b.kind === 'teacher' ? 'rounded border border-slate-200 p-2' : ''}`}>{b.text}</p>;
    case 'list':
      return (
        <ul className="ml-5 list-disc text-sm">
          {b.items.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      );
    case 'kv':
      return (
        <table className="mb-2">
          <tbody>
            {b.rows.map(([k, v], i) => (
              <tr key={i}>
                <th style={{ width: '22%', background: KIND_FILL.label, textAlign: 'left' }}>{k}</th>
                <td style={{ whiteSpace: 'pre-wrap' }}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    case 'table':
      return (
        <table className="mb-2" style={{ tableLayout: 'fixed' }}>
          <colgroup>
            {b.widths.map((w, i) => (
              <col key={i} style={{ width: `${(w / b.widths.reduce((a, x) => a + x, 0)) * 100}%` }} />
            ))}
          </colgroup>
          {b.head && (
            <thead>
              <Cells rows={b.head} head />
            </thead>
          )}
          <tbody>
            <Cells rows={b.rows} />
          </tbody>
        </table>
      );
    case 'pagebreak':
      return <div className="my-6 border-t-2 border-dashed border-slate-300 text-center text-xs text-slate-400">— 쪽 나눔 —</div>;
  }
}

export default function Preview({ doc }: { doc: DocModel }) {
  return (
    <div className="overflow-x-auto rounded-xl bg-slate-100 p-3 sm:p-6">
      <div className="doc-preview mx-auto bg-white p-6 shadow" style={{ width: doc.orientation === 'portrait' ? 794 : 1123, maxWidth: '100%', minHeight: 400 }} data-testid="doc-preview">
        <div className="mb-3 text-center">
          <div className="text-xl font-bold">{doc.title}</div>
          {doc.subtitle && <div className="text-xs text-slate-500">{doc.subtitle}</div>}
        </div>
        {doc.legend && <p className="mb-3 rounded bg-slate-50 px-2 py-1 text-[11px] text-slate-600">{LEGEND}</p>}
        {doc.blocks.map((b, i) => (
          <BlockView key={i} b={b} />
        ))}
        <div className="mt-6 border-t border-slate-300 pt-2 text-[11px] text-slate-500">
          <div className="font-semibold">공식 원문 출처</div>
          {doc.sources.map((s, i) => (
            <div key={i}>· {s}</div>
          ))}
        </div>
      </div>
    </div>
  );
}
