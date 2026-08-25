/* data.js — Wendler 5/3/1 program template + pure calculation helpers.
   Exposes a global `PROGRAM` object. No DOM, no storage here. */
(function () {
  'use strict';

  // The four main lifts, in default rotation order (Programming Notes).
  const LIFTS = [
    { key: 'squat', name: 'Squat', short: 'Squat' },
    { key: 'bench', name: 'Bench Press', short: 'Bench' },
    { key: 'deadlift', name: 'Deadlift', short: 'DL' },
    { key: 'ohp', name: 'Overhead Press', short: 'OHP' },
  ];

  // Working-set schemes per week. Last entry of weeks 1-3 is the AMRAP top set.
  const WEEK_SCHEMES = {
    1: { label: '5s', amrap: true, work: [
      { pct: 0.65, reps: '5' }, { pct: 0.75, reps: '5' }, { pct: 0.85, reps: '5', amrap: true } ] },
    2: { label: '3s', amrap: true, work: [
      { pct: 0.70, reps: '3' }, { pct: 0.80, reps: '3' }, { pct: 0.90, reps: '3', amrap: true } ] },
    3: { label: '5/3/1', amrap: true, work: [
      { pct: 0.75, reps: '5' }, { pct: 0.85, reps: '3' }, { pct: 0.95, reps: '1', amrap: true } ] },
    4: { label: 'Deload', amrap: false, work: [
      { pct: 0.40, reps: '5' }, { pct: 0.50, reps: '5' }, { pct: 0.60, reps: '5' } ] },
  };

  // Warm-up ramp used on weeks 1-3 (after the empty-bar set).
  const WARMUP_RAMP = [
    { pct: 0.40, reps: '5' }, { pct: 0.50, reps: '5' }, { pct: 0.60, reps: '3' },
  ];

  // Default assistance (v2 — strict upper/lower split).
  // Lower days (squat, deadlift): legs + calves + core only.
  // Upper days (bench, ohp): push AND pull (rows on bench day, pull-ups on OHP day).
  // pct/pctOf -> compute a kg load from a lift's training max.
  // rpe -> target effort for exercises without a calculated barbell load. note -> free text.
  function defaultAssistance() {
    return {
      squat: {
        1: [
          { name: 'Boring But Big Squat', sets: 4, reps: '10', pct: 0.50, pctOf: 'squat' },
          { name: 'Leg Curl', sets: 3, reps: '12', rpe: 7 },
          { name: 'Standing Calf Raise', sets: 4, reps: '12', rpe: 7 },
          { name: 'Hanging Leg Raises', sets: 3, reps: '12', rpe: 7 },
        ],
        2: [
          { name: 'Boring But Big Squat', sets: 3, reps: '10', pct: 0.55, pctOf: 'squat' },
          { name: 'Leg Curl', sets: 3, reps: '10', rpe: 8 },
          { name: 'Standing Calf Raise', sets: 4, reps: '10', rpe: 8 },
          { name: 'Hanging Leg Raises', sets: 3, reps: '15', rpe: 8 },
        ],
        3: [
          { name: 'Boring But Big Squat', sets: 3, reps: '8', pct: 0.60, pctOf: 'squat' },
          { name: 'Leg Curl', sets: 3, reps: '8', rpe: '8-9', note: 'heavier' },
          { name: 'Standing Calf Raise', sets: 3, reps: '8', rpe: '8-9', note: 'heavier' },
          { name: 'Hanging Leg Raises', sets: 3, reps: '10', rpe: 8, note: 'weighted if able' },
        ],
        4: [
          { name: 'Boring But Big Squat', sets: 2, reps: '5', pct: 0.40, pctOf: 'squat' },
          { name: 'Leg Curl', sets: 2, reps: '10', rpe: 5, note: 'light' },
          { name: 'Standing Calf Raise', sets: 2, reps: '12', rpe: 5, note: 'light' },
          { name: 'Hanging Leg Raises', sets: 2, reps: '8', rpe: 5, note: 'easy' },
        ],
      },
      bench: {
        1: [
          { name: 'Close-Grip Bench', sets: 4, reps: '10', pct: 0.50, pctOf: 'bench' },
          { name: 'Incline DB Bench Press', sets: 3, reps: '12', rpe: 7 },
          { name: 'Barbell Row (Pendlay)', sets: 4, reps: '6', rpe: 7 },
          { name: 'Tricep Pushdown', sets: 3, reps: '15', rpe: 7 },
        ],
        2: [
          { name: 'Close-Grip Bench', sets: 3, reps: '8', pct: 0.55, pctOf: 'bench' },
          { name: 'Incline DB Bench Press', sets: 3, reps: '10', rpe: 8 },
          { name: 'Barbell Row (Pendlay)', sets: 4, reps: '5', rpe: 8 },
          { name: 'Tricep Pushdown', sets: 3, reps: '12', rpe: 8 },
        ],
        3: [
          { name: 'Close-Grip Bench', sets: 3, reps: '5', pct: 0.65, pctOf: 'bench' },
          { name: 'Incline DB Bench Press', sets: 3, reps: '6-8', rpe: 8, note: 'heavier' },
          { name: 'Barbell Row (Pendlay)', sets: 5, reps: '3', rpe: '8-9', note: 'heavier' },
          { name: 'Tricep Pushdown', sets: 4, reps: '8-10', rpe: 8, note: 'heavier' },
        ],
        4: [
          { name: 'Close-Grip Bench', sets: 2, reps: '5', pct: 0.40, pctOf: 'bench' },
          { name: 'Incline DB Bench Press', sets: 2, reps: '10', rpe: 5, note: 'light' },
          { name: 'Barbell Row (Pendlay)', sets: 2, reps: '5', rpe: 5, note: 'light' },
          { name: 'Tricep Pushdown', sets: 2, reps: '12', rpe: 5, note: 'light' },
        ],
      },
      deadlift: {
        1: [
          { name: 'Romanian Deadlift', sets: 3, reps: '10', pct: 0.55, pctOf: 'deadlift' },
          { name: 'Leg Extension', sets: 3, reps: '12', rpe: 7 },
          { name: 'Seated Calf Raise', sets: 4, reps: '12', rpe: 7 },
          { name: 'Hanging Leg Raises', sets: 3, reps: '12', rpe: 7 },
        ],
        2: [
          { name: 'Romanian Deadlift', sets: 3, reps: '8', pct: 0.60, pctOf: 'deadlift' },
          { name: 'Leg Extension', sets: 3, reps: '10', rpe: 8 },
          { name: 'Seated Calf Raise', sets: 4, reps: '10', rpe: 8 },
          { name: 'Hanging Leg Raises', sets: 3, reps: '15', rpe: 8 },
        ],
        3: [
          { name: 'Romanian Deadlift', sets: 2, reps: '5', pct: 0.70, pctOf: 'deadlift' },
          { name: 'Leg Extension', sets: 3, reps: '8', rpe: '8-9', note: 'heavier' },
          { name: 'Seated Calf Raise', sets: 3, reps: '8', rpe: '8-9', note: 'heavier' },
          { name: 'Hanging Leg Raises', sets: 3, reps: '10', rpe: 8, note: 'weighted if able' },
        ],
        4: [
          { name: 'Romanian Deadlift', sets: 2, reps: '8', pct: 0.40, pctOf: 'deadlift' },
          { name: 'Leg Extension', sets: 2, reps: '10', rpe: 5, note: 'light' },
          { name: 'Seated Calf Raise', sets: 2, reps: '12', rpe: 5, note: 'light' },
          { name: 'Hanging Leg Raises', sets: 2, reps: '8', rpe: 5, note: 'easy' },
        ],
      },
      ohp: {
        1: [
          { name: 'Push Press', sets: 4, reps: '6', rpe: 7 },
          { name: 'Seated DB Press', sets: 3, reps: '12', rpe: 7 },
          { name: 'Pull-ups', sets: 4, reps: 'AMRAP', rpe: 9 },
          { name: 'Lateral Raises', sets: 4, reps: '15', rpe: 7 },
          { name: 'Face Pulls', sets: 3, reps: '15', rpe: 7 },
        ],
        2: [
          { name: 'Push Press', sets: 4, reps: '4', rpe: 8 },
          { name: 'Seated DB Press', sets: 3, reps: '10', rpe: 8 },
          { name: 'Pull-ups', sets: 4, reps: 'AMRAP', rpe: 8, note: 'leave 1 in tank' },
          { name: 'Lateral Raises', sets: 4, reps: '12', rpe: 8 },
          { name: 'Face Pulls', sets: 3, reps: '15', rpe: 8 },
        ],
        3: [
          { name: 'Push Press', sets: 3, reps: '3', rpe: '8-9', note: 'heavy' },
          { name: 'Seated DB Press', sets: 3, reps: '6-8', rpe: 8, note: 'heavier' },
          { name: 'Pull-ups', sets: 3, reps: '5', rpe: 8, note: 'weighted if able' },
          { name: 'Lateral Raises', sets: 4, reps: '10', rpe: '8-9', note: 'heavier' },
          { name: 'Face Pulls', sets: 3, reps: '12', rpe: 8 },
        ],
        4: [
          { name: 'Push Press', sets: 2, reps: '5', rpe: 5, note: 'light' },
          { name: 'Seated DB Press', sets: 2, reps: '10', rpe: 5, note: 'light' },
          { name: 'Pull-ups', sets: 2, reps: 'AMRAP-2', rpe: 5, note: 'easy' },
          { name: 'Lateral Raises', sets: 2, reps: '12', rpe: 5 },
          { name: 'Face Pulls', sets: 2, reps: '15', rpe: 5 },
        ],
      },
    };
  }

  // ---- pure helpers ----
  function roundTo(value, step) {
    if (!step) return Math.round(value);
    return Math.round(value / step) * step;
  }

  // format a number: trim trailing zeros (142.5 -> "142.5", 165 -> "165")
  function fmt(n) {
    if (n == null || isNaN(n)) return '';
    return (Math.round(n * 100) / 100).toString();
  }

  function pctLabel(pct) { return Math.round(pct * 100) + '%'; }

  // Epley estimated 1RM: weight * (1 + reps/30), 1 decimal.
  function e1rm(weight, reps) {
    if (!weight || !reps) return 0;
    return Math.round(weight * (1 + reps / 30) * 10) / 10;
  }

  function liftByKey(key) { return LIFTS.find(function (l) { return l.key === key; }); }

  // Warm-up weights use bigger, plate-friendly jumps than work sets
  // (e.g. bench: bar -> 60 -> 80 -> 100 instead of 62.5 -> 77.5 -> 92.5):
  // >= 80 kg -> nearest 20, >= 40 kg -> nearest 10, below -> nearest 2.5.
  function warmupRound(v) {
    if (v >= 80) return roundTo(v, 20);
    if (v >= 40) return roundTo(v, 10);
    return roundTo(v, 2.5);
  }

  // All plate denominations (kg), heaviest first. Which ones are actually
  // available is configurable (config.plates, Edit tab checkboxes).
  const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

  // Per-side plate breakdown for a barbell load using the available plates.
  // Returns { list: [{plate, count}], rem } (empty list = empty bar; rem > 0 =
  // load not reachable with these plates), or null if below the bar weight.
  function plateBreakdown(weight, barWeight, plates) {
    const bar = Number(barWeight) || 20;
    if (weight == null || weight < bar) return null;
    let perSide = (weight - bar) / 2;
    const denoms = (plates && plates.length ? plates.slice() : PLATES.slice())
      .sort(function (a, b) { return b - a; });
    const out = [];
    denoms.forEach(function (p) {
      const n = Math.floor((perSide + 0.001) / p);
      if (n > 0) { out.push({ plate: p, count: n }); perSide -= n * p; }
    });
    return { list: out, rem: Math.round(perSide * 100) / 100 };
  }

  // ---- session builder ----
  function buildMainExercise(config, week, liftKey) {
    const lift = liftByKey(liftKey);
    const tm = Number(config.trainingMaxes[liftKey]) || 0;
    const scheme = WEEK_SCHEMES[week];
    const sets = [];

    sets.push({
      label: 'Warm-up — empty bar', weight: Number(config.barWeight) || 20,
      reps: '10', kind: 'warmup', amrap: false,
    });

    if (week !== 4) {
      const firstWork = roundTo(tm * scheme.work[0].pct, config.rounding);
      WARMUP_RAMP.forEach(function (w) {
        let wt = warmupRound(tm * w.pct);
        // keep at least 5 kg of headroom under the first work set
        while (wt > firstWork - 5 && wt - 10 >= (Number(config.barWeight) || 20)) wt -= 10;
        sets.push({
          label: 'Warm-up', weight: wt,
          reps: w.reps, kind: 'warmup', amrap: false, pct: w.pct,
        });
      });
    }

    scheme.work.forEach(function (w, i) {
      sets.push({
        label: w.amrap ? 'Top set ' + pctLabel(w.pct) : 'Set ' + (i + 1) + ' · ' + pctLabel(w.pct),
        weight: roundTo(tm * w.pct, config.rounding),
        reps: w.amrap ? w.reps + '+' : w.reps,
        targetReps: parseInt(w.reps, 10),
        kind: w.amrap ? 'amrap' : 'work',
        amrap: !!w.amrap, pct: w.pct,
      });
    });

    return { id: liftKey + '-main', name: lift.name, kind: 'main', sets: sets };
  }

  function buildAssistanceExercise(config, entry, idx) {
    let kg = null, loadLabel = '';
    const rpe = entry.rpe != null && entry.rpe !== '' ? entry.rpe : null;
    if (entry.pct != null && entry.pctOf) {
      kg = roundTo((Number(config.trainingMaxes[entry.pctOf]) || 0) * entry.pct, config.rounding);
      const lift = liftByKey(entry.pctOf);
      loadLabel = fmt(kg) + ' kg · ' + pctLabel(entry.pct) + ' ' + (lift ? lift.short : '') + ' TM';
    }
    const sets = [];
    for (let i = 0; i < (entry.sets || 1); i++) {
      sets.push({
        label: 'Set ' + (i + 1), weight: kg, reps: entry.reps, rpe: rpe,
        loadLabel: loadLabel, note: entry.note || '', kind: 'assist', amrap: false,
      });
    }
    return {
      id: 'assist-' + idx, name: entry.name, kind: 'assistance', sets: sets,
      reps: entry.reps, rpe: rpe, note: entry.note || '', loadLabel: loadLabel,
    };
  }

  // Build a full session = main lift exercise + assistance exercises.
  function buildSession(config, cycle, week, liftKey) {
    const lift = liftByKey(liftKey);
    const exercises = [buildMainExercise(config, week, liftKey)];
    const assist = (config.assistance[liftKey] && config.assistance[liftKey][week]) || [];
    assist.forEach(function (e, idx) { exercises.push(buildAssistanceExercise(config, e, idx)); });
    return {
      id: 'c' + cycle + '-w' + week + '-' + liftKey,
      cycle: cycle, week: week, weekLabel: WEEK_SCHEMES[week].label,
      lift: liftKey, liftName: lift.name, exercises: exercises,
    };
  }

  window.PROGRAM = {
    LIFTS: LIFTS, WEEK_SCHEMES: WEEK_SCHEMES, WARMUP_RAMP: WARMUP_RAMP,
    defaultAssistance: defaultAssistance, buildSession: buildSession,
    roundTo: roundTo, fmt: fmt, pctLabel: pctLabel, e1rm: e1rm, liftByKey: liftByKey,
    warmupRound: warmupRound, plateBreakdown: plateBreakdown, PLATES: PLATES,
  };
})();
