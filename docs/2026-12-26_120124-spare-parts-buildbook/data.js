export const CATEGORIES = [
  { id: 'block', name: '블록' },
  { id: 'beam', name: '빔' },
  { id: 'pin', name: '핀' },
  { id: 'gear', name: '기어' },
  { id: 'wheel', name: '바퀴' },
];

export const PARTS = [
  { id: 'b1x2', name: '1x2 블록', category: 'block' },
  { id: 'b2x2', name: '2x2 블록', category: 'block' },
  { id: 'b2x4', name: '2x4 블록', category: 'block' },
  { id: 'beam5', name: '5홀 빔', category: 'beam' },
  { id: 'beam7', name: '7홀 빔', category: 'beam' },
  { id: 'beam9', name: '9홀 빔', category: 'beam' },
  { id: 'beam11', name: '11홀 빔', category: 'beam' },
  { id: 'pin', name: '연결 핀', category: 'pin' },
  { id: 'pinLong', name: '롱 핀', category: 'pin' },
  { id: 'gear8', name: '8톱니 기어', category: 'gear' },
  { id: 'gear16', name: '16톱니 기어', category: 'gear' },
  { id: 'gear24', name: '24톱니 기어', category: 'gear' },
  { id: 'wheelS', name: '소형 바퀴', category: 'wheel' },
  { id: 'wheelM', name: '중형 바퀴', category: 'wheel' },
  { id: 'wheelL', name: '대형 바퀴', category: 'wheel' },
];

