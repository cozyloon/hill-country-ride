// Contact between the bike and things on the road, checked every physics step.
import { POTHOLES, LOGS, COCONUTS, FLAGS } from './course.js';
import { crash, rattle } from './physics.js';
import { clamp } from './math.js';

export function makeHazards(traffic) {
  const hit = new Map(), coco = COCONUTS.map(c => ({ ...c, got: false })), flags = FLAGS.map(f => ({ ...f, got: false }));
  const once = (key, t, gap = 1.5) => { if (t - (hit.get(key) ?? -9) < gap) return false; hit.set(key, t); return true; };
  return {
    coco, flags,
    /** Emits { type } events into b.events. */
    step(b) {
      if (b.crash > 0) return; const t = b.time, ev = b.events, up = b.air ? b.y - b.roadPrev : 0;
      POTHOLES.forEach((p, i) => {
        const ds = b.s - p.s; if (Math.abs(ds) > 1.2) return; const dl = Math.abs(b.lat - p.lat);
        if (up > 0.06) { if (Math.abs(ds) < 0.3 && dl < p.r + 0.35 && b.cleared && !b.cleared.includes('p' + i)) b.cleared.push('p' + i); return; }
        if (Math.abs(ds) < p.r && dl < p.r && once('p' + i, t)) {
          const k = clamp(b.v / 9) * p.r / 0.45; b.suspV -= 1.9 * k; b.forkV -= 2.3 * k; b.v *= 1 - 0.13 * k; b.wobble = Math.max(b.wobble, 0.55 * k);
          ev.push({ type: 'pothole', k }); if (b.v > 11.5 || (b.v > 7 && Math.abs(b.lean) > 0.34)) crash(b, 'pothole');
        }
      });
      LOGS.forEach((l, i) => {
        const ds = b.s - l.s; if (Math.abs(ds) > 1 || Math.abs(b.lat - l.lat) > l.half + 0.1) return;
        if (up > 0.17) { if (b.cleared && !b.cleared.includes('l' + i)) b.cleared.push('l' + i); return; }
        if (Math.abs(ds) < 0.5 && b.grace <= 0 && once('l' + i, t)) { if (b.v > 3.6) crash(b, 'log'); else { b.v *= 0.35; b.suspV -= 1.2; rattle(b, 0.5); ev.push({ type: 'pothole', k: 0.8 }); } }
      });
      for (const c of coco) if (!c.got && Math.abs(b.s - c.s) < 1 && Math.abs(b.lat - c.lat) < 0.95 && up < 1) { c.got = true; b.stamina = Math.min(100, b.stamina + 45); ev.push({ type: 'coconut', at: c }); }
      for (const f of flags) if (!f.got && Math.abs(b.s - f.s) < 1.2 && Math.abs(b.lat - f.lat) < 1.15) { f.got = true; ev.push({ type: 'flag', at: f }); }
      if (b.grace > 0) return;
      for (const c of traffic.cows) {
        // a cow stands across the road: long sideways, narrow along it
        const ds = Math.abs(b.s - c.s), dl = Math.abs(b.lat - c.lat); if (ds > 0.62 || dl > 1.12 || up > 1.2) continue;
        if (b.v > 4) crash(b, 'cow'); else if (once(c, t, 1)) { b.v *= 0.1; rattle(b, 0.7); c.spook = 3; ev.push({ type: 'bump' }); }
      }
      for (const k of traffic.tuks) {
        if (!k.on || k.gone) continue; const ds = Math.abs(b.s - k.s), dl = Math.abs(b.lat - k.lat); if (ds > 1.75 || dl > 0.92) continue;
        if (Math.abs(b.v - k.cur) > 3.2) crash(b, 'tuktuk'); else if (once(k, t, 1)) { b.v *= 0.5; rattle(b, 0.7); ev.push({ type: 'bump' }); }
        k.cur *= 0.4;
      }
    },
  };
}
