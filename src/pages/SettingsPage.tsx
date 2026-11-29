import { useState } from 'react';
import { useApp } from '../state/AppContext';
import { endpoint, getConfig, getSettings, isActive, resetAnonId, saveSettings, telemetryLog, track } from '../telemetry/client';
import { Badge, Button, Card, Field, Input, Notice, Select, TextArea } from '../components/ui';

export default function SettingsPage() {
  const { toast, clearCart } = useApp();
  const [s, setS] = useState(getSettings());
  const [fbKind, setFbKind] = useState<'오류 신고' | '개선 의견'>('개선 의견');
  const [fb, setFb] = useState('');
  const [, force] = useState(0);
  const cfg = getConfig();
  const save = (n: typeof s) => {
    setS(n);
    saveSettings(n);
  };
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-xl font-bold">설정 · 개인정보 처리 안내</h1>

      <Card>
        <h2 className="mb-2 font-semibold">익명 이용 기록</h2>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          연결 상태: {endpoint() ? <Badge color="green">Google Apps Script 연결됨</Badge> : <Badge>연결 안 됨(기록하지 않음)</Badge>}
          {endpoint() && (isActive() ? <Badge color="blue">기록 중</Badge> : <Badge color="amber">이용자가 끔</Badge>)}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 accent-brand-600" checked={s.enabled} onChange={(e) => save({ ...s, enabled: e.target.checked, noticeSeen: true })} data-testid="telemetry-toggle" />
          <span>
            이 브라우저에서 익명 이용 기록 보내기
            <span className="block text-xs text-slate-500">끄면 아무 기록도 전송하지 않습니다. 기능 사용에는 영향이 없습니다.</span>
          </span>
        </label>
        {cfg.allowRawQueryCollection && (
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 accent-brand-600" checked={s.rawQueryConsent} onChange={(e) => save({ ...s, rawQueryConsent: e.target.checked })} />
            <span>
              (선택) 검색어 원문 제공에 동의합니다.
              <span className="block text-xs text-slate-500">검색어는 교사들이 찾는 주제를 파악하는 데만 쓰이며, 이메일·전화번호 형태는 자동으로 지워져 전송됩니다. 검색어에 개인정보를 넣지 마세요. 동의하지 않으면 '분류된 주제 태그'만 기록됩니다.</span>
            </span>
          </label>
        )}
        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
          <b>수집 항목</b>: 발생 일시, 이벤트 ID, 무작위 익명 ID(이 브라우저에 저장), 세션 ID, 이벤트 종류, 학년군, 교과, 검색 유형, 결과 수, 성취기준 코드, 융합 교과 조합, 추천 조합 유형, 문서 종류·파일 형식, 성공 여부, 분류된 주제 태그{cfg.allowRawQueryCollection ? ', (동의 시) 검색어 원문' : ''}, (의견 보내기 시) 의견 내용.
          <br />
          <b>수집하지 않는 항목</b>: 이름, 이메일, 학교명, 학생 정보, 작성한 프로젝트·과정안 내용. 스크립트는 IP 주소를 기록하지 않습니다(전송 과정에서 Google 서버가 접속 정보를 처리할 수 있음).
          <br />
          <b>목적</b>: 기능 사용 현황 파악과 서비스 개선. <b>보유 기간</b>: 수집일로부터 {cfg.retentionDays}일, 이후 관리자가 삭제합니다.
          <br />
          <b>삭제 요청</b>: 아래 [익명 ID 새로 만들기]로 이후 기록과의 연결을 끊을 수 있습니다. 이미 보낸 기록 삭제는 관리자에게 익명 ID({(() => {
            try {
              return localStorage.getItem('cl.anonId') ?? '아직 없음';
            } catch {
              return '-';
            }
          })()})를 알려 요청하세요.{cfg.privacyContact ? ` 문의: ${cfg.privacyContact}` : ' (관리자 문의처는 config.json에 설정)'}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => (resetAnonId(), toast('익명 ID를 새로 만들었습니다.'), force((x) => x + 1))}>
            익명 ID 새로 만들기
          </Button>
        </div>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-slate-600">관리자용: 이 브라우저에서만 GAS URL 시험 연결</summary>
          <div className="mt-2 space-y-2">
            <Notice>정식 연결은 배포 파일의 <code>config.json</code>에 GAS 웹 앱 URL을 넣으세요(사용 설명서 참고). 여기 입력한 값은 이 브라우저에만 저장됩니다.</Notice>
            <Field label="GAS 웹 앱 URL (https://script.google.com/macros/s/…/exec)">
              <Input value={s.gasUrlOverride} onChange={(e) => save({ ...s, gasUrlOverride: e.target.value.trim() })} placeholder="비워 두면 config.json 값을 사용" />
            </Field>
            <div className="text-xs text-slate-500">현재 사용 URL: {endpoint() || '(없음)'}</div>
            <Button size="sm" onClick={() => (track('visit'), toast(isActive() ? '시험 이벤트를 보냈습니다. 시트를 확인하세요.' : '연결되지 않았거나 기록이 꺼져 있습니다.', isActive() ? 'ok' : 'warn'), force((x) => x + 1))}>
              시험 이벤트 보내기
            </Button>
            <div className="max-h-40 overflow-y-auto rounded border border-slate-200 p-2 text-xs text-slate-600">
              {telemetryLog.length ? telemetryLog.map((l, i) => <div key={i}>{l.at.slice(11, 19)} {l.type} — {l.status}</div>) : '최근 이벤트 없음'}
            </div>
          </div>
        </details>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">오류 신고 · 개선 의견</h2>
        <Notice kind="warn" className="mb-2">학생 이름, 연락처 등 개인정보를 적지 마세요. 답변이 필요하면 관리자 안내 창구를 이용하세요.</Notice>
        <div className="grid gap-2 sm:grid-cols-[140px_1fr]">
          <Select value={fbKind} onChange={(e) => setFbKind(e.target.value as any)} aria-label="의견 종류">
            <option>개선 의견</option>
            <option>오류 신고</option>
          </Select>
          <TextArea value={fb} onChange={(e) => setFb(e.target.value)} rows={4} placeholder="어떤 화면에서 무엇이 문제였는지, 또는 바라는 기능을 적어 주세요(최대 1000자)." maxLength={1000} aria-label="의견 내용" />
        </div>
        <div className="mt-2 flex justify-end">
          <Button
            variant="primary"
            disabled={!fb.trim()}
            onClick={() => {
              if (!isActive()) {
                toast('이용 기록이 연결되지 않았거나 꺼져 있어 의견을 보낼 수 없습니다.', 'warn');
                return;
              }
              track('feedback', { feedbackKind: fbKind, message: fb });
              setFb('');
              toast('의견을 보냈습니다. 감사합니다.');
            }}
          >
            보내기
          </Button>
        </div>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">이 브라우저에 저장된 데이터</h2>
        <p className="text-sm text-slate-600">프로젝트·즐겨찾기·장바구니는 이 브라우저(IndexedDB)에만 있습니다. 서버로 보내지 않습니다.</p>
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="danger" onClick={() => confirm('장바구니를 비울까요?') && (clearCart(), toast('장바구니를 비웠습니다.'))}>
            장바구니 비우기
          </Button>
        </div>
      </Card>
    </div>
  );
}
