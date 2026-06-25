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

  // Default assistance, seeded from the Wendler_531_Improved spreadsheet.
  // pct/pctOf -> compute a kg load from a lift's training max. note -> free text.
  function defaultAssistance() {
    return {
      squat: {
        1: [
          { name: 'Boring But Big Squat', sets: 4, reps: '10', pct: 0.50, pctOf: 'squat' },
          { name: 'Walking Lunges', sets: 3, reps: '12', note: 'each leg' },
          { name: 'Hanging Leg Raises', sets: 3, reps: '12' },
        ],
        2: [
          { name: 'Boring But Big Squat', sets: 3, reps: '10', pct: 0.55, pctOf: 'squat' },
          { name: 'Walking Lunges', sets: 3, reps: '10', note: 'each leg, add DBs' },
          { name: 'Hanging Leg Raises', sets: 3, reps: '15' },
        ],
        3: [
          { name: 'Boring But Big Squat', sets: 3, reps: '8', pct: 0.60, pctOf: 'squat' },
          { name: 'Walking Lunges', sets: 2, reps: '8', note: 'each leg, heavier DBs' },
          { name: 'Hanging Leg Raises', sets: 3, reps: '10', note: 'weighted if able' },
        ],
        4: [
          { name: 'Boring But Big Squat', sets: 2, reps: '5', pct: 0.40, pctOf: 'squat' },
          { name: 'Walking Lunges', sets: 1, reps: '10', note: 'each leg, bodyweight' },
          { name: 'Hanging Leg Raises', sets: 2, reps: '8', note: 'easy' },
        ],
      },
      bench: {
        1: [
          { name: 'Close-Grip Bench', sets: 4, reps: '10', pct: 0.50, pctOf: 'bench' },
          { name: 'Incline DB Bench Press', sets: 3, reps: '12' },
          { name: 'Tricep Pushdown', sets: 3, reps: '15' },
          { name: 'Face Pulls', sets: 3, reps: '15' },
        ],
        2: [
          { name: 'Close-Grip Bench', sets: 3, reps: '8', pct: 0.55, pctOf: 'bench' },
          { name: 'Incline DB Bench Press', sets: 3, reps: '10' },
          { name: 'Tricep Pushdown', sets: 3, reps: '12' },
          { name: 'Face Pulls', sets: 3, reps: '15' },
        ],
        3: [
          { name: 'Close-Grip Bench', sets: 3, reps: '5', pct: 0.65, pctOf: 'bench' },
          { name: 'Incline DB Bench Press', sets: 3, reps: '6-8', note: 'heavier' },
          { name: 'Tricep Pushdown', sets: 4, reps: '8-10', note: 'heavier' },
          { name: 'Face Pulls', sets: 3, reps: '12' },
        ],
        4: [
          { name: 'Close-Grip Bench', sets: 2, reps: '5', pct: 0.40, pctOf: 'bench' },
          { name: 'Incline DB Bench Press', sets: 2, reps: '10', note: 'light' },
          { name: 'Tricep Pushdown', sets: 2, reps: '12', note: 'light' },
          { name: 'Face Pulls', sets: 2, reps: '15' },
        ],
      },
      deadlift: {
        1: [
          { name: 'Romanian Deadlift', sets: 3, reps: '10', pct: 0.55, pctOf: 'deadlift' },
          { name: 'Barbell Row (Pendlay)', sets: 4, reps: '6' },
          { name: 'Hanging Leg Raises', sets: 3, reps: '12' },
        ],
        2: [
          { name: 'Romanian Deadlift', sets: 3, reps: '8', pct: 0.60, pctOf: 'deadlift' },
          { name: 'Barbell Row (Pendlay)', sets: 4, reps: '5' },
          { name: 'Hanging Leg Raises', sets: 3, reps: '15' },
        ],
        3: [
          { name: 'Romanian Deadlift', sets: 2, reps: '5', pct: 0.70, pctOf: 'deadlift' },
          { name: 'Barbell Row (Pendlay)', sets: 5, reps: '3', note: 'heavier' },
          { name: 'Hanging Leg Raises', sets: 3, reps: '10', note: 'weighted if able' },
        ],
        4: [
          { name: 'Romanian Deadlift', sets: 2, reps: '8', pct: 0.40, pctOf: 'deadlift' },
          { name: 'Barbell Row (Pendlay)', sets: 2, reps: '5', note: 'light' },
          { name: 'Hanging Leg Raises', sets: 2, reps: '8', note: 'easy' },
        ],
      },
      ohp: {
        1: [
          { name: 'Push Press', sets: 4, reps: '6' },
          { name: 'Seated DB Press', sets: 3, reps: '12' },
          { name: 'Lateral Raises', sets: 4, reps: '15' },
          { name: 'Chin-ups', sets: 4, reps: 'AMRAP' },
        ],
        2: [
          { name: 'Push Press', sets: 4, reps: '4' },
          { name: 'Seated DB Press', sets: 3, reps: '10' },
          { name: 'Lateral Raises', sets: 4, reps: '12' },
          { name: 'Chin-ups', sets: 4, reps: 'AMRAP', note: 'leave 1 in tank' },
        ],
        3: [
          { name: 'Push Press', sets: 3, reps: '3', note: 'heavy' },
          { name: 'Seated DB Press', sets: 3, reps: '6-8', note: 'heavier' },
          { name: 'Lateral Raises', sets: 4, reps: '10', note: 'heavier' },
          { name: 'Chin-ups', sets: 3, reps: '5', note: 'weighted if able' },
        ],
        4: [
          { name: 'Push Press', sets: 2, reps: '5', note: 'light' },
          { name: 'Seated DB Press', sets: 2, reps: '10', note: 'light' },
          { name: 'Lateral Raises', sets: 2, reps: '12' },
          { name: 'Chin-ups', sets: 2, reps: 'AMRAP-2', note: 'easy' },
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
      WARMUP_RAMP.forEach(function (w) {
        sets.push({
          label: 'Warm-up ' + pctLabel(w.pct), weight: roundTo(tm * w.pct, config.rounding),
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
    if (entry.pct != null && entry.pctOf) {
      kg = roundTo((Number(config.trainingMaxes[entry.pctOf]) || 0) * entry.pct, config.rounding);
      const lift = liftByKey(entry.pctOf);
      loadLabel = fmt(kg) + ' kg · ' + pctLabel(entry.pct) + ' ' + (lift ? lift.short : '') + ' TM';
    }
    const sets = [];
    for (let i = 0; i < (entry.sets || 1); i++) {
      sets.push({
        label: 'Set ' + (i + 1), weight: kg, reps: entry.reps,
        loadLabel: loadLabel, note: entry.note || '', kind: 'assist', amrap: false,
      });
    }
    return {
      id: 'assist-' + idx, name: entry.name, kind: 'assistance', sets: sets,
      reps: entry.reps, note: entry.note || '', loadLabel: loadLabel,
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
  };
})();
