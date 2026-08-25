/* store.js — application state, defaults, and localStorage persistence.
   Exposes a global `Store`. Depends on PROGRAM (data.js). */
(function () {
  'use strict';

  const STORAGE_KEY = 'wendler531.v1';

  function defaultConfig() {
    return {
      trainingMaxes: { squat: 220, bench: 155, deadlift: 240, ohp: 87.5 },
      increments: { squat: 5, bench: 2.5, deadlift: 5, ohp: 2.5 },
      currentCycle: 1,
      rounding: 2.5,
      barWeight: 20,
      liftOrder: ['squat', 'bench', 'deadlift', 'ohp'],
      plates: [20, 15, 10, 5, 2.5, 1.25], // available per side (user's gym: max 20s)
      assistance: PROGRAM.defaultAssistance(),
      // bump when defaultAssistance() layout changes; mergeDefaults swaps old
      // saved assistance for the new defaults (TMs/history/completed untouched)
      assistanceVersion: 2,
    };
  }

  function defaultState() {
    // assistLog: last weight used per assistance exercise name (lowercased),
    // e.g. { 'leg curl': { weight: 45, date: ISO } } — drives "last time" hints.
    return { config: defaultConfig(), history: [], completed: {}, assistLog: {} };
  }

  let state = defaultState();

  // shallow-ish merge so new default keys appear for old saved data
  function mergeDefaults(saved) {
    const base = defaultState();
    if (!saved || typeof saved !== 'object') return base;
    const savedCfg = saved.config || {};
    const cfg = Object.assign({}, base.config, savedCfg);
    cfg.trainingMaxes = Object.assign({}, base.config.trainingMaxes, savedCfg.trainingMaxes || {});
    cfg.increments = Object.assign({}, base.config.increments, savedCfg.increments || {});
    cfg.liftOrder = savedCfg.liftOrder || base.config.liftOrder;
    cfg.plates = Array.isArray(savedCfg.plates) ? savedCfg.plates : base.config.plates;
    // one-time assistance layout upgrade (e.g. v2 upper/lower split): replace
    // saved assistance with the new defaults; TMs, history, completed stay as-is
    if ((savedCfg.assistanceVersion || 1) < base.config.assistanceVersion) {
      cfg.assistance = base.config.assistance;
      cfg.assistanceVersion = base.config.assistanceVersion;
    } else {
      cfg.assistance = savedCfg.assistance || base.config.assistance;
    }
    return {
      config: cfg,
      history: Array.isArray(saved.history) ? saved.history : [],
      completed: saved.completed && typeof saved.completed === 'object' ? saved.completed : {},
      assistLog: saved.assistLog && typeof saved.assistLog === 'object' ? saved.assistLog : {},
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        state = mergeDefaults(saved);
        // persist a migration right away so it only runs once
        if (((saved.config || {}).assistanceVersion || 1) < state.config.assistanceVersion) save();
      }
    } catch (e) { /* corrupt or unavailable — keep defaults */ }
    return state;
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { /* storage full / private mode — ignore */ }
  }

  function getState() { return state; }
  function getConfig() { return state.config; }

  // The ordered list of sessions in the current cycle (week then lift order).
  function sessionsForCycle() {
    const cfg = state.config;
    const list = [];
    for (let week = 1; week <= 4; week++) {
      cfg.liftOrder.forEach(function (liftKey) {
        const lift = PROGRAM.liftByKey(liftKey);
        list.push({
          id: 'c' + cfg.currentCycle + '-w' + week + '-' + liftKey,
          week: week, weekLabel: PROGRAM.WEEK_SCHEMES[week].label,
          lift: liftKey, liftName: lift.name,
          done: !!state.completed['c' + cfg.currentCycle + '-w' + week + '-' + liftKey],
        });
      });
    }
    return list;
  }

  function nextSession() {
    const list = sessionsForCycle();
    return list.find(function (s) { return !s.done; }) || list[0];
  }

  function buildSession(week, liftKey) {
    return PROGRAM.buildSession(state.config, state.config.currentCycle, week, liftKey);
  }

  // Save a finished session: mark complete + push a history record.
  function completeSession(session, result) {
    state.completed[session.id] = true;
    const entry = {
      date: new Date().toISOString(),
      sessionId: session.id, cycle: session.cycle, week: session.week,
      weekLabel: session.weekLabel, lift: session.lift, liftName: session.liftName,
      amrap: result && result.amrap ? result.amrap : null,
      notes: result && result.notes ? result.notes : '',
    };
    state.history.unshift(entry);
    save();
    return entry;
  }

  function startNextCycle() {
    const cfg = state.config;
    cfg.liftOrder.forEach(function (k) {
      cfg.trainingMaxes[k] = PROGRAM.roundTo(
        (Number(cfg.trainingMaxes[k]) || 0) + (Number(cfg.increments[k]) || 0), cfg.rounding);
    });
    cfg.currentCycle += 1;
    state.completed = {};
    save();
  }

  function resetCycleProgress() { state.completed = {}; save(); }

  // Best estimated 1RM per lift across all logged history.
  function bestE1RM(liftKey) {
    let best = 0, when = null;
    state.history.forEach(function (h) {
      if (h.lift === liftKey && h.amrap && h.amrap.e1rm > best) { best = h.amrap.e1rm; when = h.date; }
    });
    return { value: best, date: when };
  }

  function resetAll() { state = defaultState(); save(); }

  // ---- assistance weight log ("last time" hints) ----
  function assistKey(name) { return String(name || '').trim().toLowerCase(); }
  function logAssistWeight(name, weight) {
    const k = assistKey(name);
    if (!k || !(weight > 0)) return;
    state.assistLog[k] = { weight: weight, date: new Date().toISOString() };
    save();
  }
  function lastAssistWeight(name) { return state.assistLog[assistKey(name)] || null; }

  // ---- backup (export / import the full state) ----
  function exportJSON() { return JSON.stringify(state); }
  function importJSON(raw) {
    const parsed = JSON.parse(raw); // throws on bad JSON — caller catches
    if (!parsed || typeof parsed !== 'object' || !parsed.config) throw new Error('not a backup');
    state = mergeDefaults(parsed);
    save();
    return state;
  }

  window.Store = {
    load: load, save: save, getState: getState, getConfig: getConfig,
    sessionsForCycle: sessionsForCycle, nextSession: nextSession, buildSession: buildSession,
    completeSession: completeSession, startNextCycle: startNextCycle,
    resetCycleProgress: resetCycleProgress, bestE1RM: bestE1RM, resetAll: resetAll,
    defaultConfig: defaultConfig,
    logAssistWeight: logAssistWeight, lastAssistWeight: lastAssistWeight,
    exportJSON: exportJSON, importJSON: importJSON,
  };
})();
