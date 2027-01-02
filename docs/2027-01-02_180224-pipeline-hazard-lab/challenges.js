// Challenge definitions and pure grading logic.
import { parseProgram } from "./parser.js";
import { simulateProgram } from "./sim.js";

export const CHALLENGES = [
  {
    id: "drop-nops",
    title: "1. NOP을 걷어내라",
    desc: "전방전달이 켜진 순차 실행입니다. 불필요한 NOP을 지워 8사이클 이하로 줄이세요. x4는 16이 되어야 합니다.",
    hint: "NOP은 아무 일도 하지 않지만 파이프라인 자리를 차지합니다.",
    mode: "inorder",
    forwarding: true,
    stalls: true,
    targetCycles: 8,
    expect: { 4: 16 },
    starter: [
      "addi x1, x0, 5",
      "nop",
      "nop",
      "add x2, x1, x1",
      "add x3, x2, x1",
      "addi x4, x3, 1",
    ].join("\n"),
  },
  {
    id: "hide-load-use",
    title: "2. 로드-사용 스톨 숨기기",
    desc: "전방전달이 켜져 있어도 로드 바로 다음에 그 값을 쓰면 1사이클 스톨이 생깁니다. 명령어 순서를 바꿔 9사이클 이하로 줄이세요. x3=20, x5=40을 유지해야 합니다.",
    hint: "두 번째 lw를 먼저 발급하면 첫 번째 lw의 결과를 기다리는 동안 메모리 작업이 진행됩니다.",
    mode: "inorder",
    forwarding: true,
    stalls: true,
    targetCycles: 9,
    expect: { 3: 20, 5: 40 },
    starter: [
      "addi x1, x0, 256",
      "lw x2, 0(x1)",
      "add x3, x2, x2",
      "lw x4, 4(x1)",
      "add x5, x4, x3",
    ].join("\n"),
  },
  {
    id: "fill-delay-slots",
    title: "3. 전방전달 없이 빈칸 채우기",
    desc: "전방전달이 꺼져 있어 의존 명령 사이에 2사이클씩 멈춥니다. 독립적인 addi들을 의존성 사이에 끼워 넣어 14사이클 이하로 줄이세요. x4=8을 유지해야 합니다.",
    hint: "스톨로 비는 자리에 다른 일을 하는 명령어를 배치하면 전체 사이클이 줄어듭니다.",
    mode: "inorder",
    forwarding: false,
    stalls: true,
    targetCycles: 14,
    expect: { 4: 8 },
    starter: [
      "addi x1, x0, 2",
      "add x2, x1, x1",
      "add x3, x2, x1",
      "add x4, x3, x1",
      "addi x8, x0, 3",
      "addi x9, x0, 4",
      "addi x10, x0, 5",
    ].join("\n"),
  },
  {
    id: "ooo-nops",
    title: "4. 비순차 실행의 힘",
    desc: "비순차 실행(ROB) 모드입니다. NOP을 모두 제거해 10사이클 이하로 줄이세요. x3=20, x5=14, x6=24를 유지해야 합니다.",
    hint: "NOP도 ROB 자리를 차지합니다. 지우고 나면 로드가 끝나기를 기다리는 동안 독립 명령이 먼저 실행됩니다.",
    mode: "ooo",
    forwarding: true,
    stalls: true,
    targetCycles: 10,
    expect: { 3: 20, 5: 14, 6: 24 },
    starter: [
      "addi x1, x0, 256",
      "lw x2, 0(x1)",
      "nop",
      "nop",
      "nop",
      "add x3, x2, x2",
      "addi x4, x0, 7",
      "add x5, x4, x4",
      "add x6, x5, x2",
    ].join("\n"),
  },
];

export function getChallenge(id) {
  return CHALLENGES.find((c) => c.id === id) || null;
}

export function challengeConfig(challenge) {
  return {
    mode: challenge.mode,
    forwarding: challenge.forwarding,
    stalls: challenge.stalls,
  };
}

export function evaluateChallenge(challenge, source) {
  const parsed = parseProgram(source);
  if (!parsed.ok) {
    return {
      status: "error", challengeId: challenge.id, errors: parsed.errors,
      message: "프로그램에 문법 오류가 있어 채점할 수 없습니다.",
      totalCycles: null, targetCycles: challenge.targetCycles, regMismatches: [],
    };
  }
  const sim = simulateProgram(parsed.instructions, challengeConfig(challenge));
  const regMismatches = [];
  for (const [reg, expected] of Object.entries(challenge.expect)) {
    const actual = sim.finalRegs[Number(reg)] | 0;
    if (actual !== expected) regMismatches.push({ reg: Number(reg), expected, actual });
  }
  let status = "fail";
  let message = "";
  if (sim.stats.aborted) {
    status = "error";
    message = "프로그램이 끝나지 않았습니다 (사이클 한도 초과). 분기 조건을 확인하세요.";
  } else if (sim.stats.runtimeErrors > 0) {
    status = "error";
    message = "메모리 주소 오류가 발생했습니다. lw/sw 주소를 확인하세요.";
  } else if (sim.totalCycles <= challenge.targetCycles && regMismatches.length === 0) {
    status = "pass";
    message = `성공! ${sim.totalCycles}사이클 (목표 ${challenge.targetCycles}사이클 이하)로 통과했습니다.`;
  } else if (sim.totalCycles > challenge.targetCycles && regMismatches.length === 0) {
    message = `${sim.totalCycles}사이클로 목표(${challenge.targetCycles}사이클)보다 ${sim.totalCycles - challenge.targetCycles}사이클 느립니다.`;
  } else if (regMismatches.length > 0) {
    const detail = regMismatches.map((m) => `x${m.reg}: 기대 ${m.expected}, 실제 ${m.actual}`).join(" / ");
    message = `결과 레지스터가 다릅니다 (${detail}). 명령어를 지우지 말고 순서만 바꿔 보세요.`;
  }
  return {
    status, challengeId: challenge.id, errors: [], message,
    totalCycles: sim.totalCycles, targetCycles: challenge.targetCycles,
    regMismatches, sim,
  };
}
