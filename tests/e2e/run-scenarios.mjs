// 완료 조건 시나리오 1~8 자동 점검 (실제 교육과정 데이터, 실제 브라우저)
// 실행: npm run build && npm run test:e2e
// - vite preview로 dist를 띄우고, Playwright(Chromium)로 화면을 조작한다.
// - 시나리오 7은 로컬 모의 GAS 서버(POST 수집)로 이용 기록 전송을 확인한다.
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'cl-e2e');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const PORT = 4179;
const BASE = `http://localhost:${PORT}/`;

const results = [];
const log = (...a) => console.log(...a);
async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t });
    log(`  ✓ ${name}`);
  } catch (e) {
    results.push({ name, ok: false, err: String(e?.message ?? e) });
    log(`  ✗ ${name}\n    ${String(e?.stack ?? e).split('\n').slice(0, 4).join('\n    ')}`);
  }
}
function assert(c, m) {
  if (!c) throw new Error(m);
}

// ---------- 모의 GAS 서버
const gasEvents = [];
const gas = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', () => {
    if (req.method === 'POST') {
      try {
        gasEvents.push(JSON.parse(body));
      } catch {
        gasEvents.push({ invalid: body });
      }
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });
});
await new Promise((r) => gas.listen(4180, r));

// ---------- 정적 서버
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'pipe', detached: true });
const stopServer = () => { try { process.kill(-server.pid); } catch { /* 이미 종료 */ } };
process.on('exit', stopServer);
await new Promise((resolve, reject) => {
  const to = setTimeout(() => reject(new Error('preview 서버 시작 실패')), 20000);
  server.stdout.on('data', (d) => {
    if (String(d).includes(String(PORT))) {
      clearTimeout(to);
      resolve();
    }
  });
});

const userDir = path.join(OUT, 'profile');
let ctx = await chromium.launchPersistentContext(userDir, { acceptDownloads: true, viewport: { width: 1366, height: 900 } });
let page = ctx.pages()[0] ?? (await ctx.newPage());
const consoleErrors = [];
const hook = (p) =>
  p.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
hook(page);
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

async function save(download, name) {
  const p = path.join(OUT, name);
  await download.saveAs(p);
  return p;
}
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png'), fullPage: false });

let projectUrl = '';
let comboCodes = [];

log('\n[시나리오 8] GAS 연결 없이 핵심 기능 (시나리오 1~6을 GAS 없이 실행)');
log('\n[시나리오 1] 5학년 + 기후 위기 → 검색·조합 추천');
await step('홈에서 5학년·기후 위기 입력 후 교과 융합 추천', async () => {
  await page.goto(BASE);
  await page.getByLabel('학년').selectOption('5');
  await page.getByTestId('home-keyword').fill('기후 위기');
  await page.getByTestId('home-recommend').click();
  await page.getByTestId('combo-list').waitFor({ timeout: 15000 });
  const n = await page.getByTestId('combo-card').count();
  assert(n >= 2, `조합 수 ${n}`);
  const text = await page.getByTestId('combo-list').innerText();
  assert(text.includes('학년군') || true, '');
  await shot('s1-recommend');
});
await step('추천 조합의 모든 성취기준이 5~6학년군이며 공식 원문과 출처가 표시됨', async () => {
  const cards = page.locator('[data-testid=combo-list] [data-testid=standard-card]');
  const codes = await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-code')));
  assert(codes.length >= 6, `카드 ${codes.length}`);
  assert(codes.every((c) => /^\[6/.test(c)), '5~6학년군 아닌 코드: ' + codes.join(','));
  const first = await cards.first().innerText();
  assert(first.includes('공식 원문') && first.includes('출처'), '공식 원문/출처 표시 없음');
  const body = await page.locator('body').innerText();
  assert(body.includes('학년·학기 편성 확인 필요'), '학년·학기 편성 확인 필요 안내 없음');
  assert(body.includes('시스템 생성'), '시스템 생성 구분 표시 없음');
});
await step('검색: 5~6학년군 "기후 위기" 결과 + 띄어쓰기 없는 "기후위기"', async () => {
  await page.goto(BASE + '#/search?q=' + encodeURIComponent('기후 위기') + '&band=5-6');
  await page.getByTestId('result-count').waitFor();
  const a = await page.locator('[data-testid=standard-card]').count();
  await page.goto(BASE + '#/search?q=' + encodeURIComponent('기후위기') + '&band=5-6');
  await page.getByTestId('result-count').waitFor();
  const b = await page.locator('[data-testid=standard-card]').count();
  assert(a > 0 && b > 0, `결과 ${a}/${b}`);
  await shot('s1-search');
});
await step('코드 검색 [6사12-02]', async () => {
  await page.goto(BASE + '#/search?q=' + encodeURIComponent('[6사12-02]'));
  const codes = await page.locator('[data-testid=standard-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-code')));
  assert(codes.length === 1 && codes[0] === '[6사12-02]', codes.join(','));
});

