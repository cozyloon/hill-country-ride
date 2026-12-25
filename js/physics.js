// The bicycle. Runs at a fixed 60 Hz and knows nothing about rendering, so it behaves the same at any frame rate.
import { clamp, lerp, damp, smooth, wrapPi, hash } from './math.js';
import { at, project, ROAD_HALF, VERGE, FINISH, LENGTH } from './route.js';
import { roadY, surface, bump } from './terrain.js';
import { onMud } from './course.js';

export const DT = 1 / 60;
export const G = 9.81;
export const MASS = 84;            // rider and bicycle, kg
export const BASE = 1.05;          // wheelbase, m
export const WHEEL_R = 0.34;
const CDA = 0.52, RHO = 1.12;      // drag area; the air is a little thin up here
export const POWER = 310, SPRINT = 540, F_MAX = 250; // watts, watts, newtons at the tyre
const JUMP_V = 3.25;

/** Rolling resistance and grip for each surface: [dry grip, wet grip, rolling resistance]. */
export const SURF = { tar: [0.86, 0.55, 0.0085], earth: [0.68, 0.47, 0.016], grass: [0.55, 0.4, 0.05], mud: [0.3, 0.24, 0.075] };
export const grip = (surf, wet) => lerp(SURF[surf][0], SURF[surf][1], clamp(wet));

export function makeBike(s = 2, lat = -0.9) {
  const b = {
    s, lat, x: 0, z: 0, y: 0, vx: 0, vz: 0, v: 0, vy: 0, h: 0, steer: 0, lean: 0, slip: 0, pitch: 0, slope: 0,
    air: false, airT: 0, apex: 0, crank: 0, wheel: 0, effort: 0, stamina: 100, power: 0, surf: 'tar', wet: 0,
    susp: 0, suspV: 0, fork: 0, forkV: 0, crouch: 0, hop: 0, landing: 0, wobble: 0, wobT: 0, skid: 0, brakeF: 0, brakeR: 0, endo: 0,
    crash: 0, crashV: 0, crashSide: 1, crashKind: '', safe: 0, grace: 0, time: 0, done: false, events: [], roadPrev: 0, cleared: null,
  };
  put(b, s, lat); return b;
}
/** Stand the bike on the road at (s, lat), facing along it. */
export function put(b, s, lat) {
  const p = at(s, {}); b.x = p.x - Math.cos(p.h) * lat; b.z = p.z + Math.sin(p.h) * lat; b.h = p.h; b.s = s; b.lat = lat;
  b.y = roadY(s, lat); b.roadPrev = b.y; b.v = b.vx = b.vz = b.vy = b.steer = b.lean = b.slip = b.effort = b.wobble = b.skid = b.endo = b.susp = b.suspV = b.fork = b.forkV = b.hop = b.crouch = 0;
  b.air = false; b.crash = 0; b.slope = p.grade; b.pitch = Math.atan(p.grade);
}
const say = (b, type, data) => b.events.push({ type, ...data });

export function crash(b, kind) {
  if (b.crash > 0 || b.grace > 0 || b.done) return false;
  b.crash = 1e-6; b.crashV = b.v; b.crashKind = kind; b.crashSide = Math.abs(b.lean) > 0.05 ? Math.sign(b.lean) : (b.lat > 0 ? -1 : 1); b.wobble = 0;
  say(b, 'crash', { kind, v: b.v }); return true;
}
/** Caught by a dog: a harmless wobble and loss of speed. */
export function rattle(b, amount) { b.wobble = Math.max(b.wobble, amount); b.wobT = 0; }

