// Everything placed on the road: obstacles, pickups, dog gates, weather. Pure data plus a little motion.
import { rng, clamp, smooth, damp, hash } from './math.js';
import { at, FINISH, within, gentleAhead, ROAD_HALF } from './route.js';

const R = rng(4711);
const hole = (s, lat, r = 0.42) => ({ s, lat, r });
export const POTHOLES = [
  hole(118, -0.9), hole(196, 0.6, 0.5), hole(243, -1.5), hole(300, 0.2, 0.46), hole(352, 1.3),
  hole(520, -0.4), hole(583, 1.2, 0.5), hole(688, -1.4), hole(812, 0.7, 0.5), hole(868, -0.6), hole(930, 1.1),
  hole(1068, 0.4, 0.5), hole(1130, -1.2), hole(1176, 0.9, 0.55), hole(1262, -0.3, 0.5), hole(1330, 1.2), hole(1368, -0.8, 0.5),
  hole(1452, 0.5), hole(1524, -1.0, 0.5), hole(1602, 0.8),
];
/** Fallen branches across part of the road: jump them or go round. */
export const LOGS = [{ s: 270, lat: 0.2, half: 1.35 }, { s: 1105, lat: -0.7, half: 1.5 }, { s: 1238, lat: 0.6, half: 1.5 }, { s: 1488, lat: -0.4, half: 1.4 }];
export const MUD = [{ s: 1088, lat: 1.0, len: 4.2, wid: 1.2 }, { s: 1150, lat: -0.8, len: 5.5, wid: 1.4 }, { s: 1214, lat: 0.5, len: 5, wid: 1.5 }, { s: 1290, lat: -0.3, len: 6.5, wid: 1.6 }, { s: 1346, lat: 0.9, len: 4.5, wid: 1.3 }];
export const COCONUTS = [{ s: 172, lat: 1.7 }, { s: 335, lat: -1.6 }, { s: 566, lat: 1.8 }, { s: 742, lat: -1.8 }, { s: 958, lat: 1.7 }, { s: 1122, lat: 1.8 }, { s: 1320, lat: -1.8 }, { s: 1428, lat: 1.7 }, { s: 1560, lat: -1.7 }, { s: 1640, lat: 1.6 }];
/** Hidden flags sit on the verge, tucked behind something. */
export const FLAGS = [{ s: 214, lat: 3.6 }, { s: 470, lat: -3.7 }, { s: 776, lat: 3.7 }, { s: 1190, lat: -3.7 }, { s: 1590, lat: 3.6 }];

/** Gate position, side of the road the dog lives on, and how long it is willing to run. */
export const DOG_GATES = [
  { id: 'factory', s: 408, side: 1, stamina: 11.5, coat: 0 },
  { id: 'village', s: 632, side: -1, stamina: 14, coat: 1 },
].map(g => ({ ...g, ok: gentleAhead(g.s, 150) }));

export const CATTLE = [
  { s: 156, lat: -1.9, range: 0, dir: 1 }, { s: 498, lat: 2.6, range: 2.2, dir: -1 }, { s: 806, lat: -2.4, range: 2.6, dir: 1 }, { s: 916, lat: 3.1, range: 0, dir: -1 }, { s: 1536, lat: 2.4, range: 2.4, dir: -1 },
];
/** Tuk-tuks keep to the left like everyone in Sri Lanka, so oncoming ones use the rider's right-hand side. */
export const TUKTUKS = [{ s: 300, v: -6.5, lat: 1.35, wake: 130, hue: 0 }, { s: 470, v: 4.2, lat: -1.3, wake: 60, hue: 1 }, { s: 830, v: -7, lat: 1.35, wake: 150, hue: 2 }, { s: 990, v: -6, lat: 1.4, wake: 120, hue: 3 }];

/** Rain 0..1 and mist 0..1 along the road. */
export const rainAt = s => within(s, 1085, 1375, 35);
export const mistAt = s => 0.18 + 0.72 * within(s, 1040, 1400, 45) + 0.2 * within(s, 930, 1040, 30);

export const onMud = (s, lat) => MUD.some(m => ((s - m.s) / m.len) ** 2 + ((lat - m.lat) / m.wid) ** 2 < 1);

/** Live copies of the moving things. Stepped at 60 Hz with the physics, so replays match. */
export function makeTraffic() {
  const cows = CATTLE.map((c, i) => ({ ...c, home: c.lat, lat0: c.lat, v: 0, t: hash(i, 3) * 6, goal: c.lat, walking: false, spook: 0, face: c.dir }));
  const tuks = TUKTUKS.map((t, i) => ({ ...t, s0: t.s, v0: t.v, on: false, gone: false, cur: 0, id: i, horn: 0, lat0: t.lat }));
  const p = {};
  return {
    cows, tuks,
    step(dt, rider, bell) {
      for (const c of cows) {
        const d = c.s - rider.s; if (d > 90 || d < -30) continue;
        c.t += dt;
        if (bell && d > -2 && d < 28) c.spook = 3.5; // the bell sends cattle to the verge
        c.spook = Math.max(0, c.spook - dt);
        if (c.range) { const away = c.home > 0 ? 3.4 : -3.4; c.goal = c.spook ? away : c.home + (c.home > 0 ? -1 : 1) * c.range * (0.5 - 0.5 * Math.cos(c.t * 0.42)); }
        const want = clamp((c.goal - c.lat) * 2, -1, 1) * (c.spook ? 1.5 : 0.75); c.v = damp(c.v, Math.abs(c.goal - c.lat) < 0.05 ? 0 : want, 4, dt); c.lat += c.v * dt;
        if (Math.abs(c.v) > 0.1) c.face = Math.sign(c.v);
      }
      for (const t of tuks) {
        if (t.gone) continue; const d = t.s - rider.s;
        if (!t.on) { if (d < t.wake && d > 0) t.on = true; else continue; }
        // brake for a rider in the way, honk once
        const sameWay = t.v0 > 0, ahead = sameWay ? -d : d, block = ahead > 0 && ahead < 14 && Math.abs(rider.lat - t.lat) < 1.35;
        const k = at(t.s, p).k, slow = 1 - 0.45 * smooth(1 / 60, 1 / 22, Math.abs(k));
        t.cur = damp(t.cur, block ? 0 : t.v0 * slow, block ? 3.2 : 1.2, dt); t.s += t.cur * dt;
        if (block && t.horn <= 0) { t.horn = 4; t.honk = true; } t.horn -= dt;
        if (d < -70 || (sameWay && d > 170) || t.s < 5) t.gone = true;
      }
    },
  };
}
export { FINISH, ROAD_HALF, R };
