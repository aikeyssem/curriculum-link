// 8종 문서 생성기: 프로젝트 + 공식 교육과정 데이터 → DocModel
import type { Curriculum } from '../data/curriculum';
import { BAND_LABEL } from '../types/curriculum';
import { DETAILED_SECTIONS, type Project } from '../types/project';
import { c, h, type Block, type DocModel } from './model';

export type DocType = 'standards' | 'analysis' | 'fusion' | 'redesign' | 'lessons' | 'plan' | 'assessment' | 'full';
export const DOC_TYPES: { id: DocType; label: string; landscape?: boolean }[] = [
  { id: 'standards', label: '성취기준 목록' },
  { id: 'analysis', label: '교육과정 분석표' },
  { id: 'fusion', label: '교과 융합 비교표' },
  { id: 'redesign', label: '프로젝트 교육과정 재구성표' },
  { id: 'lessons', label: '차시별 지도 계획표', landscape: true },
  { id: 'plan', label: '교수·학습 과정안' },
  { id: 'assessment', label: '평가 계획 및 루브릭' },
  { id: 'full', label: '프로젝트 전체 문서' },
];

const T = (s: string) => (s ?? '').trim();
const or = (s: string, fb = '') => (T(s) ? s : fb);

function sourcesOf(cur: Curriculum, p: Project): string[] {
  const out = new Set<string>();
  for (const ps of p.standards) {
    const s = cur.byId(ps.id);
    if (s) {
      const d = cur.document(s.documentId);
      out.add(`${cur.gosi(s.gosi)?.label} [${d?.book}] ${cur.subjectName(s.subject)}과 교육과정 (${d?.fileName ?? ''})`);
    }
  }
  out.add('출처: 국가교육과정정보센터(NCIC) https://ncic.re.kr — 공공누리 제2유형(출처표시·상업적 이용금지)');
  return [...out];
}

function infoBlock(cur: Curriculum, p: Project): Block {
  const i = p.info;
  return {
    t: 'kv',
    rows: [
      ['프로젝트명', p.name, 'teacher'],
      ['대상 학년', `${i.grade}학년 (${BAND_LABEL[i.grade <= 2 ? '1-2' : i.grade <= 4 ? '3-4' : '5-6']} 성취기준)`, 'teacher'],
      ['중심 교과 / 융합 교과', `${i.centerSubject ? cur.subjectName(i.centerSubject) : '-'} / ${i.subjects.map((s) => cur.subjectName(s)).join(', ') || '-'}`, 'teacher'],
      ['운영 기간 / 총 차시', `${i.periodStart || '-'} ~ ${i.periodEnd || '-'} / ${i.totalHours}차시`, 'teacher'],
      ['프로젝트 주제', i.topic, 'teacher'],
      ['프로젝트 목표', i.goals, 'teacher'],
      ['프로젝트 설명', i.description, 'teacher'],
      ['핵심 질문', i.essentialQuestion, 'teacher'],
    ],
  };
}

function standardsTable(cur: Curriculum, p: Project, withMemo = true): Block {
  return {
    t: 'table',
    widths: withMemo ? [9, 9, 14, 13, 38, 17] : [10, 10, 16, 14, 50],
    head: [[h('교과'), h('학년군'), h('영역'), h('코드'), h('성취기준 [공식]'), ...(withMemo ? [h('교사 메모 [교사]')] : [])]],
    rows: p.standards.map((s) => {
      const real = cur.byId(s.id);
      return [c(cur.subjectName(s.subject)), c(BAND_LABEL[s.band]), c(real?.domain ?? ''), c(s.code, 'official', { bold: true }), c(s.snapshot, 'official'), ...(withMemo ? [c(s.memo, 'teacher')] : [])];
    }),
  };
}


// 1. 성취기준 목록
function docStandards(cur: Curriculum, p: Project): Block[] {
  return [{ t: 'h2', text: '성취기준 목록' }, standardsTable(cur, p), { t: 'p', small: true, text: `총 ${p.standards.length}개 · 성취기준 문구는 공식 원문이며 학년군 단위입니다. 실제 학년·학기 편성은 학교 교육과정에서 확인하십시오.` }];
}

