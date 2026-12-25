// Rider and bicycle together: turns the physics state into a pose. Hands and feet are solved with IK every frame.
import { THREE, Mesh3, mat, lin } from './gfx.js';
import { makeBicycle } from './bike.js';
import { makePerson } from './people.js';
import { flap } from './rig.js';
import { clamp, lerp, smooth, damp } from './math.js';

const V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion(), E = new THREE.Euler(), T = Qn(), P = V(), W = V(), pole = V(), qA = Qn();
const eq = (x, y, z) => T.setFromEuler(E.set(x, y, z));
export function makeRider(scene, coarse) {
  const yaw = new THREE.Group(), lean = new THREE.Group(), bike = makeBicycle(), R = makePerson('rider', coarse); yaw.rotation.order = 'YXZ'; yaw.add(lean, R.root); lean.add(bike.root); scene.add(yaw);
  const nut = new Mesh3().paint(lin('#d98a1e')); nut.lathe([[0.03, 0.1], [0.062, 0.075], [0.082, 0.02], [0.078, -0.045], [0.04, -0.09], [0.001, -0.095]], 14); nut.paint(lin('#f3ead6')); nut.lathe([[0.001, 0.098], [0.03, 0.1]], 12); const coco = new THREE.Mesh(nut.build(), mat({ vertexColors: true, roughness: 0.55 }, { key: 'bikesoft' })); coco.castShadow = true; coco.visible = false; yaw.add(coco);
  const s = { stand: 0, tuck: 0, sway: 0, look: 0, drink: 0, cheer: 0, foot: [0, 0] }, b = R.bones; let t = 0;
  return {
    root: yaw, bike, person: R, s, head: V(),
    drink() { s.drink = 1.5; }, cheer() { s.cheer = 1; }, reset() { s.drink = s.cheer = s.stand = s.tuck = 0; },
    /** p = interpolated physics state */
    update(dt, p, inp = {}) {
      t += dt; const S = Math.sin, cr = p.crash, fall = smooth(0, 0.42, cr), up = smooth(1.55, 2.6, cr), pedal = inp.pedal && !cr;
      flap.value = damp(flap.value, clamp(p.v / 9) * 1.3, 4, dt);
      const effort = pedal ? smooth(0.045, 0.078, p.slope) : 0; s.stand = damp(s.stand, p.air ? 0.65 : Math.max(effort, pedal && inp.sprint ? 0.9 : 0), p.air ? 9 : 3.2, dt); s.tuck = damp(s.tuck, !pedal && p.v > 6 && !p.air ? 1 : inp.sprint ? 0.5 : 0, 2.5, dt); s.drink = Math.max(0, s.drink - dt);
      const c = p.crank, st = s.stand, rock = S(c) * st * clamp(p.v < 1 && !pedal ? 0 : 1);
      s.sway = damp(s.sway, pedal ? rock : 0, 10, dt); s.look = damp(s.look, clamp(p.steer * 2.2, -0.7, 0.7), 5, dt);
      yaw.position.set(p.x, p.y, p.z); yaw.rotation.set(-p.pitch, p.h, 0); lean.rotation.z = p.lean - s.sway * 0.1; lean.position.set(0, -Math.abs(Math.sin(p.lean)) * 0.012 + (cr ? 0.05 * fall : 0), 0);
      for (const i of [0, 1]) { const a = c + (i ? 0 : Math.PI); s.foot[i] = 0.12 + 0.24 * S(a + 0.5) * (pedal ? 1 : 0.4); } // heel lifts on the back of the stroke
      bike.pose({ steer: p.steer + (cr ? fall * 0.7 * p.crashSide : 0), wheel: p.wheel, crank: c, travel: p.fork, foot: s.foot, frontSpin: p.wheel });

      // ---- riding pose, in the leaning frame of the bicycle
      const root = R.root, l = p.lean - s.sway * 0.1; root.rotation.set(0, 0, l * (1 - fall)); root.position.set(0, 0, 0);
      const susp = p.susp * (1.1 + st * 0.5), breathe = S(t * (2 + (1 - p.stamina / 100) * 4)) * 0.006 * (1.4 - p.stamina / 140), bob = pedal ? S(c * 2) * 0.006 * (1 + st * 3) : 0;
      const hx = s.sway * 0.045 + S(c) * 0.008 * (pedal ? 1 : 0) - clamp(p.lean, -0.6, 0.6) * 0.05, hy = 0.972 + st * 0.135 + s.tuck * 0.025 + susp * (0.35 + st) + bob, hz = -0.21 + st * 0.2 - s.tuck * 0.05 - (p.air ? 0.05 : 0);
      const pitchB = -0.04 + st * 0.02 + s.tuck * 0.2 + p.brake * 0.02 - susp * 1.2 + p.slope * 0.8, roll = -p.lean * 0.22 + s.sway * 0.09;
      const hipQ = qA.copy(eq(pitchB * 0.6, S(c) * 0.03 * (pedal ? 1 : 0), roll * 0.5 + S(c) * 0.02)); W.set(hx, hy, hz);
      // ---- fallen pose: thrown clear, on one side, then sitting up
      const sd = p.crashSide || 1; if (cr) { P.set(-sd * (0.55 + 0.35 * fall), lerp(0.2 + 0.35 * S(Math.min(1, cr * 2.4) * Math.PI), 0.13, up), 0.2 + Math.min(p.crashV, 9) * 0.09 * fall); W.lerp(P, fall); hipQ.slerp(eq(lerp(0.9, -0.55, up), sd * 0.3, lerp(-sd * 1.25, 0, up)), fall); }
      b[0].position.copy(W); b[0].quaternion.copy(hipQ);
      const spine = lerp(pitchB, lerp(0.75, -0.62, up), fall), side = lerp(roll, lerp(-sd * 1.1, 0, up), fall); R.follow(1, 0, eq(spine, 0, side)); R.follow(2, 1, eq(spine * 1.15 + breathe, -s.look * 0.12 + S(c) * 0.03 * (pedal ? 1 : 0), side * 1.05));
      const hl = 1 - fall; R.follow(3, 2, eq(spine * 0.6 * hl + 0.1 * fall, -s.look * 0.3, (-p.lean * 0.45 - s.sway * 0.05) * hl + side * 0.7 * fall)); R.follow(4, 3, eq((-p.slope * 0.4 + spine * 0.15 - (s.drink ? 0.28 * smooth(0, 0.3, s.drink) * smooth(1.5, 1.1, s.drink) : 0)) * hl + fall * lerp(0.2, 0.25, up), -s.look * 0.75 + fall * up * S(cr * 9) * 0.3 * (1 - smooth(2.3, 2.9, cr)), (-p.lean * 0.7 - s.sway * 0.04) * hl + side * 0.4 * fall));
      this.head.copy(b[4].position); root.updateMatrix(); this.head.applyMatrix4(root.matrix);
      const dr = smooth(0, 0.35, s.drink) * smooth(1.5, 1.15, s.drink); coco.visible = dr > 0.05;
      for (const i of [0, 1]) { const x = i ? -1 : 1, a = 5 + i * 3, k = 11 + i * 3; R.follow(a, 2); R.follow(k, 0);
        // wrists sit just behind the grips; fingers wrap round them
        P.copy(bike.grip[i]).add(W.set(0, 0.018, -0.047).applyQuaternion(bike.steerQ)); pole.set(x * 1.0, -0.55, -0.35); T.copy(bike.steerQ); let hand = T;
        if (i === 1 && dr > 0) { P.lerp(W.copy(b[4].position).add(pole.set(-0.03, -0.03, 0.17)), dr); pole.set(-0.8, -0.8, 0); hand = qH.copy(bike.steerQ).slerp(eq(-1.0, 0.5, 0.4), dr); coco.position.copy(P).add(W.set(0.03, 0.03, 0.035)).applyMatrix4(root.matrix); coco.rotation.set(-1.0 * dr, 0, 0); }
        if (i === 0 && s.cheer) { const ch = smooth(0, 0.6, s.cheer); P.lerp(W.set(0.3, 1.98 + S(t * 6) * 0.05, 0.02), ch); pole.set(1, 0, -0.5); hand = qH.copy(bike.steerQ).slerp(eq(-2.2, 0, 0.2), ch); }
        if (cr) { W.set(x * 0.32, lerp(0.12, 0.05, up), lerp(0.62, -0.32, up)).add(V0.set(b[0].position.x, 0, b[0].position.z)); P.lerp(W, fall); pole.set(x, 0.5, -0.4); hand = qH.identity().slerp(eq(0.2, up * 2.6, 0), fall); }
        R.reach(a, a + 1, a + 2, P, pole); b[a + 2].quaternion.copy(hand);
        const fq = eq(s.foot[i], 0, 0); P.set(0, 0.092, -0.088).applyQuaternion(fq).add(bike.pedalAt[i]); pole.set(x * (0.12 + (cr ? 0.2 : Math.max(0, p.lean * -x) * 0.7)), 0.25, 1);
        if (cr) { W.set(b[0].position.x + x * 0.17, 0.1 + 0.12 * (1 - fall), b[0].position.z + lerp(-0.55 + i * 0.35, 0.52 + i * 0.12, up)); P.lerp(W, fall); }
        R.reach(k, k + 1, k + 2, P, pole); b[k + 2].quaternion.copy(cr ? qH.copy(fq).slerp(eq(lerp(0.9, -0.3, up), 0, 0), fall) : fq);
      }
    },
  };
}
const qH = Qn(), V0 = V();
