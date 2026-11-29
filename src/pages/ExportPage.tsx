import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { saveAs } from 'file-saver';
import { useApp } from '../state/AppContext';
import { exportProjectJson, useProject, validateProject } from '../store/projects';
import { buildDoc, DOC_TYPES, type DocType } from '../export/builders';
import { safeFileName } from '../export/model';
import Preview from '../export/Preview';
import { Button, Card, Empty, Notice, Select } from '../components/ui';
import { track } from '../telemetry/client';

export default function ExportPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const { cur, toast } = useApp();
  const nav = useNavigate();
  const { project: p, status } = useProject(id);
  const [type, setType] = useState<DocType>((sp.get('doc') as DocType) || 'redesign');
  const [orient, setOrient] = useState<'portrait' | 'landscape'>('portrait');
  const [busy, setBusy] = useState<string | null>(null);
  // 같은 화면에서 주소의 ?doc= 값이 바뀌면 문서 종류도 따라간다
  useEffect(() => {
    const d = sp.get('doc') as DocType | null;
    if (d && DOC_TYPES.some((x) => x.id === d)) setType(d);
  }, [sp]);
  const doc = useMemo(() => (cur && p ? buildDoc(cur, p, type, orient) : null), [cur, p, type, orient]);
  if (!cur) return null;
  if (status === 'missing') return <Empty>프로젝트를 찾을 수 없습니다.</Empty>;
  if (!p || !doc) return <div className="py-20 text-center text-slate-500">불러오는 중…</div>;
  const label = DOC_TYPES.find((d) => d.id === type)!.label;
  const fname = safeFileName(`${p.name}_${label}`);
  const issues = validateProject(cur, p).filter((i) => i.level === 'error');

  const download = async (fmt: 'pdf' | 'docx') => {
    setBusy(fmt);
    try {
      const blob = fmt === 'pdf' ? await (await import('../export/pdf')).makePdfBlob(doc) : await (await import('../export/docx')).makeDocxBlob(doc);
      saveAs(blob, `${fname}.${fmt}`);
      track('document_download', { docType: label, fileFormat: fmt, success: true, subjects: p.info.subjects });
      toast(`${fmt.toUpperCase()} 파일을 만들었습니다.`);
    } catch (e: any) {
      track('document_download', { docType: label, fileFormat: fmt, success: false });
      toast(`문서 생성 실패: ${e?.message ?? e}`, 'err');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-slate-500">문서 미리보기·다운로드</div>
          <h1 className="truncate text-xl font-bold">{p.name}</h1>
        </div>
        <Button onClick={() => nav(`/design/${p.id}`)}>재구성 화면</Button>
        <Button onClick={() => nav(`/plan/${p.id}`)}>과정안 화면</Button>
      </div>
      <Card className="no-print">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">문서 종류</span>
            <Select value={type} onChange={(e) => setType(e.target.value as DocType)} aria-label="문서 종류" data-testid="doc-type">
              {DOC_TYPES.map((d, i) => (
                <option key={d.id} value={d.id}>
                  {i + 1}. {d.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">용지 방향 (A4)</span>
            <Select value={orient} onChange={(e) => setOrient(e.target.value as any)} aria-label="용지 방향">
              <option value="portrait">세로 (기본)</option>
              <option value="landscape">가로 (넓은 표 권장)</option>
            </Select>
          </label>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="primary" disabled={!!busy} onClick={() => download('pdf')} data-testid="dl-pdf">
              {busy === 'pdf' ? 'PDF 만드는 중…(처음엔 글꼴 내려받기)' : 'PDF 다운로드'}
            </Button>
            <Button variant="green" disabled={!!busy} onClick={() => download('docx')} data-testid="dl-docx">
              {busy === 'docx' ? 'DOCX 만드는 중…' : 'DOCX 다운로드'}
            </Button>
            <Button
              onClick={() => {
                saveAs(exportProjectJson(p), `${safeFileName(p.name)}.curriculum-link.json`);
                track('document_download', { docType: '프로젝트 백업', fileFormat: 'json', success: true });
              }}
              data-testid="dl-json"
            >
              JSON 백업
            </Button>
          </div>
        </div>
        {DOC_TYPES.find((d) => d.id === type)?.landscape && orient === 'portrait' && <p className="mt-2 text-xs text-slate-500">이 문서는 열이 많아 A4 가로가 읽기 편할 수 있습니다.</p>}
        <p className="mt-2 text-xs text-slate-500">PDF와 DOCX는 아래 미리보기와 같은 데이터로 만들어집니다. DOCX는 한글(HWP) 프로그램에서 열어 편집할 수 있습니다. 문서 생성은 모두 이 브라우저 안에서 이루어지며 외부로 전송되지 않습니다.</p>
      </Card>
      {issues.length > 0 && (
        <Notice kind="err">
          문서에 포함된 성취기준 중 검증 오류가 있습니다: {issues.map((i) => i.message).join(' / ')} <Link className="underline" to={`/design/${p.id}`}>재구성 화면에서 확인</Link>
        </Notice>
      )}
      <Preview doc={doc} />
    </div>
  );
}