// 2. 교육과정 분석표
function docAnalysis(cur: Curriculum, p: Project): Block[] {
  const blocks: Block[] = [{ t: 'h2', text: '교육과정 분석표' }];
  const subjects = [...new Set(p.standards.map((s) => s.subject))];
  for (const sid of subjects) {
    const list = p.standards.filter((s) => s.subject === sid);
    const reals = list.map((s) => cur.byId(s.id)).filter(Boolean);
    blocks.push({ t: 'h3', text: `${cur.subjectName(sid)}` });
    const rows: ReturnType<typeof c>[][] = [];
    const csIds = [...new Set(reals.map((s) => s!.contentSystemId).filter(Boolean))] as string[];
    rows.push([c('영역', 'label', { bold: true }), c([...new Set(reals.map((s) => s!.domain))].join(', '), 'official')]);
    if (csIds.length) {
      for (const id of csIds) {
        const cs = cur.contentSystem(id)!;
        rows.push([c(`핵심 아이디어\n(${cs.domain})`, 'label', { bold: true }), c(cs.keyIdeas.map((k) => '· ' + k.text).join('\n'), 'official')]);
        const bands = [...new Set(reals.filter((s) => s!.contentSystemId === id).map((s) => s!.band))];
        for (const cat of ['지식·이해', '과정·기능', '가치·태도'] as const) {
          const txt = cs.rows
            .filter((r) => r.category === cat)
            .map((r) => {
              const items = bands.flatMap((b) => (r.elements[b] ?? []).map((x) => x.text));
              return items.length ? `${r.subcategory ? `[${r.subcategory}] ` : ''}${items.join(', ')}` : '';
            })
            .filter(Boolean)
            .join('\n');
          rows.push([c(`${cat}\n(${bands.map((b) => BAND_LABEL[b]).join(', ')})`, 'label', { bold: true }), c(txt || '-', 'official')]);
        }
      }
    } else {
      rows.push([c('핵심 아이디어', 'label', { bold: true }), c(cur.subject(sid)?.keyIdeaLinkNote ?? '연결된 내용 체계 없음(원문 확인 필요)', 'plain')]);
    }
    rows.push([c('성취기준', 'label', { bold: true }), c(list.map((s) => `${s.code} ${s.snapshot}`).join('\n'), 'official')]);
    blocks.push({ t: 'table', widths: [20, 80], rows });
  }
  if (!subjects.length) blocks.push({ t: 'p', text: '프로젝트에 성취기준이 없습니다.' });
  return blocks;
}

// 3. 교과 융합 비교표
function docFusion(cur: Curriculum, p: Project): Block[] {
  return [
    { t: 'h2', text: '교과 융합 비교표' },
    {
      t: 'table',
      widths: [10, 30, 25, 20, 15],
      head: [[h('교과·학년군'), h('성취기준 [공식]'), h('관련 핵심 아이디어 [공식]'), h('관련 내용 요소 [공식]'), h('교사 메모 [교사]')]],
      rows: p.standards.map((s) => {
        const real = cur.byId(s.id);
        const ki = real ? cur.keyIdeasFor(real).map((k) => '· ' + k.text).join('\n') : '';
        const ce = real ? cur.contentElementsFor(real).map((r) => `[${r.category}] ${r.items.join(', ')}`).join('\n') : '';
        return [
          c(`${cur.subjectName(s.subject)}\n${BAND_LABEL[s.band]}`),
          c(`${s.code} ${s.snapshot}`, 'official'),
          c(ki || (real?.keyIdeaLink === 'unit-domain' ? '단원형 영역(1:1 대응 없음)' : '-'), ki ? 'official' : 'plain'),
          c(ce || '-', ce ? 'official' : 'plain'),
          c(s.memo, 'teacher'),
        ];
      }),
    },
    { t: 'h3', text: '교과 간 연계 내용 [교사]' },
    { t: 'p', text: or(p.redesign.crossLinks, '(작성 안 함)'), kind: 'teacher' },
  ];
}

