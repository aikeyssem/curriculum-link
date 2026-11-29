# Google Apps Script 이용 기록 (선택 기능)

- `Code.gs`를 관리자 소유 Google 스프레드시트의 Apps Script에 붙여 넣고 `setup`을 한 번 실행한 뒤 **웹 앱**으로 배포합니다.
- 자세한 절차, 시트 구조, 개인정보 처리 안내 예시, 보안상 한계는 [`docs/관리자_설명서.md`](../docs/관리자_설명서.md)를 보세요.
- 연결하지 않아도 웹앱의 모든 기능은 정상 동작합니다.
- 시험: `npm run test:gas` (기본 표본 `tests/gas/sample-events.json`, 다른 파일은 `npm run test:gas -- 파일.json`) (Node에서 가짜 Google 서비스로 doPost·대시보드를 실행)
