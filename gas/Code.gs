/**
 * 교육과정 LINK — 익명 이용 기록 수집 (Google Apps Script + Google Sheets)
 *
 * 설치: gas/README_GAS.md 참고
 *  1) 관리자 소유 Google 스프레드시트 → 확장 프로그램 → Apps Script → 이 파일 내용 붙여넣기
 *  2) 함수 setup 을 한 번 실행(시트·머리행·대시보드 생성, 매시간 통계 갱신·매일 보유 기간 정리 트리거 설치)
 *  3) 배포 → 새 배포 → 유형: 웹 앱, 실행: 나, 액세스: 모든 사용자 → 웹 앱 URL 복사
 *  4) 웹앱의 public/config.json 의 gasUrl 에 URL 입력 후 다시 배포
 *
 * 보안상 한계(반드시 읽어 주세요)
 *  - 웹 앱 URL은 공개 주소이므로 누구나 요청을 보낼 수 있습니다. 로그인·비밀키 없이 '진짜 이용자' 여부를 증명할 수 없어
 *    허위 이벤트를 완전히 막을 수 없습니다. 이 스크립트는 형식 검사·크기 제한·중복 제거·요청 빈도 제한으로 피해를 줄일 뿐입니다.
 *  - 통계는 '참고용 추정치'로 해석하세요. 이상한 급증이 보이면 clientId/세션별로 걸러 보세요.
 *  - 스크립트는 IP 주소·이름·이메일을 기록하지 않습니다(Apps Script는 요청 IP를 제공하지도 않습니다).
 *  - 시트 공유 범위를 관리자로 제한하세요. 통계는 일반 이용자에게 공개하지 않습니다.
 */

var CONFIG = {
  RETENTION_DAYS: 365, // 보유 기간(일) — 개인정보 처리 안내와 일치시킬 것
  MAX_BODY: 4096, // 요청 본문 최대 바이트
  RATE_PER_CLIENT_PER_MIN: 40,
  RATE_GLOBAL_PER_MIN: 1200,
  ALLOW_RAW_QUERY: false // true로 바꾸고 웹앱 config.json allowRawQueryCollection도 true여야 검색어 원문 저장(별도 동의 필요)
};

var EVENT_TYPES = {
  visit: '방문 기록',
  search: '검색 기록',
  standard_view: '성취기준 조회·활용 기록',
  favorite_add: '성취기준 조회·활용 기록',
  cart_add: '성취기준 조회·활용 기록',
  recommend_forward: '교과 융합 추천 기록',
  recommend_reverse: '교과 융합 추천 기록',
  combo_select: '교과 융합 추천 기록',
  project_create: '프로젝트 생성 기록',
  project_save: '프로젝트 생성 기록',
  inquiry_suggest: '프로젝트 생성 기록',
  document_download: '문서 다운로드 기록',
  feedback: '오류 및 개선 의견'
};

var COLUMNS = ['수신시각', '발생일시', '이벤트ID', '익명ID', '세션ID', '이벤트', '학년군', '교과', '검색유형', '결과수', '성취기준코드', '융합교과조합', '추천조합유형', '문서종류', '파일형식', '성공여부', '주제태그', '검색어(동의시)', '의견종류', '의견내용', '앱버전', '데이터버전'];
var ALL_SHEET = '이벤트_전체';
var DASH = '통계 대시보드';

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? String(e.postData.contents) : '';
    if (!raw || raw.length > CONFIG.MAX_BODY) return out_({ ok: false, error: 'size' });
    var ev;
    try {
      ev = JSON.parse(raw);
    } catch (err) {
      return out_({ ok: false, error: 'json' });
    }
    var v = validate_(ev);
    if (!v.ok) return out_({ ok: false, error: v.error });
    var row = v.row;
    if (!rateOk_(row.clientId)) return out_({ ok: false, error: 'rate' });

    var cache = CacheService.getScriptCache();
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return out_({ ok: false, error: 'busy' });
    try {
      // 이벤트 ID 중복 확인(재전송 대비). 캐시(6시간) + 최근 행 검사
      if (cache.get('ev:' + row.eventId)) return out_({ ok: true, dup: true });
      var ss = SpreadsheetApp.getActive();
      var all = sheet_(ss, ALL_SHEET);
      if (recentHasId_(all, row.eventId)) return out_({ ok: true, dup: true });
      var values = toValues_(row);
      all.appendRow(values);
      sheet_(ss, EVENT_TYPES[row.type]).appendRow(values);
      cache.put('ev:' + row.eventId, '1', 21600);
    } finally {
      lock.releaseLock();
    }
    return out_({ ok: true });
  } catch (err) {
    // 오류가 나도 웹앱 기능에는 영향 없음(클라이언트는 응답을 읽지 않음)
    console.error(err);
    return out_({ ok: false, error: 'server' });
  }
}

