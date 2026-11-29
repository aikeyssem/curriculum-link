import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { endpoint, getSettings, saveSettings } from '../telemetry/client';
import { Button } from './ui';

/** 이용 기록이 연결된 경우에만, 처음 방문 시 안내를 보여 준다. */
export default function PrivacyNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(!!endpoint() && !getSettings().noticeSeen), 800);
    return () => clearTimeout(t);
  }, []);
  if (!show) return null;
  const close = (enabled: boolean) => {
    saveSettings({ ...getSettings(), enabled, noticeSeen: true });
    setShow(false);
  };
  return (
    <div className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-4 shadow-xl no-print" role="dialog" aria-label="이용 기록 안내">
      <p className="text-sm leading-relaxed text-slate-700">
        <b>익명 이용 기록 안내</b> — 서비스 개선을 위해 검색·추천·문서 다운로드 같은 <b>기능 사용 횟수</b>를 익명으로 기록합니다. 이름·이메일·학교명·학생 정보와 <b>검색어 원문은 기록하지 않습니다</b>. 작성한 프로젝트 내용은 서버로 보내지 않고 이 브라우저에만 저장됩니다.{' '}
        <Link to="/settings" className="text-brand-700 underline" onClick={() => setShow(false)}>
          자세히 보기
        </Link>
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" onClick={() => close(false)}>
          기록하지 않기
        </Button>
        <Button size="sm" variant="primary" onClick={() => close(true)}>
          확인
        </Button>
      </div>
    </div>
  );
}
