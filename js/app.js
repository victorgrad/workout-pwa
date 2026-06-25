/* app.js — UI rendering, navigation, the live workout runner, and rest timer.
   Depends on PROGRAM (data.js) and Store (store.js). */
(function () {
  'use strict';

  const APP_VERSION = 'v8';
  const fmt = PROGRAM.fmt;
  const root = function () { return document.getElementById('app'); };

  // ---------- app-level state ----------
  const App = {
    tab: 'workout',        // 'workout' | 'edit' | 'progress'
    editLift: 'squat',     // selected lift in assistance editor
    editWeek: 1,           // selected week in assistance editor
    runner: null,          // live session runner state (see startSession)
  };

  // ---------- small helpers ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function mmss(totalSec) {
    const s = Math.max(0, Math.round(totalSec));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }

  // ====================================================================
  //  RENDER DISPATCH
  // ====================================================================
  function render() {
    if (App.runner) { renderRunner(); return; }
    let body = '';
    if (App.tab === 'workout') body = viewWorkout();
    else if (App.tab === 'edit') body = viewEdit();
    else if (App.tab === 'progress') body = viewProgress();
    root().innerHTML = '<div class="screen">' + body + '</div>' + tabBar();
  }

  function tabBar() {
    const tabs = [
      { id: 'workout', label: 'Workout', icon: iconDumbbell() },
      { id: 'edit', label: 'Edit', icon: iconSliders() },
      { id: 'progress', label: 'Progress', icon: iconChart() },
    ];
    return '<nav class="tabbar">' + tabs.map(function (t) {
      return '<button class="tab' + (App.tab === t.id ? ' active' : '') +
        '" data-action="tab" data-tab="' + t.id + '">' + t.icon +
        '<span>' + t.label + '</span></button>';
    }).join('') + '</nav>';
  }

  // ====================================================================
  //  WORKOUT TAB — session picker
  // ====================================================================
  function viewWorkout() {
    const cfg = Store.getConfig();
    const next = Store.nextSession();
    const sessions = Store.sessionsForCycle();

    // group by week
    const weeks = [1, 2, 3, 4];
    let grid = '';
    weeks.forEach(function (w) {
      const ws = sessions.filter(function (s) { return s.week === w; });
      const label = PROGRAM.WEEK_SCHEMES[w].label;
      grid += '<div class="week-block"><div class="week-head">Week ' + w +
        ' <span class="muted">· ' + esc(label) + '</span></div><div class="session-row">' +
        ws.map(function (s) {
          return '<button class="session-card' + (s.done ? ' done' : '') +
            (s.id === next.id ? ' next' : '') +
            '" data-action="open-session" data-week="' + s.week + '" data-lift="' + s.lift + '">' +
            '<span class="sc-lift">' + esc(PROGRAM.liftByKey(s.lift).short) + '</span>' +
            (s.done ? '<span class="sc-check">' + iconCheck() + '</span>' : '') +
            '</button>';
        }).join('') + '</div></div>';
    });

    const nextLift = PROGRAM.liftByKey(next.lift);
    return '' +
      '<header class="app-header"><h1>5/3/1</h1>' +
      '<div class="cycle-pill">Cycle ' + cfg.currentCycle + '</div></header>' +
      '<section class="hero">' +
      '<div class="hero-label">Next session</div>' +
      '<div class="hero-title">' + esc(nextLift.name) + '</div>' +
      '<div class="hero-sub">Week ' + next.week + ' · ' + esc(next.weekLabel) + '</div>' +
      '<button class="btn btn-primary btn-block" data-action="open-session" data-week="' +
      next.week + '" data-lift="' + next.lift + '">Start workout</button>' +
      '</section>' +
      '<section class="panel"><div class="panel-title">This cycle</div>' + grid + '</section>';
  }

  // ====================================================================
  //  LIVE RUNNER
  // ====================================================================
  function startSession(week, liftKey) {
    const session = Store.buildSession(week, liftKey);
    App.runner = {
      session: session,
      exIndex: 0,
      setIndex: 0,
      phase: 'ready',        // 'ready' (Begin) | 'active' (set shown) | 'complete'
      doneSets: {},          // exIndex -> count of completed sets
      amrapReps: null,       // logged reps on the main AMRAP set
      timer: null,           // { startTime } — counts up from 0
    };
    requestWakeLock();
    render();
  }

  function exitRunner() {
    stopTimer();
    releaseWakeLock();
    App.runner = null;
    render();
  }

  function curExercise() { return App.runner.session.exercises[App.runner.exIndex]; }
  function curSet() { return curExercise().sets[App.runner.setIndex]; }
  function isLastExercise() { return App.runner.exIndex >= App.runner.session.exercises.length - 1; }

  function beginExercise() {
    App.runner.phase = 'active';
    App.runner.setIndex = 0;
    render();
  }

  function setDone() {
    const r = App.runner;
    const ex = curExercise();
    const set = curSet();

    // capture AMRAP reps for the main lift's top set
    if (set.amrap) {
      const input = document.getElementById('amrap-reps');
      const reps = input ? parseInt(input.value, 10) : set.targetReps;
      r.amrapReps = isNaN(reps) ? set.targetReps : reps;
    }

    r.doneSets[r.exIndex] = (r.doneSets[r.exIndex] || 0) + 1;
    startTimer();

    if (r.setIndex < ex.sets.length - 1) {
      r.setIndex += 1;            // advance to next set, timer running
      render();
    } else {
      // last set of this exercise complete -> advance to next exercise
      if (isLastExercise()) { r.phase = 'complete'; stopTimer(); }
      else { r.exIndex += 1; r.setIndex = 0; r.phase = 'ready'; }
      render();
    }
  }

  function prevExercise() {
    const r = App.runner;
    if (r.phase === 'complete') { r.phase = 'ready'; render(); return; }
    if (r.exIndex > 0) { r.exIndex -= 1; r.setIndex = 0; r.phase = 'ready'; render(); }
  }

  function nextExercise() {
    const r = App.runner;
    if (isLastExercise()) { r.phase = 'complete'; stopTimer(); render(); return; }
    r.exIndex += 1; r.setIndex = 0; r.phase = 'ready'; render();
  }

  function finishSession() {
    const r = App.runner;
    const notesEl = document.getElementById('session-notes');
    const notes = notesEl ? notesEl.value.trim() : '';
    let amrap = null;
    const main = r.session.exercises[0];
    const topSet = main.sets[main.sets.length - 1];
    if (topSet.amrap && r.amrapReps != null) {
      amrap = { weight: topSet.weight, reps: r.amrapReps, e1rm: PROGRAM.e1rm(topSet.weight, r.amrapReps) };
    }
    Store.completeSession(r.session, { amrap: amrap, notes: notes });
    exitRunner();
    App.tab = 'workout';
    render();
  }

  function renderRunner() {
    const r = App.runner;
    if (r.phase === 'complete') { renderComplete(); return; }

    const ex = curExercise();
    const total = ex.sets.length;
    const session = r.session;
    const exNum = r.exIndex + 1;
    const exTotal = session.exercises.length;

    // top bar: exit + session title + timer pill
    const top =
      '<div class="runner-top">' +
      '<button class="icon-btn" data-action="exit-runner" aria-label="Close">' + iconClose() + '</button>' +
      '<div class="runner-title"><div class="rt-main">' + esc(session.liftName) +
      '</div><div class="rt-sub">Week ' + session.week + ' · ' + esc(session.weekLabel) + '</div></div>' +
      timerPill() +
      '</div>';

    // exercise progress dots
    const dots = '<div class="ex-progress">' + session.exercises.map(function (e, i) {
      let cls = 'dot';
      if (i < r.exIndex) cls += ' done';
      else if (i === r.exIndex) cls += ' current';
      return '<span class="' + cls + '"></span>';
    }).join('') + '</div>';

    let card;
    if (r.phase === 'ready') {
      const first = ex.sets[0];
      card =
        '<div class="ex-kind">' + (ex.kind === 'main' ? 'Main lift' : 'Assistance') +
        ' · ' + exNum + ' of ' + exTotal + '</div>' +
        '<div class="ex-name big">' + esc(ex.name) + '</div>' +
        '<div class="ex-meta">' + total + ' set' + (total > 1 ? 's' : '') +
        ' · first: ' + esc(setLine(first)) + '</div>';
    } else {
      const set = curSet();
      const weightStr = set.weight != null ? fmt(set.weight) + '<span class="unit">kg</span>' :
        '<span class="bw">' + esc(set.loadLabel || 'bodyweight') + '</span>';
      card =
        '<div class="ex-kind">' + esc(ex.name) + ' · ' + (ex.kind === 'main' ? 'Main lift' : 'Assistance') + '</div>' +
        '<div class="set-counter">Set ' + (r.setIndex + 1) + ' of ' + total + '</div>' +
        '<div class="set-weight">' + weightStr + '</div>' +
        '<div class="set-reps">' + esc(repLine(set)) + '</div>' +
        (set.loadLabel && set.weight != null ? '<div class="set-load">' + esc(set.loadLabel) + '</div>' : '') +
        (set.note ? '<div class="set-note">' + esc(set.note) + '</div>' : '') +
        amrapStepper(set) +
        setStrip(ex, r);
    }

    // main action button
    let mainBtn;
    if (r.phase === 'ready') {
      mainBtn = '<button class="btn btn-begin btn-block" data-action="begin">Begin ' + esc(ex.name) + '</button>';
    } else {
      const set = curSet();
      const last = r.setIndex === total - 1;
      mainBtn = '<button class="btn btn-done btn-block" data-action="set-done">' +
        (set.amrap ? 'Log &amp; finish set' : 'Set done') + '</button>' +
        (last ? '<div class="hint">Last set — finishes ' + esc(ex.name) + '</div>' : '');
    }

    const nav =
      '<div class="runner-nav">' +
      '<button class="btn btn-ghost" data-action="prev-ex"' + (r.exIndex === 0 && r.phase !== 'active' ? ' disabled' : '') + '>' +
      iconPrev() + ' Prev</button>' +
      '<button class="btn btn-ghost" data-action="next-ex">' +
      (isLastExercise() ? 'Finish' : 'Next') + ' ' + iconNext() + '</button>' +
      '</div>';

    root().innerHTML =
      '<div class="runner">' + top + dots +
      '<div class="ex-card">' + card + '</div>' +
      '<div class="runner-actions">' + mainBtn + nav + '</div>' +
      '</div>';

    bindAmrapStepper();
    syncTimerEl();
  }

  // mini-strip of sets within the current exercise
  function setStrip(ex, r) {
    return '<div class="set-strip">' + ex.sets.map(function (s, i) {
      let cls = 'pip';
      if (i < r.setIndex) cls += ' done';
      else if (i === r.setIndex) cls += ' current';
      return '<span class="' + cls + '" title="' + esc(setLine(s)) + '"></span>';
    }).join('') + '</div>';
  }

  function setLine(set) {
    if (set.weight != null) return fmt(set.weight) + 'kg × ' + set.reps;
    return set.reps + (set.note ? ' (' + set.note + ')' : '');
  }
  function repLine(set) {
    if (set.amrap) return set.reps + ' reps (as many as possible)';
    return set.reps + ' reps';
  }

  function amrapStepper(set) {
    if (!set.amrap) return '';
    const def = set.targetReps;
    return '<div class="amrap-box">' +
      '<div class="amrap-label">Reps completed</div>' +
      '<div class="stepper">' +
      '<button class="step-btn" data-action="amrap-dec">−</button>' +
      '<input id="amrap-reps" class="step-input" type="number" inputmode="numeric" min="0" value="' + def + '">' +
      '<button class="step-btn" data-action="amrap-inc">+</button>' +
      '</div></div>';
  }
  function bindAmrapStepper() {
    const input = document.getElementById('amrap-reps');
    if (!input) return;
    const dec = document.querySelector('[data-action="amrap-dec"]');
    const inc = document.querySelector('[data-action="amrap-inc"]');
    if (dec) dec.onclick = function () { input.value = Math.max(0, (parseInt(input.value, 10) || 0) - 1); };
    if (inc) inc.onclick = function () { input.value = (parseInt(input.value, 10) || 0) + 1; };
  }

  function renderComplete() {
    const r = App.runner;
    const session = r.session;
    const main = session.exercises[0];
    const topSet = main.sets[main.sets.length - 1];
    let amrapHtml = '';
    if (topSet.amrap && r.amrapReps != null) {
      const e = PROGRAM.e1rm(topSet.weight, r.amrapReps);
      const best = Store.bestE1RM(session.lift).value;
      const pr = e >= best && e > 0;
      amrapHtml =
        '<div class="result-card">' +
        '<div class="rc-row"><span>Top set</span><b>' + fmt(topSet.weight) + ' kg × ' + r.amrapReps + '</b></div>' +
        '<div class="rc-row"><span>Estimated 1RM</span><b>' + fmt(e) + ' kg' +
        (pr ? ' <span class="pr-badge">PR</span>' : '') + '</b></div>' +
        '</div>';
    }
    root().innerHTML =
      '<div class="runner">' +
      '<div class="runner-top"><button class="icon-btn" data-action="exit-runner">' + iconClose() + '</button>' +
      '<div class="runner-title"><div class="rt-main">Session complete</div>' +
      '<div class="rt-sub">' + esc(session.liftName) + ' · Week ' + session.week + '</div></div><span style="width:44px"></span></div>' +
      '<div class="complete-body">' +
      '<div class="complete-check">' + iconCheck() + '</div>' +
      '<h2>Nice work</h2>' + amrapHtml +
      '<label class="field"><span>Session notes (optional)</span>' +
      '<textarea id="session-notes" rows="2" placeholder="How did it feel?"></textarea></label>' +
      '<button class="btn btn-primary btn-block" data-action="finish-session">Save &amp; finish</button>' +
      '<button class="btn btn-ghost btn-block" data-action="exit-runner">Discard</button>' +
      '</div></div>';
  }

  // ---------- rest timer (counts UP from 0, no limit) ----------
  let timerInterval = null;

  function startTimer() {
    App.runner.timer = { startTime: Date.now() };
    ensureTicker();
  }
  function stopTimer() {
    if (App.runner) App.runner.timer = null;
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  }
  function ensureTicker() {
    if (timerInterval) return;
    timerInterval = setInterval(syncTimerEl, 250);
  }
  function elapsed() {
    const t = App.runner && App.runner.timer;
    if (!t) return 0;
    return (Date.now() - t.startTime) / 1000;
  }
  function timerPill() {
    const t = App.runner.timer;
    if (!t) return '<span class="timer-pill idle" data-action="rest-now">Rest</span>';
    return '<span class="timer-pill" id="timer-pill"><span id="timer-text">' + mmss(elapsed()) + '</span></span>';
  }
  function syncTimerEl() {
    const t = App.runner && App.runner.timer;
    const txt = document.getElementById('timer-text');
    if (!t) { if (timerInterval) { clearInterval(timerInterval); timerInterval = null; } return; }
    if (txt) txt.textContent = mmss(elapsed());
  }

  // keep timer correct after returning from background
  document.addEventListener('visibilitychange', function () { if (!document.hidden) syncTimerEl(); });

  // ---------- screen wake lock (best effort) ----------
  let wakeLock = null;
  function requestWakeLock() {
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; }).catch(function () {}); }
    catch (e) {}
  }
  function releaseWakeLock() { try { if (wakeLock) { wakeLock.release(); wakeLock = null; } } catch (e) {} }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && App.runner && !wakeLock) requestWakeLock();
  });

  // ====================================================================
  //  EDIT TAB
  // ====================================================================
  function viewEdit() {
    const cfg = Store.getConfig();
    const tmRows = cfg.liftOrder.map(function (k) {
      const lift = PROGRAM.liftByKey(k);
      const tm = cfg.trainingMaxes[k];
      const e1 = PROGRAM.roundTo(tm / 0.9, 2.5);
      return '<div class="tm-row">' +
        '<label class="tm-name">' + esc(lift.name) + '</label>' +
        '<div class="tm-input"><input type="number" step="2.5" inputmode="decimal" value="' + tm +
        '" data-field="tm" data-lift="' + k + '"><span class="suffix">kg</span></div>' +
        '<div class="tm-1rm">~1RM ' + fmt(e1) + '</div>' +
        '<div class="tm-inc"><span>+</span><input type="number" step="0.5" inputmode="decimal" value="' +
        cfg.increments[k] + '" data-field="inc" data-lift="' + k + '"><span>/cycle</span></div>' +
        '</div>';
    }).join('');

    return '' +
      '<header class="app-header"><h1>Edit</h1>' +
      '<div class="cycle-pill">Cycle ' + cfg.currentCycle + '</div></header>' +

      '<section class="panel"><div class="panel-title">Training maxes</div>' +
      '<p class="panel-note">All working weights calculate from these. TM ≈ 90% of true 1RM.</p>' +
      tmRows +
      '<div class="cycle-actions">' +
      '<button class="btn btn-ghost" data-action="start-next-cycle">Start next cycle (apply increments)</button>' +
      '</div></section>' +

      '<section class="panel"><div class="panel-title">Assistance</div>' +
      '<p class="panel-note">Edit per lift &amp; week. These drive the live workout’s assistance sets.</p>' +
      liftTabs() + weekTabs() + assistanceEditor() +
      '</section>' +

      settingsPanel();
  }

  function liftTabs() {
    return '<div class="seg seg-lift">' + Store.getConfig().liftOrder.map(function (k) {
      const lift = PROGRAM.liftByKey(k);
      return '<button class="seg-btn' + (App.editLift === k ? ' active' : '') +
        '" data-action="edit-lift" data-lift="' + k + '">' + esc(lift.short) + '</button>';
    }).join('') + '</div>';
  }
  function weekTabs() {
    return '<div class="seg seg-week">' + [1, 2, 3, 4].map(function (w) {
      return '<button class="seg-btn' + (App.editWeek === w ? ' active' : '') +
        '" data-action="edit-week" data-week="' + w + '">W' + w +
        '<small>' + esc(PROGRAM.WEEK_SCHEMES[w].label) + '</small></button>';
    }).join('') + '</div>';
  }

  function assistanceEditor() {
    const cfg = Store.getConfig();
    const list = (cfg.assistance[App.editLift] && cfg.assistance[App.editLift][App.editWeek]) || [];
    const rows = list.map(function (e, i) {
      return '<div class="assist-row">' +
        '<div class="ar-line1">' +
        '<input class="ar-name" type="text" value="' + esc(e.name) + '" data-field="a-name" data-idx="' + i + '" placeholder="Exercise">' +
        '<button class="mini-btn" data-action="a-up" data-idx="' + i + '" aria-label="Move up">↑</button>' +
        '<button class="mini-btn" data-action="a-down" data-idx="' + i + '" aria-label="Move down">↓</button>' +
        '<button class="mini-btn danger" data-action="a-del" data-idx="' + i + '" aria-label="Delete">✕</button>' +
        '</div>' +
        '<div class="ar-line2">' +
        '<label class="ar-f"><span>Sets</span><input type="number" min="1" inputmode="numeric" value="' + (e.sets || 1) + '" data-field="a-sets" data-idx="' + i + '"></label>' +
        '<label class="ar-f"><span>Reps</span><input type="text" value="' + esc(e.reps || '') + '" data-field="a-reps" data-idx="' + i + '"></label>' +
        '<label class="ar-f"><span>% of TM</span><input type="number" step="5" inputmode="numeric" value="' + (e.pct != null ? Math.round(e.pct * 100) : '') + '" placeholder="—" data-field="a-pct" data-idx="' + i + '"></label>' +
        '<label class="ar-f ar-pctof"><span>% lift</span>' + pctOfSelect(e.pctOf, i) + '</label>' +
        '</div>' +
        '<input class="ar-note" type="text" value="' + esc(e.note || '') + '" placeholder="Note (e.g. each leg, heavier)" data-field="a-note" data-idx="' + i + '">' +
        '</div>';
    }).join('');
    return '<div class="assist-list">' + (rows || '<p class="muted">No assistance for this day.</p>') +
      '<button class="btn btn-ghost btn-block" data-action="a-add">+ Add exercise</button></div>';
  }

  function pctOfSelect(val, i) {
    const opts = ['<option value=""' + (!val ? ' selected' : '') + '>—</option>'].concat(
      Store.getConfig().liftOrder.map(function (k) {
        const lift = PROGRAM.liftByKey(k);
        return '<option value="' + k + '"' + (val === k ? ' selected' : '') + '>' + esc(lift.short) + '</option>';
      }));
    return '<select data-field="a-pctof" data-idx="' + i + '">' + opts.join('') + '</select>';
  }

  function settingsPanel() {
    const cfg = Store.getConfig();
    return '<section class="panel"><div class="panel-title">Bar &amp; rounding</div>' +
      '<div class="rest-grid">' +
      '<label class="field"><span>Empty bar (kg)</span><input type="number" step="0.5" inputmode="decimal" value="' + cfg.barWeight + '" data-field="bar"></label>' +
      '<label class="field"><span>Round to (kg)</span><input type="number" step="0.5" inputmode="decimal" value="' + cfg.rounding + '" data-field="round"></label>' +
      '</div>' +
      '<div class="cycle-actions"><button class="btn btn-ghost danger" data-action="reset-all">Reset everything to defaults</button></div>' +
      '<div class="version-tag">5/3/1 · build ' + APP_VERSION + '</div>' +
      '</section>';
  }

  // ====================================================================
  //  PROGRESS TAB
  // ====================================================================
  function viewProgress() {
    const cfg = Store.getConfig();
    const bests = cfg.liftOrder.map(function (k) {
      const b = Store.bestE1RM(k);
      const lift = PROGRAM.liftByKey(k);
      return '<div class="best-card"><div class="bc-lift">' + esc(lift.short) + '</div>' +
        '<div class="bc-val">' + (b.value ? fmt(b.value) : '—') + '<span class="unit">kg</span></div>' +
        '<div class="bc-lbl">best e1RM</div></div>';
    }).join('');

    const hist = Store.getState().history;
    let histHtml;
    if (!hist.length) {
      histHtml = '<p class="muted">No sessions logged yet. Finish a workout to see it here.</p>';
    } else {
      histHtml = hist.slice(0, 40).map(function (h) {
        const d = new Date(h.date);
        const date = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        const amrap = h.amrap ? (fmt(h.amrap.weight) + 'kg × ' + h.amrap.reps + ' · e1RM ' + fmt(h.amrap.e1rm)) : '—';
        return '<div class="hist-row">' +
          '<div class="hr-date">' + esc(date) + '</div>' +
          '<div class="hr-main"><b>' + esc(h.liftName) + '</b> <span class="muted">C' + h.cycle + ' · W' + h.week + ' ' + esc(h.weekLabel) + '</span>' +
          (h.notes ? '<div class="hr-notes">' + esc(h.notes) + '</div>' : '') + '</div>' +
          '<div class="hr-amrap">' + esc(amrap) + '</div>' +
          '</div>';
      }).join('');
    }

    return '<header class="app-header"><h1>Progress</h1></header>' +
      '<section class="panel"><div class="panel-title">Best estimated 1RM</div>' +
      '<div class="best-grid">' + bests + '</div></section>' +
      '<section class="panel"><div class="panel-title">History</div>' + histHtml + '</section>';
  }

  // ====================================================================
  //  EVENT HANDLING (delegation)
  // ====================================================================
  function onClick(e) {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const a = el.dataset.action;
    const d = el.dataset;
    switch (a) {
      case 'tab': App.tab = d.tab; render(); break;
      case 'open-session': startSession(parseInt(d.week, 10), d.lift); break;
      case 'exit-runner': exitRunner(); break;
      case 'begin': beginExercise(); break;
      case 'set-done': setDone(); break;
      case 'prev-ex': prevExercise(); break;
      case 'next-ex': nextExercise(); break;
      case 'finish-session': finishSession(); break;
      case 'rest-now': startTimer(); syncTimerEl(); break;

      case 'edit-lift': App.editLift = d.lift; render(); break;
      case 'edit-week': App.editWeek = parseInt(d.week, 10); render(); break;
      case 'a-add': assistAdd(); break;
      case 'a-del': assistDel(parseInt(d.idx, 10)); break;
      case 'a-up': assistMove(parseInt(d.idx, 10), -1); break;
      case 'a-down': assistMove(parseInt(d.idx, 10), 1); break;
      case 'start-next-cycle': confirmNextCycle(); break;
      case 'reset-all': confirmResetAll(); break;
    }
  }

  function onChange(e) {
    const el = e.target;
    const f = el.dataset.field;
    if (!f) return;
    const cfg = Store.getConfig();
    const idx = el.dataset.idx != null ? parseInt(el.dataset.idx, 10) : null;
    const list = cfg.assistance[App.editLift] && cfg.assistance[App.editLift][App.editWeek];

    switch (f) {
      case 'tm': cfg.trainingMaxes[el.dataset.lift] = num(el.value); Store.save(); if (App.tab === 'edit') render(); break;
      case 'inc': cfg.increments[el.dataset.lift] = num(el.value); Store.save(); break;
      case 'bar': cfg.barWeight = num(el.value); Store.save(); break;
      case 'round': cfg.rounding = num(el.value) || 2.5; Store.save(); break;
      case 'a-name': if (list && list[idx]) { list[idx].name = el.value; Store.save(); } break;
      case 'a-sets': if (list && list[idx]) { list[idx].sets = Math.max(1, parseInt(el.value, 10) || 1); Store.save(); } break;
      case 'a-reps': if (list && list[idx]) { list[idx].reps = el.value; Store.save(); } break;
      case 'a-pct': if (list && list[idx]) {
          const v = el.value === '' ? null : num(el.value);
          list[idx].pct = v == null ? null : v / 100; Store.save(); } break;
      case 'a-pctof': if (list && list[idx]) { list[idx].pctOf = el.value || null; Store.save(); } break;
      case 'a-note': if (list && list[idx]) { list[idx].note = el.value; Store.save(); } break;
    }
  }
  function num(v) { const n = parseFloat(v); return isNaN(n) ? 0 : n; }

  function getAssistList() {
    const cfg = Store.getConfig();
    if (!cfg.assistance[App.editLift]) cfg.assistance[App.editLift] = {};
    if (!cfg.assistance[App.editLift][App.editWeek]) cfg.assistance[App.editLift][App.editWeek] = [];
    return cfg.assistance[App.editLift][App.editWeek];
  }
  function assistAdd() { getAssistList().push({ name: 'New exercise', sets: 3, reps: '10' }); Store.save(); render(); }
  function assistDel(i) { const l = getAssistList(); l.splice(i, 1); Store.save(); render(); }
  function assistMove(i, dir) {
    const l = getAssistList(); const j = i + dir;
    if (j < 0 || j >= l.length) return;
    const tmp = l[i]; l[i] = l[j]; l[j] = tmp; Store.save(); render();
  }

  function confirmNextCycle() {
    const cfg = Store.getConfig();
    if (window.confirm('Start cycle ' + (cfg.currentCycle + 1) + '? This adds your increments to each training max and clears this cycle’s completed sessions.')) {
      Store.startNextCycle(); render();
    }
  }
  function confirmResetAll() {
    if (window.confirm('Reset ALL data — training maxes, assistance, history — back to defaults? This cannot be undone.')) {
      Store.resetAll(); App.tab = 'edit'; render();
    }
  }

  // ====================================================================
  //  ICONS (inline SVG)
  // ====================================================================
  function svg(p, vb) { return '<svg viewBox="' + (vb || '0 0 24 24') + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>'; }
  function iconDumbbell() { return svg('<path d="M6.5 6.5l11 11"/><path d="M21 21l-1-1"/><path d="M3 3l1 1"/><path d="M18 22l4-4"/><path d="M2 6l4-4"/><path d="M3 10l7-7"/><path d="M14 21l7-7"/>'); }
  function iconSliders() { return svg('<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>'); }
  function iconChart() { return svg('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>'); }
  function iconCheck() { return svg('<polyline points="20 6 9 17 4 12"/>'); }
  function iconClose() { return svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'); }
  function iconPrev() { return svg('<polyline points="15 18 9 12 15 6"/>'); }
  function iconNext() { return svg('<polyline points="9 18 15 12 9 6"/>'); }

  // ====================================================================
  //  BOOT
  // ====================================================================
  function init() {
    Store.load();
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    render();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.App = App; // for debugging
})();
