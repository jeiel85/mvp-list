# MVP 목록

hermes-a1의 MVP 봇(`nightly-mvp`, 하루 3번 06·12·18시)이 만든 앱과 작업량을 정리한 목록입니다. 갱신: 2026-12-09 12:21 KST

- 앱 15개 (완성 13 · 실패 2) · 보관 4개
- 실행 16회 · 코드 26,697줄 · 테스트 154개
- 보관하지 않은 앱은 마지막 작업 뒤 약 45일이 지나면 서버에서 정리되지만, 목록과 데모는 여기 계속 남습니다.
- 키울 앱은 MVP 개발 봇에게 "보관해"라고 하면 따로 저장소(`jeiel85/mvp-<앱>`)가 생깁니다.
- 완성된 앱은 데모가 GitHub Pages에서 바로 열립니다: https://jeiel85.github.io/mvp-list/

| 날짜 | 앱 | 상태 | 작업 횟수 | 코드(줄) | 테스트 | 최근 작업: 된 것 / 남은 것 | 링크 |
|---|---|---|---|---|---|---|---|
| 2026-12-09 | [리포트 한 장](#2026-12-09_120024-one-page-report) | 진행 중 (~2027-01-24 정리) | 1 | 2,797 | - | 11 / 8 | [데모](https://jeiel85.github.io/mvp-list/2026-12-09_120024-one-page-report/) |
| 2026-12-09 | [문맥 단어밭](#2026-12-09-context-vocab-garden) | 진행 중 (~2027-01-24 정리) | 1 | 1,926 | 19 | 6 / 7 | [데모](https://jeiel85.github.io/mvp-list/2026-12-09-context-vocab-garden/) |
| 2026-12-08 | [스프라이트 정리실](#2026-12-08_180012-sprite-sheet-surgeon) | 진행 중 (~2027-01-23 정리) | 1 | 1,837 | - | 9 / 4 | [데모](https://jeiel85.github.io/mvp-list/2026-12-08_180012-sprite-sheet-surgeon/) |
| 2026-12-08 | [로우폴리 월드 공방](#2026-12-08_120122-lowpoly-island-forge) | 진행 중 (~2027-01-23 정리) | 1 | 1,483 | - | 8 / 5 | [데모](https://jeiel85.github.io/mvp-list/2026-12-08_120122-lowpoly-island-forge/) |
| 2026-12-08 | [모형 로켓 설계실](#2026-12-08-rocket-stability-lab) | 진행 중 (~2027-01-23 정리) | 1 | 2,020 | 20 | 8 / 5 | [데모](https://jeiel85.github.io/mvp-list/2026-12-08-rocket-stability-lab/) |
| 2026-12-07 | [연사 셀렉터](#2026-12-07_180124-burst-photo-culler) | 진행 중 (~2027-01-22 정리) | 1 | 2,535 | - | 12 / 8 | [데모](https://jeiel85.github.io/mvp-list/2026-12-07_180124-burst-photo-culler/) |
| 2026-12-07 | [암호 해독 데스크](#2026-12-07_150209-cipher-puzzle-desk) | 진행 중 (~2027-01-22 정리) | 1 | 1,450 | 14 | 9 / 5 | [데모](https://jeiel85.github.io/mvp-list/2026-12-07_150209-cipher-puzzle-desk/) |
| 2026-12-07 | [즉석 GM 데스크](#2026-12-07-gm-improv-desk) | 진행 중 (~2027-01-22 정리) | 1 | 1,531 | 16 | 7 / 5 | [데모](https://jeiel85.github.io/mvp-list/2026-12-07-gm-improv-desk/) |
| 2026-12-06 | [2026-12-06](#2026-12-06-) | 실패 | 0 | 0 | - | 0 / 0 | - |
| 2026-12-05 | [슬롭 검사기](#2026-12-05_165448-slop-lint) | 진행 중 (~2027-01-20 정리) | 1 | 1,709 | - | 9 / 6 | [데모](https://jeiel85.github.io/mvp-list/2026-12-05_165448-slop-lint/) |
| 2026-12-05 | [사진입체 스튜디오](#2026-12-05-parallax-photo-studio) | 보관 | 1 | 2,114 | 18 | 7 / 6 | [데모](https://jeiel85.github.io/mvp-list/2026-12-05-parallax-photo-studio/) · [저장소](https://github.com/jeiel85/mvp-parallax-photo-studio) |
| 2026-12-03 | [뜨개차트](#2026-12-03-knit-chart-studio) | 보관 | 3 | 3,198 | 35 | 6 / 3 | [데모](https://jeiel85.github.io/mvp-list/2026-12-03-knit-chart-studio/) · [저장소](https://github.com/jeiel85/mvp-knit-chart-studio) |
| 2026-12-02 | [슬롭린트](#2026-12-02-slop-lint) | 실패 | 0 | 191 | - | 0 / 0 | - |
| 2026-12-01 | [살림장부](#2026-12-01_231340-pocket-ledger) | 보관 | 1 | 1,794 | 18 | 9 / 6 | [데모](https://jeiel85.github.io/mvp-list/2026-12-01_231340-pocket-ledger/) · [저장소](https://github.com/jeiel85/mvp-pocket-ledger) |
| 2026-12-01 | [보표런](#2026-12-01-sight-reading-sprint) | 보관 | 2 | 2,112 | 14 | 3 / 0 | [데모](https://jeiel85.github.io/mvp-list/2026-12-01-sight-reading-sprint/) · [저장소](https://github.com/jeiel85/mvp-sight-reading-sprint) |

<a id="2026-12-09_120024-one-page-report"></a>
## 리포트 한 장 (`one-page-report`)

> CSV 파일을 올리면 클릭 몇 번으로 그룹별 성과 차트와 고객사용 한 장 리포트를 만들어 PNG로 내려받을 수 있어요.

- **상태**: 진행 중
- **누구를 위해**: 매달 광고·SNS 성과를 CSV로 받아 고객사에 리포트를 만들어야 하는 프리랜서 마케터와 퍼포먼스 분석가
- **수익 가설**: 핵심 기능은 무료로 제공하고, 로고·브랜드 색상 적용, 무제한 리포트 템플릿 저장, 고해상도 PNG 내보내기를 1회 결제(예: $9) 프로 언락으로 판매한다. 매달 반복되는 고객 리포트 작업을 줄이고 결과물을 전문적으로 보이게 하려는 프리랜서에게 지불 이유가 분명하다.
- **출처**: Show HN: Postbird – Lightweight Postgres GUI for Mac, Linux and Windows (https://postbirdapp.com/)
- **규모**: 파일 13개 · 코드 2,797줄 · 30 node:test tests passed; browser smoke at 375px: loadErrors 0, clickErrors 0, external requests 0

**작업 이력**

1. `2026-12-09_120024` 트렌드에서 새로 만듦 — 완료

**최근 작업에서 된 것**

- Drag-and-drop or file-picker CSV import with quoted fields, escaped quotes, embedded newlines, BOM removal, delimiter detection (comma/semicolon/tab), duplicate-header handling and ragged-row padding
- Automatic column type detection (number/date/text) with Korean type chips, including currency separators, parentheses negatives and percent values
- Guided pivot builder: group-by column, numeric value column, sum/average/count/min/max, four sort modes and optional type-aware filter (contains, equals, comparisons, empty/not empty)
- Instant Canvas bar and line chart with zero baseline, nice ticks, compact 억/만 axis labels, value labels, truncated/rotated category labels and aria-label
- Aggregated preview table with a 100-row cap, plus separate count-column handling for count aggregation
- User-branded 1080×1350 one-page PNG report (canvas) with title, client, brand name, 3-character logo monogram, accent color, chart, summary cards and top-group table
- Aggregated-table CSV export with UTF-8 BOM and correct quoting, including a dedicated two-column count export
- localStorage persistence: last 3 datasets (reload/delete) and up to 20 named report templates (apply/delete), plus saved branding settings; graceful quota-failure messages
- Built-in 24-row Korean advertising sample dataset for instant trial
- Mobile-first Korean UI at 375px and desktop, empty states, inline validation, keyboard-accessible controls, skip link, lang and title
- Offline-only implementation: no build step, no npm dependencies, no CDN, no network calls, no external fonts or images

**남은 것**

- Logo is a text monogram only; image/SVG logo upload is not implemented
- CSV only — no XLSX, JSON, Google Sheets or pasted-table import
- No multi-dataset merge/join or period-over-period comparison
- Report table shows only the top 7 groups; the full list is available only via CSV export
- Chart has no hover tooltips or keyboard exploration of individual data points (the HTML table is the accessible alternative)
- Very large CSVs (tens of thousands of rows) may feel slow; hard-stopped at 60,000 rows / 5MB
- No PDF/PPT export, dark mode, English UI, cloud sync or share links
- No automated visual regression or accessibility audit beyond the browser smoke run; Korean glyph rendering depends on the OS/browser having a Korean font

**다음에 할 일**

- 1회 결제 Pro 언락($9)을 붙이기: 로고 이미지 업로드, 브랜드 프리셋 저장, PDF/PPT 내보내기, 워터마크 제거를 묶어 반복 리포트 비용을 줄이는 가치를 판매
- 실제 마케터 5명의 월간 CSV로 테스트해 템플릿 재사용률과 리포트 완성까지 걸리는 시간을 측정하고, 유료 전환 퍼널(예시 데이터 → 첫 PNG → 템플릿 저장 → 언락)을 설계
- 고객사 전달 워크플로를 강화: 서버 없는 리포트 파일 번들(HTML+PNG+CSV) 내보내기, 전월 대비 비교, 예약 리마인더로 매달 반복 사용을 습관화

<a id="2026-12-09-context-vocab-garden"></a>
## 문맥 단어밭 (`context-vocab-garden`)

> 읽던 글을 붙여넣고 모르는 단어를 콕 집어 저장하면, 원문 문장 그대로 다시 복습할 수 있다.

- **상태**: 진행 중
- **누구를 위해**: 매일 영어 뉴스레터나 외국어 기사를 읽는 직장인·유학준비생처럼, 따로 단어장 앱을 켤 시간은 없지만 읽다 만난 단어는 잊고 싶지 않은 사람
- **수익 가설**: 무료는 단어 30개까지 저장 가능하고, 1회 결제(약 $5)로 무제한 단어장·Anki/CSV 내보내기·인쇄용 복습 시트를 해금한다. 언어 학습자는 복습 덱 내보내기와 인쇄 자료에 이미 지불 의향이 있으며, 서버 없는 1회성 결제라 운영비가 들지 않는다.
- **출처**: Show HN: Replace ads with words you want to learn (https://palimpscape.com)
- **규모**: 파일 6개 · 코드 1,926줄 · 19 tests passed (node --test app/); headless smoke at 375px: loadErrors=0, clickErrors=0, external requests=0

**작업 이력**

1. `2026-12-09` 트렌드에서 새로 만듦 — 완료

**최근 작업에서 된 것**

- 글 붙여넣기, .txt 파일 불러오기, 예시 글 제공
- 본문 단어 탭으로 단어·원문 문장·내 뜻·추가일 저장
- localStorage 단어밭: 단어/뜻/문장 검색, 뜻 수정, 카드 삭제
- 원문 문장 cloze 복습, 정답 보기, 다시/좋아요 자기 평가, Leitner 5상자 일정
- 오늘 복습 카운터와 단어 수 배지, CSV 내보내기(UTF-8 BOM)
- 한국어 우선 375px 반응형 UI, 빈 상태, 입력 검증, 키보드 접근성, 완전 오프라인

**남은 것**

- 단어 자체나 원문 문장 직접 편집은 뜻 수정만 가능
- JSON 전체 백업/복원, CSV 가져오기, Anki .apkg 직접 생성은 없음
- UTF-8 외 .txt 인코딩 자동 감지 없음
- 삭제 실행 취소(undo)와 대량 삭제 없음
- PWA 설치·서비스 워커 오프라인 캐싱, 다크 모드, TTS/발음 오디오 없음
- 무료 30개 제한과 1회 결제 해금은 미구현
- 복습 세션은 시작 시점의 due 카드 스냅샷을 사용하며, '다시'는 같은 세션 끝에 재등장

**다음에 할 일**

- 읽던 글에서 저장한 단어를 주간 로컬 복습 알림과 인쇄용 복습 시트로 이어 주는 유료 기능을 설계하기
- Anki 호환 CSV/클립보드 형식과 무료 30개 한도·1회 결제 흐름을 실제 학습자 10명에게 검증하기
- 브라우저 확장 없이 웹페이지에서 바로 저장하는 북마클릿과 JSON 백업/복원을 추가해 이탈을 줄이기

<a id="2026-12-08_180012-sprite-sheet-surgeon"></a>
## 스프라이트 정리실 (`sprite-sheet-surgeon`)

> 인디 개발자가 AI로 만든 픽셀 스프라이트 시트를 잘라 정렬하고, 애니메이션으로 미리 본 뒤 깔끔한 시트와 JSON으로 내보낼 수 있다.

- **상태**: 진행 중
- **누구를 위해**: AI 이미지 도구로 픽셀 아트를 뽑아 쓰는 1인 인디 게임 개발자와 게임잼 참가자
- **수익 가설**: 무료 슬라이서로 유입을 만들고, 애니메이션 프리셋과 팔레트 팩을 1회 구매 상품으로 판매한다. 게임잼 직전에 바로 쓸 수 있는 소재라는 점이 구매 근거다.
- **출처**: xikhar/pixelcore (https://github.com/xikhar/pixelcore)
- **규모**: 파일 6개 · 코드 1,837줄 · 20 unit tests passed; browser smoke clicked 10 buttons with loadErrors and clickErrors both empty

**작업 이력**

1. `2026-12-08_180012` 트렌드에서 새로 만듦 — 완료

**최근 작업에서 된 것**

- PNG·WEBP·JPEG 드래그 앤 드롭 및 파일 선택 가져오기, 예제 시트
- 행·열 수동 자르기와 명확한 입력 검증 메시지
- 프레임별 투명 여백 자동 자르기, 공통 기준점 정렬, 피벗 십자선 미리보기
- FPS 조절, 재생·일시정지, 프레임 이동, 잔상(어니언 스킨)
- 배경색 제거와 모서리 색 자동 집기, 허용 오차 조절
- 전체 프레임 대상 팔레트 추출 및 색 스냅
- 정리된 PNG 시트와 JSON 프레임 메타데이터 내보내기
- localStorage 자동 저장·복원, 375px 모바일과 데스크톱 반응형 UI
- 키보드 접근, 한국어 UI, lang·title, 오프라인 동작

**남은 것**

- 이미지에서 행·열을 자동 감지하지 않아 사용자가 직접 입력해야 함
- 여백 자동 자르기는 알파 기준이라 불투명 배경은 배경색 제거를 먼저 켜야 함
- 팔레트 추출이 정확한 RGB 빈도 기반이라 그라데이션·노이즈 이미지에는 거칠 수 있음
- 프레임 순서 드래그 변경, 다중 시트 관리, 4096px 초과 이미지는 지원하지 않음

**다음에 할 일**

- AI 생성 시트의 행·열과 프레임 경계를 자동 감지해 첫 진입 장벽 낮추기
- 걷기·점프·공격 애니메이션 프리셋과 팔레트 팩을 1회 구매 상품으로 붙여 수익화하기
- Unity·Godot·Phaser용 JSON 템플릿과 프로젝트 단위 저장을 추가해 재방문 이유 만들기

<a id="2026-12-08_120122-lowpoly-island-forge"></a>
## 로우폴리 월드 공방 (`lowpoly-island-forge`)

> 게임 개발자와 지도 제작자가 씨앗값과 슬라이더만으로 로우폴리 섬 지형을 만들고 PNG로 내려받을 수 있다.

- **상태**: 진행 중
- **누구를 위해**: 게임 잼에 참여하는 인디 게임 개발자와 테이블탑 RPG용 지도를 빠르게 만들고 싶은 취미 지도 제작자
- **수익 가설**: 고해상도(4K) 내보내기와 프리미엄 바이옴 팔레트 팩을 1회 결제로 판매한다. 게임 잼·프로토타입용 에셋에 소액을 지불하는 인디 개발자층이 이미 존재하고 로우폴리 에셋 마켓도 활성화되어 있기 때문이다.
- **출처**: Show HN: Low-Poly Version of Helsinki (https://helsinki.catjam.fi/)
- **규모**: 파일 10개 · 코드 1,483줄 · node --test app/ 16개 통과, 브라우저 스모크 loadErrors/clickErrors 비어 있음(17/17 버튼 클릭)

**작업 이력**

1. `2026-12-08_120122` 트렌드에서 새로 만듦 — 완료

**최근 작업에서 된 것**

- 씨앗값 기반 절차적 섬 생성과 섬 크기·수면 높이·거칠기 슬라이더
- 등각 투영 Canvas 로우폴리 삼각형 렌더링과 플랫 셰이딩
- 클릭/키보드로 높이기·낮추기 지형 편집, 회전·확대/축소·시점 초기화
- 정글·극지·사막·황혼 4가지 바이옴 테마 즉시 적용
- 현재 화면 PNG 내보내기
- localStorage 자동 저장·수동 저장·불러오기와 빈 상태 안내
- 씨앗값 입력 검증, 되돌리기, 봉우리·육지 비율 요약
- 모바일 우선 반응형 레이아웃과 키보드 포커스/ARIA 상태

**남은 것**

- 지형 편집은 고정 25×25 격자에만 적용되며 브러시 크기·강도 세부 조절은 없음
- 저장 슬롯이 하나뿐이라 여러 월드 이름 관리나 파일 가져오기는 없음
- 물은 별도 평면이 아니라 수면 아래 삼각형을 물색으로 칠해 아주 확대하면 각진 물결이 보임
- 4K 고해상도 내보내기, 프리미엄 팔레트, 나무·집 같은 소품 배치는 미구현
- 한국어 폰트를 번들하지 않아 CJK 폰트가 없는 환경에서는 글자가 네모로 보일 수 있음

**다음에 할 일**

- 고해상도(4K) PNG와 투명 배경 내보내기를 유료 옵션으로 분리해 인디 개발자에게 판매하기
- 여러 월드 저장 슬롯과 JSON 가져오기·내보내기, 바이옴별 소품 팩을 추가해 재방문 이유 만들기
- 게임 잼용 배경 세트·지도 프리셋을 묶은 유료 팩과 사용량 기반 결제를 실험하기

<a id="2026-12-08-rocket-stability-lab"></a>
## 모형 로켓 설계실 (`rocket-stability-lab`)

> 부품을 조립해 모형 로켓을 설계하고 무게중심·압력중심 안정성과 예상 고도를 바로 확인할 수 있다.

- **상태**: 진행 중
- **누구를 위해**: 직접 모형 로켓을 만들어 발사하는 취미 개발자와 STEM 동아리 학생
- **수익 가설**: 날개·동체 템플릿 팩과 인쇄용 SVG 도면 내보내기를 1회 결제로 판매한다. 취미 로켓 제작자는 키트와 도면에 이미 돈을 쓰고, 반복 설계할수록 템플릿 수요가 생긴다.
- **출처**: Show HN: We built a supersonic rocket from scratch (https://www.henryspeiser.com/projects/custom-rocket)
- **규모**: 파일 6개 · 코드 2,020줄 · 20 tests passed; headless Chromium smoke test pressed all 9 buttons with empty loadErrors and clickErrors

**작업 이력**

1. `2026-12-08` 트렌드에서 새로 만듦 — 완료

**최근 작업에서 된 것**

- 노즈·동체·날개·모터 부품 기반 설계 입력과 실시간 측면 도면 캔버스
- 카드보드 도해 근사 기반 무게중심(CG)·압력중심(CP) 및 구경 단위 안정 여유 계산
- 단순 점질량 비행 시뮬레이션으로 예상 최고 고도·최고 속도·최고점 시간·총 비행 시간 계산
- 고도-시간 선형 차트 캔버스와 이륙 추력·저고도 경고
- 날개 1장 1:1 mm 도면 SVG 및 PNG 내보내기
- 입력 검증과 필드별 한국어 오류 메시지, 키보드 접근성, 375px 모바일 우선 레이아웃
- 예시 설계 3종과 localStorage 설계 저장·불러오기·삭제
- 순수 로직 모듈(app/logic.js)과 node:test 단위 테스트 20개

**남은 것**

- 안정성은 Barrowman 해석이 아닌 면적 기반 카드보드 도해 근사라 정밀도에 한계가 있음
- 비행 모델이 1자유도 점질량이라 바람·자세 안정성·날개 플러터·낙하산 회수를 반영하지 않음
- 실제 모터 데이터베이스와 추력 곡선이 없고 평균 추력·연소 시간만 입력함
- 날개 도면만 내보내며 동체·노즈 전개도, 조립 설명서, 다단/클러스터 로켓은 없음
- 영국 단위 변환과 설계 공유/동기화 기능은 없음

**다음에 할 일**

- 실제 모터 제조사 데이터(추력 곡선·총 임펄스)를 내장해 예상 고도 정확도와 신뢰를 높이기
- 날개·동체·노즈 전개도를 묶은 인쇄용 템플릿 팩을 유료 1회 결제 상품으로 만들기
- 안정성 경고와 추천 수정안을 자동 제시하는 설계 코치, 저장한 설계의 링크 공유 기능 추가하기

<a id="2026-12-07_180124-burst-photo-culler"></a>
## 연사 셀렉터 (`burst-photo-culler`)

> 사진가가 연사로 찍은 사진을 브라우저에서 자동으로 묶고 흐린 컷을 걸러 베스트 컷만 빠르게 골라낼 수 있다.

- **상태**: 진행 중
- **누구를 위해**: 행사·결혼식 촬영 후 수백~수천 장의 연사 사진을 정리해야 하는 프리랜서 사진가와 진지한 취미 사진가
- **수익 가설**: 베스트 컷 추천, 세션 저장, CSV 내보내기 같은 작업 흐름 기능을 1회 결제(예: 9,000원) 언락으로 판매한다. 사진가들은 이미 Photo Mechanic·Aftershoot 같은 유료 셀렉 도구에 비용을 지불하고 있어 지불 의향이 검증된 시장이다.
- **출처**: Show HN: TinyDVD shrinks DVDs by 75% while preserving menus and special features (https://github.com/boutell/tinydvd)
- **규모**: 파일 12개 · 코드 2,535줄 · node:test 단위 테스트 25개 통과, 375px Chromium 스모크 테스트 loadErrors/clickErrors 모두 빈 배열

**작업 이력**

1. `2026-12-07_180124` 트렌드에서 새로 만듦 — 완료

**최근 작업에서 된 것**

- 드래그앤드롭/파일 선택으로 로컬 사진 여러 장 가져오기 (서버 업로드 없음)
- JPEG EXIF DateTimeOriginal/DateTime 직접 파싱, 없으면 파일 수정 시각 사용
- 촬영 시각 간격 기준 자동 버스트 묶기 (0.5/1/2/3/5초 선택)
- 캔버스 축소 + 라플라시안 분산 기반 선명도 점수와 상대 선명도 표시
- 버스트별 베스트 컷 추천 배지 및 '베스트만 남기기' 원클릭 정리
- 유지/제외 수동 표시, 토글 해제, 필터(전체/미결정/유지/제외)
- 키보드 탐색과 K/X/B/Esc 단축키
- localStorage에 사진 목록·썸네일·결정·묶기 간격 저장 및 새로고침 복원
- 저장 공간 부족 시 썸네일 제외 폴백과 사용자 경고
- keep/reject/pending 상태를 담은 CSV 내보내기 (Excel용 BOM 포함)
- 오프라인 샘플 사진 7장(2버스트) 생성으로 전체 흐름 체험
- 375px 모바일 우선 반응형 레이아웃, 빈 상태·오류 메시지·접근성 레이블

**남은 것**

- HEIC/HEIF와 PNG/WebP 메타데이터는 읽지 못하며 브라우저 디코딩 지원에 의존
- 선명도는 단순 휴리스틱이라 눈 감김·표정·구도·피사체 흔들림을 판단하지 못함
- 버스트 수동 합치기/나누기와 유사도 기반 재묶기 없음
- 수천 장 배치에서 매 변경마다 전체 목록을 다시 그려 느려질 수 있음 (가상 스크롤 없음)
- 실행 취소/다시 실행 없음
- Lightroom/Capture One 카탈로그 직접 연동, XMP 사이드카, 별점·색상 라벨 동기화 없음
- PWA 설치/서비스 워커 없음 (정적 파일 서버 필요)
- 모바일에서 대용량 원본을 다수 디코딩할 때 메모리 사용량이 큼

**다음에 할 일**

- 1회 결제 언락(예: 9,000원)으로 대용량 배치 처리, 세션 프리셋, Lightroom용 XMP/CSV 고급 내보내기를 제공한다.
- 온디바이스 얼굴·눈 감김·미소 감지(WASM)를 붙여 선명도 휴리스틱을 실제 베스트 컷 추천으로 고도화하고, 사용자 피드백으로 보정한다.
- 가상 스크롤과 백그라운드 분석으로 수천 장 세션을 쾌적하게 만들고, 데스크톱 앱(Electron/Tauri)으로 포장해 카탈로그 연동과 오프라인 설치를 완성한다.

<a id="2026-12-07_150209-cipher-puzzle-desk"></a>
## 암호 해독 데스크 (`cipher-puzzle-desk`)

> 퍼즐 애호가가 매일 한 통의 암호문을 카이사르·비즈네르·회전자 암호 도구로 직접 풀어보는 브라우저 해독 데스크.

- **상태**: 진행 중
- **누구를 위해**: 암호·퍼즐·CTF 입문에 관심 있는 학생과 직장인, 역사 속 암호 장치를 직접 만져보고 싶은 취미 탐구자
- **수익 가설**: 기본 암호 퍼즐은 무료로 두고, 스토리 테마가 있는 추가 문제 팩(예: '냉전 암호국', '해적의 편지')을 1회 구매로 해금한다. 퍼즐 게임 이용자가 레벨 팩에 익숙하게 지불하는 시장이 근거다.
- **출처**: Show HN: German Enigma Machine Walkthrough (https://raemond.com/enigma/)
- **규모**: 파일 7개 · 코드 1,450줄 · 14 tests passed (node --test app/), browser smoke loadErrors/clickErrors 공백

**작업 이력**

1. `2026-12-07_150209` 트렌드에서 새로 만듦 — 완료

**최근 작업에서 된 것**

- 카이사르·비즈네르·3로터 암호 실시간 암호화/복호화 작업대
- 글자별 변환 과정을 보여주는 시각적 트레이스
- 힌트 3단계와 정답 판정이 있는 퍼즐 8개
- 날짜별 오늘의 문제와 localStorage 연속 일수·최고 기록
- 퍼즐별 해결 기록과 최근 14일 해독 기록 화면
- 기록 초기화, 복사, 예문/지우기, 작업대로 문제 불러오기
- 375px 모바일 우선 반응형 레이아웃과 키보드 접근성
- 외부 의존성 없는 오프라인 HTML/CSS/ES 모듈 구성
- node:test 기반 순수 로직 테스트 14개

**남은 것**

- 실제 에니그마의 링 설정·더블 스텝·플러그보드는 구현하지 않고 학습용 3로터 모델로 단순화했습니다.
- 퍼즐이 8개뿐이며 추가 문제 팩·스토리 모드·구매 기능은 없습니다.
- 계정 동기화, 순위표, 기록 내보내기/가져오기는 없습니다.
- 힌트를 연 상태는 새로고침 후 유지되지 않습니다.
- PWA 오프라인 설치(서비스 워커)는 아직 지원하지 않습니다.

**다음에 할 일**

- 테마가 있는 유료 문제 팩 2~3종을 만들고, 무료 문제와 별도로 해금·복원 흐름을 붙이기
- 풀이 시간·힌트 사용 횟수·오답 패턴을 기록해 개인별 난이도 추천과 주간 리포트 제공하기
- 퍼즐 제작 도구를 만들어 사용자가 직접 암호문과 힌트를 만들고 공유할 수 있게 하기

<a id="2026-12-07-gm-improv-desk"></a>
## 즉석 GM 데스크 (`gm-improv-desk`)

> 인디 TRPG 게임마스터가 세션 중 즉석에서 NPC·장소·사건을 만들고 저장·인쇄할 수 있다.

- **상태**: 진행 중
- **누구를 위해**: 처음 DM을 맡은 인디 TRPG 게임마스터와 혼자 플레이하는 솔로 TRPG 유저
- **수익 가설**: 기본 롤 테이블은 무료로 풀고 공포·사이버펑크·미스터리 테마 테이블 팩을 1회 구매로 판매한다. 세션 준비 시간을 줄여주는 콘텐츠 팩이라 재구매와 입소문이 기대된다.
- **출처**: Show HN: D20 Bench – Code-Graded Benchmark for LLMs as 5E Game Masters (https://d20bench.com)
- **규모**: 파일 7개 · 코드 1,531줄 · 16 tests passed (node --test app/); headless Chromium smoke: loadErrors [], clickErrors []

**작업 이력**

1. `2026-12-07` 트렌드에서 새로 만듦 — 완료

**최근 작업에서 된 것**

- 시드 기반으로 재현 가능한 NPC·장소·사건 훅 생성
- 카드 필드별 다시 뽑기와 전체 새 시드 뽑기
- 즐겨찾기 저장·태그·검색·불러오기·새로 뽑기·삭제를 localStorage에 영속화
- 클립보드 복사용 텍스트 카드와 인쇄 전용 레이아웃
- 기본 롤 테이블 편집, 사용자 항목 저장 및 기본값 복원
- JSON 내보내기/가져오기와 입력 검증 오류 메시지
- 375px 모바일 우선 반응형 UI, 키보드 탭 이동, 스크린리더용 상태 알림

**남은 것**

- 사용자 테이블 팩을 여러 개 이름 붙여 관리하거나 병합하는 기능은 없습니다.
- 인쇄는 현재 카드 한 장만 지원하며 즐겨찾기 전체 인쇄는 없습니다.
- 즐겨찾기 전체 JSON 백업/복원과 세션별 폴더 정리는 없습니다.
- 주사위 굴림, NPC 능력치, 특정 TRPG 시스템 규칙 연동은 없습니다.
- 삭제에 대한 실행 취소(undo)는 없습니다.

**다음에 할 일**

- 공포·사이버펑크·미스터리 테마 테이블 팩을 여러 개 저장하고 골라 쓰는 팩 관리 기능을 만든다.
- 테이블 팩을 JSON으로 사고팔 수 있도록 결제 없이도 미리보기와 라이선스 표시가 있는 배포 형식을 붙인다.
- 세션 기록(등장 NPC, 장소, 사건 로그)을 카드 묶음으로 저장하고 PDF/한 장 인쇄로 내보내는 기능을 추가한다.

<a id="2026-12-06-"></a>
## 2026-12-06 (`2026-12-06-`)

> 

- **상태**: 실패 — 결과 파일 없음
- **규모**: 파일 0개 · 코드 0줄 · 테스트 기록 없음

<a id="2026-12-05_165448-slop-lint"></a>
## 슬롭 검사기 (`slop-lint`)

> 글을 붙여넣으면 AI가 자주 쓰는 상투적 표현과 군더더기를 짚어 주고 슬롭 점수를 매기는 웹 앱

- **상태**: 진행 중
- **누구를 위해**: AI로 초안을 뽑은 뒤 기계적인 문체를 걸러내고 싶은 블로거, 마케터, 학생
- **수익 가설**: 기본 검사는 무료로 열고, 팀·브랜드별 금칙어와 대체 표현을 담은 맞춤 규칙 팩(JSON)을 유료로 판매한다. 문체 통일이 필요한 콘텐츠 팀이 반복 구매할 수 있다는 점이 근거다.
- **출처**: 용은님 요청 (직접 요청)
- **규모**: 파일 8개 · 코드 1,709줄 · 18개 테스트 통과(node --test app/), 브라우저 스모크 loadErrors·clickErrors 모두 빈 배열

**작업 이력**

1. `2026-12-05_165448` 요청으로 새로 만듦 — 완료

**최근 작업에서 된 것**

- 붙여넣은 글을 즉시 분석해 0~100점 슬롭 점수와 등급을 보여 줌
- 문제 표현을 글 안에서 유형별 색상으로 하이라이트
- 74개의 기본 규칙(상투적 표현, 애매한 말, 유행어, 군더더기, 접속사 남용) 제공
- 유형별 켜기/끄기로 점수와 하이라이트가 실시간으로 달라짐
- 중복을 제거한 대체 표현 목록과 원클릭 정리본 복사
- 규칙 선택·수정·추가·삭제·기본 복원 기능
- 글, 규칙, 유형 설정을 localStorage에 저장하고 다시 불러오기
- 모바일 우선 반응형 레이아웃과 키보드 접근성, 한국어 UI
- 네트워크 요청 없는 순수 정적 파일 구성

**남은 것**

- 규칙 팩을 JSON으로 가져오기/내보내기하는 기능이 없음
- 문제 표현을 하나씩 골라 적용하는 기능 없이 정리본 일괄 치환만 제공
- 한국어는 단순 부분 문자열 매칭이라 조사·활용형에 따른 오탐 가능성이 있음
- 문장 길이, 반복, 수동태 등 문법적 분석은 하지 않음
- 점수 산정 방식을 사용자가 직접 조정할 수 없음
- 계정, 동기화, 팀 공유, 사용 기록 기능이 없음

**다음에 할 일**

- 팀·브랜드별 금칙어와 대체 표현을 담은 규칙 팩을 JSON으로 가져오고 내보내는 기능을 만들어 유료 팩 판매 기반을 마련하기
- 원문과 정리본을 나란히 비교하고 표현별로 적용/건너뛰기를 고르는 편집 화면을 추가해 유료 사용 가치를 높이기
- 자주 쓰는 문체 프로필을 여러 개 저장하고 검사 결과 요약을 공유할 수 있게 해 콘텐츠 팀의 반복 사용을 유도하기

<a id="2026-12-05-parallax-photo-studio"></a>
## 사진입체 스튜디오 (`parallax-photo-studio`)

> 정지 사진 한 장에 깊이를 칠하고 짧은 패럴랙스 루프 영상으로 내려받을 수 있습니다.

- **상태**: 보관
- **누구를 위해**: 제품 사진과 인물 사진으로 릴스·틱톡·랜딩페이지용 짧은 모션 클립을 만드는 프리랜서 디자이너와 1인 셀러
- **수익 가설**: 워터마크 없는 1080p 내보내기와 모션 프리셋 팩을 1회 구매(약 6달러)로 판매합니다. 디자이너들은 이미 LUT·프리셋 팩에 돈을 쓰고, 내보내기 직전이 가장 자연스러운 결제 지점이기 때문입니다.
- **출처**: antfu/img-auto-parallax (https://github.com/antfu/img-auto-parallax)
- **규모**: 파일 6개 · 코드 2,114줄 · 18 tests passed · browser smoke 16/16 buttons with 0 load/click errors · sample→depth edit→preset→save/load→WebM export flow passed

**작업 이력**

1. `2026-12-05` 트렌드에서 새로 만듦 — 완료

**최근 작업에서 된 것**

- 드래그 앤 드롭·파일 선택 사진 업로드와 캔버스 렌더링, 전 과정 클라이언트 사이드 처리
- 밝기와 세로 위치를 이용한 자동 깊이 추정 및 근거리/원거리 붓 깊이 편집
- 움직임 크기·방향·루프 길이를 조절하는 실시간 패럴랙스 미리보기
- MediaRecorder 기반 WebM 루프 내보내기, 무료 워터마크와 프로 데모 제거 토글
- 프로젝트(사진+깊이+설정)와 모션 프리셋의 localStorage 저장·불러오기·삭제
- 샘플 사진 즉시 생성으로 바로 체험 가능
- 모바일 우선 반응형 UI, 한국어 안내·검증 메시지, 키보드 포커스, 오프라인 동작

**남은 것**

- 깊이 추정이 AI 모델이 아니라 밝기·세로 위치 기반 휴리스틱이라 복잡한 사진은 붓 보정이 필요합니다.
- 붓 실행 취소/다시 실행과 브러시 커서 미리보기가 없습니다.
- 여러 프로젝트 관리, 프로젝트 이름 지정, 내보내기 해상도 선택이 없습니다.
- 워터마크 제거는 실제 결제가 아닌 로컬 데모 토글입니다.
- Safari 등 MediaRecorder를 지원하지 않는 브라우저에서는 WebM 내보내기가 되지 않습니다.
- localStorage 용량이 부족하면 프로젝트 저장이 실패할 수 있습니다.

**다음에 할 일**

- 깊이 추정을 온디바이스 경량 모델로 업그레이드하고 붓 undo/redo와 브러시 커서를 추가하기
- 1080p/4K 해상도 선택과 워터마크 제거 유료 라이선스(결제·복원)를 붙이기
- 프리셋 팩 판매, 여러 프로젝트 관리, 릴스·틱톡용 세로/정사각 비율 템플릿을 제공하기

<a id="2026-12-03-knit-chart-studio"></a>
## 뜨개차트 (`knit-chart-studio`)

> 이름이나 문구를 입력하면 뜨개·십자수용 픽셀 도안과 단별 코 안내를 만들어 주는 도구

- **상태**: 보관
- **누구를 위해**: 선물용 니트나 십자수를 직접 뜨는 취미 뜨개인과 소규모 핸드메이드 판매자
- **수익 가설**: 고해상도 인쇄용 도안과 추가 서체·팔레트를 1회 결제로 해금한다. Etsy와 Ravelry에서 개인 맞춤 도안이 꾸준히 유료로 거래되는 점이 근거다.
- **출처**: Show HN: Type anything, knit a real sweater (https://artspark.ai/knit)
- **규모**: 파일 8개 · 코드 3,198줄 · 35 tests passed with node --test app/; browser smoke loadErrors=[] and clickErrors=[] at 375px

**작업 이력**

1. `2026-12-03` 트렌드에서 새로 만듦 — 완료
2. `2026-12-03_144133` 고치기 — 완료
3. `2026-12-04` 고치기 — 완료

**최근 작업에서 된 것**

- 십자수 모드에 실 가닥 수(1·2·3가닥) 선택을 추가하고 실 소요량 계산에 반영
- 실 소요량 여유분을 10~20%에서 조절할 수 있게 하고 전체·색별 미터에 반영
- 프로젝트 저장 데이터에 가닥 수와 여유분을 함께 저장하고 불러오기에서도 복원
- 저장 목록에 만들 것, 선택한 게이지·카운트, 가닥 수, 가로 코 수를 표시
- 도안·통계·색 범례·단별 안내를 함께 인쇄하는 인쇄 버튼과 인쇄용 스타일 추가
- 바뀐 계산과 저장 데이터에 대한 node:test 테스트 추가

**남은 것**

- 인쇄는 브라우저 인쇄 기능을 쓰므로 A4 다중 페이지 자동 분할이나 PDF 전용 레이아웃은 아직 없음
- 이전에 저장한 프로젝트에는 가닥 수·여유분이 없어 기본값(2가닥, 10%)으로 불러온 뒤 다시 저장해야 함
- 여유분은 추정 미터에 일괄 적용되며 실 브랜드·장력·색별 손실 차이까지 보정하지는 않음

**다음에 할 일**

- 인쇄물을 A4 여러 장으로 나누고 페이지마다 도안 조각과 범례를 반복 배치하기
- 실 브랜드·굵기별 미터 환산 보정값을 고르게 해 소요량 추정을 더 정확하게 만들기
- 저장한 프로젝트 카드에 가닥 수·여유분과 완성 치수 미리보기를 함께 보여 주기

<a id="2026-12-02-slop-lint"></a>
## 슬롭린트 (`slop-lint`)

> AI가 쓴 글을 붙여넣으면 상투적 표현과 기계적인 문장을 짚어 주고, 한 번에 자연스럽게 고칠 수 있게 해 줍니다.

- **상태**: 실패 — 구현 실패 (app/index.html이 만들어지지 않음)
- **누구를 위해**: AI로 초안을 쓰고 퇴고에 시간을 쓰는 마케터, 에디터, 비영어권 실무자
- **수익 가설**: 브랜드 보이스 규칙 팩과 리포트 내보내기를 약 $9 1회 결제로 판매. 매일 퇴고하는 실무자는 반복 사용하므로 자기만의 규칙을 저장하고 공유하는 기능에 지불할 이유가 있다.
- **출처**: Show HN: A GUI for polishing the text your coding agent writes (https://draftmux.raine.dev/)
- **규모**: 파일 1개 · 코드 191줄 · 테스트 기록 없음

<a id="2026-12-01_231340-pocket-ledger"></a>
## 살림장부 (`pocket-ledger`)

> 수입과 지출을 빠르게 적고 이번 달 합계와 남은 잔액을 한눈에 확인하는 가계부.

- **상태**: 보관
- **누구를 위해**: 가입과 스프레드시트가 부담스러운 1인 가구·학생·사회초년생처럼 매일 씀씀이를 간단히 기록하고 싶은 사람
- **수익 가설**: 무료 기본 장부에 월별 요약 리포트, 색상 테마, CSV 내보내기 같은 부가 기능을 1회 결제(약 3,000~5,000원)로 판매한다. 기록을 오래 쌓는 사용자일수록 백업·내보내기 수요가 크고, 서버 없이 브라우저에 저장해 운영 비용이 거의 없어 현실적이다.
- **출처**: 주인님 요청 (직접 요청)
- **규모**: 파일 6개 · 코드 1,794줄 · 18 tests passed; browser smoke loadErrors=[] clickErrors=[]

**작업 이력**

1. `2026-12-01_231340` 요청으로 새로 만듦 — 완료

**최근 작업에서 된 것**

- 지출·수입 기록 추가 (금액, 카테고리, 날짜, 선택 메모)
- 전체 잔액과 선택한 달의 수입·지출·순액 요약
- 월·카테고리 필터로 기록 탐색
- 기록 수정·삭제와 즉시 재계산
- localStorage 저장으로 새로고침 후에도 유지
- CSV 내보내기 (BOM 포함, 엑셀 한글 호환)
- 입력 검증과 필드별 한국어 오류 메시지
- 휴대폰 우선 반응형 레이아웃, 빈 상태, 키보드 접근성
- 순수 로직 모듈과 node:test 단위 테스트 18개

**남은 것**

- 서버 동기화·기기 간 백업 없음 (브라우저 저장 공간을 지우면 데이터가 사라짐)
- 예산 설정, 반복 지출, 목표 저축, 그래프 리포트 없음
- 카테고리를 사용자가 직접 추가·수정할 수 없음
- 요약 합계는 월 필터만 반영하고 카테고리 필터는 목록에만 적용됨
- CSV 가져오기, 다중 통화, 공유 기능 없음
- 서비스 워커 기반 설치형 오프라인 앱(PWA)은 아님

**다음에 할 일**

- 월별 카테고리 지출 그래프와 전월 대비 리포트를 유료 부가 기능으로 붙이기
- CSV 가져오기·내보내기와 브라우저 백업 파일을 묶어 데이터 이전 불안을 줄이기
- 예산 알림과 반복 지출 자동 기록을 추가해 매일 다시 열어 보는 습관을 만들기

<a id="2026-12-01-sight-reading-sprint"></a>
## 보표런 (`sight-reading-sprint`)

> 피아노 입문자가 화면 악보를 보고 건반을 눌러 60초 동안 얼마나 정확하게 읽는지 매일 연습하는 웹 앱

- **상태**: 보관
- **누구를 위해**: 악보 읽기가 느린 피아노 입문자와 독학생
- **수익 가설**: 기본 음계 외에 조표·리듬·덧줄 난이도별 악보 팩을 1회 결제로 해금. 독학 피아노 학습자는 이미 교재와 앱에 소액을 지출하는 습관이 있어 전환 장벽이 낮습니다.
- **출처**: Show HN: Web app to practice piano from a MIDI file (https://piano.alexitc.com)
- **규모**: 파일 8개 · 코드 2,112줄 · 14 tests passed; browser smoke loadErrors [] clickErrors []

**작업 이력**

1. `None` None — 완료
2. `2026-12-01_170719` 고치기 — 완료

**최근 작업에서 된 것**

- 연습 시작 버튼 위에 오늘 날짜로 기록된 연습 횟수를 표시
- 연습을 마쳐 기록이 저장되거나 기록을 지우면 오늘 연습 횟수가 바로 갱신됨
- 오늘 연습 횟수를 세는 순수 함수 countSessionsOn과 단위 테스트 추가

**다음에 할 일**

- 오늘 연습 횟수를 주간 연습 횟수와 함께 보여 주는 요약 카드 추가
- 자정이 지나도 열린 화면에서 오늘 날짜와 횟수가 자동으로 갱신되게 하기
- 연습 횟수와 정확도 추이를 함께 보는 간단한 주간 그래프 추가