// 4. 프로젝트 교육과정 재구성표
function docRedesign(cur: Curriculum, p: Project): Block[] {
  const r = p.redesign;
  const kiIds = [...new Set(p.standards.map((s) => cur.byId(s.id)?.contentSystemId).filter(Boolean))] as string[];
  const official = kiIds.map((id) => {
    const cs = cur.contentSystem(id)!;
    return `[${cur.subjectName(cs.subject)}·${cs.domain}]\n` + cs.keyIdeas.map((k) => '· ' + k.text).join('\n');
  });
  return [
    { t: 'h2', text: '프로젝트 교육과정 재구성표' },
    infoBlock(cur, p),
    { t: 'h3', text: '성취기준' },
    standardsTable(cur, p, false),
    { t: 'h3', text: '핵심 아이디어: 공식 원문과 재구성' },
    { t: 'table', widths: [50, 50], head: [[h('공식 핵심 아이디어 [공식]'), h('재구성한 핵심 아이디어 [교사]')]], rows: [[c(official.join('\n\n') || '(연결된 공식 핵심 아이디어 없음)', official.length ? 'official' : 'plain'), c(r.keyIdeas, 'teacher')]] },
    { t: 'h3', text: '재구성 내용 [교사]' },
    {
      t: 'kv',
      rows: [
        ['단원(프로젝트) 탐구 질문', r.unitQuestion, 'teacher'],
        ['프로젝트 탐구 질문', r.projectQuestions, 'teacher'],
        ['차시별 탐구 질문', p.lessons.map((l, i) => (T(l.question) ? `${i + 1}. ${l.question}` : '')).filter(Boolean).join('\n'), 'teacher'],
        ['학습 목표', r.learningGoals, 'teacher'],
        ['관련 교과 역량', r.competencies, 'teacher'],
        ['교과 간 연계 내용', r.crossLinks, 'teacher'],
        ['실생활 연계', r.realLife, 'teacher'],
        ['선수 학습', r.prior, 'teacher'],
        ['후속 학습', r.followUp, 'teacher'],
      ],
    },
  ];
}

// 5. 차시별 지도 계획표
function docLessons(cur: Curriculum, p: Project): Block[] {
  let cum = 0;
  const planned = p.lessons.reduce((a, l) => a + (Number(l.hours) || 0), 0);
  return [
    { t: 'h2', text: '차시별 지도 계획표' },
    {
      t: 'table',
      widths: [6, 7, 11, 12, 12, 12, 16, 9, 8, 7],
      head: [[h('차시'), h('교과'), h('차시명'), h('학습 주제\n(탐구 질문)'), h('학습 목표'), h('관련 성취기준'), h('학습 활동'), h('평가 요소'), h('준비물'), h('비고')]],
      rows: p.lessons.map((l) => {
        const a = cum + 1;
        cum += Number(l.hours) || 0;
        return [
          c(l.hours > 1 ? `${a}~${cum}` : String(a), 'plain', { align: 'center' }),
          c(cur.subjectName(l.subject)),
          c(l.title, 'teacher'),
          c([l.topic, T(l.question) ? `(${l.question})` : ''].filter(Boolean).join('\n'), 'teacher'),
          c(l.goal, 'teacher'),
          c(l.standards.map((id) => p.standards.find((s) => s.id === id)?.code ?? '').join('\n'), 'official'),
          c(l.activities, 'teacher'),
          c(l.assessment, 'teacher'),
          c(l.materials, 'teacher'),
          c(l.note, 'teacher'),
        ];
      }),
    },
    { t: 'p', small: true, text: `총 차시 ${p.info.totalHours} / 실제 편성 ${planned}차시${planned !== p.info.totalHours ? ' (불일치 — 확인 필요)' : ''}` },
  ];
}

