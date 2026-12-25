// The dog chase: warning, run, escape or caught. Harmless by design: the worst that happens is a wobble.
import { clamp, damp, smooth } from './math.js';
import { DOG_GATES } from './course.js';
import { gentleAhead } from './route.js';
import { rattle } from './physics.js';

export const WARN_TIME = 1.9, MIN_CHASE = 8, MAX_CHASE = 15;
const HOME_LAT = 5.6;

export function makeChases(gates = DOG_GATES) {
  const dogs = gates.map(g => ({ gate: g, state: 'home', s: g.s, lat: g.side * HOME_LAT, v: 0, vl: 0, t: 0, energy: g.stamina, stun: 0, near: 0, swipe: 0, bells: 0, used: false, face: 0 }));
  let active = null, bell = 3, refill = 0;
  const api = {
    dogs, get active() { return active; }, get bells() { return bell; }, get refill() { return refill; },
    /** Ring the bell if there is a ring left. Returns true when it sounds. */
    ring(ev) {
      if (bell <= 0) return false; bell--;
      const d = active; if (d && d.state === 'chase' && d.gap < 13) { d.bells++; d.stun = 1.15; d.energy -= 2.4; ev.push({ type: 'dogStartled' }); }
      return true;
    },
    step(b, dt) {
      const ev = b.events; if (bell < 3) { refill += dt / 16; if (refill >= 1) { refill = 0; bell++; } } else refill = 0;
      for (const d of dogs) {
        d.t += dt; d.gap = b.s - d.s;
        if (d.state === 'home') {
          const ahead = d.gate.s - b.s;
          // only one at a time, never on a sharp bend or steep drop, never during a fall
          if (!d.used && !active && ahead < 24 && ahead > 6 && b.v > 2.2 && b.crash === 0 && b.grace <= 0 && !b.done && gentleAhead(d.gate.s, 140)) { d.used = true; d.state = 'warn'; d.t = 0; active = d; ev.push({ type: 'dogWarn', side: d.gate.side }); }
        } else if (d.state === 'warn') {
          d.face = clamp(d.t * 2); if (d.t > WARN_TIME || (d.gap > 0.5 && d.t > 1.2)) { d.state = 'chase'; d.t = 0; ev.push({ type: 'dogGo' }); }
        } else if (d.state === 'chase') {
          d.energy -= dt * (d.gap > 9 ? 1.5 : 1); d.stun = Math.max(0, d.stun - dt); d.swipe = Math.max(0, d.swipe - dt);
          // it aims for the rear wheel, runs a touch faster than an easy pedal and fades as it tires
          const tired = smooth(0, 5, d.energy), top = (5.4 + 3.5 * smooth(0, 3.5, d.t)) * (0.72 + 0.28 * tired), behind = clamp((d.gap - 1.2) * 1.4, -3, 4);
          const want = d.stun > 0 ? 2.2 : Math.min(top, Math.max(2.5, b.v + behind)); d.v = damp(d.v, want, d.stun > 0 ? 5 : 2.6, dt); d.s += d.v * dt;
          const goal = b.lat + clamp((b.lat > 0 ? -1 : 1) * 0.55, -0.6, 0.6), dl = clamp((goal - d.lat) * 2.4, -3.1, 3.1); d.vl = damp(d.vl, d.swipe > 0 ? d.vl * 0.98 : dl, 3.4, dt); d.lat += d.vl * dt;
          const side = Math.abs(d.lat - b.lat);
          // a quick swerve while it is close makes it overshoot
          const swerve = Math.abs(Math.sin(b.steer) * b.v * b.v / 1.05) > 2.9;
          if (d.gap < 4 && d.gap > -1 && swerve && d.swipe <= 0 && b.v > 4) { d.swipe = 1.3; d.stun = Math.max(d.stun, 0.55); d.energy -= 1.4; ev.push({ type: 'dogDodged' }); }
          d.near = d.gap < 1.75 && d.gap > -1.2 && side < 1.05 && d.stun <= 0 ? d.near + dt : Math.max(0, d.near - dt * 0.6);
          if (b.crash > 0) end(d, 'over');
          else if (d.near > 1.5 && d.t > 3) { end(d, 'caught'); b.v *= 0.42; rattle(b, 1); ev.push({ type: 'dogCaught' }); }
          else if (d.t >= MAX_CHASE || (d.t >= MIN_CHASE && (d.energy <= 0 || d.gap > 13)) || b.done) { end(d, 'escaped'); ev.push({ type: 'dogEscaped', time: d.t }); }
        } else { // walks home, wagging
          d.v = damp(d.v, d.t < 2.2 ? 0 : -1.5, 3, dt); d.s = Math.max(d.gate.s, d.s + d.v * dt); d.lat = damp(d.lat, d.t < 2.2 ? d.lat : d.gate.side * 3.2, 0.7, dt); d.vl = 0; if (d.s <= d.gate.s + 0.1) d.v = 0;
        }
      }
    },
  };
  function end(d, how) { d.state = how; d.t = 0; d.near = 0; active = null; }
  return api;
}
