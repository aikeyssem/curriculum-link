import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../state/AppContext';
import { listProjects } from '../store/db';
import type { Project } from '../types/project';
import { Button, Card, fmtTime, Input, Notice, Select } from '../components/ui';

export default function HomePage() {
  const { cur, profile } = useApp();
  const nav = useNavigate();
  const [grade, setGrade] = useState(5);
  const [kw, setKw] = useState('');
  const [recent, setRecent] = useState<Project[]>([]);
  useEffect(() => {
    listProjects().then((p) => setRecent(p.slice(0, 4)));
  }, []);
  if (!cur) return null;
  const prof = cur.profile(profile);
  const n = cur.standards(profile).length;
  const band = grade <= 2 ? '1-2' : grade <= 4 ? '3-4' : '5-6';
  const go = (where: 'search' | 'recommend') => {
    const q = new URLSearchParams();
    if (kw.trim()) q.set('q', kw.trim());
    if (where === 'search') q.set('band', band);
    else q.set('grade', String(grade));
    if (where === 'recommend') q.set('run', '1');
    nav(`/${where}?${q.toString()}`);
  };
  const examples = ['기후 위기', '우리 지역', '건강한 생활', '인공지능', '세계 여러 나라', '안전'];
  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-gradient-to-br from-brand-50 via-white to-leaf-50 px-5 py-8 sm:px-10">
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">학년과 주제만 정하면, 교과를 잇는 성취기준을 찾아 드립니다</h1>
        <p className="mt-2 text-slate-600">2022 개정 교육과정 공식 원문({prof.label}, 초등 성취기준 {n}개)을 브라우저에서 바로 검색하고, 교과 융합 조합을 탐색하고, 프로젝트 수업과 과정안까지 작성하세요.</p>
        <form
          className="mt-6 grid gap-2 sm:grid-cols-[120px_1fr_auto_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            go('recommend');
          }}
        >
          <Select aria-label="학년" value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((g) => (
              <option key={g} value={g}>
                {g}학년
              </option>
            ))}
          </Select>
          <Input aria-label="주제 또는 키워드" placeholder="프로젝트 주제나 키워드 (예: 기후 위기)" value={kw} onChange={(e) => setKw(e.target.value)} data-testid="home-keyword" />
          <Button type="button" onClick={() => go('search')} data-testid="home-search">
            교육과정 검색
          </Button>
          <Button type="submit" variant="primary" data-testid="home-recommend">
            교과 융합 추천
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="text-slate-500">예시:</span>
          {examples.map((e) => (
            <button key={e} className="rounded-full border border-slate-300 bg-white px-3 py-0.5 text-slate-600 hover:border-brand-400" onClick={() => setKw(e)}>
              {e}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">{grade}학년을 고르면 {band.replace('-', '~')}학년군 성취기준을 찾습니다. 실제 학기 편성은 학교 교육과정에서 확인하세요.</p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          { to: '/search', t: '교육과정 검색', d: '성취기준·핵심 아이디어·내용 체계를 띄어쓰기 상관없이 검색하고, 공식 원문과 출처를 확인합니다.' },
          { to: '/recommend', t: '교과 융합 추천', d: '키워드로 여러 교과 조합을 찾거나, 성취기준 하나에서 함께 쓸 다른 교과 성취기준을 찾습니다.' },
          { to: '/projects', t: '프로젝트 설계·과정안', d: '선택한 성취기준으로 재구성표·차시 계획·평가·과정안을 만들고 DOCX·PDF로 내려받습니다.' },
        ].map((c) => (
          <Link key={c.to} to={c.to} className="block rounded-xl border border-slate-200 p-5 transition hover:border-brand-300 hover:shadow">
            <div className="text-lg font-semibold text-brand-700">{c.t}</div>
            <p className="mt-1 text-sm text-slate-600">{c.d}</p>
          </Link>
        ))}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">최근 프로젝트</h2>
            <Link to="/projects" className="text-sm text-brand-700">
              모두 보기
            </Link>
          </div>
          {recent.length ? (
            <ul className="divide-y divide-slate-100">
              {recent.map((p) => (
                <li key={p.id} className="flex items-center justify-between py-2 text-sm">
                  <Link to={`/design/${p.id}`} className="font-medium text-slate-800 hover:text-brand-700">
                    {p.name}
                  </Link>
                  <span className="text-xs text-slate-400">{fmtTime(p.updatedAt)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">아직 프로젝트가 없습니다. 추천 결과나 검색 결과에서 프로젝트를 만들어 보세요.</p>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">이용 전 알아 두세요</h2>
          <ul className="ml-4 list-disc space-y-1 text-sm text-slate-600">
            <li>성취기준 문구는 NCIC 공식 원문에서 가져와 원문 PDF와 대조했습니다. 화면의 파란 상자가 공식 원문입니다.</li>
            <li>추천 조합명·탐구 질문·활동 방향은 규칙에 따라 만든 <b>예시</b>입니다. 생성형 AI가 아니며, 교육적 타당성은 선생님이 판단하세요.</li>
            <li>작성한 프로젝트는 이 브라우저에만 저장됩니다. 브라우저 데이터를 지우면 사라질 수 있으니 JSON 백업을 권장합니다.</li>
          </ul>
          <Notice className="mt-3">
            현재 교육과정 버전: <b>{prof.label}</b> — 화면 아래에서 바꿀 수 있습니다.
          </Notice>
        </Card>
      </section>
    </div>
  );
}
