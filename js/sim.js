// One ride: physics, traffic, dogs and score stepped together at 60 Hz. The browser and the tests use the same code.
import { makeBike, step, DT } from './physics.js';
import { makeTraffic, rainAt } from './course.js';
import { makeHazards } from './hazards.js';
import { makeChases } from './dogchase.js';
import { newTally, total } from './score.js';
import { damp } from './math.js';
import { FINISH } from './route.js';

export const idle = () => ({ pedal: false, sprint: false, front: 0, rear: 0, steer: 0, jump: false, bell: false });
export function makeRide({ assist = 0.6 } = {}) {
  const bike = makeBike(), traffic = makeTraffic(), hazards = makeHazards(traffic), chases = makeChases(), tally = newTally();
  const ride = { bike, traffic, hazards, chases, tally, env: { wet: 0, assist }, acc: 0, started: false, bellHeld: false, best: 2,
    get score() { return total(tally); },
    tick(inp, out) {
      const ev = bike.events; ev.length = 0; let rang = false;
      if (inp.pedal) ride.started = true;
      if (inp.bell && !ride.bellHeld && bike.crash === 0) { rang = chases.ring(ev); ev.push({ type: rang ? 'bell' : 'bellEmpty' }); } ride.bellHeld = inp.bell;
      const rain = rainAt(bike.s); ride.env.wet = damp(ride.env.wet, rain, rain > ride.env.wet ? 0.6 : 0.12, DT);
      step(bike, inp, ride.env); traffic.step(DT, bike, rang); hazards.step(bike); chases.step(bike, DT);
      if (ride.started && !bike.done) tally.time += DT;
      ride.best = Math.max(ride.best, bike.s); tally.distance = Math.min(FINISH, ride.best) - 2;
      for (const e of ev) {
        if (e.type === 'coconut') tally.coconuts++; else if (e.type === 'flag') tally.flags++; else if (e.type === 'crash') tally.crashes++;
        else if (e.type === 'dogEscaped') tally.escapes++; else if (e.type === 'dogCaught') tally.caught++; else if (e.type === 'finish') { tally.finished = true; tally.distance = FINISH - 2; }
        else if (e.type === 'land' && e.clean && e.cleared.length) { tally.jumps++; e.scored = true; }
        out && out.push(e);
      }
    },
    /** Feed any frame time; runs whole 60 Hz steps and returns the leftover fraction for smooth drawing. */
    advance(frame, inp, out, before) {
      ride.acc += Math.min(frame, 0.1);
      while (ride.acc >= DT - 1e-9) { before && before(); ride.tick(inp, out); ride.acc -= DT; }
      return Math.max(0, ride.acc / DT);
    } };
  return ride;
}
