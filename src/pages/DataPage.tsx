import { useEffect, useState } from 'react';
import { useApp } from '../state/AppContext';
import { listProjects } from '../store/db';
import { validateProject, type ProjectIssue } from '../store/projects';
import { Badge, Button, Card, Notice } from '../components/ui';
import { LEXICON_VERSION, groups } from '../search/lexicon';

interface Report {
  summary: any;
  issues: { level: string; subject: string | null; gosi: string | null; code: string | null; kind: string; message: string }[];
}

export default function DataPage() {
  const { cur } = useApp();
  const [rep, setRep] = useState<Report | null>(null);
  const [projIssues, setProjIssues] = useState<{ name: string; issues: ProjectIssue[] }[] | null>(null);
  const [lvl, setLvl] = useState<'error' | 'warn' | 'info'>('warn');
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/validation-report.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setRep)
      .catch(() => setRep(null));
  }, []);
  if (!cur) return null;
  const raw = cur.raw;
  const sum: any = raw.summary;
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold">데이터 출처 · 검증</h1>
      <Card>
        <h2 className="mb-2 font-semibold">공식 교육과정 데이터</h2>
        <ul className="ml-4 list-disc space-y-1 text-sm text-slate-700">
          <li>
            {raw.curriculum} · {raw.schoolLevel} · 데이터 버전 {raw.dataVersion} (생성 {String(sum.builtAt).replace('T', ' ')})
          </li>
          <li>{raw.sourceNote}</li>
          <li>{raw.license}</li>
          <li>
            성취기준 수(고시본별): {Object.entries(sum.counts.standardsByGosi).map(([g, n]) => `${cur.gosi(g)?.label ?? g} ${n}개`).join(' · ')}
          </li>
          <li>
            공식 PDF 원문 대조: 일치 {sum.standardStatus.verified ?? 0}개 / 검증 필요 {sum.standardStatus.unverified ?? 0}개
          </li>
        </ul>
        <h3 className="mb-1 mt-4 text-sm font-semibold">고시(버전)</h3>
        <table className="w-full border-collapse text-sm">
          <thead className="bg-slate-50">
            <tr>
              {['고시', '고시일', '구분', '초등 시행'].map((h) => (
                <th key={h} className="border border-slate-200 px-2 py-1 text-left">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {raw.gosi.map((g) => (
              <tr key={g.id}>
                <td className="border border-slate-200 px-2 py-1">
                  <a className="text-brand-700 underline" href={g.noticeUrl} target="_blank" rel="noreferrer">
                    {g.label}
                  </a>
                </td>
                <td className="border border-slate-200 px-2 py-1">{g.date}</td>
                <td className="border border-slate-200 px-2 py-1">{g.kind}</td>
                <td className="border border-slate-200 px-2 py-1">{g.elementaryEffective}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 className="mb-1 mt-4 text-sm font-semibold">버전 프로필(교과별 적용 고시본)</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-xs">
            <thead className="bg-slate-50">
              <tr>
                <th className="border border-slate-200 px-2 py-1 text-left">프로필</th>
                {raw.subjects.map((s) => (
                  <th key={s.id} className="border border-slate-200 px-1 py-1">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {raw.profiles.map((p) => (
                <tr key={p.id}>
                  <td className="border border-slate-200 px-2 py-1">{p.label}</td>
                  {raw.subjects.map((s) => (
                    <td key={s.id} className="border border-slate-200 px-1 py-1 text-center">
                      {p.subjectGosi[s.id] ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3 className="mb-1 mt-4 text-sm font-semibold">원문 파일</h3>
        <ul className="ml-4 list-disc text-xs text-slate-600">
          {raw.documents.map((d) => (
            <li key={d.id}>
              [{d.book}] {cur.gosi(d.gosi)?.label} — {d.fileName} ({d.pages}쪽){' '}
              {d.downloadUrl && (
                <a className="text-brand-700 underline" href={d.downloadUrl} target="_blank" rel="noreferrer">
                  NCIC 내려받기
                </a>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">검증 방법</h2>
        <ul className="ml-4 list-disc space-y-1 text-sm text-slate-700">
          <li>문구는 NCIC 원문 인벤토리(웹 원문)에서 문단·표 구조를 유지해 추출했습니다. 문구를 요약하거나 고치지 않았습니다.</li>
          <li>
            추출한 문구를 <b>해당 고시본 공식 PDF 본문</b>과 대조했습니다. 공백·줄바꿈·가운뎃점·물결표·따옴표·괄호 기호 차이는 무시하고, 낱말과 글자는 모두 같아야 ‘일치’로 판정합니다. <b>코드 형식이 맞는 것만으로는 일치로 보지 않습니다.</b>
          </li>
          <li>웹 원문과 현행 정정본 PDF가 다른 경우(예: 국어 ‘즐겨 있는’ → ‘즐겨 읽는’, 음악 2024-3호 ‘문화유산’ → ‘국가유산’) PDF 문구를 따르고 변경 기록을 남겼습니다.</li>
          <li>웹 원문에서 깨진 기호(？)는 PDF의 같은 자리 기호로 복원했고, 자동 복원이 불가능한 3건은 근거를 적은 수동 복원 목록으로 처리했습니다.</li>
          <li>자체추출 CSV(비공식)는 교차 확인에만 사용했습니다.</li>
          <li>내용 체계표 안의 글은 PDF에서 칸이 섞여 추출되므로 항목 단위 자동 대조율이 낮을 수 있습니다(표 구조는 웹 원문 기준). 자동 대조되지 않은 항목은 화면에 주황색으로 표시합니다.</li>
        </ul>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">미완성 · 한계 (정직하게 알림)</h2>
        <ul className="ml-4 list-disc space-y-1 text-sm text-slate-700">
          <li>
            <Badge color="amber">미완성</Badge> 2026-1호(2028 시행) 통합교과는 성취기준 문구만 PDF와 대조해 넣었고, 해설·적용 시 고려 사항·내용 체계·핵심 아이디어는 아직 구조화하지 않았습니다(웹 원문 미제공).
          </li>
          <li>
            <Badge color="amber">한계</Badge> 사회·과학은 성취기준이 학년군별 단원형 영역으로 제시되어, 내용 체계 영역의 핵심 아이디어와 공식적으로 1:1 연결되지 않습니다.
          </li>
          <li>
            <Badge color="amber">한계</Badge> 2024-3호 반영 교과(사회·음악·영어)의 성격·목표, 교수·학습 및 평가 문단과 해설은 2022-33호 웹 원문 구조를 쓰고, 개정본 PDF와 대조한 결과를 표시합니다.
          </li>
          <li>
            <Badge>범위 밖</Badge> 한국어(별책41), 창의적 체험활동(별책40), 교과별 해설서, 교사용 지도서·교과서, 평가원 성취수준 자료는 이번 버전 데이터에 넣지 않았습니다.
          </li>
          <li>
            <Badge>예정</Badge> HWPX 직접 생성은 추후 확장 기능입니다(현재 DOCX를 한글에서 열어 편집).
          </li>
        </ul>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">추천·검색 데이터 (자체 작성, 공식 아님)</h2>
        <p className="text-sm text-slate-700">
          관련어 사전 {groups.length}개 주제 묶음(버전 {LEXICON_VERSION}). 관련어로 찾은 결과는 일치 근거에 ‘관련어’로 표시하며, 공식 원문에 실제로 그 낱말이 있을 때만 결과가 됩니다.
        </p>
      </Card>

      <Card>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">데이터 검증 보고서</h2>
          {rep && (
            <span className="text-sm text-slate-500">
              오류 {rep.summary.issues.error} · 경고 {rep.summary.issues.warn} · 참고 {rep.summary.issues.info}
            </span>
          )}
          <div className="ml-auto flex gap-1">
            {(['error', 'warn', 'info'] as const).map((l) => (
              <Button key={l} size="sm" variant={lvl === l ? 'primary' : 'secondary'} onClick={() => setLvl(l)}>
                {l === 'error' ? '오류' : l === 'warn' ? '경고' : '참고'}
              </Button>
            ))}
          </div>
        </div>
        {!rep ? (
          <p className="text-sm text-slate-500">보고서를 불러오지 못했습니다.</p>
        ) : (
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full border-collapse text-xs">
              <tbody>
                {rep.issues
                  .filter((i) => i.level === lvl)
                  .map((i, k) => (
                    <tr key={k}>
                      <td className="border border-slate-200 px-1 py-0.5">{i.subject ? cur.subjectName(i.subject) : ''}</td>
                      <td className="border border-slate-200 px-1 py-0.5">{i.gosi}</td>
                      <td className="border border-slate-200 px-1 py-0.5">{i.code}</td>
                      <td className="border border-slate-200 px-1 py-0.5">{i.kind}</td>
                      <td className="border border-slate-200 px-1 py-0.5">{i.message}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {rep.issues.filter((i) => i.level === lvl).length === 0 && <p className="text-sm text-slate-500">해당 항목 없음</p>}
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="font-semibold">내 프로젝트 검증</h2>
          <Button size="sm" className="ml-auto" onClick={async () => setProjIssues((await listProjects()).map((p) => ({ name: p.name, issues: validateProject(cur, p) })))} data-testid="validate-projects">
            검증 실행
          </Button>
        </div>
        <p className="text-sm text-slate-500">프로젝트에 존재하지 않는 성취기준, 저장된 원문과 현재 데이터의 차이, 버전 혼동, 차시 수 불일치를 확인합니다.</p>
        {projIssues && (
          <div className="mt-2 space-y-2">
            {projIssues.length === 0 && <p className="text-sm">프로젝트가 없습니다.</p>}
            {projIssues.map((p, i) => (
              <Notice key={i} kind={p.issues.some((x) => x.level === 'error') ? 'err' : p.issues.length ? 'warn' : 'ok'}>
                <b>{p.name}</b>: {p.issues.length ? p.issues.map((x) => x.message).join(' / ') : '문제 없음'}
              </Notice>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
