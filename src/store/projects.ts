import { useCallback, useEffect, useRef, useState } from 'react';
import type { Curriculum } from '../data/curriculum';
import type { ProfileId, Standard } from '../types/curriculum';
import { emptyProject, migrateProject, uid, type Project, type ProjectStandard } from '../types/project';
import { getProject, listProjects, putProject } from './db';
import { track } from '../telemetry/client';

export function toProjectStandard(s: Standard, memo = ''): ProjectStandard {
  return { id: s.id, code: s.code, subject: s.subject, gosi: s.gosi, band: s.band, snapshot: s.text, memo };
}

export async function createProject(cur: Curriculum, profile: ProfileId, opts: { name?: string; standards?: Standard[]; grade?: number; origin?: Project['origin']; topic?: string; memos?: Record<string, string> } = {}) {
  const p = emptyProject(cur.raw.dataVersion, profile, opts.name || '새 프로젝트');
  if (opts.grade) p.info.grade = opts.grade;
  if (opts.topic) p.info.topic = opts.topic;
  if (opts.origin) p.origin = opts.origin;
  if (opts.standards?.length) {
    p.standards = opts.standards.map((s) => toProjectStandard(s, opts.memos?.[s.id] ?? ''));
    const subs = [...new Set(opts.standards.map((s) => s.subject))];
    p.info.subjects = subs;
    p.info.centerSubject = subs[0];
    p.plan.standards = p.standards.slice(0, 1).map((s) => s.id);
  }
  await putProject(p);
  track('project_create', { subjects: p.info.subjects, standardCodes: p.standards.map((s) => s.code), comboType: opts.origin?.type, comboSubjects: p.info.subjects });
  return p;
}

export async function addStandardsToProject(projectId: string, stds: Standard[], memos: Record<string, string> = {}) {
  const p = await getProject(projectId);
  if (!p) throw new Error('프로젝트를 찾을 수 없습니다.');
  let added = 0;
  for (const s of stds) {
    if (p.standards.some((x) => x.id === s.id)) continue;
    p.standards.push(toProjectStandard(s, memos[s.id] ?? ''));
    if (!p.info.subjects.includes(s.subject)) p.info.subjects.push(s.subject);
    added++;
  }
  if (!p.info.centerSubject && p.info.subjects.length) p.info.centerSubject = p.info.subjects[0];
  p.updatedAt = new Date().toISOString();
  await putProject(p);
  track('project_save', { standardCodes: stds.map((s) => s.code), subjects: p.info.subjects });
  return { project: p, added };
}

export async function duplicateProject(p: Project) {
  const copy: Project = JSON.parse(JSON.stringify(p));
  copy.id = uid();
  copy.name = `${p.name} (복사본)`;
  copy.createdAt = copy.updatedAt = new Date().toISOString();
  await putProject(copy);
  return copy;
}

export function exportProjectJson(p: Project): Blob {
  const payload = { ...p, exportedAt: new Date().toISOString(), note: '교육과정 LINK 프로젝트 백업 파일입니다. 이 파일을 [내 프로젝트 > JSON 불러오기]로 복원할 수 있습니다.' };
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
}

export async function importProjectJson(text: string, dataVersion: string): Promise<Project> {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('JSON 형식이 올바르지 않습니다.');
  }
  const p = migrateProject(obj, dataVersion);
  const existing = await listProjects();
  if (existing.some((x) => x.id === p.id)) {
    p.id = uid();
    p.name = `${p.name} (불러옴)`;
  }
  p.updatedAt = new Date().toISOString();
  await putProject(p);
  return p;
}

export interface ProjectIssue {
  level: 'error' | 'warn';
  message: string;
}
/** 프로젝트 검증: 존재하지 않는 성취기준, 원문 사본 불일치, 버전 혼동, 차시 수 */
export function validateProject(cur: Curriculum, p: Project): ProjectIssue[] {
  const out: ProjectIssue[] = [];
  const prof = cur.profile(p.profile);
  for (const s of p.standards) {
    const real = cur.byId(s.id);
    if (!real) {
      out.push({ level: 'error', message: `${s.code}: 현재 교육과정 데이터에 존재하지 않는 성취기준입니다(고시 ${s.gosi}).` });
      continue;
    }
    if (real.code !== s.code) out.push({ level: 'error', message: `${s.code}: 코드가 데이터(${real.code})와 다릅니다.` });
    if (real.text !== s.snapshot) out.push({ level: 'warn', message: `${s.code}: 저장된 원문 사본이 현재 데이터와 다릅니다(데이터 갱신됨). 성취기준을 다시 불러오세요.` });
    if (prof.subjectGosi[s.subject] && prof.subjectGosi[s.subject] !== s.gosi)
      out.push({ level: 'warn', message: `${s.code}: 프로젝트 버전(${prof.label})과 다른 고시본(${cur.gosi(s.gosi)?.label})의 성취기준입니다.` });
    if (real.verification.status !== 'verified') out.push({ level: 'warn', message: `${s.code}: 공식 원문 대조가 완료되지 않은 성취기준입니다.` });
  }
  const ids = new Set(p.standards.map((s) => s.id));
  p.lessons.forEach((l, i) =>
    l.standards.forEach((sid) => {
      if (!ids.has(sid)) out.push({ level: 'warn', message: `${i + 1}행 차시가 프로젝트에 없는 성취기준(${cur.byId(sid)?.code ?? sid})을 참조합니다.` });
    }),
  );
  const planned = p.lessons.reduce((a, l) => a + (Number(l.hours) || 0), 0);
  if (p.lessons.length && p.info.totalHours && planned !== p.info.totalHours)
    out.push({ level: 'warn', message: `총 차시(${p.info.totalHours})와 실제 편성 차시(${planned})가 다릅니다.` });
  return out;
}

/** 프로젝트 편집 훅: 변경 후 0.8초 뒤 자동 저장, 마지막 저장 시각 제공 */
export function useProject(id: string | undefined) {
  const [project, setProject] = useState<Project | null>(null);
  const [status, setStatus] = useState<'loading' | 'saved' | 'saving' | 'dirty' | 'missing' | 'error'>('loading');
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const latest = useRef<Project | null>(null);

  useEffect(() => {
    if (!id) {
      setStatus('missing');
      return;
    }
    setStatus('loading');
    getProject(id).then((p) => {
      if (!p) return setStatus('missing');
      setProject(p);
      latest.current = p;
      setSavedAt(p.updatedAt);
      setStatus('saved');
    });
  }, [id]);

  const flush = useCallback(async () => {
    if (!latest.current) return;
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    setStatus('saving');
    try {
      await putProject(latest.current);
      setSavedAt(latest.current.updatedAt);
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  }, []);

  const update = useCallback(
    (fn: (p: Project) => void) => {
      setProject((prev) => {
        if (!prev) return prev;
        const next: Project = JSON.parse(JSON.stringify(prev));
        fn(next);
        next.updatedAt = new Date().toISOString();
        latest.current = next;
        return next;
      });
      setStatus('dirty');
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 800);
    },
    [flush],
  );

  // 화면을 떠날 때 저장
  useEffect(() => {
    const h = () => {
      if (timer.current && latest.current) putProject(latest.current);
    };
    window.addEventListener('beforeunload', h);
    return () => {
      window.removeEventListener('beforeunload', h);
      if (timer.current && latest.current) putProject(latest.current);
    };
  }, []);

  return { project, update, status, savedAt, flush };
}
