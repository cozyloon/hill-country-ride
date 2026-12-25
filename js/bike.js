// The bicycle: a sturdy roadster with mudguards and a carrier, built from tubes. Chain, cranks, pedals and wheels all move.
import { THREE, Mesh3, mat, lin } from './gfx.js';
import { TAU, lerp } from './math.js';

export const REAR = [0, 0.34, -0.47], FRONT = [0, 0.34, 0.61], BB = [0, 0.3, -0.03], CRANK = 0.168, HEAD = [0, 0.9, 0.405];
export const GRIP = [0.285, 1.053, 0.38], PEDAL_X = 0.128;
const paint = lin('#0f5a4a'), cream = lin('#e9dfc6'), steel = lin('#c9ccd0'), dark = lin('#1b1a19'), brown = lin('#5a3219');
const tilt = Math.atan2(FRONT[2] - HEAD[2], HEAD[1] - FRONT[1]), AXIS = new THREE.Vector3(0, Math.cos(tilt), -Math.sin(tilt)).normalize();

export function makeBicycle() {
  const root = new THREE.Group();
  const paintM = mat({ vertexColors: true, roughness: 0.28, metalness: 0.15, envMapIntensity: 1.6 }, { key: 'bikepaint', fColor: 'float dirt = smoothstep(.45,.75, texture2D(uNoise, vW.xy*1.7 + vW.z).g); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.20,.15,.10), dirt*.10);' });
  const metalM = mat({ vertexColors: true, roughness: 0.3, metalness: 0.9, envMapIntensity: 1.8 }, { key: 'bikemetal' }), softM = mat({ vertexColors: true, roughness: 0.82 }, { key: 'bikesoft' });
  const add = (parent, m3, m) => { const o = new THREE.Mesh(m3.build(), m); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  const t = (m, a, b, r0, r1 = r0, s = 10) => m.tube([[...a, r0], [...b, r1]], s, { cap: true });
  const curve = (m, pts, r, s = 8, seg = 14, cap = true) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); return m.tube(c.getPoints(seg).map(p => [p.x, p.y, p.z, r]), s, { cap }); };

  // ---- frame
  let P = new Mesh3().paint(paint), S = new Mesh3().paint(steel), D = new Mesh3().paint(dark);
  const seatTop = [0, 0.8, -0.175], headLow = [0, 0.73, 0.462], headTop = [0, 0.88, 0.412];
  t(P, [0, 0.845, 0.418], [0, 0.785, -0.165], 0.0155); t(P, [0, 0.755, 0.447], BB, 0.0175); t(P, BB, seatTop, 0.0155); t(P, headLow, headTop, 0.0205, 0.0205, 14); t(P, [-0.036, BB[1], BB[2]], [0.036, BB[1], BB[2]], 0.026, 0.026, 14);
  for (const x of [1, -1]) { curve(P, [[x * 0.022, 0.3, -0.06], [x * 0.045, 0.31, -0.16], [x * 0.058, 0.335, -0.44], [x * 0.056, 0.34, -0.47]], 0.0088); curve(P, [[x * 0.016, 0.775, -0.18], [x * 0.044, 0.7, -0.24], [x * 0.056, 0.34, -0.47]], 0.0072); }
  P.paint(cream); for (const [a, b] of [[headLow, [0, 0.745, 0.457]], [[0, 0.865, 0.417], headTop]]) t(P, a, b, 0.0225, 0.0225, 14); t(P, [0, 0.56, 0.203], [0, 0.6, 0.244], 0.0179); t(P, [0, 0.52, -0.093], [0, 0.56, -0.105], 0.0159);
  // mudguards
  const guard = (c, r, a0, a1, m) => { const n = 26, base = m.size; for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n), cy = Math.cos(a), cz = Math.sin(a); for (let j = 0; j <= 6; j++) { const u = j / 3 - 1, rr = r - u * u * 0.014; m.v(u * 0.026, c[1] + cy * rr, c[2] + cz * rr, u * 0.5, cy, cz); } } for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) { const a = base + i * 7 + j; m.q(a, a + 7, a + 8, a + 1); m.q(a, a + 1, a + 8, a + 7); } };
  P.paint(paint); guard(REAR, 0.368, -2.05, 0.95, P); P.paint(cream); guard(REAR, 0.3685, -2.05, -1.86, P);
  // carrier, seat post, stand, lamp
  for (const x of [1, -1]) { curve(S, [[x * 0.03, 0.735, -0.2], [x * 0.062, 0.742, -0.3], [x * 0.062, 0.742, -0.66], [x * 0.03, 0.742, -0.7]], 0.0052, 6, 16); t(S, [x * 0.062, 0.742, -0.58], [x * 0.062, 0.36, -0.475], 0.0042, 0.0042, 6); } for (const z of [-0.32, -0.42, -0.52, -0.62]) t(S, [-0.062, 0.742, z], [0.062, 0.742, z], 0.0042, 0.0042, 6); t(S, [-0.03, 0.742, -0.7], [0.03, 0.742, -0.7], 0.0052, 0.0052, 6);
  t(S, seatTop, [0, 0.91, -0.21], 0.0125); t(S, [0.05, 0.29, -0.06], [0.1, 0.12, -0.3], 0.007, 0.006, 6); for (const x of [0.012, -0.012]) curve(S, [[x, 0.912, -0.31], [x * 1.6, 0.905, -0.22], [x, 0.918, -0.08]], 0.0034, 5, 8);
  // saddle: broad sprung leather
  const sd = new Mesh3().paint(brown), sb = sd.size, sn = 16; for (let i = 0; i <= sn; i++) { const f = i / sn, z = lerp(-0.345, -0.055, f), w = lerp(0.092, 0.02, f ** 0.75) * (f < 0.06 ? 0.75 : 1) * (f > 0.96 ? 0.7 : 1), y = 0.938 + 0.012 * Math.cos(f * 5.5) - 0.006 * f; for (let j = 0; j <= 12; j++) { const a = lerp(-1.95, 1.95, j / 12), s = Math.sin(a), c = Math.cos(a); sd.v(s * w, y + c * 0.021 - (c < 0 ? 0.014 : 0), z, s, c, 0); } } for (let i = 0; i < sn; i++) for (let j = 0; j < 12; j++) { const a = sb + i * 13 + j; sd.q(a, a + 13, a + 14, a + 1); }
  for (const x of [0.055, -0.055]) { const pts = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU * 4; pts.push([x + Math.cos(a) * 0.014, lerp(0.885, 0.925, i / 40), -0.305 + Math.sin(a) * 0.014, 0.0024]); } S.tube(pts, 4); }
  D.paint(lin('#a01410')); D.lathe([[0.001, 0.012], [0.019, 0.008], [0.021, 0], [0.001, 0]], 14, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 0.735, -0.712)); D.paint(dark); curve(D, [[0.01, 0.92, 0.45], [0.016, 0.83, 0.36], [0.016, 0.79, 0.05], [0.018, 0.74, -0.2], [0.05, 0.4, -0.45]], 0.0022, 5, 24);
  // a small canvas roll strapped to the carrier
  sd.paint(lin('#7d8752')); sd.lathe([[0.001, 0.135], [0.05, 0.13], [0.058, 0.11], [0.06, 0], [0.058, -0.11], [0.05, -0.13], [0.001, -0.135]], 14, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 0.803, -0.49)); sd.paint(brown); for (const x of [0.07, -0.07]) sd.lathe([[0.0615, 0.009], [0.0625, 0.009], [0.0625, -0.009], [0.0615, -0.009]], 14, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x, 0.803, -0.49));
  add(root, P, paintM); add(root, S, metalM); add(root, D, softM); add(root, sd, softM);

  // ---- fork and handlebar turn about the steering axis
  const fork = new THREE.Group(); fork.position.set(...HEAD); root.add(fork); const off = new THREE.Matrix4().makeTranslation(-HEAD[0], -HEAD[1], -HEAD[2]);
  P = new Mesh3().paint(paint); S = new Mesh3().paint(steel); D = new Mesh3().paint(dark);
  for (const x of [1, -1]) curve(P, [[x * 0.02, 0.725, 0.464], [x * 0.043, 0.7, 0.474], [x * 0.052, 0.55, 0.525], [x * 0.053, 0.42, 0.565], [x * 0.053, 0.34, 0.61]], 0.0098, 8, 18); t(P, [-0.045, 0.718, 0.467], [0.045, 0.718, 0.467], 0.013); guard(FRONT, 0.368, -0.98, 0.52, P); P.paint(cream); guard(FRONT, 0.3685, -0.98, -0.82, P);
  t(S, [0, 0.87, 0.415], [0, 0.985, 0.377], 0.0125); t(S, [0, 0.98, 0.379], [0, 1.0, 0.43], 0.0125, 0.0125); const bar = [[0.33, 1.05, 0.335], [0.25, 1.054, 0.4], [0.16, 1.045, 0.45], [0.06, 1.006, 0.436], [0, 1.0, 0.432], [-0.06, 1.006, 0.436], [-0.16, 1.045, 0.45], [-0.25, 1.054, 0.4], [-0.33, 1.05, 0.335]]; curve(S, bar, 0.0112, 10, 40);
  for (const x of [1, -1]) { curve(D, [[x * 0.337, 1.05, 0.329], [x * 0.29, 1.053, 0.37], [x * 0.235, 1.054, 0.41]], 0.0168, 10, 8); S.paint(steel); curve(S, [[x * 0.215, 1.05, 0.425], [x * 0.235, 1.045, 0.462], [x * 0.3, 1.032, 0.437], [x * 0.335, 1.03, 0.4]], 0.0046, 6, 12); curve(D, [[x * 0.21, 1.05, 0.44], [x * 0.12, 1.02, 0.52], [x * 0.03, 0.9, 0.5], [x * 0.03, 0.74, 0.5]], 0.0024, 5, 18); }
  // bell and lamp
  S.lathe([[0.001, 0.024], [0.014, 0.022], [0.023, 0.014], [0.0265, 0.003], [0.0265, 0]], 18, new THREE.Matrix4().makeRotationX(0.3).setPosition(0.13, 1.055, 0.452)); t(S, [0.13, 1.04, 0.45], [0.13, 1.056, 0.452], 0.007, 0.007, 8);
  P.paint(steel); S.lathe([[0.001, 0.03], [0.02, 0.026], [0.034, 0.006], [0.036, -0.02], [0.034, -0.024]], 18, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 0.9, 0.49)); D.paint(lin('#fff4d0')); D.lathe([[0.001, 0.006], [0.03, 0.001], [0.033, -0.002]], 18, new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.9, 0.513));
  for (const m of [P, S, D]) m.move(off); add(fork, P, paintM); add(fork, S, metalM); add(fork, D, softM);

  // ---- wheels
  const wheel = parent => {
    const g = new THREE.Group(), T = new Mesh3().paint(dark), R = new Mesh3().paint(steel), side = new THREE.Matrix4().makeRotationZ(Math.PI / 2), n = 72, m = 10, b0 = T.size;
    for (let i = 0; i <= n; i++) { const a = i / n * TAU; for (let j = 0; j <= m; j++) { const f = j / m * TAU, tread = Math.cos(f) > 0.35 && (i + (j & 1)) % 2 ? 0.0022 : 0, r = 0.3195 + Math.cos(f) * (0.019 + tread), x = Math.sin(f) * 0.0195; T.v(x, Math.cos(a) * r, Math.sin(a) * r, Math.sin(f), Math.cos(a) * Math.cos(f), Math.sin(a) * Math.cos(f), 0, 0, 0, Math.abs(Math.sin(f)) > 0.93 && Math.cos(f) < 0.2 ? cream : dark); } } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = b0 + i * (m + 1) + j; T.q(a, a + 1, a + m + 2, a + m + 1); }
    R.lathe([[0.302, 0.0125], [0.311, 0.0135], [0.3075, 0.011], [0.3, 0], [0.3075, -0.011], [0.311, -0.0135], [0.302, -0.0125], [0.296, -0.004], [0.296, 0.004], [0.302, 0.0125]], 60, side); R.lathe([[0.006, 0.05], [0.024, 0.036], [0.024, 0.031], [0.013, 0.027], [0.012, 0], [0.013, -0.027], [0.024, -0.031], [0.024, -0.036], [0.006, -0.05]], 16, side); t(R, [-0.062, 0, 0], [0.062, 0, 0], 0.005, 0.005, 8);
    for (let i = 0; i < 36; i++) { const a = i / 36 * TAU, s = i % 2 ? 1 : -1, c = a + (i % 4 < 2 ? 0.95 : -0.95); R.tube([[s * 0.032, Math.cos(c) * 0.022, Math.sin(c) * 0.022, 0.0012], [s * 0.002, Math.cos(a) * 0.299, Math.sin(a) * 0.299, 0.0012]], 3); }
    T.paint(lin('#e08a1e')); for (const a of [0.6, 2.7]) T.box(0, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.012, 0.05, 0.022, [a, 0, 0]);
    add(g, T, softM); add(g, R, metalM); parent.add(g); return g;
  };
  const rear = wheel(root); rear.position.set(...REAR); const front = wheel(fork); front.position.set(FRONT[0] - HEAD[0], FRONT[1] - HEAD[1], FRONT[2] - HEAD[2]);

  // ---- cranks, chainring, pedals (drive side is the rider's right, -x)
  const cx = -0.05, ringR = 0.088, cogR = 0.034, crank = new THREE.Group(); crank.position.set(...BB); root.add(crank); S = new Mesh3().paint(steel);
  t(S, [-0.075, 0, 0], [0.06, 0, 0], 0.008); for (const [x, s] of [[-0.075, 1], [0.062, -1]]) S.tube([[x, -0.014 * s, 0, 0.012], [x * 1.02, CRANK * s * 0.5, 0, 0.0095], [x * 1.05, CRANK * s, 0, 0.0085]], 8, { cap: true, flat: 0.7 }); const teeth = 44, b1 = S.size; for (let i = 0; i <= teeth * 2; i++) { const a = i / (teeth * 2) * TAU, r = ringR + (i % 2 ? 0.0035 : -0.002); for (const [rr, x, nx] of [[0.066, cx - 0.0018, -1], [r, cx - 0.0018, -1], [r, cx + 0.0018, 1], [0.066, cx + 0.0018, 1]]) S.v(x, Math.cos(a) * rr, Math.sin(a) * rr, nx, 0, 0); } for (let i = 0; i < teeth * 2; i++) for (let j = 0; j < 4; j++) { const a = b1 + i * 4, k = (j + 1) % 4; S.q(a + j, a + k, a + 4 + k, a + 4 + j); }
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; t(S, [cx, 0, 0], [cx, Math.cos(a) * 0.069, Math.sin(a) * 0.069], 0.007, 0.005, 6); } add(crank, S, metalM);
  const cog = new Mesh3().paint(steel); cog.lathe([[0.012, 0.003], [cogR, 0.002], [cogR, -0.002], [0.012, -0.003]], 20, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(cx, 0, 0)); add(rear, cog, metalM);
  const pedals = [0, 1].map(i => { const g = new THREE.Group(), m = new Mesh3().paint(dark), x = i ? -1 : 1; for (const z of [0.03, -0.03]) m.box(x * 0.05, 0, z, 0.085, 0.02, 0.016); const s = new Mesh3().paint(steel); t(s, [-x * 0.012, 0, 0], [x * 0.094, 0, 0], 0.0055); s.box(x * 0.095, 0, 0, 0.006, 0.018, 0.072); s.box(x * 0.006, 0, 0, 0.005, 0.018, 0.072); add(g, m, softM); add(g, s, metalM); root.add(g); return g; }); // 0 left, 1 right

  // ---- chain: links ride a belt path around ring and cog
  const link = new Mesh3().paint(lin('#8a7a62')); link.box(0.0022, 0, 0, 0.0012, 0.0075, 0.0125); link.box(-0.0022, 0, 0, 0.0012, 0.0075, 0.0125); link.box(0, 0, 0.005, 0.005, 0.0045, 0.0045); const pitch = 0.0127;
  const dz = REAR[2] - BB[2], dy = REAR[1] - BB[1], L = Math.hypot(dz, dy), base = Math.atan2(dy, dz), al = Math.asin((ringR - cogR) / L), tl = Math.sqrt(L * L - (ringR - cogR) ** 2), arcBig = Math.PI + 2 * al, arcSmall = Math.PI - 2 * al, total = 2 * tl + ringR * arcBig + cogR * arcSmall, NL = Math.floor(total / pitch), chain = new THREE.InstancedMesh(link.build(), metalM, NL); chain.castShadow = false; chain.frustumCulled = false; root.add(chain);
  const M = new THREE.Matrix4(), bz = BB[2], by = BB[1], th = Math.PI / 2 + al; // tangent points at base ± th from each centre
  const pt = (d, o) => { // position on the belt: over the big ring, back along the bottom, round the cog, forward along the top
    d = ((d % total) + total) % total; const p = (cz, cy, r, a) => { o.z = cz + Math.cos(a) * r; o.y = cy + Math.sin(a) * r; };
    if (d < ringR * arcBig) { const a = base + Math.PI - arcBig / 2 + (ringR * arcBig - d) / ringR; p(bz, by, ringR, a); o.a = a - Math.PI / 2; return; } d -= ringR * arcBig;
    const s1 = base + Math.PI - arcBig / 2, s2 = base + Math.PI + arcBig / 2; const line = (a, f) => { const z0 = bz + Math.cos(a) * ringR, y0 = by + Math.sin(a) * ringR, z1 = REAR[2] + Math.cos(a) * cogR, y1 = REAR[1] + Math.sin(a) * cogR; o.z = lerp(z0, z1, f); o.y = lerp(y0, y1, f); o.a = Math.atan2(y1 - y0, z1 - z0); };
    if (d < tl) return line(s1, d / tl); d -= tl; if (d < cogR * arcSmall) { const a = s1 - d / cogR; p(REAR[2], REAR[1], cogR, a); o.a = a - Math.PI / 2; return; } d -= cogR * arcSmall; line(s2, 1 - d / tl);
  };
  const o = { z: 0, y: 0, a: 0 }, grip = [new THREE.Vector3(), new THREE.Vector3()], pedalAt = [new THREE.Vector3(), new THREE.Vector3()], Q = new THREE.Quaternion();
  return {
    root, fork, front, rear, crank, grip, pedalAt, steerQ: fork.quaternion,
    /** steer angle (+ right), wheel and crank angles in radians, fork travel in metres. */
    pose({ steer, wheel: w, crank: c, travel = 0, foot = [0, 0], frontSpin = w }) {
      fork.quaternion.setFromAxisAngle(AXIS, -steer); fork.position.set(HEAD[0], HEAD[1], HEAD[2]); rear.rotation.x = w % TAU; front.rotation.x = frontSpin % TAU; crank.rotation.x = c % TAU; front.position.y = FRONT[1] - HEAD[1] - travel * 0.4;
      for (let i = 0; i < 2; i++) { const a = c + (i ? 0 : Math.PI), x = i ? -PEDAL_X : PEDAL_X; pedalAt[i].set(x, BB[1] + Math.cos(a) * CRANK, BB[2] + Math.sin(a) * CRANK); pedals[i].position.set(i ? -0.08 : 0.067, pedalAt[i].y, pedalAt[i].z); pedals[i].rotation.x = foot[i]; const s = i ? -1 : 1; grip[i].set(s * GRIP[0] - HEAD[0], GRIP[1] - HEAD[1], GRIP[2] - HEAD[2]).applyQuaternion(fork.quaternion).add(fork.position); }
      const run = c * ringR; for (let i = 0; i < NL; i++) { pt(i * total / NL - run, o); chain.setMatrixAt(i, M.makeRotationFromQuaternion(Q.setFromAxisAngle(ax, -o.a)).setPosition(cx, o.y, o.z)); } chain.instanceMatrix.needsUpdate = true;
    },
  };
}
const ax = new THREE.Vector3(1, 0, 0);