function doGet() {
  return out_({ ok: true, service: '교육과정 LINK 이용 기록', note: 'POST만 수집합니다.' });
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function str_(x, n) {
  if (x === null || x === undefined) return '';
  return String(x).replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
}

/** 수식 주입 방지: = + - @ 로 시작하면 앞에 ' 를 붙임 */
function safe_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function scrub_(s) {
  return s
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[이메일 삭제]')
    .replace(/01[016789][-\s]?\d{3,4}[-\s]?\d{4}/g, '[전화번호 삭제]')
    .replace(/\d{6}[-\s]?[1-4]\d{6}/g, '[주민번호 삭제]');
}

function validate_(ev) {
  if (!ev || typeof ev !== 'object') return { ok: false, error: 'type' };
  if (!EVENT_TYPES.hasOwnProperty(ev.type)) return { ok: false, error: 'event' };
  var id = str_(ev.eventId, 64);
  if (!/^[\w.-]{8,64}$/.test(id)) return { ok: false, error: 'eventId' };
  var cid = str_(ev.clientId, 20);
  var sid = str_(ev.sessionId, 20);
  if (!/^a-[a-z0-9]{4,16}$/.test(cid) || !/^s-[a-z0-9]{4,16}$/.test(sid)) return { ok: false, error: 'id' };
  var ts = new Date(str_(ev.ts, 40));
  var now = new Date();
  if (isNaN(ts.getTime()) || Math.abs(now - ts) > 1000 * 60 * 60 * 24 * 2) ts = now; // 시계 오차가 크면 수신 시각 사용
  var band = str_(ev.band, 20);
  if (band && !/^((1-2|3-4|5-6),?)+$/.test(band)) band = '';
  var codes = str_(ev.standardCodes, 400);
  if (codes && !/^(\[\d[가-힣]{1,3}\d{2}-\d{2}\],?)+$/.test(codes)) codes = '';
  var rc = ev.resultCount === '' || ev.resultCount === undefined ? '' : Number(ev.resultCount);
  if (rc !== '' && (!isFinite(rc) || rc < 0 || rc > 100000)) rc = '';
  return {
    ok: true,
    row: {
      ts: ts,
      eventId: id,
      clientId: cid,
      sessionId: sid,
      type: ev.type,
      band: band,
      subjects: str_(ev.subjects, 120).replace(/[^a-z,]/g, ''),
      searchType: str_(ev.searchType, 30),
      resultCount: rc,
      standardCodes: codes,
      comboSubjects: str_(ev.comboSubjects, 80).replace(/[^a-z+]/g, ''),
      comboType: str_(ev.comboType, 40),
      docType: str_(ev.docType, 40),
      fileFormat: str_(ev.fileFormat, 10).replace(/[^a-z]/g, ''),
      success: ev.success === true ? 'Y' : ev.success === false ? 'N' : '',
      topicTags: str_(ev.topicTags, 100),
      query: CONFIG.ALLOW_RAW_QUERY ? scrub_(str_(ev.query, 100)) : '',
      feedbackKind: ev.type === 'feedback' ? str_(ev.feedbackKind, 10) : '',
      message: ev.type === 'feedback' ? scrub_(str_(ev.message, 1000)) : '',
      appVersion: str_(ev.appVersion, 20),
      dataVersion: str_(ev.dataVersion, 30)
    }
  };
}

function toValues_(r) {
  return [new Date(), r.ts, r.eventId, r.clientId, r.sessionId, r.type, r.band, r.subjects, r.searchType, r.resultCount, r.standardCodes, r.comboSubjects, r.comboType, r.docType, r.fileFormat, r.success, r.topicTags, r.query, r.feedbackKind, r.message, r.appVersion, r.dataVersion].map(function (x) {
    return typeof x === 'string' ? safe_(x) : x;
  });
}

function rateOk_(cid) {
  var cache = CacheService.getScriptCache();
  var minute = Math.floor(Date.now() / 60000);
  var k1 = 'r:' + cid + ':' + minute;
  var k2 = 'g:' + minute;
  var a = Number(cache.get(k1) || 0) + 1;
  var b = Number(cache.get(k2) || 0) + 1;
  cache.put(k1, String(a), 120);
  cache.put(k2, String(b), 120);
  return a <= CONFIG.RATE_PER_CLIENT_PER_MIN && b <= CONFIG.RATE_GLOBAL_PER_MIN;
}

function recentHasId_(sh, id) {
  var last = sh.getLastRow();
  if (last < 2) return false;
  var n = Math.min(300, last - 1);
  var ids = sh.getRange(last - n + 1, 3, n, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (ids[i][0] === id) return true;
  return false;
}

function sheet_(ss, name) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(COLUMNS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, COLUMNS.length).setFontWeight('bold').setBackground('#e8eef6');
  }
  return sh;
}

