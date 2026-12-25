// Scoring rules. The Supabase function repeats this sum on the server, so keep the two in step.
export const POINTS = { metre: 1, coconut: 50, flag: 100, jump: 25, escape: 150, finish: 1000, second: 10, crash: -200, caught: -100 };
export const PAR = 300;
export const newTally = () => ({ distance: 0, coconuts: 0, flags: 0, jumps: 0, escapes: 0, crashes: 0, caught: 0, finished: false, time: 0 });
export const timeBonus = t => (t.finished ? Math.max(0, PAR - Math.ceil(Math.round(t.time * 1000) / 1000)) * POINTS.second : 0);
export function total(t) {
  const p = POINTS;
  return Math.max(0, Math.floor(t.distance) * p.metre + t.coconuts * p.coconut + t.flags * p.flag + t.jumps * p.jump + t.escapes * p.escape
    + (t.finished ? p.finish : 0) + timeBonus(t) + t.crashes * p.crash + t.caught * p.caught);
}
/** Highest score first; ties go to the faster time. */
export const rank = (a, b) => b.score - a.score || a.time - b.time;