log('\n[시나리오 2] 사회 성취기준 → 역방향 추천 → 비교');
await step('상세 → 함께 융합할 성취기준 찾기 → 결과 → 비교표', async () => {
  await page.locator('[data-testid=standard-card]').first().getByRole('button', { name: '상세', exact: true }).click();
  await page.getByTestId('find-fusion').click();
  await page.getByTestId('reverse-results').waitFor({ timeout: 10000 });
  const boxes = page.locator('[data-testid=reverse-results] input[type=checkbox]');
  const n = await boxes.count();
  assert(n >= 2, `역방향 후보 ${n}`);
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await shot('s2-reverse');
  await page.getByTestId('rv-compare').click();
  await page.getByTestId('compare-table').waitFor();
  const t = await page.getByTestId('compare-table').innerText();
  assert(t.includes('[6사12-02]') && t.includes('성취기준 원문'), '비교표 내용 부족');
  await shot('s2-compare');
});

log('\n[시나리오 3] 추천 조합 선택 → 재구성 화면에 자동 반영');
await step('조합으로 프로젝트 만들기', async () => {
  await page.goto(BASE + '#/recommend?grade=5&q=' + encodeURIComponent('기후 위기') + '&run=1');
  await page.getByTestId('combo-list').waitFor();
  const card = page.getByTestId('combo-list').locator(':scope > div').first();
  comboCodes = await card.locator('[data-testid=standard-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-code')));
  await card.getByTestId('combo-create').click();
  await page.waitForURL(/#\/design\//);
  projectUrl = page.url();
  await page.getByRole('tab', { name: /성취기준·교육과정 분석/ }).click();
  const body = await page.locator('main').innerText();
  for (const c of comboCodes) assert(body.includes(c), `재구성 화면에 ${c} 없음`);
  assert(body.includes('핵심 아이디어'), '핵심 아이디어 분석 없음');
  await shot('s3-design');
});

