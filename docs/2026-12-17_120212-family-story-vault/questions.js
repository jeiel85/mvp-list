export const DECKS = [
  {
    id: "childhood",
    label: "어린 시절",
    intro: "처음 살던 동네와 그때의 하루를 떠올려 봅니다.",
    questions: [
      { id: "childhood-1", text: "태어나서 처음 기억나는 장면은 무엇인가요?" },
      { id: "childhood-2", text: "어릴 때 살던 집은 어떤 모습이었나요?" },
      { id: "childhood-3", text: "가장 친했던 친구와 무슨 놀이를 했나요?" },
      { id: "childhood-4", text: "어릴 적 가장 무서웠던 일은 무엇이었나요?" },
      { id: "childhood-5", text: "명절이나 생일에는 가족이 어떻게 모였나요?" },
      { id: "childhood-6", text: "그 시절 가장 좋아하던 음식은 무엇이었나요?" }
    ]
  },
  {
    id: "work",
    label: "일과 삶",
    intro: "일과 돈, 선택의 순간에 대한 이야기를 꺼내 봅니다.",
    questions: [
      { id: "work-1", text: "첫 직장은 어디였고 무슨 일을 했나요?" },
      { id: "work-2", text: "일하면서 가장 자랑스러웠던 순간은 언제인가요?" },
      { id: "work-3", text: "힘든 시기를 어떻게 견뎌 내셨나요?" },
      { id: "work-4", text: "지금이라면 다르게 선택하고 싶은 일이 있나요?" },
      { id: "work-5", text: "돈에 대해 가족에게 꼭 들려주고 싶은 조언은 무엇인가요?" },
      { id: "work-6", text: "은퇴 후 하루는 어떻게 보내고 계신가요?" }
    ]
  },
  {
    id: "family",
    label: "가족",
    intro: "만남과 이별, 함께한 사람들에 대해 이야기합니다.",
    questions: [
      { id: "family-1", text: "배우자와 처음 만난 날을 기억하시나요?" },
      { id: "family-2", text: "부모님이 어떤 분이었는지 들려주세요." },
      { id: "family-3", text: "자녀가 태어났을 때의 기분은 어땠나요?" },
      { id: "family-4", text: "가족과 함께한 가장 행복한 여행은 어디였나요?" },
      { id: "family-5", text: "가족에게 미안했던 일이 있다면 무엇인가요?" },
      { id: "family-6", text: "우리 가족에게 꼭 지켰으면 하는 약속이 있나요?" }
    ]
  },
  {
    id: "lessons",
    label: "배운 것",
    intro: "살아오며 얻은 지혜와 마음가짐을 남깁니다.",
    questions: [
      { id: "lessons-1", text: "지금의 나를 만든 가장 큰 배움은 무엇인가요?" },
      { id: "lessons-2", text: "후회되는 일을 어떻게 받아들이셨나요?" },
      { id: "lessons-3", text: "누군가에게 꼭 해 주고 싶은 말이 있나요?" },
      { id: "lessons-4", text: "힘들 때 마음을 다잡는 나만의 방법이 있나요?" },
      { id: "lessons-5", text: "지금 가장 감사한 사람은 누구인가요?" },
      { id: "lessons-6", text: "앞으로 남은 시간에 가장 하고 싶은 일은 무엇인가요?" }
    ]
  }
];

export function findDeck(deckId) {
  return DECKS.find((deck) => deck.id === deckId) || DECKS[0];
}

export function findQuestion(questionId) {
  for (const deck of DECKS) {
    const question = deck.questions.find((item) => item.id === questionId);
    if (question) return { deck, question };
  }
  return null;
}
