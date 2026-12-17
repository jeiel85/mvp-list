(function () {
  'use strict';

  const L = window.YardLogic;
  const R = window.YardRender;
  if (!L || !R) return;

  const STORAGE_KEY = 'yard-water-flow-lab:layouts:v1';
  const TICK_MS = 150;
  const TOOL_HINTS = {
    raise: '지도를 문질러 흙을 쌓아 올립니다.',
    lower: '지도를 문질러 흙을 파냅니다. 웅덩이를 만들기에 좋습니다.',
    smooth: '울퉁불퉁한 곳을 주변 높낮이에 맞춰 고릅니다.',
    swale: '낮은 홈을 파서 물을 모으고 땅으로 스며들게 합니다.',
    berm: '흙 둔덕을 쌓아 물의 흐름을 막고 옆으로 돌립니다.',
    rainGarden: '오목한 빗물정원입니다. 물을 머금고 빠르게 스며듭니다.',
    hard: '포장면입니다. 물이 스며들지 않고 빠르게 흘러갑니다.',
    erase: '놓은 구조물을 지웁니다. 흙의 높낮이는 그대로 남습니다.'
  };
  const SIZE_LABELS = { small: '작게', medium: '보통', large: '넓게' };
  const DEFAULT_STAGE_HINT = '한 칸은 0.5m × 0.5m, 마당 전체는 12m × 8m입니다. 지도를 문질러 칠하거나 구조물을 놓아보세요.';
  const BEFORE_STAGE_HINT = '개입 전 기준 지형입니다. 같은 비를 뿌린 기준 결과를 보여주며, 편집은 현재 계획에서만 할 수 있습니다.';

  function $(id) {
    return document.getElementById(id);
  }

  const el = {
    canvas: $('yardCanvas'),
    viewBadge: $('viewBadge'),
    stageHint: $('stageHint'),
    status: $('statusMessage'),
    toolBtns: Array.from(document.querySelectorAll('.tool-btn')),
    sizeBtns: Array.from(document.querySelectorAll('.size-btn')),
    presetBtns: Array.from(document.querySelectorAll('.preset-btn')),
    undoBtn: $('undoBtn'),
    resetTerrainBtn: $('resetTerrainBtn'),
    rainReadout: $('rainReadout'),
    progress: $('rainProgress'),
    progressFill: $('rainProgressFill'),
    progressLabel: $('rainProgressLabel'),
    playBtn: $('playBtn'),
    stepBtn: $('stepBtn'),
    resetWaterBtn: $('resetWaterBtn'),
    summaryBadge: $('summaryBadge'),
    metricRain: $('metricRain'),
    metricRainSub: $('metricRainSub'),
    metricRetained: $('metricRetained'),
    metricRetainedSub: $('metricRetainedSub'),
    metricInfil: $('metricInfil'),
    metricSurfaceSub: $('metricSurfaceSub'),
    metricRunoff: $('metricRunoff'),
    metricRunoffSub: $('metricRunoffSub'),
    balanceRetained: $('balanceRetained'),
    balanceRunoff: $('balanceRunoff'),
    balanceRetainedLabel: $('balanceRetainedLabel'),
    balanceRunoffLabel: $('balanceRunoffLabel'),
    summaryHint: $('summaryHint'),
    compareBadge: $('compareBadge'),
    saveBaselineBtn: $('saveBaselineBtn'),
    toggleCompareBtn: $('toggleCompareBtn'),
    compareTable: $('compareTable'),
    cmpBeforeRunoff: $('cmpBeforeRunoff'),
    cmpCurrentRunoff: $('cmpCurrentRunoff'),
    cmpDeltaRunoff: $('cmpDeltaRunoff'),
    cmpBeforeRetained: $('cmpBeforeRetained'),
    cmpCurrentRetained: $('cmpCurrentRetained'),
    cmpDeltaRetained: $('cmpDeltaRetained'),
    cmpBeforePct: $('cmpBeforePct'),
    cmpCurrentPct: $('cmpCurrentPct'),
    cmpDeltaPct: $('cmpDeltaPct'),
    compareNote: $('compareNote'),
    savedCount: $('savedCount'),
    layoutName: $('layoutName'),
    saveLayoutBtn: $('saveLayoutBtn'),
    saveMessage: $('saveMessage'),
    savedList: $('savedList'),
    exportBtn: $('exportBtn'),
    exportMessage: $('exportMessage')
  };

  const state = {
    yard: L.createYard(),
    sim: L.createSim(),
    preset: 'medium',
    tool: 'raise',
    size: 'medium',
    baseline: null,
    baselineResult: null,
    view: 'current',
    playing: false,
    timer: null,
    undo: [],
    layouts: [],
    cursor: { x: Math.floor(L.COLS / 2), y: Math.floor(L.ROWS / 2) },
    canvasFocused: false,
    dragging: false,
    strokeUndoPushed: false,
    strokeChanged: false,
    lastCellKey: null,
    exporting: false
  };

  function setStatus(message, isError) {
    if (!el.status) return;
    el.status.textContent = message;
    el.status.classList.toggle('is-error', Boolean(isError));
  }

  function setSaveMessage(message, isError) {
    if (!el.saveMessage) return;
    el.saveMessage.textContent = message;
    el.saveMessage.classList.toggle('is-error', Boolean(isError));
  }

  function setExportMessage(message, isError) {
    if (!el.exportMessage) return;
    el.exportMessage.textContent = message;
    el.exportMessage.classList.toggle('is-error', Boolean(isError));
  }

  function stopTimer() {
    if (state.timer !== null) {
      clearInterval(state.timer);
      state.timer = null;
    }
    state.playing = false;
  }

  function clearSimulation() {
    stopTimer();
    state.sim = L.createSim();
    state.yard = {
      cols: state.yard.cols,
      rows: state.yard.rows,
      elev: state.yard.elev,
      objects: state.yard.objects,
      water: L.emptyWater(state.yard)
    };
  }

  function pushUndo() {
    state.undo.push(L.yardToSnapshot(state.yard));
    if (state.undo.length > 20) state.undo.shift();
  }

  function recomputeBaselineResult() {
    if (!state.baseline) {
      state.baselineResult = null;
      return;
    }
    const baseYard = L.snapshotToYard(state.baseline);
    state.baselineResult = baseYard ? L.simulateStorm(baseYard, state.preset) : null;
  }

  function drawCanvas() {
    const showBefore = state.view === 'before' && state.baselineResult;
    const yard = showBefore ? state.baselineResult.yard : state.yard;
    R.drawYard(el.canvas, {
      yard,
      cursor: state.cursor,
      focused: state.canvasFocused
    });
  }

  function syncPressed(buttons, attr, value) {
    buttons.forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.dataset[attr] === value ? 'true' : 'false');
    });
  }

  function setCompareCell(node, text, tone) {
    node.textContent = text;
    node.classList.remove('good', 'bad');
    if (tone) node.classList.add(tone);
  }

  function formatSignedPercent(delta) {
    const rounded = Math.round(delta);
    if (rounded === 0) return '0%p';
    return (rounded > 0 ? '+' : '') + rounded + '%p';
  }

  function renderProgress() {
    const tick = state.sim.tick;
    const pct = (tick / L.TOTAL_TICKS) * 100;
    el.progressFill.style.width = pct.toFixed(1) + '%';
    el.progress.setAttribute('aria-valuenow', String(tick));
    if (tick === 0) {
      el.progressLabel.textContent = '아직 비를 뿌리지 않았습니다.';
    } else if (state.sim.done) {
      el.progressLabel.textContent = '완료 · ' + L.TOTAL_TICKS + '/' + L.TOTAL_TICKS + '단계';
    } else if (tick < L.RAIN_TICKS) {
      el.progressLabel.textContent = tick + '/' + L.TOTAL_TICKS + '단계 · 비가 내리는 중';
    } else {
      el.progressLabel.textContent = tick + '/' + L.TOTAL_TICKS + '단계 · 물이 빠져나가는 중';
    }
  }

  function renderPlayButton() {
    el.playBtn.classList.remove('is-playing');
    if (state.playing) {
      el.playBtn.textContent = '잠시 멈춤';
      el.playBtn.classList.add('is-playing');
    } else if (state.sim.done) {
      el.playBtn.textContent = '다시 뿌리기';
    } else if (state.sim.tick > 0) {
      el.playBtn.textContent = '이어서 뿌리기';
    } else {
      el.playBtn.textContent = '비 뿌리기';
    }
  }

  function renderSummary(summary) {
    const preset = L.rainPreset(state.preset);
    el.metricRain.textContent = L.formatLiters(summary.rainL);
    el.metricRainSub.textContent = preset.label + ' ' + preset.mm + 'mm';
    el.metricRetained.textContent = L.formatLiters(summary.retainedL);
    el.metricRetainedSub.textContent = '보유율 ' + L.formatPercent(summary.retentionPct);
    el.metricInfil.textContent = L.formatLiters(summary.infiltratedL);
    el.metricSurfaceSub.textContent = '지표에 고인 물 ' + L.formatLiters(summary.surfaceL);
    el.metricRunoff.textContent = L.formatLiters(summary.runoffL);
    el.metricRunoffSub.textContent = '유출률 ' + L.formatPercent(summary.runoffPct);

    const showBar = summary.simulated;
    el.balanceRetained.style.width = (showBar ? summary.retentionPct : 0) + '%';
    el.balanceRunoff.style.width = (showBar ? summary.runoffPct : 0) + '%';
    el.balanceRetainedLabel.textContent = L.formatPercent(showBar ? summary.retentionPct : 0);
    el.balanceRunoffLabel.textContent = L.formatPercent(showBar ? summary.runoffPct : 0);

    el.summaryBadge.classList.remove('is-ready', 'is-warn');
    if (!summary.simulated) {
      el.summaryBadge.textContent = '아직 비 안 뿌림';
      el.summaryHint.textContent = '비를 뿌리면 스며든 양, 고인 양, 유출된 양을 계산합니다. 물이 3mm 이상 고인 칸은 고임으로 셉니다.';
    } else if (state.sim.done) {
      el.summaryBadge.textContent = '시뮬레이션 완료';
      el.summaryBadge.classList.add('is-ready');
      el.summaryHint.textContent = '물이 3mm 이상 고인 칸은 ' + summary.poolCells + '칸, 가장 깊은 곳은 ' +
        Math.round(summary.maxDepthMm) + 'mm입니다. 고인 물은 머문 물에 포함됩니다.';
    } else {
      el.summaryBadge.textContent = '비 내리는 중';
      el.summaryBadge.classList.add('is-warn');
      el.summaryHint.textContent = '현재 ' + summary.tick + '/' + L.TOTAL_TICKS + '단계입니다. 비가 그치고 물이 빠질 때까지 기다려 보세요.';
    }
  }

  function renderCompare(currentSummary) {
    const baseResult = state.baselineResult;
    el.toggleCompareBtn.textContent = state.view === 'before' ? '현재 계획 보기' : '개입 전 보기';
    el.toggleCompareBtn.setAttribute('aria-pressed', state.view === 'before' ? 'true' : 'false');

    const isBefore = state.view === 'before' && Boolean(baseResult);
    el.viewBadge.textContent = isBefore ? '개입 전 기준' : '현재 계획';
    el.viewBadge.classList.toggle('is-before', isBefore);
    el.stageHint.textContent = isBefore ? BEFORE_STAGE_HINT : DEFAULT_STAGE_HINT;
    el.canvas.classList.toggle('is-locked', isBefore);

    el.compareBadge.classList.remove('is-ready', 'is-warn');
    if (!baseResult) {
      el.compareBadge.textContent = '기준 없음';
      el.compareTable.hidden = true;
      el.compareNote.textContent = '기준을 저장하면 같은 강우 프리셋으로 개입 전 결과를 계산해 보여 줍니다.';
      return;
    }

    el.compareTable.hidden = false;
    const before = baseResult.summary;
    const current = currentSummary;
    el.cmpBeforeRunoff.textContent = L.formatLiters(before.runoffL);
    el.cmpBeforeRetained.textContent = L.formatLiters(before.retainedL);
    el.cmpBeforePct.textContent = L.formatPercent(before.retentionPct);

    if (!current.simulated) {
      el.compareBadge.textContent = '기준 저장됨';
      setCompareCell(el.cmpCurrentRunoff, '아직 안 뿌림', null);
      setCompareCell(el.cmpCurrentRetained, '아직 안 뿌림', null);
      setCompareCell(el.cmpCurrentPct, '아직 안 뿌림', null);
      setCompareCell(el.cmpDeltaRunoff, '-', null);
      setCompareCell(el.cmpDeltaRetained, '-', null);
      setCompareCell(el.cmpDeltaPct, '-', null);
      el.compareNote.textContent = '기준은 저장되어 있습니다. 비 뿌리기를 누르면 현재 계획과 비교합니다.';
      return;
    }

    const cmp = L.compareSummaries(before, current);
    el.compareBadge.textContent = state.sim.done ? '비교 가능' : '비교 중';
    el.compareBadge.classList.add(state.sim.done ? 'is-ready' : 'is-warn');
    setCompareCell(el.cmpCurrentRunoff, L.formatLiters(current.runoffL), null);
    setCompareCell(el.cmpCurrentRetained, L.formatLiters(current.retainedL), null);
    setCompareCell(el.cmpCurrentPct, L.formatPercent(current.retentionPct), null);
    setCompareCell(el.cmpDeltaRunoff, L.formatSignedLiters(cmp.runoffDeltaL),
      cmp.runoffDeltaL < 0 ? 'good' : (cmp.runoffDeltaL > 0 ? 'bad' : null));
    setCompareCell(el.cmpDeltaRetained, L.formatSignedLiters(cmp.retainedDeltaL),
      cmp.retainedDeltaL > 0 ? 'good' : (cmp.retainedDeltaL < 0 ? 'bad' : null));
    setCompareCell(el.cmpDeltaPct, formatSignedPercent(cmp.retentionDeltaPct),
      cmp.retentionDeltaPct > 0 ? 'good' : (cmp.retentionDeltaPct < 0 ? 'bad' : null));
    el.compareNote.textContent = state.sim.done
      ? '같은 강우 프리셋으로 개입 전과 현재 계획을 비교한 값입니다. 차이는 현재 − 개입 전입니다.'
      : '현재 결과는 시뮬레이션 도중 값입니다. 비가 끝나면 최종 비교가 됩니다.';
  }

  function renderAll() {
    const preset = L.rainPreset(state.preset);
    const summary = L.waterSummary(state.yard, state.sim, state.preset);
    syncPressed(el.toolBtns, 'tool', state.tool);
    syncPressed(el.sizeBtns, 'size', state.size);
    syncPressed(el.presetBtns, 'preset', state.preset);
    el.rainReadout.textContent = preset.label + ' ' + preset.mm + 'mm';
    renderProgress();
    renderPlayButton();
    renderSummary(summary);
    renderCompare(summary);
    drawCanvas();
  }

  function makeEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function readLayouts() {
    try {
      return L.parseLayouts(window.localStorage.getItem(STORAGE_KEY));
    } catch (error) {
      setSaveMessage('브라우저 저장소를 읽을 수 없습니다. 개인정보 보호 설정을 확인해 주세요.', true);
      return [];
    }
  }

  function persistLayouts(next) {
    try {
      window.localStorage.setItem(STORAGE_KEY, L.serializeLayouts(next));
      return true;
    } catch (error) {
      setSaveMessage('브라우저 저장소에 저장하지 못했습니다. 저장 공간을 확인해 주세요.', true);
      return false;
    }
  }

  function renderSaved() {
    el.savedCount.textContent = state.layouts.length + '개';
    el.savedList.replaceChildren();
    if (state.layouts.length === 0) {
      const empty = makeEl('li', 'empty-state', '아직 저장한 마당이 없습니다. 이름을 정하고 “저장”을 누르면 여기에 보관됩니다.');
      el.savedList.appendChild(empty);
      return;
    }
    state.layouts.forEach(function (record) {
      const item = makeEl('li', 'saved-item');
      const info = makeEl('div', 'saved-info');
      info.appendChild(makeEl('strong', '', record.name));
      const objectCount = record.snapshot.objects.filter(Boolean).length;
      info.appendChild(makeEl('span', '', L.formatDateTime(record.savedAt) + ' · 구조물 ' + objectCount + '칸'));
      const actions = makeEl('div', 'saved-actions');
      const loadBtn = makeEl('button', 'btn small', '불러오기');
      loadBtn.type = 'button';
      loadBtn.setAttribute('aria-label', record.name + ' 불러오기');
      loadBtn.addEventListener('click', function () {
        loadLayoutByName(record.name);
      });
      const deleteBtn = makeEl('button', 'btn ghost small', '삭제');
      deleteBtn.type = 'button';
      deleteBtn.setAttribute('aria-label', record.name + ' 삭제');
      deleteBtn.addEventListener('click', function () {
        deleteLayoutByName(record.name);
      });
      actions.appendChild(loadBtn);
      actions.appendChild(deleteBtn);
      item.appendChild(info);
      item.appendChild(actions);
      el.savedList.appendChild(item);
    });
  }

  function loadLayoutByName(name) {
    const record = state.layouts.find(function (item) { return item.name === name; });
    if (!record) {
      setSaveMessage('저장된 마당을 찾을 수 없습니다.', true);
      return;
    }
    const yard = L.snapshotToYard(record.snapshot);
    if (!yard) {
      setSaveMessage('저장된 마당 데이터가 손상되어 불러올 수 없습니다.', true);
      return;
    }
    stopTimer();
    state.yard = yard;
    state.sim = L.createSim();
    state.baseline = null;
    state.baselineResult = null;
    state.view = 'current';
    state.undo = [];
    state.dragging = false;
    state.lastCellKey = null;
    state.cursor = { x: Math.floor(L.COLS / 2), y: Math.floor(L.ROWS / 2) };
    el.layoutName.value = record.name;
    el.layoutName.removeAttribute('aria-invalid');
    setSaveMessage('“' + record.name + '” 마당을 불러왔습니다. 지형과 구조물이 복원되었습니다.', false);
    renderAll();
    setStatus('“' + record.name + '” 마당을 불러왔습니다. 비를 뿌려 물길을 확인해 보세요.');
  }

  function deleteLayoutByName(name) {
    const next = L.removeLayout(state.layouts, name);
    if (next.length === state.layouts.length) {
      setSaveMessage('삭제할 마당을 찾지 못했습니다.', true);
      return;
    }
    if (!persistLayouts(next)) return;
    state.layouts = next;
    renderSaved();
    setSaveMessage('“' + name + '” 저장을 삭제했습니다.', false);
  }

  function saveLayout() {
    const input = el.layoutName;
    const wasAtLimit = state.layouts.length >= L.MAX_LAYOUTS;
    const existed = state.layouts.some(function (item) { return item.name === input.value.trim(); });
    const result = L.upsertLayout(state.layouts, input.value, L.yardToSnapshot(state.yard), new Date().toISOString());
    if (result.error) {
      input.setAttribute('aria-invalid', 'true');
      setSaveMessage(result.error, true);
      input.focus();
      return;
    }
    if (!persistLayouts(result.layouts)) {
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    state.layouts = result.layouts;
    input.value = result.record.name;
    input.removeAttribute('aria-invalid');
    let message = result.action === 'updated'
      ? '“' + result.record.name + '” 마당을 새 내용으로 덮어썼습니다.'
      : '“' + result.record.name + '” 마당을 저장했습니다.';
    if (wasAtLimit && !existed && result.action === 'created') {
      message += ' 저장함이 가득 차 가장 오래된 마당이 정리되었습니다.';
    }
    setSaveMessage(message, false);
    renderSaved();
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function exportPng() {
    if (state.exporting) return;
    state.exporting = true;
    setExportMessage('PNG 이미지를 만드는 중입니다...', false);
    const summary = L.waterSummary(state.yard, state.sim, state.preset);
    const preset = L.rainPreset(state.preset);
    const now = new Date();
    const dateText = now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' +
      pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    const meta = {
      presetLabel: preset.label,
      dateText: dateText,
      footerRight: state.sim.done ? '시뮬레이션 완료' : (state.sim.tick > 0 ? '시뮬레이션 진행 중' : '비 뿌리기 전')
    };
    R.exportPlanBlob(state.yard, summary, meta).then(function (blob) {
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = '마당-물길-계획.png';
        document.body.appendChild(link);
        link.click();
        link.remove();
      } finally {
        setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
      }
      setExportMessage('현재 계획을 PNG 파일로 내보냈습니다.', false);
      setStatus('계획서 PNG를 내보냈습니다. 다운로드 폴더를 확인해 보세요.');
    }).catch(function (error) {
      const reason = error && error.message ? error.message : '알 수 없는 오류';
      setExportMessage('PNG 내보내기에 실패했습니다: ' + reason, true);
    }).finally(function () {
      state.exporting = false;
    });
  }

  function advanceOneTick() {
    if (state.sim.done) return false;
    const result = L.stepSimulation(state.yard, state.sim, state.preset);
    state.yard = result.yard;
    state.sim = result.sim;
    return true;
  }

  function tick() {
    if (!state.playing) return;
    try {
      const advanced = advanceOneTick();
      if (!advanced) {
        stopTimer();
        renderAll();
        return;
      }
      if (state.sim.done) {
        stopTimer();
        const summary = L.waterSummary(state.yard, state.sim, state.preset);
        const preset = L.rainPreset(state.preset);
        setStatus('비가 그쳤습니다. ' + preset.label + ' ' + preset.mm + 'mm 결과: 유출수 ' +
          L.formatLiters(summary.runoffL) + ', 보유율 ' + L.formatPercent(summary.retentionPct) + '입니다.');
      }
      renderAll();
    } catch (error) {
      stopTimer();
      setStatus('시뮬레이션 중 문제가 생겨 멈췄습니다. 물 지우기를 누른 뒤 다시 시도해 주세요.', true);
      renderAll();
    }
  }

  function handlePlay() {
    if (state.playing) {
      stopTimer();
      renderAll();
      setStatus('비를 잠시 멈췄습니다. 이어서 뿌리려면 “이어서 뿌리기”를 누르세요.');
      return;
    }
    if (state.view === 'before') state.view = 'current';
    if (state.sim.done) clearSimulation();
    state.playing = true;
    state.timer = setInterval(tick, TICK_MS);
    renderAll();
    const preset = L.rainPreset(state.preset);
    setStatus(preset.label + ' ' + preset.mm + 'mm 비를 뿌리기 시작했습니다. 물이 어디로 흐르는지 지켜보세요.');
  }

  function handleStep() {
    if (state.view === 'before') state.view = 'current';
    if (state.sim.done) {
      setStatus('시뮬레이션이 이미 끝났습니다. “다시 뿌리기”를 누르면 처음부터 다시 시작합니다.');
      return;
    }
    stopTimer();
    if (!advanceOneTick()) return;
    if (state.sim.done) {
      const summary = L.waterSummary(state.yard, state.sim, state.preset);
      setStatus(L.TOTAL_TICKS + '단계를 마쳤습니다. 유출수 ' + L.formatLiters(summary.runoffL) +
        ', 보유율 ' + L.formatPercent(summary.retentionPct) + '입니다.');
    } else {
      setStatus('한 단계 진행했습니다. (' + state.sim.tick + '/' + L.TOTAL_TICKS + ')');
    }
    renderAll();
  }

  function handleResetWater() {
    clearSimulation();
    state.view = 'current';
    renderAll();
    setStatus('물을 지우고 마른 마당으로 되돌렸습니다.');
  }

  function handleSaveBaseline() {
    const snapshot = L.yardToSnapshot(state.yard);
    const baseYard = L.snapshotToYard(snapshot);
    if (!baseYard) {
      setStatus('개입 전 기준을 저장할 수 없습니다.', true);
      return;
    }
    state.baseline = snapshot;
    state.baselineResult = L.simulateStorm(baseYard, state.preset);
    state.view = 'current';
    renderAll();
    setStatus('현재 지형을 개입 전 기준으로 저장했습니다. 이제 구조물을 놓고 비를 뿌려 비교해 보세요.');
  }

  function handleToggleCompare() {
    if (!state.baselineResult) {
      setStatus('먼저 “현재를 개입 전 기준으로 저장”을 눌러 비교 기준을 만드세요.', true);
      return;
    }
    state.view = state.view === 'before' ? 'current' : 'before';
    renderAll();
    setStatus(state.view === 'before'
      ? '개입 전 기준 화면입니다. 같은 비를 뿌린 기준 결과를 보여주며, 편집은 현재 계획에서만 됩니다.'
      : '현재 계획 화면으로 돌아왔습니다.');
  }

  function handleUndo() {
    const snapshot = state.undo.pop();
    if (!snapshot) {
      setStatus('되돌릴 편집이 없습니다.');
      return;
    }
    const yard = L.snapshotToYard(snapshot);
    if (!yard) {
      setStatus('이전 상태를 복원하지 못했습니다.', true);
      return;
    }
    clearSimulation();
    state.yard = yard;
    state.view = 'current';
    renderAll();
    setStatus('마지막 편집을 되돌렸습니다. 물은 초기화되었습니다.');
  }

  function handleResetTerrain() {
    clearSimulation();
    state.yard = L.createYard();
    state.undo = [];
    state.baseline = null;
    state.baselineResult = null;
    state.view = 'current';
    state.dragging = false;
    state.lastCellKey = null;
    state.cursor = { x: Math.floor(L.COLS / 2), y: Math.floor(L.ROWS / 2) };
    renderAll();
    setStatus('기본 지형으로 되돌렸습니다. 비교 기준과 되돌리기 기록도 초기화되었습니다.');
  }

  function setPreset(key) {
    if (!L.RAIN_PRESETS[key]) return;
    if (state.preset === key) {
      setStatus(L.rainPreset(key).label + ' ' + L.rainPreset(key).mm + 'mm가 이미 선택되어 있습니다.');
      return;
    }
    clearSimulation();
    state.preset = key;
    state.view = 'current';
    recomputeBaselineResult();
    renderAll();
    const preset = L.rainPreset(key);
    setStatus('강우를 ' + preset.label + ' ' + preset.mm + 'mm로 바꿨습니다. 물을 초기화했으니 비를 다시 뿌려보세요.');
  }

  function eventCell(evt) {
    const rect = el.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = Math.floor(((evt.clientX - rect.left) / rect.width) * L.COLS);
    const y = Math.floor(((evt.clientY - rect.top) / rect.height) * L.ROWS);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x: L.clamp(x, 0, L.COLS - 1), y: L.clamp(y, 0, L.ROWS - 1) };
  }

  function paintStrokeCell(cell) {
    state.cursor = { x: cell.x, y: cell.y };
    const next = L.applyBrush(state.yard, {
      x: cell.x,
      y: cell.y,
      tool: state.tool,
      size: state.size
    });
    if (L.gridsEqual(state.yard, next)) {
      drawCanvas();
      return false;
    }
    if (!state.strokeUndoPushed) {
      pushUndo();
      state.strokeUndoPushed = true;
    }
    clearSimulation();
    state.yard = next;
    state.strokeChanged = true;
    renderAll();
    return true;
  }

  function handlePointerDown(evt) {
    if (evt.pointerType === 'mouse' && evt.button !== 0) return;
    if (state.view === 'before') {
      setStatus('개입 전 화면에서는 편집할 수 없습니다. “현재 계획 보기”를 눌러 돌아가세요.', true);
      return;
    }
    if (evt.cancelable) evt.preventDefault();
    const cell = eventCell(evt);
    if (!cell) return;
    state.dragging = true;
    state.strokeUndoPushed = false;
    state.strokeChanged = false;
    state.lastCellKey = null;
    try {
      el.canvas.setPointerCapture(evt.pointerId);
    } catch (error) {
      state.dragging = true;
    }
    el.canvas.focus({ preventScroll: true });
    paintStrokeCell(cell);
    state.lastCellKey = cell.x + ',' + cell.y;
  }

  function handlePointerMove(evt) {
    if (!state.dragging) return;
    if (evt.cancelable) evt.preventDefault();
    const cell = eventCell(evt);
    if (!cell) return;
    const key = cell.x + ',' + cell.y;
    if (key === state.lastCellKey) return;
    state.lastCellKey = key;
    paintStrokeCell(cell);
  }

  function endStroke(evt) {
    if (!state.dragging) return;
    state.dragging = false;
    if (evt && evt.pointerId !== undefined) {
      try {
        if (el.canvas.hasPointerCapture(evt.pointerId)) el.canvas.releasePointerCapture(evt.pointerId);
      } catch (error) {
        state.dragging = false;
      }
    }
    if (state.strokeChanged) {
      setStatus('“' + L.TOOL_LABELS[state.tool] + '” 도구로 마당을 수정했습니다. 물을 다시 뿌려 결과를 확인하세요.');
    } else {
      setStatus(TOOL_HINTS[state.tool] || '도구를 선택했습니다.');
    }
    state.strokeChanged = false;
    state.lastCellKey = null;
    renderAll();
  }

  function applyKeyboardCell() {
    if (state.view === 'before') {
      setStatus('개입 전 화면에서는 편집할 수 없습니다. “현재 계획 보기”를 눌러 돌아가세요.', true);
      return;
    }
    const cell = state.cursor;
    const next = L.applyBrush(state.yard, {
      x: cell.x,
      y: cell.y,
      tool: state.tool,
      size: state.size
    });
    if (L.gridsEqual(state.yard, next)) {
      setStatus('이 칸에서는 바뀐 내용이 없습니다.');
      drawCanvas();
      return;
    }
    pushUndo();
    clearSimulation();
    state.yard = next;
    renderAll();
    setStatus('“' + L.TOOL_LABELS[state.tool] + '” 도구를 ' + (cell.x + 1) + '열 ' + (cell.y + 1) + '행에 적용했습니다. 물은 초기화되었습니다.');
  }

  function handleCanvasKeyDown(evt) {
    const key = evt.key;
    if (key === 'Enter' || key === ' ') {
      evt.preventDefault();
      applyKeyboardCell();
      return;
    }
    let dx = 0;
    let dy = 0;
    if (key === 'ArrowLeft') dx = -1;
    else if (key === 'ArrowRight') dx = 1;
    else if (key === 'ArrowUp') dy = -1;
    else if (key === 'ArrowDown') dy = 1;
    else return;
    evt.preventDefault();
    state.cursor = {
      x: L.clamp(state.cursor.x + dx, 0, L.COLS - 1),
      y: L.clamp(state.cursor.y + dy, 0, L.ROWS - 1)
    };
    drawCanvas();
    const index = state.cursor.y * L.COLS + state.cursor.x;
    const effective = L.effectiveElevation(state.yard.elev[index], state.yard.objects[index]);
    setStatus('커서: ' + (state.cursor.x + 1) + '열 ' + (state.cursor.y + 1) + '행, 유효 높이 ' + Math.round(effective) + 'cm');
  }

  function selectTool(tool) {
    if (!L.TOOLS.includes(tool)) return;
    state.tool = tool;
    renderAll();
    setStatus(L.TOOL_LABELS[tool] + ' 도구를 선택했습니다. ' + TOOL_HINTS[tool]);
  }

  function selectSize(size) {
    if (!L.BRUSH_RADIUS[size]) return;
    state.size = size;
    renderAll();
    setStatus(SIZE_LABELS[size] + ' 붓을 선택했습니다.');
  }

  el.toolBtns.forEach(function (btn) {
    btn.addEventListener('click', function () { selectTool(btn.dataset.tool); });
  });
  el.sizeBtns.forEach(function (btn) {
    btn.addEventListener('click', function () { selectSize(btn.dataset.size); });
  });
  el.presetBtns.forEach(function (btn) {
    btn.addEventListener('click', function () { setPreset(btn.dataset.preset); });
  });
  el.undoBtn.addEventListener('click', handleUndo);
  el.resetTerrainBtn.addEventListener('click', handleResetTerrain);
  el.playBtn.addEventListener('click', handlePlay);
  el.stepBtn.addEventListener('click', handleStep);
  el.resetWaterBtn.addEventListener('click', handleResetWater);
  el.saveBaselineBtn.addEventListener('click', handleSaveBaseline);
  el.toggleCompareBtn.addEventListener('click', handleToggleCompare);
  el.saveLayoutBtn.addEventListener('click', saveLayout);
  el.layoutName.addEventListener('input', function () {
    if (el.layoutName.hasAttribute('aria-invalid')) {
      el.layoutName.removeAttribute('aria-invalid');
      setSaveMessage('', false);
    }
  });
  el.layoutName.addEventListener('keydown', function (evt) {
    if (evt.key === 'Enter') {
      evt.preventDefault();
      saveLayout();
    }
  });
  el.exportBtn.addEventListener('click', exportPng);
  el.canvas.addEventListener('pointerdown', handlePointerDown);
  el.canvas.addEventListener('pointermove', handlePointerMove);
  el.canvas.addEventListener('pointerup', endStroke);
  el.canvas.addEventListener('pointercancel', endStroke);
  el.canvas.addEventListener('lostpointercapture', endStroke);
  el.canvas.addEventListener('contextmenu', function (evt) { evt.preventDefault(); });
  el.canvas.addEventListener('keydown', handleCanvasKeyDown);
  el.canvas.addEventListener('focus', function () {
    state.canvasFocused = true;
    drawCanvas();
  });
  el.canvas.addEventListener('blur', function () {
    state.canvasFocused = false;
    drawCanvas();
  });
  window.addEventListener('resize', drawCanvas);

  state.layouts = readLayouts();
  renderSaved();
  renderAll();
})();
