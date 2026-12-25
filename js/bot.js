// A simple autopilot, used by the tests and by ?bot=1 for demos and screenshots.
import { at, ROAD_HALF, FINISH } from './route.js';
import { clamp, wrapPi } from './math.js';
import { POTHOLES, LOGS, MUD, COCONUTS } from './course.js';
import { idle } from './sim.js';
export function makeBot({ skill = 1, hard = false } = {}) {
  let want = -0.9, jumpT = 0, bellT = 0; const p = {};
  return ride => {
    const b = ride.bike, i = idle(), look = 6 + b.v * 1.6; want = -0.9;
    const block = []; for (const h of POTHOLES) block.push([h.s, h.lat, h.r + 0.35]); for (const m of MUD) block.push([m.s, m.lat, m.wid * 0.9]);
    for (const c of ride.traffic.cows) block.push([c.s, c.lat, 1.45]); for (const t of ride.traffic.tuks) if (t.on && !t.gone) block.push([t.s + (t.cur < 0 ? -4 : 3), t.lat, 1.35]);
    const near = block.filter(o => o[0] > b.s - 1 && o[0] < b.s + look + 6);
    const coco = COCONUTS.find((c, k) => !ride.hazards.coco[k].got && c.s > b.s && c.s < b.s + 22); let best = 1e9;
    for (let l = -2.6; l <= 2.6; l += 0.2) { let cost = Math.abs(l + 0.9) * 0.3 + Math.abs(l - b.lat) * 0.35; if (coco) cost += Math.abs(l - coco.lat) * 1.2; for (const o of near) { const d = Math.abs(l - o[1]); if (d < o[2]) cost += 12 * (o[2] - d + 0.3); } if (cost < best) { best = cost; want = l; } }
    const a = at(b.s + 3 + b.v * 0.5, p), rel = wrapPi(b.h - at(b.s, {}).h), off = want - b.lat;
    const cur = -a.k, k = cur * (1 - ride.env.assist) + clamp(off * 0.05, -0.08, 0.08) + rel * 0.28; i.steer = clamp(k * (1 + b.v * b.v * 0.075) / 0.42, -1, 1) * skill;
    let vmax = 12.5; for (let d = 0; d < 26; d += 3) { const q = Math.abs(at(b.s + d, {}).k); if (q > 0.001) vmax = Math.min(vmax, Math.sqrt((ride.env.wet > 0.3 ? 2.6 : 4.2) / q) + d * 0.12); }
    i.pedal = b.v < vmax; if (b.v > vmax + 0.6) { i.rear = 0.6; i.front = 0.5; }
    const log = LOGS.find(l => l.s > b.s && l.s < b.s + b.v * 0.36 + 0.5 && Math.abs(l.lat - b.lat) < l.half + 0.4); if (log && b.v > 3.7) jumpT = 0.15; if (jumpT > 0) { i.jump = true; jumpT -= 1 / 60; }
    if (LOGS.some(l => l.s > b.s && l.s < b.s + 14) && b.v < 4.6) i.sprint = i.pedal = true;
    const d = ride.chases.active; if (d) { i.sprint = d.state === 'chase' && b.stamina > 8 && b.v < vmax; if (d.state === 'chase' && d.gap < 5) { bellT -= 1 / 60; if (bellT < 0) { i.bell = true; bellT = 1.6; } } }
    if (hard && b.stamina > 55 && b.slope > -0.01) i.sprint = true;
    return i;
  };
}
