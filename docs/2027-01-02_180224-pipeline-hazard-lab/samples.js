export const SAMPLES = [
  {
    id: "basic",
    title: "기본: 의존 명령 사슬",
    hint: "x1→x2→x3→x4로 이어지는 RAW 해저드입니다. 전방전달을 껐다 켜며 스톨 수를 비교해 보세요.",
    mode: "inorder",
    forwarding: true,
    stalls: true,
    program: [
      "# x1 = 5, x2 = 10, x3 = 15, x4 = 25",
      "addi x1, x0, 5",
      "add x2, x1, x1",
      "add x3, x2, x1",
      "add x4, x3, x2",
    ].join("\n"),
  },
  {
    id: "loaduse",
    title: "로드-사용 해저드",
    hint: "lw 결과를 바로 쓰는 add에서 1사이클 스톨이 생깁니다. 전방전달을 끄면 2사이클로 늘어납니다.",
    mode: "inorder",
    forwarding: true,
    stalls: true,
    program: [
      "# 0x100(256)의 값 10을 읽어 두 배로 만든 뒤 1을 더합니다",
      "addi x1, x0, 256",
      "lw x2, 0(x1)",
      "add x3, x2, x2",
      "addi x4, x0, 1",
      "add x5, x3, x4",
    ].join("\n"),
  },
  {
    id: "memcopy",
    title: "메모리 복사와 합",
    hint: "0x100(10)과 0x104(20)을 더해 0x108에 저장하고 다시 읽습니다. sw→lw 순서를 눈여겨 보세요.",
    mode: "inorder",
    forwarding: true,
    stalls: true,
    program: [
      "# mem[0x100]=10, mem[0x104]=20, mem[0x108]=30",
      "addi x1, x0, 256",
      "lw x2, 0(x1)",
      "lw x3, 4(x1)",
      "add x4, x2, x3",
      "sw x4, 8(x1)",
      "lw x5, 8(x1)",
    ].join("\n"),
  },
  {
    id: "branch",
    title: "조건 분기와 플러시",
    hint: "beq가 EX에서 해결되는 동안 잘못 가져온 명령 두 개가 X(플러시)로 버려집니다.",
    mode: "inorder",
    forwarding: true,
    stalls: true,
    program: [
      "# x1 == x1 이므로 beq는 항상 분기합니다",
      "addi x1, x0, 3",
      "addi x2, x0, 0",
      "beq x1, x1, skip",
      "addi x2, x0, 99",
      "skip:",
      "addi x3, x2, 7",
    ].join("\n"),
  },
  {
    id: "ooo-demo",
    title: "비순차 실행 데모",
    hint: "비순차 실행으로 전환해 로드가 끝나기를 기다리는 동안 독립 명령이 먼저 실행되는 모습을 보세요.",
    mode: "ooo",
    forwarding: true,
    stalls: true,
    program: [
      "# 로드 결과를 기다리는 동안 독립 명령이 먼저 실행됩니다",
      "addi x1, x0, 256",
      "lw x2, 0(x1)",
      "add x3, x2, x2",
      "add x4, x2, x2",
      "add x5, x3, x4",
      "addi x6, x0, 7",
      "addi x7, x0, 3",
    ].join("\n"),
  },
];

export const DEFAULT_SAMPLE_ID = "basic";

export function getSample(id) {
  return SAMPLES.find((s) => s.id === id) || null;
}