export const MODELS = [
  {
    id: 'mini-cart',
    name: '미니 카트',
    level: '초급',
    minutes: 10,
    blurb: '7홀 빔 두 개로 차대를 만들고 바퀴 네 개를 다는 가장 작은 굴러가는 모형.',
    parts: { b2x4: 1, beam7: 2, pin: 4, wheelS: 4 },
    steps: [
      {
        title: '차대 조립',
        tip: '7홀 빔 두 개를 나란히 놓고 핀 네 개로 고정하세요.',
        shapes: [
          { t: 'beam', x: 180, y: 118, n: 7, a: 0, c: '#e5484d' },
          { t: 'beam', x: 180, y: 148, n: 7, a: 0, c: '#e5484d' },
          { t: 'pin', x: 136, y: 133, a: 90, c: '#4b5563' },
          { t: 'pin', x: 165, y: 133, a: 90, c: '#4b5563' },
          { t: 'pin', x: 195, y: 133, a: 90, c: '#4b5563' },
          { t: 'pin', x: 224, y: 133, a: 90, c: '#4b5563' },
        ],
      },
      {
        title: '짐칸 블록 얹기',
        tip: '2x4 블록을 차대 가운데에 눌러 끼웁니다.',
        shapes: [{ t: 'block', x: 180, y: 92, w: 4, h: 2, c: '#f4b41a' }],
      },
      {
        title: '바퀴 달기',
        tip: '소형 바퀴 네 개를 차대 아래 양쪽에 끼우면 완성!',
        shapes: [
          { t: 'wheel', x: 130, y: 170, r: 17, c: '#374151' },
          { t: 'wheel', x: 230, y: 170, r: 17, c: '#374151' },
          { t: 'wheel', x: 152, y: 176, r: 17, c: '#374151' },
          { t: 'wheel', x: 208, y: 176, r: 17, c: '#374151' },
        ],
      },
    ],
  },
  {
    id: 'spinning-top',
    name: '회전 팽이',
    level: '초급',
    minutes: 8,
    blurb: '16톱니 기어를 손가락으로 튕겨 돌리는 책상 위 팽이.',
    parts: { b2x2: 1, beam5: 1, gear16: 1, pin: 1 },
    steps: [
      {
        title: '축 세우기',
        tip: '2x2 블록 위에 핀을 세워 회전축을 만듭니다.',
        shapes: [
          { t: 'block', x: 180, y: 196, w: 2, h: 2, c: '#f4b41a' },
          { t: 'pin', x: 180, y: 164, a: 90, c: '#4b5563' },
        ],
      },
      {
        title: '기어 끼우기',
        tip: '16톱니 기어를 축에 끼워 무게 중심을 잡습니다.',
        shapes: [
          { t: 'gear', x: 180, y: 132, r: 34, teeth: 16, c: '#12a594' },
          { t: 'beam', x: 180, y: 92, n: 5, a: 90, c: '#2f6fed' },
        ],
      },
      {
        title: '손잡이 달기',
        tip: '5홀 빔을 축 끝에 가로로 끼워 손잡이를 만듭니다.',
        shapes: [{ t: 'beam', x: 180, y: 56, n: 5, a: 0, c: '#7c5cff' }],
      },
    ],
  },
  {
    id: 'gear-windmill',
    name: '톱니 풍차',
    level: '중급',
    minutes: 15,
    blurb: '큰 기어와 작은 기어가 맞물려 날개가 천천히 도는 풍차.',
    parts: { b2x2: 1, beam5: 1, beam7: 1, gear8: 1, gear24: 1, pinLong: 2, pin: 1 },
    steps: [
      {
        title: '기둥 세우기',
        tip: '2x2 블록에 롱 핀을 세우고 7홀 빔을 길게 연결합니다.',
        shapes: [
          { t: 'block', x: 180, y: 204, w: 2, h: 2, c: '#2f6fed' },
          { t: 'pin', x: 180, y: 178, a: 90, c: '#4b5563', long: true },
          { t: 'beam', x: 180, y: 138, n: 7, a: 90, c: '#2f6fed' },
        ],
      },
      {
        title: '기어 맞물기',
        tip: '24톱니 기어를 기둥 위에, 8톱니 기어를 옆에 맞물리게 답니다.',
        shapes: [
          { t: 'gear', x: 180, y: 92, r: 36, teeth: 24, c: '#f4b41a' },
          { t: 'gear', x: 224, y: 122, r: 20, teeth: 8, c: '#f08c00' },
          { t: 'pin', x: 224, y: 122, a: 0, c: '#4b5563' },
        ],
      },
      {
        title: '날개 달기',
        tip: '5홀 빔 두 개를 엇갈리게 끼우고 롱 핀으로 중심을 고정합니다.',
        shapes: [
          { t: 'beam', x: 180, y: 92, n: 5, a: 25, c: '#e5484d' },
          { t: 'beam', x: 180, y: 92, n: 5, a: 115, c: '#7c5cff' },
          { t: 'pin', x: 180, y: 92, a: 0, c: '#4b5563', long: true },
        ],
      },
    ],
  },
  {
    id: 'hand-cart',
    name: '손수레',
    level: '초급',
    minutes: 12,
    blurb: '손잡이를 잡고 끌고 다니는 두 바퀴 손수레.',
    parts: { b2x4: 1, beam5: 2, pin: 2, wheelM: 2 },
    steps: [
      {
        title: '프레임과 손잡이',
        tip: '5홀 빔 두 개를 직각으로 연결해 손수레 뼈대를 만듭니다.',
        shapes: [
          { t: 'beam', x: 196, y: 148, n: 5, a: 0, c: '#2f6fed' },
          { t: 'beam', x: 104, y: 112, n: 5, a: 90, c: '#2f6fed' },
          { t: 'pin', x: 112, y: 148, a: 0, c: '#4b5563' },
          { t: 'pin', x: 240, y: 148, a: 0, c: '#4b5563' },
        ],
      },
      {
        title: '짐칸 얹기',
        tip: '2x4 블록을 프레임 위에 올려 짐을 실을 자리를 만듭니다.',
        shapes: [{ t: 'block', x: 188, y: 118, w: 4, h: 2, c: '#f4b41a' }],
      },
      {
        title: '바퀴 달기',
        tip: '중형 바퀴 두 개를 양옆에 끼워 굴러가게 합니다.',
        shapes: [
          { t: 'wheel', x: 112, y: 176, r: 23, c: '#374151' },
          { t: 'wheel', x: 258, y: 176, r: 23, c: '#374151' },
        ],
      },
    ],
  },
  {
    id: 'mini-crane',
    name: '미니 크레인',
    level: '중급',
    minutes: 18,
    blurb: '9홀 빔 기둥과 11홀 빔 붐대로 만드는 탁상용 크레인.',
    parts: { b2x2: 1, beam5: 1, beam9: 1, beam11: 1, gear8: 1, pin: 6, pinLong: 1 },
    steps: [
      {
        title: '받침대',
        tip: '2x2 블록에 롱 핀을 세워 회전 받침을 만듭니다.',
        shapes: [
          { t: 'block', x: 180, y: 202, w: 2, h: 2, c: '#f4b41a' },
          { t: 'pin', x: 180, y: 170, a: 90, c: '#4b5563', long: true },
          { t: 'gear', x: 180, y: 190, r: 17, teeth: 8, c: '#12a594' },
        ],
      },
      {
        title: '기둥 세우기',
        tip: '9홀 빔을 세우고 핀으로 받침대와 단단히 고정합니다.',
        shapes: [
          { t: 'beam', x: 180, y: 128, n: 9, a: 90, c: '#2f6fed' },
          { t: 'pin', x: 180, y: 166, a: 0, c: '#4b5563' },
          { t: 'pin', x: 180, y: 140, a: 0, c: '#4b5563' },
        ],
      },
      {
        title: '붐대와 보조대',
        tip: '11홀 빔을 비스듬히 올리고 5홀 빔 보조대로 받친 뒤 핀으로 고정합니다.',
        shapes: [
          { t: 'beam', x: 156, y: 68, n: 11, a: -22, c: '#e5484d' },
          { t: 'beam', x: 152, y: 112, n: 5, a: 62, c: '#12a594' },
          { t: 'pin', x: 180, y: 58, a: 0, c: '#4b5563' },
          { t: 'pin', x: 205, y: 84, a: 0, c: '#4b5563' },
          { t: 'pin', x: 228, y: 46, a: 90, c: '#4b5563' },
        ],
      },
    ],
  },
  {
    id: 'gear-clocktower',
    name: '기어 시계탑',
    level: '고급',
    minutes: 25,
    blurb: '세 가지 기어를 시곗바늘처럼 단 두 기둥 시계탑.',
    parts: { b2x4: 2, beam9: 2, gear8: 1, gear16: 1, gear24: 1, pinLong: 3 },
    steps: [
      {
        title: '기초와 두 기둥',
        tip: '2x4 블록 두 개를 쌓고 양옆에 9홀 빔 기둥을 세웁니다.',
        shapes: [
          { t: 'block', x: 180, y: 208, w: 4, h: 2, c: '#2f6fed' },
          { t: 'block', x: 180, y: 164, w: 4, h: 2, c: '#2f6fed' },
          { t: 'beam', x: 134, y: 104, n: 9, a: 90, c: '#f4b41a' },
          { t: 'beam', x: 226, y: 104, n: 9, a: 90, c: '#f4b41a' },
        ],
      },
      {
        title: '기어 세 개 배치',
        tip: '24·16·8톱니 기어를 차례로 맞물리게 놓습니다.',
        shapes: [
          { t: 'gear', x: 180, y: 104, r: 35, teeth: 24, c: '#12a594' },
          { t: 'gear', x: 232, y: 148, r: 24, teeth: 16, c: '#f08c00' },
          { t: 'gear', x: 128, y: 148, r: 17, teeth: 8, c: '#e5484d' },
        ],
      },
      {
        title: '축 고정',
        tip: '롱 핀 세 개로 기어 중심을 축에 고정하면 완성!',
        shapes: [
          { t: 'pin', x: 180, y: 104, a: 0, c: '#4b5563', long: true },
          { t: 'pin', x: 232, y: 148, a: 0, c: '#4b5563', long: true },
          { t: 'pin', x: 128, y: 148, a: 0, c: '#4b5563', long: true },
        ],
      },
    ],
  },
  {
    id: 'puppy',
    name: '꼬리 흔드는 강아지',
    level: '중급',
    minutes: 14,
    blurb: '기어 꼬리를 단 블록 강아지. 책상 위에 세워 두기 좋아요.',
    parts: { b2x2: 2, b1x2: 2, beam5: 2, pin: 6, gear8: 1 },
    steps: [
      {
        title: '몸통과 머리',
        tip: '2x2 블록 두 개를 몸통과 머리로 놓고 핀으로 목을 연결합니다.',
        shapes: [
          { t: 'pin', x: 182, y: 134, a: 0, c: '#4b5563' },
          { t: 'pin', x: 190, y: 142, a: 0, c: '#4b5563' },
          { t: 'block', x: 158, y: 150, w: 2, h: 2, c: '#f4b41a' },
          { t: 'block', x: 208, y: 116, w: 2, h: 2, c: '#f4b41a' },
        ],
      },
      {
        title: '다리 달기',
        tip: '5홀 빔 두 개를 세워 앞다리와 뒷다리를 만듭니다.',
        shapes: [
          { t: 'pin', x: 144, y: 158, a: 90, c: '#4b5563' },
          { t: 'pin', x: 172, y: 158, a: 90, c: '#4b5563' },
          { t: 'beam', x: 144, y: 192, n: 5, a: 90, c: '#2f6fed' },
          { t: 'beam', x: 172, y: 192, n: 5, a: 90, c: '#2f6fed' },
        ],
      },
      {
        title: '꼬리·귀·주둥이',
        tip: '8톱니 기어를 꼬리로 달고, 1x2 블록으로 귀와 주둥이를 붙입니다.',
        shapes: [
          { t: 'gear', x: 118, y: 140, r: 17, teeth: 8, c: '#f08c00' },
          { t: 'pin', x: 118, y: 140, a: 0, c: '#4b5563' },
          { t: 'block', x: 208, y: 90, w: 1, h: 2, c: '#8d5524' },
          { t: 'block', x: 242, y: 120, w: 1, h: 2, c: '#8d5524' },
          { t: 'pin', x: 212, y: 112, a: 0, c: '#111827' },
        ],
      },
    ],
  },
  {
    id: 'desk-fan',
    name: '작은 선풍기',
    level: '중급',
    minutes: 12,
    blurb: '16톱니 기어에 5홀 빔 날개를 단 책상용 선풍기.',
    parts: { b2x2: 1, beam5: 3, gear8: 1, gear16: 1, pin: 3, wheelS: 1 },
    steps: [
      {
        title: '둥근 받침',
        tip: '소형 바퀴를 받침으로 깔고 2x2 블록을 올립니다.',
        shapes: [
          { t: 'wheel', x: 180, y: 196, r: 28, c: '#6b7280' },
          { t: 'block', x: 180, y: 196, w: 2, h: 2, c: '#2f6fed' },
          { t: 'pin', x: 180, y: 168, a: 90, c: '#4b5563' },
        ],
      },
      {
        title: '기둥과 모터 기어',
        tip: '5홀 빔을 세우고 8톱니 기어와 16톱니 기어를 차례로 답니다.',
        shapes: [
          { t: 'beam', x: 180, y: 128, n: 5, a: 90, c: '#f4b41a' },
          { t: 'gear', x: 180, y: 158, r: 20, teeth: 8, c: '#f08c00' },
          { t: 'pin', x: 180, y: 158, a: 0, c: '#4b5563' },
          { t: 'gear', x: 180, y: 90, r: 29, teeth: 16, c: '#12a594' },
        ],
      },
      {
        title: '날개 달기',
        tip: '5홀 빔 두 개를 엇갈려 끼우고 핀으로 고정합니다.',
        shapes: [
          { t: 'beam', x: 180, y: 90, n: 5, a: 20, c: '#e5484d' },
          { t: 'beam', x: 180, y: 90, n: 5, a: 80, c: '#7c5cff' },
          { t: 'pin', x: 180, y: 90, a: 0, c: '#4b5563' },
        ],
      },
    ],
  },
  {
    id: 'block-tower',
    name: '탑 쌓기',
    level: '초급',
    minutes: 6,
    blurb: '블록만으로 높이 쌓아 올리는 첫 조립 프로젝트.',
    parts: { b2x4: 3, b2x2: 2, b1x2: 2 },
    steps: [
      {
        title: '넓은 바닥',
        tip: '2x4 블록 두 개를 나란히 쌓아 바닥을 만듭니다.',
        shapes: [
          { t: 'block', x: 180, y: 206, w: 4, h: 2, c: '#2f6fed' },
          { t: 'block', x: 180, y: 162, w: 4, h: 2, c: '#e5484d' },
        ],
      },
      {
        title: '중간층',
        tip: '2x2 블록을 가운데에 올리고 2x4 블록으로 한 층 더 쌓습니다.',
        shapes: [
          { t: 'block', x: 180, y: 118, w: 2, h: 2, c: '#f4b41a' },
          { t: 'block', x: 180, y: 74, w: 4, h: 2, c: '#12a594' },
        ],
      },
      {
        title: '꼭대기 장식',
        tip: '2x2 블록을 맨 위에 올리고 1x2 블록을 양옆에 세워 마무리합니다.',
        shapes: [
          { t: 'block', x: 180, y: 30, w: 2, h: 2, c: '#f08c00' },
          { t: 'block', x: 144, y: 76, w: 1, h: 2, c: '#7c5cff' },
          { t: 'block', x: 216, y: 76, w: 1, h: 2, c: '#7c5cff' },
        ],
      },
    ],
  },
  {
    id: 'mining-truck',
    name: '광산 트럭',
    level: '고급',
    minutes: 22,
    blurb: '대형 바퀴 네 개와 기어 핸들이 달린 든든한 화물 트럭.',
    parts: { b2x4: 2, beam7: 2, beam5: 2, gear8: 1, pin: 6, wheelL: 4 },
    steps: [
      {
        title: '섀시',
        tip: '7홀 빔 두 개를 나란히 놓고 핀 네 개로 단단히 잇습니다.',
        shapes: [
          { t: 'beam', x: 180, y: 122, n: 7, a: 0, c: '#6b7280' },
          { t: 'beam', x: 180, y: 150, n: 7, a: 0, c: '#6b7280' },
          { t: 'pin', x: 140, y: 136, a: 90, c: '#4b5563' },
          { t: 'pin', x: 166, y: 136, a: 90, c: '#4b5563' },
          { t: 'pin', x: 194, y: 136, a: 90, c: '#4b5563' },
          { t: 'pin', x: 220, y: 136, a: 90, c: '#4b5563' },
        ],
      },
      {
        title: '짐칸과 운전석',
        tip: '2x4 블록 두 개로 짐칸과 운전석을 만들고 기어 핸들을 답니다.',
        shapes: [
          { t: 'beam', x: 216, y: 100, n: 5, a: 90, c: '#12a594' },
          { t: 'beam', x: 252, y: 100, n: 5, a: 90, c: '#12a594' },
          { t: 'block', x: 144, y: 100, w: 4, h: 2, c: '#f4b41a' },
          { t: 'block', x: 234, y: 100, w: 4, h: 2, c: '#f4b41a' },
          { t: 'gear', x: 234, y: 100, r: 18, teeth: 8, c: '#e5484d' },
        ],
      },
      {
        title: '큰 바퀴와 지붕 핀',
        tip: '대형 바퀴 네 개를 달고 운전석 위에 핀 두 개를 꽂습니다.',
        shapes: [
          { t: 'wheel', x: 128, y: 172, r: 24, c: '#374151' },
          { t: 'wheel', x: 170, y: 172, r: 24, c: '#374151' },
          { t: 'wheel', x: 212, y: 172, r: 24, c: '#374151' },
          { t: 'wheel', x: 254, y: 172, r: 24, c: '#374151' },
          { t: 'pin', x: 216, y: 68, a: 0, c: '#f4b41a' },
          { t: 'pin', x: 252, y: 68, a: 0, c: '#f4b41a' },
        ],
      },
    ],
  },
  {
    id: 'wind-turbine',
    name: '풍차 발전기',
    level: '고급',
    minutes: 24,
    blurb: '11홀 빔 타워 위에 24·16톱니 기어 발전기를 올린 풍력 발전기.',
    parts: { b2x2: 2, beam5: 2, beam9: 1, beam11: 1, gear16: 1, gear24: 1, pinLong: 4 },
    steps: [
      {
        title: '타워와 버팀대',
        tip: '2x2 블록 위에 11홀 빔을 세우고 9홀 빔 버팀대로 받칩니다.',
        shapes: [
          { t: 'block', x: 150, y: 206, w: 2, h: 2, c: '#2f6fed' },
          { t: 'beam', x: 150, y: 140, n: 11, a: 90, c: '#6b7280' },
          { t: 'beam', x: 196, y: 162, n: 9, a: -55, c: '#12a594' },
          { t: 'pin', x: 160, y: 204, a: 0, c: '#4b5563', long: true },
          { t: 'pin', x: 150, y: 180, a: 0, c: '#4b5563', long: true },
        ],
      },
      {
        title: '발전기 하우징',
        tip: '2x2 블록을 타워 꼭대기에 올리고 두 기어를 맞물려 답니다.',
        shapes: [
          { t: 'block', x: 170, y: 56, w: 2, h: 2, c: '#f4b41a' },
          { t: 'gear', x: 160, y: 56, r: 30, teeth: 24, c: '#12a594' },
          { t: 'gear', x: 208, y: 56, r: 22, teeth: 16, c: '#f08c00' },
        ],
      },
      {
        title: '회전 날개',
        tip: '5홀 빔 두 개를 날개로 끼우고 롱 핀 두 개로 축을 고정합니다.',
        shapes: [
          { t: 'beam', x: 160, y: 56, n: 5, a: 25, c: '#e5484d' },
          { t: 'beam', x: 160, y: 56, n: 5, a: 85, c: '#7c5cff' },
          { t: 'pin', x: 160, y: 56, a: 0, c: '#4b5563', long: true },
          { t: 'pin', x: 208, y: 56, a: 0, c: '#4b5563', long: true },
        ],
      },
    ],
  },
  {
    id: 'rope-robot',
    name: '줄넘기 로봇',
    level: '고급',
    minutes: 20,
    blurb: '기어 머리와 양손 크랭크를 단 로봇. 손을 돌리면 줄넘기를 하듯 움직여요.',
    parts: { beam7: 2, beam5: 2, b1x2: 2, gear8: 2, gear16: 1, pin: 8, wheelS: 2 },
    steps: [
      {
        title: '몸통과 어깨',
        tip: '7홀 빔 두 개를 세워 몸통을 만들고 양옆에 1x2 블록을 답니다.',
        shapes: [
          { t: 'pin', x: 146, y: 126, a: 0, c: '#4b5563' },
          { t: 'pin', x: 214, y: 126, a: 0, c: '#4b5563' },
          { t: 'block', x: 128, y: 126, w: 1, h: 2, c: '#f08c00' },
          { t: 'block', x: 232, y: 126, w: 1, h: 2, c: '#f08c00' },
          { t: 'beam', x: 162, y: 126, n: 7, a: 90, c: '#2f6fed' },
          { t: 'beam', x: 198, y: 126, n: 7, a: 90, c: '#2f6fed' },
        ],
      },
      {
        title: '다리와 발바퀴',
        tip: '5홀 빔 두 개를 다리로 세우고 소형 바퀴를 발에 답니다.',
        shapes: [
          { t: 'beam', x: 168, y: 192, n: 5, a: 90, c: '#12a594' },
          { t: 'beam', x: 196, y: 192, n: 5, a: 90, c: '#12a594' },
          { t: 'wheel', x: 168, y: 220, r: 14, c: '#374151' },
          { t: 'wheel', x: 196, y: 220, r: 14, c: '#374151' },
        ],
      },
      {
        title: '기어 머리와 양손',
        tip: '16톱니 기어를 머리로 얹고 8톱니 기어 두 개를 얼굴과 손에 답니다.',
        shapes: [
          { t: 'gear', x: 180, y: 54, r: 30, teeth: 16, c: '#12a594' },
          { t: 'gear', x: 180, y: 56, r: 14, teeth: 8, c: '#f4b41a' },
          { t: 'gear', x: 122, y: 92, r: 19, teeth: 8, c: '#e5484d' },
          { t: 'pin', x: 180, y: 58, a: 0, c: '#111827' },
          { t: 'pin', x: 180, y: 82, a: 90, c: '#4b5563' },
          { t: 'pin', x: 118, y: 92, a: 0, c: '#4b5563' },
          { t: 'pin', x: 122, y: 108, a: 90, c: '#4b5563' },
          { t: 'pin', x: 238, y: 92, a: 0, c: '#4b5563' },
          { t: 'pin', x: 234, y: 108, a: 90, c: '#4b5563' },
        ],
      },
    ],
  },
];
