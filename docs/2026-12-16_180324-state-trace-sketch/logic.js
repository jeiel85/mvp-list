// Pure model logic: line-based DSL parsing, static analysis, and simulation.
// No DOM access here so everything can be unit tested with node:test.

const STATE_NAME = /^[\p{L}_][\p{L}\p{N}_]*$/u;
const EVENT_NAME = /^[\p{L}\p{N}_][\p{L}\p{N}_\- ]*$/u;
const TRANSITION = /^([^\s:]+)\s*(?:->|→)\s*([^\s:]+)\s*:\s*(.+)$/u;

function err(line, message) {
  return { line, message };
}

/**
 * Parse a state machine source.
 * Grammar (one statement per line, # starts a comment):
 *   state Idle
 *   start Idle
 *   Idle -> Loading : 열기
 * Returns a partial model even when there are errors, so the editor can still
 * draw what is valid.
 */
export function parse(source) {
  const states = [];
  const transitions = [];
  const errors = [];
  const seen = new Set();
  let initial = null;
  let startLine = 0;

  const lines = String(source == null ? "" : source).split(/\r?\n/);

  lines.forEach((raw, index) => {
    const line = index + 1;
    const text = raw.replace(/\s+#.*$/, "").trim();
    if (!text || text.startsWith("#") || text.startsWith("//")) return;

    let match = text.match(/^state\s+(.+)$/u);
    if (match) {
      const name = match[1].trim();
      if (!STATE_NAME.test(name)) {
        errors.push(err(line, `상태 이름이 올바르지 않습니다: "${name}" (문자/숫자/밑줄만 사용)`));
      } else if (seen.has(name)) {
        errors.push(err(line, `이미 선언한 상태입니다: ${name}`));
      } else {
        seen.add(name);
        states.push({ name, line });
      }
      return;
    }

    match = text.match(/^start\s+(.+)$/u);
    if (match) {
      const name = match[1].trim();
      if (initial !== null) {
        errors.push(err(line, `시작 상태는 하나만 지정할 수 있습니다 (이미 ${startLine}행에서 지정)`));
      } else if (!STATE_NAME.test(name)) {
        errors.push(err(line, `시작 상태 이름이 올바르지 않습니다: "${name}"`));
      } else {
        initial = name;
        startLine = line;
      }
      return;
    }

    match = text.match(TRANSITION);
    if (match) {
      const from = match[1].trim();
      const to = match[2].trim();
      const event = match[3].trim();
      if (!EVENT_NAME.test(event)) {
        errors.push(err(line, `이벤트 이름이 올바르지 않습니다: "${event}"`));
      } else {
        transitions.push({ from, to, event, line });
      }
      return;
    }

    errors.push(err(line, `알 수 없는 문법입니다: "${text}"`));
  });

  if (!states.length) {
    errors.push(err(0, "상태가 하나도 없습니다. `state 이름`으로 상태를 선언하세요."));
    return { states, transitions: [], initial: null, errors };
  }

  const names = new Set(states.map((s) => s.name));
  const valid = [];
  for (const t of transitions) {
    let ok = true;
    if (!names.has(t.from)) {
      errors.push(err(t.line, `선언되지 않은 상태입니다: ${t.from}`));
      ok = false;
    }
    if (!names.has(t.to)) {
      errors.push(err(t.line, `선언되지 않은 상태입니다: ${t.to}`));
      ok = false;
    }
    if (ok) valid.push(t);
  }

  if (initial === null) {
    errors.push(err(0, "시작 상태가 없습니다. `start 이름`을 추가하세요."));
  } else if (!names.has(initial)) {
    errors.push(err(startLine, `시작 상태로 선언되지 않은 상태입니다: ${initial}`));
    initial = null;
  }

  return { states, transitions: valid, initial, errors };
}

function reachableFrom(model) {
  const reachable = new Set();
  if (!model.initial) return reachable;
  const queue = [model.initial];
  reachable.add(model.initial);
  while (queue.length) {
    const current = queue.shift();
    for (const t of model.transitions) {
      if (t.from === current && !reachable.has(t.to)) {
        reachable.add(t.to);
        queue.push(t.to);
      }
    }
  }
  return reachable;
}

/**
 * Static checks: unreachable states, reachable dead ends, and ambiguous
 * duplicate (state, event) transitions that end in different states.
 */
export function analyze(model) {
  const warnings = [];
  if (!model || !model.states.length || !model.initial) return warnings;

  const reachable = reachableFrom(model);
  for (const state of model.states) {
    if (!reachable.has(state.name)) {
      warnings.push({
        type: "unreachable",
        line: state.line,
        message: `도달할 수 없는 상태입니다: ${state.name}`,
      });
    }
  }

  for (const state of model.states) {
    if (!reachable.has(state.name)) continue;
    const outgoing = model.transitions.some((t) => t.from === state.name);
    if (!outgoing) {
      warnings.push({
        type: "dead-end",
        line: state.line,
        message: `끝나는 상태(나가는 전이 없음)입니다: ${state.name}`,
      });
    }
  }

  const groups = new Map();
  for (const t of model.transitions) {
    const key = `${t.from}\u0000${t.event}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  for (const group of groups.values()) {
    const targets = [...new Set(group.map((t) => t.to))];
    if (targets.length > 1) {
      warnings.push({
        type: "duplicate",
        line: group[1].line,
        message: `같은 상태에서 같은 이벤트가 서로 다른 곳으로 갑니다: ${group[0].from} / ${group[0].event} → ${targets.join(", ")}`,
      });
    }
  }

  return warnings;
}

export function enabledEvents(model, current) {
  if (!model || !current) return [];
  const seen = new Set();
  const result = [];
  for (const t of model.transitions) {
    if (t.from !== current || seen.has(t.event)) continue;
    seen.add(t.event);
    result.push({ event: t.event, to: t.to, line: t.line });
  }
  return result;
}

export function initialSim(model) {
  return { current: model && model.initial ? model.initial : null, log: [] };
}

export function applyEvent(model, sim, event) {
  if (!sim || !sim.current) {
    return { ok: false, sim, error: "시뮬레이션할 시작 상태가 없습니다." };
  }
  const transition = model.transitions.find(
    (t) => t.from === sim.current && t.event === event,
  );
  if (!transition) {
    return {
      ok: false,
      sim,
      error: `지금 상태(${sim.current})에서는 "${event}" 이벤트를 실행할 수 없습니다.`,
    };
  }
  const entry = {
    from: transition.from,
    to: transition.to,
    event: transition.event,
    line: transition.line,
  };
  return {
    ok: true,
    error: null,
    entry,
    sim: { current: transition.to, log: [...sim.log, entry] },
  };
}

export function undoSim(sim) {
  if (!sim || !sim.log.length) return sim;
  const last = sim.log[sim.log.length - 1];
  return { current: last.from, log: sim.log.slice(0, -1) };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Seeded random walk. Repeats the same seed deterministically and never picks
 * an event that is not enabled in the current state.
 */
export function randomWalk(model, seed, maxSteps) {
  const steps = Math.max(0, Math.floor(Number(maxSteps) || 0));
  const rng = mulberry32(Number(seed) || 0);
  let sim = initialSim(model);
  if (!sim.current) {
    return { sim, taken: 0, stopped: "시작 상태가 없습니다." };
  }
  let taken = 0;
  for (let i = 0; i < steps; i += 1) {
    const options = enabledEvents(model, sim.current);
    if (!options.length) {
      return {
        sim,
        taken,
        stopped: `${sim.current}에서 가능한 이벤트가 없어 멈췄습니다.`,
      };
    }
    const pick = options[Math.floor(rng() * options.length)];
    const result = applyEvent(model, sim, pick.event);
    if (!result.ok) break;
    sim = result.sim;
    taken += 1;
  }
  return { sim, taken, stopped: taken >= steps ? "요청한 걸음 수만큼 이동했습니다." : null };
}