const P = {};
/** One 1/60 s step. inp = { pedal, sprint, front, rear, steer (-1..1, + = right), jump } */
export function step(b, inp, env) {
  const dt = DT; b.time += dt; b.grace = Math.max(0, b.grace - dt); b.landing = Math.max(0, b.landing - dt * 2.5);
  if (b.crash > 0) return crashStep(b, dt);
  const locked = b.done, pedal = !locked && inp.pedal, front = locked ? 0.35 : inp.front, rear = locked ? 0.5 : inp.rear;
  const mud = !b.air && onMud(b.s, b.lat); b.surf = surface(b.s, b.lat, mud); b.wet = env.wet || 0;
  const mu = grip(b.surf, b.wet), crr = SURF[b.surf][2];
  at(b.s, P);

  // ---- legs: effort builds up, tired legs give less
  const sprint = pedal && inp.sprint && b.stamina > 1, fresh = 0.42 + 0.58 * smooth(0, 22, b.stamina);
  b.effort = damp(b.effort, pedal ? (sprint ? 1 : 0.58) : 0, pedal ? 3.2 : 7, dt);
  const watts = (pedal ? (sprint ? SPRINT : POWER) : 0) * fresh * clamp(b.effort / 0.5); b.power = watts;
  const drive = b.air ? 0 : Math.min(watts / Math.max(b.v, 0.6), F_MAX * (sprint ? 1.25 : 1) * fresh, mu * MASS * G * 0.6);
  const climb = Math.max(0, b.slope);
  let ds = 0;
  if (pedal) ds -= (sprint ? 7.2 : 0.35) + climb * (sprint ? 50 : 52); else ds += b.v > 0.8 ? 4.2 : 6.5;
  if (b.slope < -0.015) ds += Math.min(5, -b.slope * 90);
  else if (pedal && !sprint && climb < 0.01) ds += 1.1;
  b.stamina = clamp(b.stamina + ds * dt, 0, 100);

  // ---- forces along the road
  const cosS = 1 / Math.hypot(1, b.slope), sinS = b.slope * cosS, N = MASS * G * cosS;
  if (!b.air) {
    const aero = 0.5 * RHO * CDA * b.v * b.v, roll = b.v > 0.05 ? crr * N : 0;
    // weight shifts to the front wheel as the bike slows; each wheel can only brake as hard as it grips
    const shift = clamp(b.brakeF * 0.055, 0, 0.45), limF = mu * N * (0.45 + shift), limR = mu * N * (0.55 - shift);
    const wantF = front * 520, wantR = rear * 330, lockF = wantF > limF && b.v > 1, lockR = wantR > limR && b.v > 1;
    const bf = lockF ? limF * 0.82 : Math.min(wantF, limF), br = lockR ? limR * 0.78 : Math.min(wantR, limR);
    b.brakeF = damp(b.brakeF, bf / MASS, 14, dt); b.brakeR = damp(b.brakeR, br / MASS, 14, dt);
    const brake = (b.brakeF + b.brakeR) * MASS, a = (drive - aero - roll - N * sinS / cosS) / MASS;
    b.v += a * dt; const dv = brake / MASS * dt; b.v = b.v > 0 ? Math.max(0, b.v - dv) : 0;
    // skids: a locked rear wheel steps out, a locked front wheel while leaning is a fall
    const side = Math.abs(b.v * b.v * Math.tan(clamp(b.steer, -0.7, 0.7)) / BASE) / (mu * G);
    const over = Math.max(0, side - 0.9);
    b.skid = damp(b.skid, clamp((lockR ? 0.7 : 0) + (lockF ? 0.6 : 0) + over * 2.5) * smooth(1, 3, b.v), 12, dt);
    const dir = Math.abs(b.lean) > 0.02 ? Math.sign(b.lean) : (hash(Math.floor(b.s), 1) > 0.5 ? 1 : -1);
    const push = (lockR ? 0.55 : 0) + over * 1.3; // slip angle: positive when the tail slides to the outside
    b.slip = damp(b.slip, clamp(push * dir * smooth(1, 4, b.v), -0.5, 0.5), push ? 3.2 : 4.5, dt);
    if (lockF && Math.abs(b.lean) > 0.2 && b.v > 3.5) b.wobble = Math.min(1.3, b.wobble + dt * 3.2);
    b.endo = damp(b.endo, clamp((b.brakeF - 4.6) * 0.075, 0, 0.3) * smooth(2, 6, b.v), 9, dt);
  } else { b.v = Math.max(0, b.v - 0.5 * RHO * CDA * b.v * b.v / MASS * dt); b.skid = damp(b.skid, 0, 8, dt); b.brakeF = damp(b.brakeF, 0, 14, dt); b.brakeR = damp(b.brakeR, 0, 14, dt); b.endo = damp(b.endo, 0, 3, dt); }

  // ---- steering: the rider asks for a curvature; grip and speed decide how much is possible
  const v = Math.max(b.v, 0.01), kGrip = Math.min(0.72, mu * 0.98) * G / (v * v), kMax = Math.min(1 / 2.3, kGrip);
  const assist = env.assist && !b.air && !locked ? P.k * -1 * env.assist + clamp(wrapPi(P.h - b.h) * -1 * 0.18, -0.03, 0.03) * env.assist * (1 - Math.abs(inp.steer)) : 0;
  const auto = locked ? clamp(wrapPi(b.h - P.h) * 0.35, -0.1, 0.1) : 0;
  const kWant = clamp(inp.steer * Math.min(kMax, 0.42 / (1 + v * v * 0.075)) + assist + auto, -1.12 * kMax, 1.12 * kMax);
  const target = Math.atan(kWant * BASE);
  b.steer = b.air ? damp(b.steer, target, 1.5, dt) : damp(b.steer, target, lerp(9, 5.2, smooth(2, 11, v)), dt);
  b.wobT += dt; if (b.wobble > 0) b.wobble = Math.max(0, b.wobble - dt * 0.62);
  const wob = b.wobble * Math.sin(b.wobT * 11) * 0.045 * smooth(0.5, 3, v);
  let kappa = Math.tan(b.steer + wob) / BASE;
  const kLim = mu * 0.98 * G / (v * v); kappa = clamp(kappa, -kLim, kLim); // past the limit the tyres run wide
  if (!b.air) b.h = wrapPi(b.h - kappa * v * dt - b.slip * dt * 1.1); else b.h = wrapPi(b.h - kappa * v * dt * 0.12);
  // lean balances the turn: tan(lean) = v² k / g
  b.lean = damp(b.lean, b.air ? b.lean * 0.6 : Math.atan(v * v * kappa / G) + wob * 2.2, b.air ? 2 : 9, dt);

  // ---- move
  const mvx = Math.sin(b.h + b.slip * 0.5), mvz = Math.cos(b.h + b.slip * 0.5);
  b.vx = mvx * b.v; b.vz = mvz * b.v; b.x += b.vx * dt; b.z += b.vz * dt;
  const q = project(b.x, b.z, b.s); b.s = q.s; b.lat = q.lat;
  edge(b);

  // ---- height, jumps and landings
  const gy = roadY(b.s, b.lat), rise = (gy - b.roadPrev) / dt; b.roadPrev = gy;
  const aheadY = roadY(b.s + 0.5 * Math.cos(wrapPi(b.h - P.h)), b.lat), backY = roadY(b.s - 0.5 * Math.cos(wrapPi(b.h - P.h)), b.lat);
  if (!b.air) {
    b.slope = damp(b.slope, aheadY - backY, 14, dt); b.y = gy; b.vy = rise;
    const press = inp.jump && !locked;
    if (press && !b.hop) { b.hop = 1; b.crouch = 0; }
    if (b.hop === 1) { b.crouch += dt; if (b.crouch >= 0.09) { b.hop = 2; b.air = true; b.airT = 0; b.vy = Math.max(0, clamp(rise, -1, 1.5)) + JUMP_V * lerp(0.72, 1, smooth(0, 15, b.stamina)); b.apex = 0; b.stamina = Math.max(0, b.stamina - 2.5); b.cleared = []; say(b, 'jump'); } }
    if (!press && b.hop === 2) b.hop = 0;
  } else {
    b.airT += dt; b.vy -= G * dt; b.y += b.vy * dt; b.apex = Math.max(b.apex, b.y - gy);
    b.slope = damp(b.slope, aheadY - backY, 3, dt);
    if (b.y <= gy) {
      const hit = Math.max(0, rise - b.vy); b.y = gy; b.air = false; b.vy = rise; if (!inp.jump) b.hop = 0;
      b.suspV -= hit * 0.62; b.forkV -= hit * 0.7; b.landing = clamp(hit / 6);
      b.v = Math.max(0, b.v - Math.max(0, hit - 2.5) * 0.22);
      if (hit > 6.2 || Math.abs(b.lean) > 0.75) crash(b, 'landing');
      else { const crooked = Math.abs(wrapPi(b.h - P.h)); if (hit > 4.6) b.wobble = Math.max(b.wobble, 0.5); say(b, 'land', { hit, clean: hit < 4.6 && Math.abs(b.lean) < 0.4 && crooked < 0.5, cleared: b.cleared || [], airT: b.airT, apex: b.apex }); }
      b.cleared = null;
    }
  }
  b.pitch = damp(b.pitch, Math.atan(b.slope) + (b.air ? clamp(b.vy * 0.045, -0.13, 0.16) : 0) - b.endo, 12, dt);

  // ---- body on springs: front fork and rider's legs
  const bmp = b.air ? 0 : bump(b.s, b.lat, b.surf) * smooth(0.5, 6, b.v), dip = b.brakeF * 0.0042;
  b.forkV += (-(b.fork + dip - bmp) * 420 - b.forkV * 19) * dt; b.fork = clamp(b.fork + b.forkV * dt, -0.075, 0.04);
  b.suspV += (-(b.susp - bmp * 1.3) * 190 - b.suspV * 14) * dt; b.susp = clamp(b.susp + b.suspV * dt, -0.17, 0.07);

  // ---- wheels and cranks: a locked wheel does not turn; the freewheel lets the cranks rest
  b.wheel += b.v / WHEEL_R * dt; const gear = clamp(b.v / 1.25, 0, 9.4) / Math.max(1, b.v / 6.2);
  if (pedal) b.crank += (b.v < 0.4 ? 2.6 : Math.max(2.4, gear)) * dt;
  else { const rest = Math.round(b.crank / Math.PI - 0.5) * Math.PI + Math.PI / 2; b.crank = damp(b.crank, rest, b.v > 0.3 ? 5 : 2, dt); }
  if (b.wobble > 1.15) crash(b, 'skid');
  if (!b.air && b.grace <= 0 && Math.abs(b.lat) < ROAD_HALF && b.surf !== 'mud') b.safe = b.s;
  if (!b.done && b.s >= FINISH) { b.done = true; say(b, 'finish'); }
}