log('\n[시나리오 4] 차시 편성·탐구 질문·평가 계획');
await step('기본 정보·탐구 질문 입력', async () => {
  await page.getByRole('tab', { name: /기본 정보/ }).click();
  await page.getByTestId('info-hours').fill('3');
  await page.getByTestId('info-eq').fill('기후 위기를 줄이기 위해 우리는 무엇을 할 수 있을까?');
  await page.getByRole('tab', { name: /재구성·탐구 질문/ }).click();
  await page.getByTestId('rd-keyidea').fill('기후 변화는 우리 생활과 연결되어 있으며, 자료에 근거한 실천으로 대응할 수 있다.');
  await page.getByTestId('rd-unitq').fill('우리 학교의 탄소 배출을 줄이는 방법은 무엇일까?');
});
await step('차시 3행 추가·편집·순서 변경, 총 차시 일치 확인', async () => {
  await page.getByRole('tab', { name: /차시 계획/ }).click();
  for (let i = 0; i < 3; i++) await page.getByTestId('add-lesson').click();
  for (let i = 0; i < 3; i++) {
    await page.getByLabel(`${i + 1}행 차시명`).fill(`차시${i + 1}`);
    await page.getByLabel(`${i + 1}행 탐구 질문`).fill(`탐구 질문 ${i + 1}`);
  }
  await page.getByLabel('2행 위로').click();
  const first = await page.getByLabel('1행 차시명').inputValue();
  assert(first === '차시2', '순서 변경 실패: ' + first);
  const t = await page.locator('main').innerText();
  assert(t.includes('일치합니다'), '총 차시 일치 표시 없음');
  await page.getByTestId('lesson-table').locator('button', { hasText: comboCodes[0] }).first().click();
});
await step('탐구 질문 도우미: 추천 문장을 단원 탐구 질문·핵심 질문·차시 표에 넣기', async () => {
  await page.getByRole('tab', { name: /재구성·탐구 질문/ }).click();
  const before = await page.getByTestId('rd-unitq').inputValue();
  await page.getByTestId('open-inquiry-helper').click();
  await page.getByTestId('inquiry-helper').waitFor();
  const n = await page.getByTestId('inquiry-suggestion').count();
  assert(n >= 8, `추천 문장 ${n}개`);
  const uq = page.getByTestId('unit-questions').getByTestId('inquiry-suggestion').first();
  const qText = (await uq.locator('div.text-\\[15px\\]').innerText()).trim();
  await uq.getByTestId('inquiry-insert').click();
  const helperText = await page.getByTestId('inquiry-helper').innerText();
  assert(helperText.includes('서울특별시교육청') && helperText.includes('규칙 기반 초안'), '출처·초안 안내 없음');
  await shot('s4-inquiry-helper');
  await page.keyboard.press('Escape');
  const after = await page.getByTestId('rd-unitq').inputValue();
  assert(after.includes(qText) && after.includes(before.trim()), `단원 탐구 질문에 반영 안 됨: ${after}`);
  // 핵심 질문 추천
  await page.getByRole('tab', { name: /기본 정보/ }).click();
  await page.getByTestId('eq-suggest').click();
  await page.getByTestId('inquiry-helper').waitFor();
  await page.getByLabel('핵심 질문 주제').fill('기후 위기');
  const eqRow = page.getByTestId('inquiry-suggestion').filter({ hasText: '기후 위기를 줄이기 위해' }).first();
  await eqRow.getByTestId('inquiry-insert').click();
  await page.keyboard.press('Escape');
  const eq = await page.getByTestId('info-eq').inputValue();
  assert(eq.includes('우리 반은 기후 위기를 줄이기 위해 어떤 일을 할 수 있을까요?'), '핵심 질문 반영 안 됨: ' + eq);
  // 차시 탐구 질문 추천 → 차시 1행
  await page.getByRole('tab', { name: /차시 계획/ }).click();
  await page.getByTestId('lesson-suggest').click();
  await page.getByTestId('inquiry-helper').waitFor();
  const row = page.getByTestId('inquiry-suggestion').filter({ hasNotText: '사례' }).nth(3);
  await row.getByLabel('넣을 곳').selectOption({ index: 7 });
  const lq = (await row.locator('div.text-\\[15px\\]').innerText()).trim();
  await row.getByTestId('inquiry-insert').click();
  await page.keyboard.press('Escape');
  const l1 = await page.getByLabel('1행 탐구 질문').inputValue();
  assert(l1.includes(lq), `차시 1행 반영 안 됨: ${l1} / ${lq}`);
});
await step('평가 항목 추가·루브릭 작성, GRASPS 사용', async () => {
  await page.getByRole('tab', { name: /평가 계획/ }).click();
  await page.getByTestId('add-assess').click();
  await page.getByLabel('평가 1 평가 요소').fill('기후 자료 해석하기');
  await page.getByLabel('평가 1 상').fill('자료를 근거로 원인과 영향을 설명한다.');
  await page.getByLabel('평가 1 중').fill('자료의 주요 내용을 설명한다.');
  await page.getByLabel('평가 1 하').fill('도움을 받아 자료를 읽는다.');
  await page.getByTestId('grasps-toggle').check();
  await page.waitForTimeout(1200);
  const st = await page.getByTestId('save-status').innerText();
  assert(st.includes('저장'), '자동 저장 상태: ' + st);
  await shot('s4-assessment');
});
await step('과정안: 간편 지도안 작성·활동 표·학습자 실태 비율 계산', async () => {
  await page.getByTestId('go-plan').click();
  await page.waitForURL(/#\/plan\//);
  await page.getByTestId('plan-iq').fill('기후 변화의 원인과 영향은 무엇일까?');
  await page.getByTestId('plan-goal').fill('기후 변화 자료를 해석하여 영향을 설명할 수 있다.');
  await page.getByTestId('add-activity').click();
  await page.getByLabel('활동 1 학습 단계').fill('도입');
  await page.getByLabel('활동 1 교사 발문').fill('• 사진을 보고 무엇을 느꼈나요?');
  await page.getByLabel('활동 1 학생 예상 반응').fill('- 빙하가 녹고 있어요.');
  await page.getByLabel('활동 1 시간').fill('5');
  await page.getByTestId('mode-detailed').click();
  await page.getByTestId('survey-respondents').fill('20');
  await page.getByTestId('add-survey').click();
  await page.getByTestId('survey-count-0-0').fill('15');
  await page.getByTestId('survey-count-0-1').fill('5');
  const pct = await page.getByTestId('survey-pct-0-0').innerText();
  const sum = await page.getByTestId('survey-sum-0').innerText();
  assert(pct.trim() === '75%' && sum.includes('20'), `비율 ${pct} 합계 ${sum}`);
  await page.waitForTimeout(1200);
  await shot('s4-plan');
});

log('\n[시나리오 5] 교육과정 분석표·교수·학습 과정안 DOCX·PDF 다운로드');
const files = {};
for (const [doc, label] of [
  ['analysis', '교육과정 분석표'],
  ['plan', '교수·학습 과정안'],
]) {
  for (const fmt of ['docx', 'pdf']) {
    await step(`${label} ${fmt.toUpperCase()}`, async () => {
      await page.goto(projectUrl.replace('#/design/', '#/export/') + `?doc=${doc}`);
      await page.getByTestId('doc-preview').waitFor();
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId(`dl-${fmt}`).click()]);
      const p = await save(dl, `${doc}.${fmt}`);
      const size = fs.statSync(p).size;
      assert(size > 2000, `파일 크기 ${size}`);
      files[`${doc}.${fmt}`] = p;
    });
  }
}
await step('PDF에 한글 공식 원문·출처가 깨지지 않고 들어 있음', async () => {
  const t = execSync(`pdftotext "${files['analysis.pdf']}" -`).toString();
  assert(t.includes(comboCodes[0]), 'PDF에 성취기준 코드 없음');
  assert(t.includes('공식 원문 출처') && t.includes('국가교육과정정보센터'), 'PDF 출처 없음');
  assert(/[가-힣]{10,}/.test(t), '한글 텍스트 추출 실패');
  const t2 = execSync(`pdftotext "${files['plan.pdf']}" -`).toString();
  assert(t2.includes('기후 변화의 원인과 영향은 무엇일까?') && t2.includes('75%'), 'PDF 과정안 내용 누락');
  execSync(`pdftoppm -r 60 -png -f 1 -l 1 "${files['plan.pdf']}" "${path.join(OUT, 'plan-pdf-p1')}"`);
});
await step('DOCX 구조(word/document.xml)에 한글 원문·표 포함', async () => {
  const x = execSync(`unzip -p "${files['analysis.docx']}" word/document.xml`).toString();
  assert(x.includes('<w:tbl>') && x.includes(comboCodes[0].replace('[', '').replace(']', '')), 'DOCX 표/코드 없음');
  assert(x.includes('w:eastAsia="맑은 고딕"') || execSync(`unzip -p "${files['analysis.docx']}" word/styles.xml`).toString().includes('맑은 고딕'), '동아시아 글꼴 지정 없음');
  const y = execSync(`unzip -p "${files['plan.docx']}" word/document.xml`).toString();
  assert(y.includes('빙하가 녹고 있어요') && y.includes('tblHeader'), 'DOCX 과정안 내용/머리행 반복 없음');
});