/** 처음 한 번 실행: 시트·대시보드·트리거 준비 */
function setup() {
  var ss = SpreadsheetApp.getActive();
  sheet_(ss, ALL_SHEET);
  var names = {};
  for (var k in EVENT_TYPES) names[EVENT_TYPES[k]] = true;
  for (var n in names) sheet_(ss, n);
  if (!ss.getSheetByName(DASH)) ss.insertSheet(DASH, 0);
  ScriptApp.getProjectTriggers().forEach(function (t) {
    ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('refreshDashboard').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('purgeOld').timeBased().everyDays(1).atHour(3).create();
  refreshDashboard();
}

/** 보유 기간이 지난 행 삭제(매일 실행) */
function purgeOld() {
  var ss = SpreadsheetApp.getActive();
  var limit = new Date(Date.now() - CONFIG.RETENTION_DAYS * 86400000);
  ss.getSheets().forEach(function (sh) {
    if (sh.getName() === DASH) return;
    var last = sh.getLastRow();
    if (last < 2) return;
    var vals = sh.getRange(2, 1, last - 1, 1).getValues();
    var cut = 0;
    for (var i = 0; i < vals.length; i++) {
      if (vals[i][0] instanceof Date && vals[i][0] < limit) cut = i + 1;
      else break;
    }
    if (cut > 0) sh.deleteRows(2, cut);
  });
}

/** 특정 익명 ID의 기록 삭제(이용자 삭제 요청 처리): 실행 전 아래 값을 바꾸세요 */
function deleteByClientId() {
  var target = 'a-여기에익명ID';
  var ss = SpreadsheetApp.getActive();
  ss.getSheets().forEach(function (sh) {
    if (sh.getName() === DASH) return;
    for (var r = sh.getLastRow(); r >= 2; r--) if (sh.getRange(r, 4).getValue() === target) sh.deleteRow(r);
  });
}

function fmtDate_(d, p) {
  return Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Seoul', p);
}

function countBy_(rows, keyFn) {
  var m = {};
  rows.forEach(function (r) {
    var ks = keyFn(r);
    if (!ks) return;
    (Array.isArray(ks) ? ks : [ks]).forEach(function (k) {
      if (k === '' || k === undefined) return;
      m[k] = (m[k] || 0) + 1;
    });
  });
  return Object.keys(m)
    .map(function (k) {
      return [k, m[k]];
    })
    .sort(function (a, b) {
      return b[1] - a[1];
    });
}

var SUBJ = { kor: '국어', mor: '도덕', soc: '사회', math: '수학', sci: '과학', prac: '실과', pe: '체육', music: '음악', art: '미술', eng: '영어', right: '바른 생활', wise: '슬기로운 생활', joy: '즐거운 생활', health: '건강한 생활' };

/** 통계 대시보드 갱신(매시간) — 관리자만 보는 시트 */
function refreshDashboard() {
  var ss = SpreadsheetApp.getActive();
  var all = sheet_(ss, ALL_SHEET);
  var last = all.getLastRow();
  var rows = last > 1 ? all.getRange(2, 1, last - 1, COLUMNS.length).getValues() : [];
  var C = {};
  COLUMNS.forEach(function (c, i) {
    C[c] = i;
  });
  var by = function (t) {
    return rows.filter(function (r) {
      return r[C['이벤트']] === t;
    });
  };
  var visits = by('visit');
  var searches = by('search');
  var dl = by('document_download');

  // 일별·월별 방문 세션
  var daySess = {}, monSess = {};
  visits.forEach(function (r) {
    var d = r[C['발생일시']] instanceof Date ? r[C['발생일시']] : new Date(r[C['발생일시']]);
    var dk = fmtDate_(d, 'yyyy-MM-dd'), mk = fmtDate_(d, 'yyyy-MM');
    (daySess[dk] = daySess[dk] || {})[r[C['세션ID']]] = 1;
    (monSess[mk] = monSess[mk] || {})[r[C['세션ID']]] = 1;
  });
  // 신규/재방문 세션 추정: 익명ID가 이전 날짜에 이미 있었으면 재방문
  var firstSeen = {};
  var newS = 0, retS = 0, sessSeen = {};
  visits
    .slice()
    .sort(function (a, b) {
      return new Date(a[C['발생일시']]) - new Date(b[C['발생일시']]);
    })
    .forEach(function (r) {
      var sid = r[C['세션ID']], cid = r[C['익명ID']];
      if (sessSeen[sid]) return;
      sessSeen[sid] = 1;
      if (firstSeen[cid]) retS++;
      else {
        newS++;
        firstSeen[cid] = 1;
      }
    });

  var failSearch = searches.filter(function (r) {
    return r[C['성공여부']] === 'N';
  }).length;
  var codesOf = function (r) {
    return String(r[C['성취기준코드']] || '').split(',').filter(String);
  };
  var subjOf = function (r) {
    return String(r[C['교과']] || '').split(',').filter(String).map(function (s) {
      return SUBJ[s] || s;
    });
  };
  var used = rows.filter(function (r) {
    return r[C['이벤트']] === 'project_create' || r[C['이벤트']] === 'project_save';
  });

  var dash = ss.getSheetByName(DASH) || ss.insertSheet(DASH, 0);
  dash.clear();
  var out = [];
  var push = function (a) {
    out.push([a[0] === undefined ? '' : a[0], a[1] === undefined ? '' : a[1], a[2] === undefined ? '' : a[2]]);
  };
  push(['교육과정 LINK 이용 통계 (관리자 전용)', '갱신: ' + fmtDate_(new Date(), 'yyyy-MM-dd HH:mm'), '총 이벤트 ' + rows.length]);
  push(['※ 공개 수집 주소 특성상 허위 이벤트가 섞일 수 있어 모든 수치는 참고용 추정치입니다.', '', '']);
  push(['', '', '']);
  push(['[요약]', '값', '비고']);
  push(['방문 세션 수(전체)', Object.keys(sessSeen).length, '']);
  push(['신규 세션(추정)', newS, '익명ID 첫 방문 세션. 브라우저 데이터 삭제·기기 변경 시 신규로 셈 → 추정치']);
  push(['재방문 세션(추정)', retS, '같은 익명ID의 두 번째 이후 세션 → 추정치']);
  push(['교육과정 검색 횟수', searches.length, '']);
  push(['검색 실패율', searches.length ? Math.round((failSearch / searches.length) * 1000) / 10 + '%' : '-', '결과 0건 비율']);
  push(['정방향 추천 실행', by('recommend_forward').length, '']);
  push(['역방향 추천 실행', by('recommend_reverse').length, '']);
  push(['추천 조합 선택 횟수', by('combo_select').length, '']);
  push(['프로젝트 생성 횟수', by('project_create').length, '']);
  push(['문서 다운로드 횟수', dl.filter(function (r) { return r[C['성공여부']] !== 'N'; }).length, '']);
  push(['문서 생성 오류 횟수', dl.filter(function (r) { return r[C['성공여부']] === 'N'; }).length, '']);
  push(['오류 신고·개선 의견', by('feedback').length, '내용은 "오류 및 개선 의견" 시트']);
  push(['실제 수업 사용 여부', '미지원', '앱은 수업 실행 여부를 알 수 없음']);
  var section = function (title, pairs, note) {
    push(['', '', '']);
    push([title, '횟수', note || '']);
    pairs.slice(0, 20).forEach(function (p) {
      push([p[0], p[1], '']);
    });
    if (!pairs.length) push(['(자료 없음)', '', '']);
  };
  section('[일별 방문 세션]', Object.keys(daySess).sort().reverse().map(function (k) { return [k, Object.keys(daySess[k]).length]; }));
  section('[월별 방문 세션]', Object.keys(monSess).sort().reverse().map(function (k) { return [k, Object.keys(monSess[k]).length]; }));
  section('[학년군별 검색 빈도]', countBy_(searches, function (r) { return String(r[C['학년군']] || '전체').split(','); }));
  section('[교과별 검색 빈도]', countBy_(searches, subjOf), '교과 필터를 고른 검색만');
  section('[주제 태그별 검색 빈도]', countBy_(searches.concat(by('recommend_forward')), function (r) { return String(r[C['주제태그']] || '').split(',').filter(String); }), '검색어 원문 대신 분류 태그');
  section('[인기 성취기준(조회·즐겨찾기·장바구니)]', countBy_(by('standard_view').concat(by('favorite_add'), by('cart_add')), codesOf));
  section('[프로젝트에 활용된 성취기준]', countBy_(used, codesOf));
  section('[인기 교과 융합 조합]', countBy_(by('combo_select'), function (r) { return String(r[C['융합교과조합']] || '').split('+').map(function (s) { return SUBJ[s] || s; }).join('+'); }));
  section('[추천 조합 유형 선택]', countBy_(by('combo_select'), function (r) { return r[C['추천조합유형']]; }));
  section('[문서 종류·형식별 다운로드]', countBy_(dl, function (r) { return r[C['문서종류']] + ' (' + r[C['파일형식']] + ')' + (r[C['성공여부']] === 'N' ? ' 실패' : ''); }));
  dash.getRange(1, 1, out.length, 3).setValues(out);
  dash.getRange(1, 1).setFontWeight('bold').setFontSize(14);
  dash.setColumnWidth(1, 320);
  dash.setColumnWidth(2, 140);
  dash.setColumnWidth(3, 420);
  out.forEach(function (r, i) {
    if (String(r[0]).charAt(0) === '[') dash.getRange(i + 1, 1, 1, 3).setFontWeight('bold').setBackground('#e8eef6');
  });
}
