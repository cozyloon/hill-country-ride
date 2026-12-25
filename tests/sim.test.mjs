import test from 'node:test'; import assert from 'node:assert/strict';
import { makeRide, idle } from '../js/sim.js'; import { makeBot } from '../js/bot.js'; import { makeBike, step, put, DT, G, grip, crash } from '../js/physics.js';
import { at, FINISH, gentleAhead } from '../js/route.js'; import { DOG_GATES, LOGS } from '../js/course.js'; import { makeChases, MIN_CHASE, MAX_CHASE } from '../js/dogchase.js';
import { total, newTally, timeBonus, rank } from '../js/score.js';

function play(o = {}, limit = 480) { const r = makeRide(o), bot = makeBot(o), log = []; while (!r.bike.done && r.tally.time < limit) r.tick(bot(r), log); return { r, log }; }
const flat = 440; // a flat, straight stretch

test('a full ride takes 3 to 5 minutes and finishes', () => {
  const { r, log } = play(); console.log('  time', r.tally.time.toFixed(1), 'score', r.score, JSON.stringify(r.tally), log.filter(e => e.type === 'crash').map(e => e.kind).join());
  assert.ok(r.bike.done); assert.ok(r.tally.time > 180 && r.tally.time < 300, 'time ' + r.tally.time);
  const h = play({ hard: true }).r; console.log('  hard rider', h.tally.time.toFixed(1), h.score, 'crashes', h.tally.crashes); assert.ok(h.tally.time > 175 && h.tally.time <= r.tally.time + 5);
});
test('the ride is identical at 20, 60, 144 fps and with uneven frames', () => {
  const run = next => { const r = makeRide(), bot = makeBot(); let inp = idle(), n = 0; while (n < 60 * 40) r.advance(next(), inp, null, () => { inp = Object.assign(inp, bot(r)); n++; }); return r; };
  const end = f => { const r = makeRide(), bot = makeBot(), inp = idle(), trace = []; let n = 0; while (trace.length < 2400) r.advance(f(n++), inp, null, () => { trace.push(r.bike.x + r.bike.z * 3 + r.bike.lean); Object.assign(inp, bot(r)); }); return trace.slice(0, 2400); };
  const a = end(() => 1 / 60), b = end(() => 1 / 144), c = end(() => 1 / 20), d = end(n => [0.004, 0.031, 0.016, 0.07][n % 4]);
  assert.deepEqual(a, b); assert.deepEqual(a, c); assert.deepEqual(a, d); assert.ok(run);
});
test('speed: flat cruise, sprint, climb and descent are ordered sensibly', () => {
  const settle = (s, inp, T = 14) => { const b = makeBike(); put(b, s, -0.9); for (let i = 0; i < T * 60; i++) { b.stamina = 100; const p = at(b.s, {}); b.v0 = b.v; step(b, { ...idle(), ...inp }, { wet: 0, assist: 1 }); } return b.v; };
  const cruise = settle(flat, { pedal: true }), fast = settle(flat, { pedal: true, sprint: true }), up = settle(1405, { pedal: true }), roll = settle(840, {}, 9);
  console.log('  cruise', cruise.toFixed(1), 'sprint', fast.toFixed(1), 'climb', up.toFixed(1), 'coast downhill', roll.toFixed(1), 'm/s');
  assert.ok(cruise > 7 && cruise < 9.5); assert.ok(fast > cruise + 1.5); assert.ok(up > 2.2 && up < 4.8); assert.ok(roll > 3.5);
});
test('braking distance grows with speed, wet road and mud', () => {
  const stop = (v, wet, inp) => { const b = makeBike(); put(b, 700, 0); b.v = v; const s0 = b.s; for (let i = 0; i < 900 && b.v > 0; i++) step(b, { ...idle(), ...inp }, { wet, assist: 1 }); return b.s - s0; };
  const both = { front: 0.8, rear: 0.6 }, dry5 = stop(5, 0, both), dry10 = stop(10, 0, both), wet10 = stop(10, 1, both), rear10 = stop(10, 0, { rear: 0.6 });
  console.log('  stop from 5:', dry5.toFixed(1), ' 10:', dry10.toFixed(1), ' 10 wet:', wet10.toFixed(1), ' 10 rear only:', rear10.toFixed(1));
  assert.ok(dry10 > dry5 * 3 && dry10 < dry5 * 5); assert.ok(wet10 > dry10 * 1.08); assert.ok(rear10 > dry10 * 1.5); assert.ok(dry10 > 6 && dry10 < 14);
});
test('lean matches v² k / g and turning radius grows with speed', () => {
  const turn = v => { const b = makeBike(); put(b, 480, 0); let lean = 0, k = 0; for (let i = 0; i < 26; i++) { b.v = v; const h = b.h; step(b, { ...idle(), steer: 1 }, { wet: 0, assist: 0 }); k = (h - b.h) / DT / v; lean = b.lean; } return { lean, k }; };
  const a = turn(3), b = turn(9); console.log('  radius at 3 m/s', (1 / a.k).toFixed(1), 'at 9 m/s', (1 / b.k).toFixed(1), 'lean', b.lean.toFixed(2)); assert.ok(1 / b.k > 1.8 / a.k); assert.ok(Math.abs(Math.atan(81 * b.k / G) - b.lean) < 0.09); assert.ok(b.lean > 0.2);
});
test('jump follows a ballistic arc and lands on its springs', () => {
  const b = makeBike(); put(b, flat, 0); b.v = 7; let ap = 0, dip = 0, air = 0, land; for (let i = 0; i < 90; i++) { step(b, { ...idle(), jump: i < 8 }, { wet: 0, assist: 1 }); ap = Math.max(ap, b.air ? b.apex : 0); if (b.air) air++; dip = Math.min(dip, b.susp); const e = b.events.find(e => e.type === 'land'); if (e) land = e; b.events.length = 0; }
  console.log('  apex', ap.toFixed(2), 'air', (air / 60).toFixed(2), 's, dip', dip.toFixed(3)); assert.ok(ap > 0.4 && ap < 0.7); assert.ok(Math.abs(air / 60 - 2 * 3.25 / G) < 0.08); assert.ok(land.clean); assert.ok(dip < -0.05);
});
test('mud has less grip than wet tar, wet tar less than dry', () => { assert.ok(grip('mud', 1) < grip('tar', 1) && grip('tar', 1) < grip('tar', 0)); });
test('a crash recovers onto the road with a grace period', () => {
  const b = makeBike(); put(b, 1150, -0.8); b.safe = 1146; b.v = 9; crash(b, 'mud'); assert.ok(b.crash > 0); for (let i = 0; i < 200; i++) step(b, idle(), { wet: 1, assist: 1 }); assert.equal(b.crash, 0); assert.ok(b.s < 1150 && Math.abs(b.lat) < 1.2 && b.grace > 0);
});
test('hitting the edge hard falls, brushing it does not', () => {
  const go = (ang, v) => { const b = makeBike(); put(b, flat, 3); b.h -= ang; b.v = v; const ev = []; for (let i = 0; i < 60; i++) { step(b, idle(), { wet: 0, assist: 0 }); ev.push(...b.events); b.events.length = 0; } return { b, ev }; };
  assert.ok(go(0.8, 9).ev.some(e => e.type === 'crash')); const soft = go(0.15, 6); assert.ok(!soft.ev.some(e => e.type === 'crash')); assert.ok(Math.abs(soft.b.lat) <= 4.1);
});
test('dog gates avoid sharp bends and steep drops', () => { for (const g of DOG_GATES) assert.ok(g.ok, g.id); assert.ok(!gentleAhead(230)); assert.ok(!gentleAhead(860)); });
test('dog chase: outcomes and duration', () => {
  const run = style => { const r = makeRide(), log = []; put(r.bike, 385, -0.9); r.bike.v = 7; let t = 0; for (let i = 0; i < 60 * 24; i++) { const d = r.chases.active, inp = idle(); inp.pedal = style !== 'slow' || r.bike.v < 4; if (style === 'sprint') { inp.sprint = true; } if (style === 'bell' && d?.state === 'chase' && d.gap < 3 && i % 40 < 5) inp.bell = true;
    if (style === 'dodge' && d?.state === 'chase' && d.gap < 3.2) inp.steer = Math.sin(i * 0.12) > 0 ? 1 : -1; r.traffic.cows.length = 0; r.traffic.tuks.length = 0; const n = log.length; r.tick(inp, log); if (d?.state === 'chase') t += DT; } return { ends: log.filter(e => /dogC|dogE/.test(e.type)).map(e => e.type).join(), t, crash: log.filter(e => e.type === 'crash').map(e => e.kind).join() }; };
  const res = Object.fromEntries(['slow', 'steady', 'sprint', 'bell', 'dodge'].map(s => [s, run(s)])); console.log('  ', JSON.stringify(res));
  assert.equal(res.slow.ends, 'dogCaught'); assert.equal(res.sprint.ends, 'dogEscaped'); assert.equal(res.bell.ends, 'dogEscaped'); for (const k of ['sprint', 'bell']) assert.ok(res[k].t >= MIN_CHASE - 0.1 && res[k].t <= MAX_CHASE + 0.1);
});
test('only one chase at a time', () => { const gs = [{ id: 'a', s: 420, side: 1, stamina: 10 }, { id: 'b', s: 425, side: -1, stamina: 10 }], c = makeChases(gs), b = makeBike(); put(b, 402, 0); b.v = 7; for (let i = 0; i < 600; i++) { step(b, { ...idle(), pedal: true }, { wet: 0, assist: 1 }); c.step(b, DT); assert.ok(c.dogs.filter(d => d.state === 'warn' || d.state === 'chase').length <= 1); } });
test('score sums, floors at zero and breaks ties on time', () => {
  assert.equal(total({ ...newTally(), distance: 100.7, coconuts: 2, flags: 1, jumps: 1, escapes: 1, crashes: 1, caught: 1 }), 100 + 100 + 100 + 25 + 150 - 300); assert.equal(total({ ...newTally(), crashes: 3 }), 0);
  assert.equal(timeBonus({ ...newTally(), finished: true, time: 240.2 }), 590); assert.equal(timeBonus({ ...newTally(), finished: true, time: 320 }), 0);
  assert.deepEqual([{ score: 5, time: 9 }, { score: 9, time: 9 }, { score: 9, time: 3 }].sort(rank).map(r => r.time), [3, 9, 9]);
});