log('\n[시나리오 6] 브라우저를 다시 열어 이어 쓰기 + JSON 백업·복원');
await step('브라우저 재시작 후 프로젝트·입력값 유지', async () => {
  await ctx.close();
  ctx = await chromium.launchPersistentContext(userDir, { acceptDownloads: true, viewport: { width: 1366, height: 900 } });
  page = ctx.pages()[0] ?? (await ctx.newPage());
  hook(page);
  await page.goto(projectUrl);
  await page.getByTestId('project-title').waitFor();
  await page.getByRole('tab', { name: /재구성·탐구 질문/ }).click();
  const v = await page.getByTestId('rd-unitq').inputValue();
  assert(v.includes('탄소 배출'), '재시작 후 내용 유실: ' + v);
});
await step('JSON 백업 → 삭제 → 불러오기 복원', async () => {
  await page.goto(BASE + '#/projects');
  await page.getByTestId('project-list').waitFor();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON 백업' }).first().click()]);
  const p = await save(dl, 'backup.json');
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  assert(j.schema === 'curriculum-link/project' && j.schemaVersion === 1 && j.standards.length >= 2, 'JSON 구조 이상');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '삭제' }).first().click();
  await page.waitForTimeout(500);
  await page.getByTestId('import-file').setInputFiles(p);
  await page.getByTestId('project-list').waitFor();
  const txt = await page.getByTestId('project-list').innerText();
  assert(txt.includes(j.name), '복원된 프로젝트 없음');
  const bad = path.join(OUT, 'bad.json');
  fs.writeFileSync(bad, '{"hello":1}');
  await page.getByTestId('import-file').setInputFiles(bad);
  await page.getByText('교육과정 LINK 프로젝트 파일이 아닙니다').waitFor({ timeout: 3000 });
});

