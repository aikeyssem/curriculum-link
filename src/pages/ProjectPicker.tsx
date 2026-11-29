import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { listProjects } from '../store/db';
import { createProject } from '../store/projects';
import type { Project } from '../types/project';
import { Button, Card, Empty, fmtTime } from '../components/ui';

/** '교육과정 재구성' / '교수·학습 과정안' 메뉴: 프로젝트를 고르거나 새로 만든다 */
export default function ProjectPicker({ target }: { target: 'design' | 'plan' }) {
  const { cur, profile } = useApp();
  const nav = useNavigate();
  const [list, setList] = useState<Project[] | null>(null);
  useEffect(() => {
    listProjects().then(setList);
  }, []);
  const title = target === 'design' ? '교육과정 재구성' : '교수·학습 과정안';
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-bold">{title}</h1>
        <Button className="ml-auto" variant="primary" onClick={async () => cur && nav(`/${target}/${(await createProject(cur, profile)).id}`)}>
          새 프로젝트로 시작
        </Button>
      </div>
      <p className="text-sm text-slate-500">작업할 프로젝트를 고르세요. 성취기준은 검색·추천 화면에서 프로젝트에 추가할 수 있습니다.</p>
      {list && list.length === 0 && (
        <Empty>
          프로젝트가 없습니다. <Link to="/recommend" className="text-brand-700 underline">교과 융합 추천</Link>에서 조합을 골라 시작해 보세요.
        </Empty>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {list?.map((p) => (
          <Card key={p.id}>
            <Link to={`/${target}/${p.id}`} className="text-lg font-semibold hover:text-brand-700">
              {p.name}
            </Link>
            <div className="text-xs text-slate-500">
              성취기준 {p.standards.length}개 · 마지막 저장 {fmtTime(p.updatedAt)}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
