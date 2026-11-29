import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { saveAs } from 'file-saver';
import { useApp } from '../state/AppContext';
import { deleteProject, listProjects, putProject, requestPersistence } from '../store/db';
import { createProject, duplicateProject, exportProjectJson, importProjectJson } from '../store/projects';
import type { Project } from '../types/project';
import { PROJECT_SCHEMA_VERSION } from '../types/project';
import { SubjectBadge } from '../components/StandardViews';
import { Button, Card, Empty, fmtTime, Input, Modal, Notice } from '../components/ui';
import { track } from '../telemetry/client';

export default function ProjectsPage() {
  const { cur, profile, toast } = useApp();
  const nav = useNavigate();
  const [list, setList] = useState<Project[] | null>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [newName, setNewName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const reload = () => listProjects().then(setList);
  useEffect(() => {
    reload();
  }, []);
  if (!cur) return null;
  const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">내 프로젝트</h1>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            variant="primary"
            data-testid="new-project"
            onClick={async () => {
              const p = await createProject(cur, profile, { name: '새 프로젝트' });
              nav(`/design/${p.id}`);
            }}
          >
            새 프로젝트
          </Button>
          <Button onClick={() => fileRef.current?.click()} data-testid="import-json">
            JSON 불러오기
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            data-testid="import-file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const p = await importProjectJson(await f.text(), cur.raw.dataVersion);
                toast(`'${p.name}' 프로젝트를 복원했습니다.`);
                reload();
              } catch (err: any) {
                toast(err?.message ?? '불러오지 못했습니다.', 'err');
              }
            }}
          />
        </div>
      </div>
      <Notice kind="warn">
        프로젝트는 이 브라우저(IndexedDB)에만 저장됩니다. 브라우저 데이터 삭제, 시크릿 창, 다른 기기에서는 보이지 않으니 <b>JSON 백업</b>을 주기적으로 내려받으세요. (프로젝트 데이터 버전 v{PROJECT_SCHEMA_VERSION}){' '}
        <button className="underline" onClick={async () => { const r = await requestPersistence(); toast(r ? '브라우저에 영구 보관을 요청했습니다.' : '이 브라우저는 영구 보관 요청을 지원하지 않거나 거절했습니다.', r ? 'ok' : 'warn'); }}>
          영구 보관 요청
        </button>
      </Notice>
      {list === null ? null : list.length === 0 ? (
        <Empty>아직 프로젝트가 없습니다. [새 프로젝트]를 누르거나 추천 결과에서 프로젝트를 만들어 보세요.</Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2" data-testid="project-list">
          {list.map((p) => (
            <Card key={p.id}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <Link to={`/design/${p.id}`} className="block truncate text-lg font-semibold text-slate-800 hover:text-brand-700">
                    {p.name}
                  </Link>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {p.info.subjects.map((s) => (
                      <SubjectBadge key={s} subject={s} />
                    ))}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {p.info.grade}학년 · 성취기준 {p.standards.length}개 · 차시 {p.lessons.length}행 · 마지막 저장 {fmtTime(p.updatedAt)}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1">
                <Button size="sm" variant="primary" onClick={() => nav(`/design/${p.id}`)}>
                  열기
                </Button>
                <Button size="sm" onClick={() => nav(`/plan/${p.id}`)}>
                  과정안
                </Button>
                <Button size="sm" onClick={() => nav(`/export/${p.id}`)}>
                  문서
                </Button>
                <Button size="sm" onClick={() => (setRenaming(p), setNewName(p.name))}>
                  이름 변경
                </Button>
                <Button size="sm" onClick={async () => (await duplicateProject(p), toast('복제했습니다.'), reload())}>
                  복제
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    saveAs(exportProjectJson(p), `${safeName(p.name)}.curriculum-link.json`);
                    track('document_download', { docType: '프로젝트 백업', fileFormat: 'json', success: true });
                  }}
                >
                  JSON 백업
                </Button>
                <Button size="sm" variant="danger" onClick={async () => { if (confirm(`'${p.name}'을(를) 삭제할까요? 되돌릴 수 없습니다.`)) { await deleteProject(p.id); toast('삭제했습니다.'); reload(); } }}>
                  삭제
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal
        open={!!renaming}
        onClose={() => setRenaming(null)}
        title="프로젝트 이름 변경"
        footer={
          <>
            <Button onClick={() => setRenaming(null)}>취소</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!renaming || !newName.trim()) return;
                await putProject({ ...renaming, name: newName.trim(), updatedAt: new Date().toISOString() });
                setRenaming(null);
                reload();
              }}
            >
              저장
            </Button>
          </>
        }
      >
        <Input value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="새 이름" autoFocus />
      </Modal>
    </div>
  );
}