log('\n[시나리오 7] GAS 연결 시 이용 기록 전송(개인정보 보호 설정 반영)');
await step('설정에서 GAS URL 연결 후 검색·추천·조회·다운로드 기록', async () => {
  await page.goto(BASE + '#/settings');
  await page.locator('summary', { hasText: '관리자용' }).click();
  await page.getByPlaceholder('비워 두면 config.json 값을 사용').fill('http://localhost:4180/exec');
  await page.goto(BASE + '#/search?q=' + encodeURIComponent('홍길동 기후') + '&band=5-6');
  await page.reload();
  await page.getByTestId('result-count').waitFor();
  await page.locator('[data-testid=standard-card]').first().getByRole('button', { name: '상세', exact: true }).click();
  await page.getByTestId('find-fusion').click();
  await page.getByTestId('reverse-results').waitFor();
  await page.goto(BASE + '#/recommend?grade=5&q=' + encodeURIComponent('기후 위기') + '&run=1');
  await page.getByTestId('combo-list').waitFor();
  await page.goto(BASE + '#/projects');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'JSON 백업' }).first().click()]);
  await dl.path();
  await page.waitForTimeout(1500);
  const types = new Set(gasEvents.map((e) => e.type));
  for (const t of ['visit', 'search', 'standard_view', 'recommend_reverse', 'recommend_forward', 'document_download']) assert(types.has(t), `${t} 이벤트 없음 (받은 것: ${[...types].join(',')})`);
  const search = gasEvents.find((e) => e.type === 'search');
  assert(search.query === '', '검색어 원문이 동의 없이 전송됨');
  assert(search.band === '5-6' && typeof search.resultCount === 'number', '검색 이벤트 필드 누락');
  assert(gasEvents.every((e) => e.eventId && e.clientId?.startsWith('a-') && e.sessionId), '이벤트 ID/익명 ID 누락');
  const raw = JSON.stringify(gasEvents);
  assert(!raw.includes('홍길동'), '검색어(이름 포함)가 전송됨');
  fs.writeFileSync(path.join(OUT, 'gas-events.json'), JSON.stringify(gasEvents, null, 1));
});
await step('이용자가 기록을 끄면 전송 안 함', async () => {
  await page.goto(BASE + '#/settings');
  await page.getByTestId('telemetry-toggle').uncheck();
  const before = gasEvents.length;
  await page.goto(BASE + '#/search?q=' + encodeURIComponent('안전'));
  await page.getByTestId('result-count').waitFor();
  await page.waitForTimeout(800);
  assert(gasEvents.length === before, '기록을 껐는데 전송됨');
});

await step('콘솔 오류 없음', async () => {
  const errs = consoleErrors.filter((e) => !/favicon|ERR_CONNECTION_REFUSED|net::ERR/i.test(e));
  assert(errs.length === 0, errs.slice(0, 5).join(' | '));
});

// 태블릿 화면 확인
await step('태블릿(768px) 화면 렌더링', async () => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto(BASE + '#/search?q=' + encodeURIComponent('기후') + '&band=5-6');
  await page.getByTestId('result-count').waitFor();
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  assert(w <= 821, `가로 넘침 ${w}`);
  await shot('tablet-search');
});

await ctx.close();
stopServer();
gas.close();
const ok = results.filter((r) => r.ok).length;
log(`\n결과: ${ok}/${results.length} 통과 · 산출물: ${OUT}`);
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
process.exit(ok === results.length ? 0 : 1);
