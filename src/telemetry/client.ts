// D. 익명 이용 기록 클라이언트 (선택 기능)
//
// - GAS 웹 앱 URL이 설정되어 있고, 이용자가 기록을 끄지 않았을 때만 전송한다.
// - 이름·이메일·학교명·학생 이름·IP 등 개인정보 필드는 없다. (IP는 Google 서버가 받을 수 있으나 스크립트에서 기록하지 않음)
// - 검색어 원문은 기본 수집하지 않는다. 관리자가 config.json에서 허용하고 + 이용자가 별도로 동의한 경우에만 보낸다.
// - 전송 실패는 앱 기능에 영향을 주지 않는다(조용히 무시, 일부만 재시도).
// - GitHub Pages → GAS는 교차 출처 요청이므로, 사전 요청(preflight)이 생기지 않게
//   Content-Type: text/plain 으로 보내고 응답은 읽지 않는다(no-cors).

export type EventType =
  | 'visit'
  | 'search'
  | 'standard_view'
  | 'favorite_add'
  | 'cart_add'
  | 'recommend_forward'
  | 'recommend_reverse'
  | 'combo_select'
  | 'project_create'
  | 'project_save'
  | 'inquiry_suggest'
  | 'document_download'
  | 'feedback';

export interface TelemetryPayload {
  band?: string;
  subjects?: string[];
  searchType?: string;
  resultCount?: number;
  standardCodes?: string[];
  comboSubjects?: string[];
  comboType?: string;
  docType?: string;
  fileFormat?: string;
  success?: boolean;
  topicTags?: string[];
  query?: string; // 동의한 경우에만
  feedbackKind?: '오류 신고' | '개선 의견';
  message?: string;
}

export interface AppConfig {
  gasUrl: string;
  allowRawQueryCollection: boolean;
  privacyContact: string;
  retentionDays: number;
}
export const DEFAULT_CONFIG: AppConfig = { gasUrl: '', allowRawQueryCollection: false, privacyContact: '', retentionDays: 365 };

export interface TelemetrySettings {
  enabled: boolean; // 이용자가 끌 수 있음
  rawQueryConsent: boolean; // 검색어 원문 제공 동의(관리자 허용 시에만 의미 있음)
  gasUrlOverride: string; // 관리자 테스트용(이 브라우저에서만)
  noticeSeen: boolean;
}
const SETTINGS_KEY = 'cl.telemetry';
const CLIENT_KEY = 'cl.anonId';
const QUEUE_KEY = 'cl.telemetry.queue';
export const APP_VERSION = '0.1.0';

let config: AppConfig = DEFAULT_CONFIG;
let dataVersion = '';
const sentTimes: number[] = [];
export const telemetryLog: { at: string; type: EventType; status: string }[] = [];

