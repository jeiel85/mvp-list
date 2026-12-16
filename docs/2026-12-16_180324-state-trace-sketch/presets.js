// Ready-to-edit examples shown in the preset picker.
export const PRESETS = [
  {
    id: "auth",
    name: "로그인 흐름",
    source: `# 로그인 상태 흐름
state 로그아웃
state 로그인중
state 로그인됨
state 잠김

start 로그아웃

로그아웃 -> 로그인중 : 로그인
로그인중 -> 로그인됨 : 성공
로그인중 -> 로그아웃 : 취소
로그인중 -> 잠김 : 삼회실패
잠김 -> 로그아웃 : 시간경과
로그인됨 -> 로그아웃 : 로그아웃`,
  },
  {
    id: "order",
    name: "주문과 결제",
    source: `# 주문 결제 상태 흐름
state 장바구니
state 결제중
state 결제됨
state 배송중
state 취소됨
state 환불됨

start 장바구니

장바구니 -> 결제중 : 결제시작
결제중 -> 결제됨 : 승인
결제중 -> 장바구니 : 거절
결제중 -> 취소됨 : 사용자취소
결제됨 -> 배송중 : 출고
결제됨 -> 환불됨 : 환불요청
배송중 -> 환불됨 : 반품접수
취소됨 -> 장바구니 : 다시담기`,
  },
  {
    id: "player",
    name: "미디어 플레이어",
    source: `# 재생 버튼 하나로 배우는 상태 전이
state 정지
state 재생중
state 일시정지
state 종료

start 정지

정지 -> 재생중 : 재생
재생중 -> 일시정지 : 일시정지
일시정지 -> 재생중 : 재개
재생중 -> 종료 : 끝까지재생
종료 -> 정지 : 처음으로
정지 -> 종료 : 바로종료`,
  },
];

export const DEFAULT_SOURCE = PRESETS[0].source;
