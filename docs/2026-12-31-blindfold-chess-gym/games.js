export const GAMES = [
  {
    id: 'immortal',
    title: '불멸의 대국',
    players: '아돌프 안데르센 vs 라이오넬 키제리츠키',
    year: 1851,
    event: '런던 국제 대회',
    hero: 'w',
    result: '1-0',
    summary: '퀸과 룩 두 개를 내주고도 체크메이트로 끝내는 낭만주의 체스의 정점.',
    focus: '대담한 희생 뒤에 남는 가벼운 기물들의 협동을 머릿속에 그려 보세요.',
    moves: [
      'e4', 'e5', 'f4', 'exf4', 'Bc4', 'Qh4+', 'Kf1', 'b5', 'Bxb5', 'Nf6',
      'Nf3', 'Qh6', 'd3', 'Nh5', 'Nh4', 'Qg5', 'Nf5', 'c6', 'g4', 'Nf6',
      'Rg1', 'cxb5', 'h4', 'Qg6', 'h5', 'Qg5', 'Qf3', 'Ng8', 'Bxf4', 'Qf6',
      'Nc3', 'Bc5', 'Nd5', 'Qxb2', 'Bd6', 'Bxg1', 'e5', 'Qxa1+', 'Ke2', 'Na6',
      'Nxg7+', 'Kd8', 'Qf6+', 'Nxf6', 'Be7#',
    ],
  },
  {
    id: 'opera',
    title: '오페라 극장의 대국',
    players: '폴 모피 vs 브라운슈바이크 공작 · 이주아르 백작',
    year: 1858,
    event: '파리 오페라 극장',
    hero: 'w',
    result: '1-0',
    summary: '모든 기물을 조화롭게 전개해 17수 만에 마무리한 모피의 교과서적 공격.',
    focus: '전개가 끝난 기물들이 어떻게 한 줄로 이어져 왕을 압박하는지 따라가 보세요.',
    moves: [
      'e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4', 'dxe5', 'Bxf3', 'Qxf3', 'dxe5',
      'Bc4', 'Nf6', 'Qb3', 'Qe7', 'Nc3', 'c6', 'Bg5', 'b5', 'Nxb5', 'cxb5',
      'Bxb5+', 'Nbd7', 'O-O-O', 'Rd8', 'Rxd7', 'Rxd7', 'Rd1', 'Qe6',
      'Bxd7+', 'Nxd7', 'Qb8+', 'Nxb8', 'Rd8#',
    ],
  },
  {
    id: 'legal',
    title: '레갈의 함정',
    players: '프랑수아 앙투안 드 레갈 vs 생브리',
    year: 1750,
    event: '파리',
    hero: 'w',
    result: '1-0',
    summary: '퀸을 미끼로 내주고 두 기물로 왕을 가두는 짧고 강렬한 함정.',
    focus: '퀸을 잃는 수를 당연하게 받아들이는 순간, 세 기물의 협공이 보입니다.',
    moves: [
      'e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6',
      'Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#',
    ],
  },
];

export function getGame(id) {
  return GAMES.find((game) => game.id === id) || null;
}
