/* app.js — UI rendering, navigation, the live workout runner, and rest timer.
   Depends on PROGRAM (data.js) and Store (store.js). */
(function () {
  'use strict';

  const APP_VERSION = 'v9';
  const fmt = PROGRAM.fmt;
  const root = function () { return document.getElementById('app'); };

  // ---------- app-level state ----------
  const App = {
    tab: 'workout',        // 'workout' | 'edit' | 'progress'
    editLift: 'squat',     // selected lift in assistance editor
    editWeek: 1,           // selected week in assistance editor
    runner: null,          // live session runner state (see startSession)
    showImport: false,     // backup panel: import textarea visible
    backupMsg: null,       // backup panel: transient status message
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
          return '<button class="session-card lift-' + s.lift + (s.done ? ' done' : '') +
            (s.id === next.id ? ' next' : '') +
            '" data-action="open-session" data-week="' + s.week + '" data-lift="' + s.lift + '">' +
            '<span class="sc-lift">' + esc(PROGRAM.liftByKey(s.lift).short) + '</span>' +
            (s.done ? '<span class="sc-check">' + iconCheck() + '</span>' : '') +
            '</button>';
        }).join('') + '</div></div>';
    });

    const nextLift = PROGRAM.liftByKey(next.lift);
    const doneCount = sessions.filter(function (s) { return s.done; }).length;
    return '' +
      '<header class="app-header"><h1>5/3/1</h1>' +
      '<div class="cycle-pill">Cycle ' + cfg.currentCycle + '</div></header>' +
      '<section class="hero lift-' + next.lift + '">' +
      '<div class="hero-row"><div class="hero-main">' +
      '<div class="hero-label">Next session</div>' +
      '<div class="hero-title">' + esc(nextLift.name) + '</div>' +
      '<div class="hero-sub">Week ' + next.week + ' · ' + esc(next.weekLabel) + '</div>' +
      '</div>' + cycleRing(doneCount, sessions.length) + '</div>' +
      '<button class="btn btn-primary btn-block" data-action="open-session" data-week="' +
      next.week + '" data-lift="' + next.lift + '">Start workout</button>' +
      '</section>' +
      '<section class="panel"><div class="panel-title">This cycle</div>' + grid + '</section>';
  }

  // completion ring shown on the hero ("9/16 sessions this cycle")
  function cycleRing(done, total) {
    const r = 26, c = 2 * Math.PI * r;
    const frac = total ? done / total : 0;
    return '<div class="cycle-ring"><svg viewBox="0 0 64 64">' +
      '<circle cx="32" cy="32" r="' + r + '" fill="none" stroke="var(--surface-2)" stroke-width="6"/>' +
      '<circle cx="32" cy="32" r="' + r + '" fill="none" stroke="var(--done)" stroke-width="6" stroke-linecap="round"' +
      ' stroke-dasharray="' + (frac * c).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 32 32)"/>' +
      '</svg><div class="cr-text">' + done + '<span>/' + total + '</span></div></div>';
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
      phase: 'overview',     // 'overview' (preview) | 'ready' (Begin) | 'active' (set shown) | 'complete'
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

    // remember the weight used on RPE-based assistance ("last time" hint)
    const wlog = document.getElementById('wlog-input');
    if (wlog && wlog.value !== '') {
      const wv = parseFloat(wlog.value);
      if (!isNaN(wv) && wv > 0) Store.logAssistWeight(ex.name, wv);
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
    else { r.setIndex = 0; r.phase = 'overview'; render(); } // back to the preview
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
    if (r.phase === 'overview') { renderOverview(); return; }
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
      const lastW = ex.kind === 'assistance' && first.weight == null ? Store.lastAssistWeight(ex.name) : null;
      const lastDate = lastW ? new Date(lastW.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
      card =
        '<div class="ex-kind">' + (ex.kind === 'main' ? 'Main lift' : 'Assistance') +
        ' · ' + exNum + ' of ' + exTotal + '</div>' +
        '<div class="ex-name big">' + esc(ex.name) + '</div>' +
        '<div class="ex-meta">' + total + ' set' + (total > 1 ? 's' : '') +
        ' · first: ' + esc(setLine(first)) + '</div>' +
        (lastW ? '<div class="ex-meta last-time">last time: ' + fmt(lastW.weight) + ' kg · ' + esc(lastDate) + '</div>' : '');
    } else {
      const set = curSet();
      const weightStr = set.weight != null ? fmt(set.weight) + '<span class="unit">kg</span>' :
        (set.rpe != null ? '<span class="rpe">RPE ' + esc(set.rpe) + '</span>' :
          '<span class="bw">' + esc(set.loadLabel || '—') + '</span>');
      card =
        '<div class="ex-kind">' + esc(ex.name) + ' · ' + (ex.kind === 'main' ? 'Main lift' : 'Assistance') + '</div>' +
        '<div class="set-counter">Set ' + (r.setIndex + 1) + ' of ' + total + '</div>' +
        '<div class="set-weight">' + weightStr + '</div>' +
        plateSvg(set.weight) +
        '<div class="set-reps">' + esc(repLine(set)) + '</div>' +
        (set.loadLabel && set.weight != null ? '<div class="set-load">' + esc(set.loadLabel) + '</div>' : '') +
        (set.note ? '<div class="set-note">' + esc(set.note) + '</div>' : '') +
        weightLogBox(ex, set) +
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
      '<button class="btn btn-ghost" data-action="prev-ex">' +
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
    if (set.rpe != null) return set.reps + ' @ RPE ' + set.rpe;
    return set.reps + (set.note ? ' (' + set.note + ')' : '');
  }
  function repLine(set) {
    if (set.amrap) return set.reps + ' reps (as many as possible)';
    return set.reps + ' reps';
  }

  // per-side plate breakdown as text ("20×3 · 2.5 per side") — used in the overview
  function plateLine(weight) {
    const cfg = Store.getConfig();
    const br = PROGRAM.plateBreakdown(weight, cfg.barWeight, cfg.plates);
    if (!br) return '';
    if (!br.list.length) return '<div class="plate-strip">empty bar</div>';
    const parts = br.list.map(function (x) { return x.count > 1 ? fmt(x.plate) + '×' + x.count : fmt(x.plate); });
    let s = parts.join(' · ');
    if (br.rem > 0.01) s += ' (+' + fmt(br.rem) + ')';
    return '<div class="plate-strip">' + s + ' <span>per side</span></div>';
  }

  // ---------- barbell render (one loaded side, drawn as inline SVG) ----------
  // competition plate colours, tuned for the dark background
  const PLATE_STYLE = {
    '25':   { c1: '#e26060', c2: '#9e3030', h: 92, w: 18 },
    '20':   { c1: '#5b8def', c2: '#2c55ad', h: 92, w: 18 },
    '15':   { c1: '#ecc44f', c2: '#a8842a', h: 80, w: 15 },
    '10':   { c1: '#57c47a', c2: '#2b8a4a', h: 66, w: 13 },
    '5':    { c1: '#eef2f8', c2: '#a9b4c4', h: 52, w: 11 },
    '2.5':  { c1: '#d98a8a', c2: '#a05050', h: 42, w: 10 },
    '1.25': { c1: '#c2ccda', c2: '#8794a6', h: 34, w: 8 },
  };

  function plateDefs() {
    // cylindrical shading: dark top edge, bright highlight band, falling to dark
    let d = '<linearGradient id="plgbar" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#7e8794"/><stop offset="0.22" stop-color="#dfe6ee"/>' +
      '<stop offset="0.5" stop-color="#a6b0be"/><stop offset="1" stop-color="#5f6874"/></linearGradient>';
    Object.keys(PLATE_STYLE).forEach(function (k) {
      const st = PLATE_STYLE[k];
      d += '<linearGradient id="plg' + Math.round(parseFloat(k) * 100) + '" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + st.c2 + '"/><stop offset="0.22" stop-color="' + st.c1 + '"/>' +
        '<stop offset="1" stop-color="' + st.c2 + '"/></linearGradient>';
    });
    return '<defs>' + d + '</defs>';
  }

  function plateSvg(weight) {
    const cfg = Store.getConfig();
    const br = PROGRAM.plateBreakdown(weight, cfg.barWeight, cfg.plates);
    if (!br) return '';
    if (!br.list.length) return '<div class="plate-strip">empty bar</div>';

    const LABELS = 30, MAXH = 92;
    const midY = LABELS + MAXH / 2;
    let x = 29, rects = '', labels = ''; // plates butt up against the collar
    const rowEnd = [-Infinity, -Infinity]; // rightmost label edge per row
    br.list.forEach(function (g) {
      const st = PLATE_STYLE[String(g.plate)] || PLATE_STYLE['1.25'];
      const gx = x;
      for (let i = 0; i < g.count; i++) {
        // plates touch (no gap); the dark stroke keeps them distinguishable
        rects += '<rect x="' + x + '" y="' + (midY - st.h / 2) + '" width="' + st.w + '" height="' + st.h +
          '" rx="3" fill="url(#plg' + Math.round(g.plate * 100) + ')" stroke="rgba(0,0,0,.4)"/>';
        x += st.w;
      }
      // one label per plate group; stay on the top row, drop to the second
      // only when this label would collide with the previous one there
      const cx = gx + (x - gx) / 2;
      const txt = fmt(g.plate) + (g.count > 1 ? '×' + g.count : '');
      const halfW = txt.length * 3.2 + 1; // rough text half-width at font-size 12
      let row = (cx - halfW >= rowEnd[0] + 6) ? 0 : 1;
      if (row === 1 && cx - halfW < rowEnd[1] + 6) row = rowEnd[1] < rowEnd[0] ? 1 : 0; // both busy -> roomier row
      rowEnd[row] = cx + halfW;
      labels += '<text x="' + cx + '" y="' + (12 + row * 13) +
        '" text-anchor="middle" font-size="12" font-weight="700" fill="var(--muted)">' + txt + '</text>';
    });
    let remTxt = '';
    if (br.rem > 0.01) remTxt = '<text x="' + (x + 6) + '" y="' + (midY + 4) +
      '" font-size="11" fill="var(--muted)">+' + fmt(br.rem) + '</text>';
    const W = x + 30, H = LABELS + MAXH + 4;
    // bar anatomy (all square-ended): thin shaft, collar/shoulder, thicker sleeve under the plates
    const bar =
      '<rect x="0" y="' + (midY - 4) + '" width="20" height="8" fill="url(#plgbar)"/>' +
      '<rect x="29" y="' + (midY - 7) + '" width="' + (W - 29) + '" height="14" fill="url(#plgbar)"/>' +
      '<rect x="20" y="' + (midY - 14) + '" width="9" height="28" fill="url(#plgbar)"/>';
    // rendered ~1.3x the drawing units for presence; max-width caps it on small screens
    return '<div class="plate-fig"><svg width="' + Math.round(W * 1.3) + '" height="' + Math.round(H * 1.3) +
      '" viewBox="0 0 ' + W + ' ' + H + '">' +
      plateDefs() + bar + rects + labels + remTxt +
      '</svg><div class="plate-cap">per side</div></div>';
  }

  // optional "weight used" input on RPE-based assistance, prefilled from last time
  function weightLogBox(ex, set) {
    if (ex.kind !== 'assistance' || set.weight != null) return '';
    const last = Store.lastAssistWeight(ex.name);
    return '<div class="wlog"><label for="wlog-input">Weight used</label>' +
      '<input id="wlog-input" type="number" step="0.5" min="0" inputmode="decimal" placeholder="—" value="' +
      (last ? fmt(last.weight) : '') + '"><span>kg</span></div>';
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

  // pre-workout preview: exercise list + the main lift's top-set weight
  function renderOverview() {
    const r = App.runner;
    const session = r.session;
    const main = session.exercises[0];
    const topSet = main.sets[main.sets.length - 1];
    const work = main.sets.filter(function (s) { return s.kind !== 'warmup'; });

    const top =
      '<div class="runner-top">' +
      '<button class="icon-btn" data-action="exit-runner" aria-label="Close">' + iconClose() + '</button>' +
      '<div class="runner-title"><div class="rt-main">' + esc(session.liftName) +
      '</div><div class="rt-sub">Week ' + session.week + ' · ' + esc(session.weekLabel) + '</div></div>' +
      '<span style="width:44px"></span></div>';

    const topCard =
      '<div class="ov-top">' +
      '<div class="ov-top-label">' + (topSet.amrap ? 'Top set · AMRAP' : 'Top set') + '</div>' +
      '<div class="ov-top-val">' + fmt(topSet.weight) + '<span class="unit">kg</span> × ' + esc(topSet.reps) + '</div>' +
      '<div class="ov-top-sub">' + work.map(function (s) { return fmt(s.weight) + '×' + s.reps; }).join(' · ') + '</div>' +
      plateLine(topSet.weight) +
      '</div>';

    const rows = session.exercises.map(function (ex, i) {
      let detail;
      if (ex.kind === 'main') {
        detail = work.length + ' work sets + warm-up';
      } else {
        const s0 = ex.sets[0];
        detail = ex.sets.length + ' × ' + esc(s0.reps);
        if (s0.weight != null) detail += ' · ' + fmt(s0.weight) + ' kg';
        else if (s0.rpe != null) detail += ' · RPE ' + esc(s0.rpe);
        const lastW = s0.weight == null ? Store.lastAssistWeight(ex.name) : null;
        if (lastW) detail += ' · last ' + fmt(lastW.weight) + ' kg';
        if (ex.note) detail += ' · ' + esc(ex.note);
      }
      return '<div class="ov-row"><span class="ov-num">' + (i + 1) + '</span>' +
        '<div class="ov-info"><div class="ov-name">' + esc(ex.name) + '</div>' +
        '<div class="ov-detail">' + detail + '</div></div></div>';
    }).join('');

    root().innerHTML =
      '<div class="runner">' + top +
      '<div class="ov-body">' + topCard +
      '<div class="ov-list">' + rows + '</div></div>' +
      '<div class="runner-actions">' +
      '<button class="btn btn-begin btn-block" data-action="start-overview">Start session</button>' +
      '</div></div>';
  }

  function renderComplete() {
    const r = App.runner;
    const session = r.session;
    const main = session.exercises[0];
    const topSet = main.sets[main.sets.length - 1];
    let amrapHtml = '', pr = false;
    if (topSet.amrap && r.amrapReps != null) {
      const e = PROGRAM.e1rm(topSet.weight, r.amrapReps);
      const best = Store.bestE1RM(session.lift).value;
      pr = e >= best && e > 0;
      amrapHtml =
        '<div class="result-card">' +
        '<div class="rc-row"><span>Top set</span><b>' + fmt(topSet.weight) + ' kg × ' + r.amrapReps + '</b></div>' +
        '<div class="rc-row"><span>Estimated 1RM</span><b>' + fmt(e) + ' kg' +
        (pr ? ' <span class="pr-badge">PR</span>' : '') + '</b></div>' +
        '</div>';
    }
    // one-shot confetti burst when the session set a new e1RM record
    let confetti = '';
    if (pr) {
      const colors = ['var(--lift-squat)', 'var(--lift-bench)', 'var(--lift-deadlift)', 'var(--lift-ohp)', 'var(--begin)'];
      for (let i = 0; i < 26; i++) {
        const ang = Math.random() * 2 * Math.PI;
        const dist = 90 + Math.random() * 140;
        confetti += '<i style="--dx:' + Math.round(Math.cos(ang) * dist) + 'px;--dy:' +
          Math.round(Math.sin(ang) * dist - 50) + 'px;--rot:' + Math.round(Math.random() * 540 - 270) +
          'deg;--cdelay:' + (Math.random() * 0.25).toFixed(2) + 's;background:' + colors[i % colors.length] + '"></i>';
      }
      confetti = '<div class="confetti">' + confetti + '</div>';
    }
    root().innerHTML =
      '<div class="runner">' + confetti +
      '<div class="runner-top"><button class="icon-btn" data-action="exit-runner">' + iconClose() + '</button>' +
      '<div class="runner-title"><div class="rt-main">Session complete</div>' +
      '<div class="rt-sub">' + esc(session.liftName) + ' · Week ' + session.week + '</div></div><span style="width:44px"></span></div>' +
      '<div class="complete-body">' +
      '<div class="complete-check">' + iconCheck() + '</div>' +
      '<h2>' + (pr ? 'New record!' : 'Nice work') + '</h2>' + amrapHtml +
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

      backupPanel() +
      settingsPanel();
  }

  // ---------- backup (export / import) ----------
  function backupPanel() {
    return '<section class="panel"><div class="panel-title">Backup</div>' +
      '<p class="panel-note">All data lives only on this phone. Export a copy before clearing Safari website data — that wipes your history.</p>' +
      '<div class="backup-actions">' +
      '<button class="btn btn-ghost" data-action="export-data">Export</button>' +
      '<button class="btn btn-ghost" data-action="import-toggle">Import</button>' +
      '</div>' +
      (App.showImport ?
        '<div class="import-box"><textarea id="import-text" rows="4" placeholder="Paste an exported backup here"></textarea>' +
        '<button class="btn btn-primary btn-block" data-action="import-data">Restore backup</button></div>' : '') +
      (App.backupMsg ? '<div class="backup-msg">' + esc(App.backupMsg) + '</div>' : '') +
      '</section>';
  }

  function flashBackupMsg(msg) {
    App.backupMsg = msg;
    if (App.tab === 'edit' && !App.runner) render();
    setTimeout(function () {
      if (App.backupMsg === msg) {
        App.backupMsg = null;
        if (App.tab === 'edit' && !App.runner) render();
      }
    }, 3000);
  }

  function exportData() {
    const json = Store.exportJSON();
    // iOS share sheet first (save to Files/Notes); clipboard as fallback
    if (navigator.share) {
      navigator.share({ title: '5/3/1 backup', text: json })
        .then(function () { flashBackupMsg('Backup shared'); })
        .catch(function () { copyExport(json); });
    } else copyExport(json);
  }
  function copyExport(json) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(json).then(
        function () { flashBackupMsg('Backup copied to clipboard'); },
        function () { flashBackupMsg('Could not copy — try again'); });
    } else flashBackupMsg('Copy not available in this browser');
  }

  function importData() {
    const ta = document.getElementById('import-text');
    const raw = ta ? ta.value.trim() : '';
    if (!raw) { flashBackupMsg('Paste a backup first'); return; }
    if (!window.confirm('Replace ALL current data (maxes, history, progress) with this backup?')) return;
    try {
      Store.importJSON(raw);
      App.showImport = false;
      flashBackupMsg('Backup restored');
    } catch (e) {
      flashBackupMsg('Invalid backup data');
    }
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
        '<label class="ar-f"><span>RPE</span><input type="text" inputmode="decimal" value="' + esc(e.rpe != null ? e.rpe : '') + '" placeholder="—" data-field="a-rpe" data-idx="' + i + '"></label>' +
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
      '<div class="plate-picker"><div class="pp-label">Plates available (kg, per side)</div>' +
      '<div class="pp-grid">' + PROGRAM.PLATES.map(function (p) {
        const on = (cfg.plates || []).indexOf(p) !== -1;
        return '<label class="pp-item' + (on ? ' on' : '') + '"><input type="checkbox"' + (on ? ' checked' : '') +
          ' data-field="plate" data-plate="' + p + '">' + fmt(p) + '</label>';
      }).join('') + '</div></div>' +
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
      return '<div class="best-card lift-' + k + '"><div class="bc-lift">' + esc(lift.short) + '</div>' +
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
        return '<div class="hist-row lift-' + h.lift + '">' +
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
      '<section class="panel"><div class="panel-title">e1RM trend</div>' + e1rmChart() + '</section>' +
      '<section class="panel"><div class="panel-title">History</div>' + histHtml + '</section>';
  }

  // hand-rolled SVG line chart: e1RM over time, one line per lift (lift colours)
  function e1rmChart() {
    const hist = Store.getState().history;
    const series = [];
    Store.getConfig().liftOrder.forEach(function (k) {
      const pts = hist.filter(function (h) { return h.lift === k && h.amrap && h.amrap.e1rm > 0; })
        .map(function (h) { return { t: new Date(h.date).getTime(), v: h.amrap.e1rm }; })
        .sort(function (a, b) { return a.t - b.t; });
      if (pts.length) series.push({ lift: k, pts: pts });
    });
    if (!series.length) return '<p class="muted">Log AMRAP top sets to see your e1RM trend here.</p>';

    let t0 = Infinity, t1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    series.forEach(function (s) { s.pts.forEach(function (p) {
      t0 = Math.min(t0, p.t); t1 = Math.max(t1, p.t);
      v0 = Math.min(v0, p.v); v1 = Math.max(v1, p.v);
    }); });
    if (t1 === t0) t1 = t0 + 1;
    const span = Math.max(v1 - v0, 10);
    v0 -= span * 0.1; v1 += span * 0.1;

    const W = 320, H = 150, L = 34, R = 8, T = 8, B = 18;
    const px = function (t) { return L + (t - t0) / (t1 - t0) * (W - L - R); };
    const py = function (v) { return T + (1 - (v - v0) / (v1 - v0)) * (H - T - B); };

    let grid = '';
    for (let i = 0; i <= 2; i++) {
      const v = v0 + (v1 - v0) * (i / 2);
      const y = py(v);
      grid += '<line x1="' + L + '" y1="' + y.toFixed(1) + '" x2="' + (W - R) + '" y2="' + y.toFixed(1) +
        '" stroke="var(--border)" stroke-width="1"/>' +
        '<text x="' + (L - 6) + '" y="' + (y + 3).toFixed(1) +
        '" text-anchor="end" font-size="9" fill="var(--muted)">' + Math.round(v) + '</text>';
    }

    let lines = '';
    series.forEach(function (s) {
      const col = 'var(--lift-' + s.lift + ')';
      if (s.pts.length > 1) {
        const d = s.pts.map(function (p, i) {
          return (i ? 'L' : 'M') + px(p.t).toFixed(1) + ' ' + py(p.v).toFixed(1);
        }).join(' ');
        lines += '<path d="' + d + '" fill="none" stroke="' + col +
          '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
      }
      s.pts.forEach(function (p) {
        lines += '<circle cx="' + px(p.t).toFixed(1) + '" cy="' + py(p.v).toFixed(1) + '" r="3" fill="' + col + '"/>';
      });
    });

    const dts = function (t) { return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
    const xlab = '<text x="' + L + '" y="' + (H - 4) + '" font-size="9" fill="var(--muted)">' + esc(dts(t0)) + '</text>' +
      '<text x="' + (W - R) + '" y="' + (H - 4) + '" text-anchor="end" font-size="9" fill="var(--muted)">' + esc(dts(t1)) + '</text>';

    const legend = '<div class="chart-legend">' + series.map(function (s) {
      return '<span class="cl-item lift-' + s.lift + '"><i></i>' + esc(PROGRAM.liftByKey(s.lift).short) + '</span>';
    }).join('') + '</div>';

    return '<div class="chart-wrap"><svg viewBox="0 0 ' + W + ' ' + H + '">' + grid + lines + xlab + '</svg></div>' + legend;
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
      case 'start-overview': App.runner.phase = 'ready'; render(); break;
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
      case 'export-data': exportData(); break;
      case 'import-toggle': App.showImport = !App.showImport; render(); break;
      case 'import-data': importData(); break;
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
      case 'plate': {
        const p = parseFloat(el.dataset.plate);
        const arr = cfg.plates || (cfg.plates = []);
        const ix = arr.indexOf(p);
        if (el.checked && ix === -1) arr.push(p);
        if (!el.checked && ix !== -1) arr.splice(ix, 1);
        arr.sort(function (a, b) { return b - a; });
        Store.save(); render();
        break;
      }
      case 'a-name': if (list && list[idx]) { list[idx].name = el.value; Store.save(); } break;
      case 'a-sets': if (list && list[idx]) { list[idx].sets = Math.max(1, parseInt(el.value, 10) || 1); Store.save(); } break;
      case 'a-reps': if (list && list[idx]) { list[idx].reps = el.value; Store.save(); } break;
      case 'a-rpe': if (list && list[idx]) { list[idx].rpe = el.value.trim() === '' ? null : el.value.trim(); Store.save(); } break;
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
  function assistAdd() { getAssistList().push({ name: 'New exercise', sets: 3, reps: '10', rpe: 8 }); Store.save(); render(); }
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