function ls(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getSettings(): TelemetrySettings {
  const def: TelemetrySettings = { enabled: true, rawQueryConsent: false, gasUrlOverride: '', noticeSeen: false };
  try {
    return { ...def, ...JSON.parse(ls()?.getItem(SETTINGS_KEY) ?? '{}') };
  } catch {
    return def;
  }
}
export function saveSettings(s: TelemetrySettings) {
  ls()?.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export async function initTelemetry(dv: string) {
  dataVersion = dv;
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}config.json`, { cache: 'no-store' });
    if (r.ok) config = { ...DEFAULT_CONFIG, ...(await r.json()) };
  } catch {
    /* 설정 파일이 없어도 동작 */
  }
  flushQueue();
}
export function getConfig() {
  return config;
}
export function endpoint(): string {
  const s = getSettings();
  return (s.gasUrlOverride || config.gasUrl || '').trim();
}
export function isActive(): boolean {
  return !!endpoint() && getSettings().enabled;
}

function anonId(): string {
  const store = ls();
  let id = store?.getItem(CLIENT_KEY);
  if (!id) {
    id = 'a-' + Math.random().toString(36).slice(2, 12);
    store?.setItem(CLIENT_KEY, id);
  }
  return id;
}
export function resetAnonId() {
  ls()?.removeItem(CLIENT_KEY);
}
let sessionId = '';
function session(): string {
  if (sessionId) return sessionId;
  try {
    sessionId = sessionStorage.getItem('cl.session') ?? '';
    if (!sessionId) {
      sessionId = 's-' + Math.random().toString(36).slice(2, 12);
      sessionStorage.setItem('cl.session', sessionId);
    }
  } catch {
    sessionId = 's-' + Math.random().toString(36).slice(2, 12);
  }
  return sessionId;
}

const clip = (s: string | undefined, n: number) => (s ? s.slice(0, n) : '');

/** 메시지에 들어간 이메일·전화번호 형태를 가린다(실수로 개인정보를 적는 경우 대비) */
export function scrub(s: string): string {
  return s
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[이메일 삭제]')
    .replace(/01[016789][-\s]?\d{3,4}[-\s]?\d{4}/g, '[전화번호 삭제]')
    .replace(/\d{6}[-\s]?[1-4]\d{6}/g, '[주민번호 삭제]');
}

export function track(type: EventType, p: TelemetryPayload = {}): void {
  try {
    if (!isActive()) {
      telemetryLog.unshift({ at: new Date().toISOString(), type, status: endpoint() ? '기록 꺼짐' : '연결 안 됨' });
      telemetryLog.length = Math.min(telemetryLog.length, 30);
      return;
    }
    const now = Date.now();
    while (sentTimes.length && now - sentTimes[0] > 60_000) sentTimes.shift();
    if (sentTimes.length >= 40) return; // 분당 40건 제한(남용 방지)
    sentTimes.push(now);
    const s = getSettings();
    const body = {
      v: 1,
      eventId: (crypto as any).randomUUID ? crypto.randomUUID() : `${now}-${Math.random()}`,
      ts: new Date().toISOString(),
      clientId: anonId(),
      sessionId: session(),
      type,
      appVersion: APP_VERSION,
      dataVersion,
      band: clip(p.band, 10),
      subjects: (p.subjects ?? []).slice(0, 14).join(','),
      searchType: clip(p.searchType, 30),
      resultCount: typeof p.resultCount === 'number' ? p.resultCount : '',
      standardCodes: (p.standardCodes ?? []).slice(0, 20).join(','),
      comboSubjects: (p.comboSubjects ?? []).join('+'),
      comboType: clip(p.comboType, 40),
      docType: clip(p.docType, 40),
      fileFormat: clip(p.fileFormat, 10),
      success: p.success === undefined ? '' : p.success,
      topicTags: (p.topicTags ?? []).join(','),
      query: config.allowRawQueryCollection && s.rawQueryConsent ? clip(scrub(p.query ?? ''), 100) : '',
      feedbackKind: p.feedbackKind ?? '',
      message: clip(scrub(p.message ?? ''), 1000),
    };
    send(body);
    telemetryLog.unshift({ at: body.ts, type, status: '전송 시도' });
    telemetryLog.length = Math.min(telemetryLog.length, 30);
  } catch {
    /* 기록 실패는 무시 */
  }
}

function send(body: object) {
  const url = endpoint();
  if (!url) return;
  try {
    fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }).catch(() => enqueue(body));
  } catch {
    enqueue(body);
  }
}
function enqueue(body: object) {
  try {
    const q = JSON.parse(ls()?.getItem(QUEUE_KEY) ?? '[]');
    q.push(body);
    ls()?.setItem(QUEUE_KEY, JSON.stringify(q.slice(-30)));
  } catch {
    /* noop */
  }
}
function flushQueue() {
  try {
    if (!isActive()) return;
    const q = JSON.parse(ls()?.getItem(QUEUE_KEY) ?? '[]');
    ls()?.removeItem(QUEUE_KEY);
    q.forEach((b: object) => send(b));
  } catch {
    /* noop */
  }
}
