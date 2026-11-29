// Code.gs를 Node에서 가짜 Google 서비스로 실행해 doPost 검증·중복 제거·시트 기록·대시보드를 점검한다.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const code = fs.readFileSync(path.join(ROOT, 'gas/Code.gs'), 'utf8');
const events = JSON.parse(fs.readFileSync(process.argv[2] ?? path.join(ROOT, 'tests/gas/sample-events.json'), 'utf8'));

class Range {
  constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
  getValues() { const o = []; for (let i = 0; i < this.nr; i++) { o.push([]); for (let j = 0; j < this.nc; j++) o[i].push(this.sh.rows[this.r - 1 + i]?.[this.c - 1 + j] ?? ''); } return o; }
  getValue() { return this.getValues()[0][0]; }
  setValues(v) { v.forEach((row, i) => row.forEach((x, j) => { (this.sh.rows[this.r - 1 + i] ??= [])[this.c - 1 + j] = x; })); return this; }
  setFontWeight() { return this; } setBackground() { return this; } setFontSize() { return this; }
}
class Sheet {
  constructor(name) { this.name = name; this.rows = []; }
  getName() { return this.name; } appendRow(r) { this.rows.push(r); } getLastRow() { return this.rows.length; }
  getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); } setFrozenRows() {} clear() { this.rows = []; } setColumnWidth() {}
  deleteRows(r, n) { this.rows.splice(r - 1, n); } deleteRow(r) { this.rows.splice(r - 1, 1); }
}
const sheets = [];
const ss = { getSheetByName: (n) => sheets.find((s) => s.name === n) ?? null, insertSheet: (n) => { const s = new Sheet(n); sheets.push(s); return s; }, getSheets: () => sheets };
const cache = new Map();
const ctx = {
  console, Date, JSON, Math, String, Number, Object, Array, isNaN, isFinite,
  SpreadsheetApp: { getActive: () => ss },
  CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }) },
  Utilities: { formatDate: (d, tz, p) => (p === 'yyyy-MM' ? d.toISOString().slice(0, 7) : p === 'yyyy-MM-dd' ? d.toISOString().slice(0, 10) : d.toISOString().slice(0, 16)) },
  Session: { getScriptTimeZone: () => 'Asia/Seoul' },
  ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create() {} }), everyDays: () => ({ atHour: () => ({ create() {} }) }) }) }) },
};
vm.createContext(ctx);
vm.runInContext(code, ctx);
let ok = 0, dup = 0, rej = [];
for (const ev of events) {
  const r = ctx.doPost({ postData: { contents: JSON.stringify(ev) } });
  if (r.ok && r.dup) dup++; else if (r.ok) ok++; else rej.push(r.error);
}
// 같은 이벤트 재전송 → 중복으로 처리되어야 함
const again = ctx.doPost({ postData: { contents: JSON.stringify(events[0]) } });
// 잘못된 입력
const bad = [
  ctx.doPost({ postData: { contents: 'not json' } }),
  ctx.doPost({ postData: { contents: JSON.stringify({ ...events[0], eventId: 'x'.repeat(10) + 'b', type: 'hack' }) } }),
  ctx.doPost({ postData: { contents: JSON.stringify({ ...events[0], eventId: 'abcdefghijk', clientId: '홍길동' }) } }),
  ctx.doPost({ postData: { contents: 'x'.repeat(5000) } }),
];
// 수식 주입 시도·개인정보 마스킹
ctx.doPost({ postData: { contents: JSON.stringify({ ...events[0], type: 'feedback', eventId: 'feedback-test-1', feedbackKind: '개선 의견', message: '=HYPERLINK("x") 연락 test@example.com 010-1234-5678' }) } });
ctx.setup();
const all = ss.getSheetByName('이벤트_전체');
const fb = ss.getSheetByName('오류 및 개선 의견').rows.at(-1);
const dash = ss.getSheetByName('통계 대시보드').rows.map((r) => r.join(' | '));
console.log('정상 기록', ok, '/ 중복', dup, '/ 거부', rej.join(','), '/ 재전송 dup:', again.dup === true);
console.log('잘못된 입력 거부:', bad.map((b) => b.error).join(','));
console.log('시트:', sheets.map((s) => `${s.name}(${s.rows.length - 1})`).join(', '));
console.log('의견 행:', fb[19], '| 의견종류:', fb[18]);
console.log(dash.slice(0, 18).join('\n'));
const pass = ok === events.length && again.dup === true && bad.every((b) => !b.ok) && String(fb[19]).startsWith("'=") && !String(fb[19]).includes('@example.com') && !String(fb[19]).includes('1234-5678');
console.log(pass ? 'GAS 시뮬레이션 통과' : 'GAS 시뮬레이션 실패');
process.exit(pass ? 0 : 1);