// 7. 평가 계획 및 루브릭
function docAssessment(_cur: Curriculum, p: Project, onlyIds?: string[]): Block[] {
  const items = onlyIds ? p.assessment.items.filter((a) => onlyIds.includes(a.id)) : p.assessment.items;
  const blocks: Block[] = [
    {
      t: 'table',
      widths: [11, 11, 13, 10, 14, 14, 14, 13],
      head: [
        [h('범주', { rowSpan: 2 }), h('평가 영역', { rowSpan: 2 }), h('평가 요소', { rowSpan: 2 }), h('평가 방법', { rowSpan: 2 }), h('평가 기준', { colSpan: 3 }), h('', {}), h('', {}), h('피드백', { rowSpan: 2 })],
        [h(''), h(''), h(''), h(''), h('상'), h('중'), h('하'), h('')],
      ],
      rows: items.map((a) => [
        c(a.category, 'label', { bold: true }),
        c(a.area, 'teacher'),
        c(a.element + (a.standards.length ? `\n(${a.standards.map((id) => p.standards.find((s) => s.id === id)?.code ?? '').join(', ')})` : ''), 'teacher'),
        c(a.method, 'teacher'),
        c(a.high, 'teacher'),
        c(a.mid, 'teacher'),
        c(a.low, 'teacher'),
        c(a.feedback, 'teacher'),
      ]),
    },
  ];
  if (!items.length) blocks.splice(0, 1, { t: 'p', text: '(평가 항목 없음)' });
  if (!onlyIds && T(p.assessment.feedbackPlan)) blocks.push({ t: 'h3', text: '피드백 계획 [교사]' }, { t: 'p', text: p.assessment.feedbackPlan, kind: 'teacher' });
  return blocks;
}
function graspsBlock(p: Project): Block[] {
  const g = p.grasps;
  if (!g.enabled) return [];
  return [
    { t: 'h3', text: 'GRASPS 수행 과제 설계 [교사]' },
    {
      t: 'kv',
      rows: [
        ['G 목표(Goal)', g.goal, 'teacher'],
        ['R 역할(Role)', g.role, 'teacher'],
        ['A 청중(Audience)', g.audience, 'teacher'],
        ['S 상황(Situation)', g.situation, 'teacher'],
        ['P 수행·결과물(Product)', g.product, 'teacher'],
        ['S 기준(Standards)', g.standards, 'teacher'],
      ],
    },
  ];
}

function surveyBlocks(p: Project): Block[] {
  if (!p.survey.items.length) return [{ t: 'p', text: '(학습자 실태 조사 없음)' }];
  const out: Block[] = [{ t: 'p', small: true, text: `응답 인원 ${p.survey.respondents}명 (개인 식별 정보 없음, 집계만 표기)` }];
  p.survey.items.forEach((it, i) => {
    const sum = it.options.reduce((a, o) => a + (Number(o.count) || 0), 0);
    const base = p.survey.respondents || sum;
    out.push({
      t: 'table',
      widths: [40, 15, 15, 30],
      head: [[h(`${i + 1}. ${it.question || '(문항)'}`, { colSpan: 3, align: 'left' }), h(''), h(''), h('조사 결과 / 수업 설계 반영')]],
      rows: [
        ...it.options.map((o, k) => [
          c(o.label),
          c(`${o.count}명`, 'plain', { align: 'center' }),
          c(base ? `${Math.round(((Number(o.count) || 0) / base) * 1000) / 10}%` : '-', 'plain', { align: 'center' }),
          k === 0 ? c(`[결과] ${it.result}\n[반영] ${it.reflection}`, 'teacher', { rowSpan: it.options.length + 1 }) : c(''),
        ]),
        [c('합계', 'label', { bold: true }), c(`${sum}명`, 'plain', { align: 'center' }), c(base ? `${Math.round((sum / base) * 1000) / 10}%` : '-', 'plain', { align: 'center' }), c('')],
      ],
    });
  });
  return out;
}

