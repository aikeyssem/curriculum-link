#!/usr/bin/env node
// 교육과정 데이터 독립 검증 도구 (원문 파일 없이도 실행 가능)
// 사용: npm run data:validate        → public/data/curriculum.json 점검
//       node scripts/validate-data.mjs 프로젝트백업.json  → 프로젝트 파일의 성취기준이 실제 데이터에 있는지 점검
//
// 점검 항목: 코드 중복, 코드 형식, 코드↔교과·학년군 일관성, 영역 누락, 출처 누락,
//            원문 대조 상태, 버전(고시본) 혼동, 내용 체계 누락, 프로젝트의 존재하지 않는 성취기준
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/curriculum.json'), 'utf8'));
const problems = [];
const add = (level, msg) => problems.push({ level, msg });

const ABBR = Object.fromEntries(data.subjects.map((s) => [s.abbr, s.id]));
const BAND = { 2: '1-2', 4: '3-4', 6: '5-6' };
const CODE = /^\[(\d)([가-힣]+)(\d{2})-(\d{2})\]$/;
const docs = new Set(data.documents.map((d) => d.id));
const domains = new Set(data.domains.map((d) => d.id));
const gosiIds = new Set(data.gosi.map((g) => g.id));

const seen = new Map();
for (const s of data.standards) {
  const k = `${s.code}@${s.gosi}`;
  if (seen.has(k)) add('error', `코드 중복: ${k}`);
  seen.set(k, s);
  const m = s.code.match(CODE);
  if (!m) {
    add('error', `코드 형식 오류: ${s.code}`);
    continue;
  }
  if (ABBR[m[2]] !== s.subject) add('error', `${s.code}: 코드 교과 약자(${m[2]})와 교과(${s.subject}) 불일치`);
  if (BAND[m[1]] !== s.band) add('error', `${s.code}: 코드 학년군(${m[1]})과 학년군(${s.band}) 불일치`);
  if (!s.domain || !domains.has(s.domainId)) add('error', `${s.code}@${s.gosi}: 영역 누락`);
  if (!docs.has(s.documentId)) add('error', `${s.code}@${s.gosi}: 출처 문서 누락`);
  if (!gosiIds.has(s.gosi)) add('error', `${s.code}: 알 수 없는 고시본 ${s.gosi}`);
  if (!s.text || s.text.length < 8) add('error', `${s.code}@${s.gosi}: 원문 누락/짧음`);
  if (s.verification?.status !== 'verified') add('error', `${s.code}@${s.gosi}: 공식 PDF 원문 대조 미완료`);
  if (!s.verification?.pdfPage) add('warn', `${s.code}@${s.gosi}: PDF 쪽 정보 없음`);
  if (s.documentId && !s.documentId.endsWith('@' + s.gosi)) add('error', `${s.code}: 고시본(${s.gosi})과 출처 문서(${s.documentId}) 버전 혼동`);
  if (s.keyIdeaLink === 'unmatched') add('warn', `${s.code}@${s.gosi}: 내용 체계(핵심 아이디어) 연결 없음`);
}
// 버전 프로필 점검: 프로필마다 교과별로 한 고시본만, 같은 코드가 두 번 나오지 않음
for (const p of data.profiles) {
  const codes = new Set();
  for (const s of data.standards) {
    if (p.subjectGosi[s.subject] !== s.gosi) continue;
    if (codes.has(s.code)) add('error', `프로필 ${p.id}: 코드 ${s.code}가 두 고시본에서 동시에 활성`);
    codes.add(s.code);
  }
  const n = codes.size;
  console.log(`프로필 ${p.label}: 성취기준 ${n}개`);
}
// 내용 체계 누락: 공식 영역 연결 교과인데 내용 체계가 없는 경우
for (const sub of data.subjects) {
  for (const g of sub.gosiAvailable) {
    if (g === '2026-1') continue;
    const n = data.contentSystems.filter((c) => c.subject === sub.id && c.gosi === g).length;
    if (!n) add('error', `${sub.name} ${g}: 내용 체계 누락`);
  }
}

// 프로젝트 파일 점검(선택)
const projFile = process.argv[2];
if (projFile) {
  const p = JSON.parse(fs.readFileSync(projFile, 'utf8'));
  const byId = new Map(data.standards.map((s) => [s.id, s]));
  for (const ps of p.standards ?? []) {
    const s = byId.get(ps.id);
    if (!s) add('error', `[프로젝트] ${ps.code}: 데이터에 존재하지 않는 성취기준(${ps.id})`);
    else {
      if (s.code !== ps.code) add('error', `[프로젝트] ${ps.code}: 코드가 데이터(${s.code})와 다름`);
      if (s.text !== ps.snapshot) add('warn', `[프로젝트] ${ps.code}: 저장된 원문 사본이 현재 데이터와 다름`);
    }
  }
}

const e = problems.filter((x) => x.level === 'error');
const w = problems.filter((x) => x.level === 'warn');
for (const x of problems.slice(0, 200)) console.log(`${x.level === 'error' ? '✗' : '!'} ${x.msg}`);
console.log(`\n성취기준 레코드 ${data.standards.length}개 · 오류 ${e.length} · 경고 ${w.length}`);
process.exit(e.length ? 1 : 0);