/** Banks, walls and parapets line the verge. Brush them and you scrape along; hit them hard and you fall. */
function edge(b) {
  const lim = ROAD_HALF + VERGE - 0.35, a = Math.abs(b.lat); if (b.s < -20) { b.v = 0; b.s = -20; } if (b.s > LENGTH + 20) b.v = 0;
  if (a <= lim) return;
  const sgn = Math.sign(b.lat), p = at(b.s, {}), rel = wrapPi(b.h - p.h), into = -Math.sin(rel) * sgn * b.v; // speed towards the edge
  const push = a - lim; b.x += Math.cos(p.h) * push * sgn; b.z -= Math.sin(p.h) * push * sgn; b.lat = sgn * lim;
  if (into > 3.4 && b.v > 4.5) crash(b, 'edge');
  else if (into > 0) { b.v *= 1 - clamp(into * 0.05, 0, 0.3); b.h = wrapPi(p.h + rel * 0.55); if (into > 0.8) { b.wobble = Math.max(b.wobble, clamp(into * 0.22)); say(b, 'scrape', { v: into }); } }
}

export const CRASH_TIME = 3.1;
function crashStep(b, dt) {
  const t0 = b.crash; b.crash += dt; b.events.length || 0;
  b.v = Math.max(0, b.v - (b.surf === 'mud' ? 6.5 : 5.2) * dt); b.skid = b.v > 0.6 ? 0.8 : 0; b.brakeF = b.brakeR = 0; b.effort = 0;
  b.x += Math.sin(b.h) * b.v * dt; b.z += Math.cos(b.h) * b.v * dt; b.wheel += b.v / WHEEL_R * dt;
  const q = project(b.x, b.z, b.s), lim = ROAD_HALF + VERGE - 0.5; b.s = q.s; b.lat = q.lat;
  if (Math.abs(b.lat) > lim) { const p = at(b.s, {}), sg = Math.sign(b.lat), e = Math.abs(b.lat) - lim; b.x += Math.cos(p.h) * e * sg; b.z -= Math.sin(p.h) * e * sg; b.lat = sg * lim; b.v *= 0.9; }
  const gy = roadY(b.s, b.lat); if (b.y > gy + 0.01) { b.vy -= G * dt; b.y = Math.max(gy, b.y + b.vy * dt); } else { b.y = gy; b.vy = 0; } b.roadPrev = gy; b.air = false;
  b.lean = damp(b.lean, b.crashSide * 1.36, 7, dt); b.pitch = damp(b.pitch, Math.atan(at(b.s, {}).grade), 8, dt);
  b.susp = damp(b.susp, 0, 6, dt); b.fork = damp(b.fork, 0, 6, dt);
  if (t0 < CRASH_TIME && b.crash >= CRASH_TIME) recover(b);
}
/** Back on the bike, a few metres before the fall, on dry road, with a moment of protection. */
export function recover(b) {
  let s = Math.max(1, b.safe - 3); while (onMud(s, -0.9) && s > 1) s -= 2;
  const keep = b.stamina; put(b, s, -0.9); b.stamina = Math.max(keep, 35); b.grace = 2.6; say(b, 'recover');
}