// 6. 교수·학습 과정안
function lessonBlocks(cur: Curriculum, p: Project): Block[] {
  const pl = p.plan;
  const H = pl.header;
  const stds = pl.standards.map((id) => p.standards.find((s) => s.id === id)).filter(Boolean);
  const blocks: Block[] = [
    {
      t: 'table',
      widths: [14, 24, 14, 20, 12, 16],
      rows: [
        [c('단원', 'label', { bold: true }), c(H.unit, 'teacher'), c('대상 학급', 'label', { bold: true }), c([H.grade, H.className].filter(Boolean).join(' '), 'teacher'), c('일시', 'label', { bold: true }), c(H.date, 'teacher')],
        [c('차시\n(교과서 쪽수)', 'label', { bold: true }), c([H.lessonNo, H.textbookPages && `(${H.textbookPages})`].filter(Boolean).join(' '), 'teacher'), c('교수·학습 모형', 'label', { bold: true }), c(H.model, 'teacher', { colSpan: 3 }), c(''), c('')],
        [c('교과 역량', 'label', { bold: true }), c(H.competencies, 'teacher', { colSpan: 2 }), c(''), c('영역', 'label', { bold: true }), c(H.domain, 'teacher', { colSpan: 2 }), c('')],
        [c('핵심 아이디어\n(재진술)', 'label', { bold: true }), c(pl.keyIdea, 'teacher', { colSpan: 5 }), c(''), c(''), c(''), c('')],
        [c('성취기준', 'label', { bold: true }), c(stds.map((s) => `${s!.code} ${s!.snapshot}`).join('\n') || '-', 'official', { colSpan: 5 }), c(''), c(''), c(''), c('')],
        [c('탐구 질문', 'label', { bold: true }), c(pl.inquiryQuestion, 'teacher', { colSpan: 5 }), c(''), c(''), c(''), c('')],
        [c('학습 목표', 'label', { bold: true }), c(pl.goal, 'teacher', { colSpan: 5 }), c(''), c(''), c(''), c('')],
        [c('학습 주제', 'label', { bold: true }), c(pl.topic, 'teacher', { colSpan: 5 }), c(''), c(''), c(''), c('')],
        [c('수업자의 의도\n(수업·평가 주안점)', 'label', { bold: true }), c(pl.intent, 'teacher', { colSpan: 5 }), c(''), c(''), c(''), c('')],
      ],
    },
  ];
  if (pl.assessmentIds.length) {
    blocks.push({ t: 'h3', text: '평가 계획' }, ...docAssessment(cur, p, pl.assessmentIds));
  }
  blocks.push({ t: 'h3', text: '교수·학습 활동' });
  blocks.push({
    t: 'table',
    widths: [10, 8, 27, 23, 6, 13, 13],
    head: [
      [h('학습 단계', { rowSpan: 2 }), h('학습 형태', { rowSpan: 2 }), h('교수·학습 활동', { colSpan: 2 }), h(''), h('시간(분)', { rowSpan: 2 }), h('자료(㉶)·유의점(㉲)', { rowSpan: 2 }), h('평가(㉳)', { rowSpan: 2 })],
      [h(''), h(''), h('교사'), h('학생'), h(''), h(''), h('')],
    ],
    rows: pl.activities.map((a) => [
      c(a.stage, 'teacher', { bold: true }),
      c(a.form, 'teacher'),
      c(a.teacher, 'teacher'),
      c(a.student, 'teacher'),
      c(a.time, 'teacher', { align: 'center' }),
      c([T(a.materials) && `㉶ ${a.materials}`, T(a.cautions) && `㉲ ${a.cautions}`].filter(Boolean).join('\n'), 'teacher'),
      c(T(a.assessment) ? `㉳ ${a.assessment}` : '', 'teacher'),
    ]),
  });
  const total = pl.activities.reduce((x, a) => x + (parseInt(a.time) || 0), 0);
  blocks.push({ t: 'p', small: true, text: `활동 시간 합계 ${total}분` });
  return blocks;
}

