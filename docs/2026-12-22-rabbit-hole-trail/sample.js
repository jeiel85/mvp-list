export function makeSampleState({ newId, now }) {
  const base = Date.parse(now);
  const stamp = (hoursAgo) => new Date(base - hoursAgo * 3600_000).toISOString();
  const trailA = newId();
  const trailB = newId();

  const a1 = newId();
  const a2 = newId();
  const a3 = newId();
  const a4 = newId();
  const a5 = newId();
  const a6 = newId();
  const a7 = newId();

  const b1 = newId();
  const b2 = newId();
  const b3 = newId();

  return {
    version: 1,
    activeTrailId: trailA,
    trails: [
      {
        id: trailA,
        title: "도시의 밤은 어디로 갔나",
        createdAt: stamp(26),
        findings: [
          {
            id: a1,
            url: "https://www.nature.com/articles/light-pollution-ecology",
            domain: "nature.com",
            title: "빛 공해가 철새 이동을 바꾼다는 연구",
            note: "철새 경로 교란 수치가 표로 정리되어 있어 인용하기 좋다.",
            tag: "gold",
            parentId: null,
            createdAt: stamp(25),
          },
          {
            id: a2,
            url: "https://www.darksky.org/reports/global-atlas",
            domain: "darksky.org",
            title: "국제 다크스카이 협회의 밝기 지도",
            note: "도시별 하늘 밝기를 비교할 수 있는 지도. 한국 데이터도 있다.",
            tag: "lead",
            parentId: a1,
            createdAt: stamp(24),
          },
          {
            id: a3,
            url: "https://www.sciencedirect.com/science/article/led-insects",
            domain: "sciencedirect.com",
            title: "LED 교체 이후 곤충 개체수 감소",
            note: "가로등 색온도와 곤충 유인율의 상관관계. 그래프를 확인했다.",
            tag: "gold",
            parentId: a2,
            createdAt: stamp(22),
          },
          {
            id: a4,
            url: "https://www.theverge.com/smart-streetlight-glitch",
            domain: "theverge.com",
            title: "스마트 가로등 센서 오작동 사례",
            note: "우리 동네와 같은 모델은 아니어서 이 갈래는 접었다.",
            tag: "dead-end",
            parentId: a2,
            createdAt: stamp(20),
          },
          {
            id: a5,
            url: "https://news.seoul.go.kr/env/lighting-plan",
            domain: "news.seoul.go.kr",
            title: "서울시 조명 환경 개선 계획",
            note: "2027년까지 교체 물량과 예산이 나온다. 담당 부서 연락처도 확인.",
            tag: "lead",
            parentId: a3,
            createdAt: stamp(17),
          },
          {
            id: a6,
            url: "https://www.travel.earth/dark-sky-trips",
            domain: "travel.earth",
            title: "별을 보려면 어디로 가야 할까",
            note: "국내 암흑 관측지 후보 세 곳. 글 마무리에 쓸 수 있을 듯.",
            tag: "question",
            parentId: a5,
            createdAt: stamp(12),
          },
          {
            id: a7,
            url: "https://petapixel.com/night-sky-exposure",
            domain: "petapixel.com",
            title: "달빛 아래 야간 사진 노출 계산",
            note: "썸네일용 사진을 직접 찍을 때 참고할 계산법.",
            tag: "lead",
            parentId: a6,
            createdAt: stamp(9),
          },
        ],
      },
      {
        id: trailB,
        title: "뉴스레터 첫 문장 모으기",
        createdAt: stamp(6),
        findings: [
          {
            id: b1,
            url: "https://www.copyblogger.com/great-openers",
            domain: "copyblogger.com",
            title: "독자를 붙잡는 첫 문장 12가지",
            note: "질문형 오프닝은 3번째 유형이 가장 자연스러웠다.",
            tag: "gold",
            parentId: null,
            createdAt: stamp(5),
          },
          {
            id: b2,
            url: "https://www.newyorker.com/style/lede-analysis",
            domain: "newyorker.com",
            title: "뉴요커 리드 문장 구조 분석",
            note: "장면 묘사로 시작하는 방식. 내 글에는 조금 과하다.",
            tag: "dead-end",
            parentId: b1,
            createdAt: stamp(4),
          },
          {
            id: b3,
            url: "https://www.niemanlab.org/newsletter-habits",
            domain: "niemanlab.org",
            title: "뉴스레터 구독자가 첫 문단에서 이탈하는 이유",
            note: "스크롤 깊이 데이터가 있다. 다음 호에 실험해 보기.",
            tag: "question",
            parentId: b1,
            createdAt: stamp(3),
          },
        ],
      },
    ],
  };
}