function docPlan(cur: Curriculum, p: Project): Block[] {
  const pl = p.plan;
  if (pl.mode === 'simple') return [{ t: 'h2', text: '교수·학습 과정안 (간편)' }, ...lessonBlocks(cur, p)];
  const blocks: Block[] = [{ t: 'h2', text: '교수·학습 과정안 (상세)' }];
  let n = 0;
  for (const [k, label] of DETAILED_SECTIONS) {
    if (!pl.sections.includes(k)) continue;
    n++;
    blocks.push({ t: 'h3', text: `${n}. ${label}` });
    const txt = pl.text[k];
    switch (k) {
      case 'unitStandards':
        blocks.push(standardsTable(cur, p, false));
        break;
      case 'unitPlan':
        blocks.push(...docLessons(cur, p).slice(1));
        if (T(txt ?? '')) blocks.push({ t: 'p', text: txt!, kind: 'teacher' });
        break;
      case 'curriculumAnalysis':
        blocks.push(...docAnalysis(cur, p).slice(1));
        if (T(txt ?? '')) blocks.push({ t: 'p', text: txt!, kind: 'teacher' });
        break;
      case 'grasps':
        blocks.push(...(p.grasps.enabled ? graspsBlock(p).slice(1) : [{ t: 'p', text: '(GRASPS 미사용)' } as Block]));
        break;
      case 'rubric':
        blocks.push(...docAssessment(cur, p));
        break;
      case 'learnerAnalysis':
        blocks.push(...surveyBlocks(p));
        if (T(txt ?? '')) blocks.push({ t: 'p', text: txt!, kind: 'teacher' });
        break;
      case 'lesson':
        blocks.push(...lessonBlocks(cur, p));
        break;
      default:
        blocks.push({ t: 'p', text: or(txt ?? '', '(작성 안 함)'), kind: 'teacher' });
    }
  }
  if (!pl.sections.includes('lesson') && n === 0) blocks.push({ t: 'p', text: '(선택한 항목 없음)' });
  return blocks;
}

export function buildDoc(cur: Curriculum, p: Project, type: DocType, orientation?: 'portrait' | 'landscape'): DocModel {
  const meta = DOC_TYPES.find((d) => d.id === type)!;
  let blocks: Block[] = [];
  switch (type) {
    case 'standards':
      blocks = docStandards(cur, p);
      break;
    case 'analysis':
      blocks = docAnalysis(cur, p);
      break;
    case 'fusion':
      blocks = docFusion(cur, p);
      break;
    case 'redesign':
      blocks = docRedesign(cur, p);
      break;
    case 'lessons':
      blocks = docLessons(cur, p);
      break;
    case 'plan':
      blocks = docPlan(cur, p);
      break;
    case 'assessment':
      blocks = [{ t: 'h2', text: '평가 계획 및 루브릭' }, ...docAssessment(cur, p), ...graspsBlock(p)];
      break;
    case 'full':
      blocks = [
        ...docRedesign(cur, p),
        { t: 'pagebreak' },
        ...docAnalysis(cur, p),
        { t: 'pagebreak' },
        ...docFusion(cur, p),
        { t: 'pagebreak' },
        ...docLessons(cur, p),
        { t: 'pagebreak' },
        { t: 'h2', text: '평가 계획 및 루브릭' },
        ...docAssessment(cur, p),
        ...graspsBlock(p),
        { t: 'pagebreak' },
        ...docPlan(cur, p),
      ];
      break;
  }
  return {
    title: `${p.name} — ${meta.label}`,
    subtitle: `${p.info.grade}학년 · 교육과정 버전: ${cur.profile(p.profile).label} · 작성일 ${new Date().toLocaleDateString('ko-KR')}`,
    orientation: orientation ?? 'portrait', // A4 세로 기본(표가 넓은 문서는 화면에서 가로를 고를 수 있음)
    blocks,
    sources: sourcesOf(cur, p),
    legend: true,
  };
}
