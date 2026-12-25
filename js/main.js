// Start-up, the frame loop, camera, and the flow between menu, practice, ride and finish.
import { THREE, U } from './gfx.js';
import { TIERS, ORDER, guess, governor } from './quality.js';
import { makeTextures } from './textures.js';
import * as TR from './terrain.js';
import { makeGround } from './ground.js';
import { makeWater } from './water.js';
import { makeSky } from './sky.js';
import { makePost } from './post.js';
import { makeFlora } from './flora.js';
import { makeProps } from './props.js';
import { makeRider } from './rider.js';
import { makePerson, animateStander } from './people.js';
import { makeAnimal } from './animals.js';
import { makeRide, idle } from './sim.js';
import { put, CRASH_TIME } from './physics.js';
import { makeInput } from './input.js';
import { makeUI } from './ui.js';
import { makeAudio } from './audio.js';
import { makeBoard, store } from './leaderboard.js';
import { at, place, project, FINISH, LENGTH, within } from './route.js';
import { clamp, lerp, damp, smooth, wrapPi } from './math.js';

const Q = new URLSearchParams(location.search), canvas = document.getElementById('view'), breath = () => new Promise(r => setTimeout(r));
const set = Object.assign({ quality: 'auto', assist: 0.6, sound: 0.8, music: 0.5 }, store.get('settings', {}));
let renderer, tier, q, scene, cam, sky, post, flora, props, water, rider, ride, mode = 'load', ui, input, folk = [], cows = [], dogs = [], lost = false, bot = null;
const audio = makeAudio(), board = makeBoard(), prev = {}, cur = {}, V = (x, y, z) => new THREE.Vector3(x, y, z), camP = V(), camT = V(), gov = governor(k => adapt(k));
const SNAP = ['x', 'y', 'z', 'v', 'lean', 'steer', 'pitch', 'slope', 'crank', 'wheel', 'fork', 'susp', 's', 'lat', 'crash', 'stamina'];

async function boot() {
  audio.vol.sound = set.sound; audio.vol.music = set.music;
  ui = makeUI({ start: () => begin(false), practice: () => begin(true), resume, menu: toMenu, settings: () => set, click: () => { audio.init(); audio.play('click'); }, board: () => board.top(), submit: n => board.submit(n, ride.tally),
    set(k, v) { set[k] = v; store.set('settings', set); if (k === 'sound' || k === 'music') { audio.init(); audio.setVol(k, v); } if (k === 'quality') { gov.reset(); gov.set(1); useTier(v === 'auto' ? guess(renderer.getContext()) : v); } } });
  input = makeInput(document.getElementById('touch')); input.onDevice = v => { if (mode !== 'load') ui.setTouch(v); }; input.onKey = e => { if (e.code === 'Escape' || e.code === 'KeyP') { if (ui.kind === 'finish' || ui.kind === 'lost') return true; if (ui.kind) ui.close(); else if (mode === 'ride' || mode === 'practice') pause(); return true; } return Boolean(ui.kind) && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyB'].includes(e.code); };
  ui.pause(pause); ui.skip(() => { audio.play('click'); begin(false); }); ui.progress(0.05, 'Laying the road');
  const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) throw new Error('this browser does not support WebGL 2.'); const first = TIERS[Q.get('q')] ? Q.get('q') : set.quality !== 'auto' ? set.quality : store.get('tier', null) || guess(probe); probe.getExtension('WEBGL_lose_context')?.loseContext(); if (TIERS[Q.get('q')]) set.quality = Q.get('q');
  tier = first; q = { ...TIERS[tier] };
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.post, powerPreference: 'high-performance', stencil: false }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = q.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  if (Q.has('debug')) renderer.debug.onShaderError = (gl, p, v, f) => console.error('SHADER ' + gl.getShaderInfoLog(v) + gl.getShaderInfoLog(f)); else renderer.debug.checkShaderErrors = false;
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(60, 1, 0.12, 6500); await breath();
  const aniso = Math.min(q.hq ? 8 : 2, renderer.capabilities.getMaxAnisotropy()), g = makeTextures(q, aniso); let n, i = 0; while (!(n = g.next()).done) { ui.progress(0.08 + 0.42 * ++i / 12, 'Painting earth, leaves and stone'); await breath(); } const T = n.value; U.uNoise.value = T.noise;
  ui.progress(0.52, 'Raising the hills'); await breath(); TR.build(); await breath(); makeGround(T, q, scene); await breath(); water = makeWater(T, q, scene); sky = makeSky(T, q, scene, renderer);
  ui.progress(0.64, 'Building the village'); await breath(); props = makeProps(T, q, scene); await breath(); ui.progress(0.72, 'Planting tea'); await breath(); flora = makeFlora(T, q, scene, renderer); await breath();
  ui.progress(0.82, 'Waking everyone up'); await breath(); const co = tier !== 'high'; rider = makeRider(scene, co); await breath();
  for (const [s, l, k, act, turn] of FOLK) { folk.push({ s, l, act, turn, k, r: null, t: s * 1.7 }); }
  const kinds = [...new Set(FOLK.map(f => f[2]))]; for (const k of kinds) { makePerson(k, co); ui.progress(0.82 + 0.08 * (kinds.indexOf(k) + 1) / kinds.length); await breath(); } for (const f of folk) { const p = place(f.s, f.l, {}); f.r = makePerson(f.k, co); f.x = p.x; f.z = p.z; f.h = p.h; f.r.root.position.set(p.x, TR.height(p.x, p.z) + (Math.abs(f.l) < 5.4 ? 0.1 : 0), p.z); f.r.root.rotation.y = p.h + f.turn; f.r.root.scale.setScalar(0.95 + (f.s % 7) * 0.012); f.r.root.visible = false; scene.add(f.r.root); }
  for (let j = 0; j < 5; j++) { const a = makeAnimal('cow', j % 3, co); a.root.visible = false; scene.add(a.root); cows.push(a); await breath(); } for (let j = 0; j < 2; j++) { const a = makeAnimal('dog', j, co); a.root.visible = false; scene.add(a.root); dogs.push(a); }
  makeDust(); sky.S.onThunder = () => audio.play('thunder'); ride = makeRide({ assist: set.assist }); snapshot(cur); snapshot(prev);
  if (q.post) post = makePost(renderer, q); if (Q.has('bot')) { const { makeBot } = await import('./bot.js'); bot = makeBot({ hard: Q.get('bot') === 'hard' }); }
  addEventListener('resize', resize); resize(); canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; if (mode === 'ride' || mode === 'practice') { input.clear(); } ui.open('lost'); lostT = setTimeout(() => { store.set('tier', ORDER[Math.max(0, ORDER.indexOf(tier) - 1)]); location.reload(); }, 9000); }); canvas.addEventListener('webglcontextrestored', restored);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if ((mode === 'ride' || mode === 'practice') && !ui.kind && !bot) pause(); audio.suspend(true); } else if (audio.on) audio.suspend(false); });
  ui.progress(0.92, 'Compiling light and weather'); await breath(); mode = 'menu'; menuCam(0, true); sky.update(1, 30, V(cur.x, cur.y, cur.z), cam, true); flora.update(cur.x, cur.z, at(cur.s, {}).h, true); await warm(); ui.progress(1, 'Ready'); await breath(); toMenu(); ui.loaded(); last = performance.now(); requestAnimationFrame(loop);
  window.game = { get ride() { return ride; }, get mode() { return mode; }, get tier() { return tier; }, gov, renderer, flora, cam, begin, sky, set, get post() { return post; }, jump(s) { put(ride.bike, s, -0.9); ride.bike.safe = s; ride.best = s; ride.started = true; snapshot(cur); snapshot(prev); camReset = true; }, view(f) { freeCam = f; }, input, shake: () => shake };
}
/** Build every shader for the target it will really be drawn to, then draw everything once, so nothing stalls mid-ride. */
async function warm() {
  const hid = []; scene.traverse(o => { if (!o.visible) { hid.push(o); o.visible = true; } }); renderer.setRenderTarget(post ? post.target : null);
  const done = renderer.compileAsync(scene, cam); renderer.setRenderTarget(null); await Promise.race([done, new Promise(r => setTimeout(r, 15000))]); renderer.shadowMap.needsUpdate = true; draw(); hid.forEach(o => { o.visible = false; }); draw();
}
let lostT = 0, last = 0, freeCam = null, camReset = true, shake = 0, menuT = 0, practice = null, finishT = 0;
const FOLK = [[62, 11, 'plucker', 'pluck', 1.9], [66, 14.5, 'plucker2', 'pluck', 1.5], [98, 9.5, 'plucker2', 'pluck', 2.2], [150, 10, 'plucker', 'pluck', 1.8], [228, -8.6, 'plucker', 'pluck', -1.6], [322, 11, 'plucker2', 'pluck', 1.7], [326, 13.5, 'plucker', 'pluck', 1.2], [440, 5.1, 'sarong', 'idle', 2], [488, 6.2, 'sarong2', 'wave', 2.4], [619, 5.3, 'saree', 'wave', 2.3], [646, 6.4, 'sarong', 'idle', 1.6], [664, -6.3, 'saree2', 'idle', -1.7], [688, 5.4, 'sarong2', 'wave', 2.5], [712, -5.6, 'saree', 'idle', -2], [738, -7, 'saree2', 'idle', -2.2], [758, -5.4, 'sarong', 'wave', -2.4], [782, 5.6, 'saree2', 'wave', 2.4], [1700, -5, 'saree', 'wave', -2.5], [1712, 5.2, 'sarong', 'wave', 2.5], [1719, 5.8, 'saree2', 'wave', 2.6]];
const HINTS = [['pedal', () => (ui.touchy ? 'Hold Pedal to get moving' : 'Hold W or the up arrow to pedal'), r => r.bike.v > 3.5], ['steer', () => (ui.touchy ? 'Slide the pad left and right to steer' : 'Steer with A and D, or the side arrows'), (r, i, m) => { if (i.steer > 0.5) m.r = 1; if (i.steer < -0.5) m.l = 1; return m.r && m.l; }], ['brake', () => (ui.touchy ? 'Use both brakes to stop' : 'Brake with S (rear) and F (front) until you stop'), (r, i, m) => { if (i.front) m.f = 1; if (i.rear) m.b = 1; return m.f && m.b && r.bike.v < 1; }], ['jump', () => (ui.touchy ? 'Get moving again, then press Jump' : 'Get moving again, then press Space to jump'), (r, i, m, ev) => ev.some(e => e.type === 'land' && e.airT > 0.3)], ['bell', () => (ui.touchy ? 'Ring the bell. It moves cattle and startles dogs' : 'Press B for the bell. It moves cattle and startles dogs'), (r, i, m, ev) => ev.some(e => e.type === 'bell')]];

function begin(isPractice) {
  audio.init(); ui.shut(); input.clear(); ride = makeRide({ assist: set.assist }); props.reset(); rider.reset(); practice = isPractice ? { step: 0, m: {}, done: 0 } : null; mode = isPractice ? 'practice' : 'ride'; snapshot(cur); snapshot(prev); camReset = true; finishT = 0; shake = 0; ui.mode(mode); ui.coach(practice ? 0 : null, HINTS.length, practice && HINTS[0][1]()); lastFlora = 1e9; canvas.focus?.(); if (!isPractice) { board.begin(); ui.say(ui.touchy ? 'Hold Pedal to start' : 'Hold W to start'); } gov.reset(); audio.mute(false);
}
function pause() { if (ui.kind || mode === 'menu' || ride.bike.done) return; input.clear(); ui.open('pause'); audio.mute(true); }
function resume() { ui.shut(); input.clear(); last = performance.now(); audio.mute(false); gov.reset(); }
function toMenu() { if (renderer && tier) useTier(tier); ui.shut(); ui.coach(null); mode = 'menu'; practice = null; ride = makeRide({ assist: set.assist }); props.reset(); rider.reset(); snapshot(cur); snapshot(prev); ui.mode('menu'); camReset = true; audio.mute(false); ui.fade(0); }
const snapshot = o => { const b = ride.bike; for (const k of SNAP) o[k] = b[k]; o.h = b.h; o.air = b.air; o.crashSide = b.crashSide; o.crashV = b.crashV; o.brake = b.brakeF; };
function blend(a) { const o = {}; for (const k of SNAP) o[k] = lerp(prev[k], cur[k], a); if (cur.crash < prev.crash || Math.abs(cur.s - prev.s) > 1) Object.assign(o, cur); o.h = prev.h + wrapPi(cur.h - prev.h) * a; o.air = cur.air; o.crashSide = cur.crashSide; o.crashV = cur.crashV; o.brake = cur.brake; return o; }

const MSG = { edge: 'Off the road', pothole: 'Pothole!', log: 'Hit a branch', cow: 'Moo! You hit a cow', tuktuk: 'Tuk-tuk!', landing: 'Bad landing', skid: 'You skidded' };
function react(e) {
  const b = ride.bike;
  switch (e.type) {
    case 'jump': audio.play('jump'); break; case 'land': audio.play('land', clamp(e.hit / 5)); shake = Math.max(shake, e.hit * 0.035); dust(6, 0.6); if (e.scored) { ui.say('Clean jump +25', 'good'); audio.play('good'); } break;
    case 'pothole': audio.play('hole', e.k); shake = Math.max(shake, 0.22 * e.k); break; case 'crash': audio.play('crash'); if (e.kind === 'cow') audio.play('moo'); shake = 0.55; ui.say(`${MSG[e.kind] || 'You fell'} -200`, 'bad'); dust(22, 1.4); break; case 'recover': camReset = true; ui.say('Back on the road'); break;
    case 'coconut': audio.play('coco'); rider.drink(); ui.say('King coconut +50', 'good'); break; case 'flag': audio.play('flag'); ui.say('Hidden flag +100', 'good'); break; case 'bell': audio.play('bell'); break; case 'bellEmpty': audio.play('click'); ui.say('The bell needs a moment'); break;
    case 'dogWarn': audio.play('warn'); audio.play('bark', 0.6); break; case 'dogGo': audio.play('bark'); break; case 'dogStartled': ui.say('The dog hesitates'); audio.play('whine'); break; case 'dogDodged': ui.say('Nice swerve'); break; case 'dogCaught': ui.say('Caught by the dog -100', 'bad'); audio.play('bad'); audio.play('bark'); shake = 0.2; break; case 'dogEscaped': ui.say('You outran the dog +150', 'good'); audio.play('good'); break;
    case 'bump': audio.play('hole', 0.6); break; case 'scrape': audio.play('scrape'); break; case 'finish': audio.play('finish'); rider.cheer(); finishT = 0.001; ui.say('Summit!', 'good'); break;
  }
  if (e.type === 'crash' && b.v > 0) navigator.vibrate?.(120);
}
let lastFlora = 1e9, barkT = 0;
function loop(now) {
  requestAnimationFrame(loop); const ms = now - last; last = now; if (lost) return; const dt = clamp(ms / 1000, 0, 0.1), live = (mode === 'ride' || mode === 'practice') && !ui.kind; let alpha = 1; const evs = [];
  if (live) { gov.frame(ms, set.quality === 'auto'); let inp = input.state; alpha = ride.advance(dt, inp, evs, () => { snapshot(prev); input.step(); if (bot) Object.assign(inp, bot(ride)); if (practice) inp.sprint = false; }); snapshot(cur); evs.forEach(react); for (const t of ride.traffic.tuks) if (t.honk) { t.honk = false; audio.play('horn'); }
    if (practice) coach(inp, evs); if (finishT) { finishT += dt; if (finishT > 3.6 && !ui.kind) { ui.open('finish', { tally: ride.tally, score: ride.score }); } } }
  else if (mode === 'ride' && ride.bike.done) { alpha = ride.advance(dt, idle(), null, () => snapshot(prev)); snapshot(cur); }
  // keep drawing slowly behind panels, at full rate otherwise
  if (ui.kind && ui.kind !== 'finish' && mode !== 'menu' && (frames++ & 7)) return; update(ui.kind && mode !== 'menu' && ui.kind !== 'finish' ? 0 : dt, blend(alpha)); draw(); if (mode !== 'menu') ui.frame(ride);
}
let frames = 0;
function coach(inp, evs) { const p = practice, h = HINTS[p.step]; if (ride.bike.s > 150) { put(ride.bike, 4, -0.9); snapshot(cur); snapshot(prev); camReset = true; } ride.chases.dogs.forEach(d => { d.used = true; }); if (!h) { p.done += 1; if (p.done === 1) { ui.coach(HINTS.length, HINTS.length, 'That is everything. Your ride starts now'); audio.play('good'); setTimeout(() => { if (practice === p) begin(false); }, 1800); } return; } if (h[2](ride, inp, p.m, evs)) { p.step++; p.m = {}; audio.play('good'); if (HINTS[p.step]) ui.coach(p.step, HINTS.length, HINTS[p.step][1]()); } }

// ---- dust, spray and mud flung from the wheels
let puffs, puffN = 0, puffD; function makeDust() { const N = 90, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4)); puffD = Array.from({ length: N }, () => ({ l: 9, m: 1, p: V(), v: V(), s: 1, c: [0.4, 0.3, 0.2] })); puffs = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec4 aP, aC; varying vec2 u; varying vec4 c; void main(){ u = position.xy; c = aC; vec4 m = viewMatrix*vec4(aP.xyz, 1.); m.xy += position.xy*aP.w; gl_Position = projectionMatrix*m; }', fragmentShader: 'varying vec2 u; varying vec4 c; void main(){ float d = 1. - dot(u,u); if (d < 0.) discard; gl_FragColor = vec4(c.rgb, c.a*d*d);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); puffs.frustumCulled = false; puffs.renderOrder = 9; scene.add(puffs); }
function dust(n, k = 1, spray = false) { const b = cur, fx = Math.sin(b.h), fz = Math.cos(b.h); for (let i = 0; i < n; i++) { const p = puffD[puffN++ % puffD.length], r = () => Math.random() - 0.5; p.l = 0; p.m = spray ? 0.35 + Math.random() * 0.25 : 0.6 + Math.random() * 0.7; p.s = spray ? 0.035 : 0.12 + Math.random() * 0.14; p.p.set(b.x - fx * 0.5 + r() * 0.15, b.y + 0.06, b.z - fz * 0.5 + r() * 0.15); p.v.set(-fx * (spray ? 1 : 0.4) * k + r() * 1.3 * k, (spray ? 2 : 0.5) * k * (0.6 + Math.random()), -fz * (spray ? 1 : 0.4) * k + r() * 1.3 * k).addScaledVector(V(fx, 0, fz), b.v * (spray ? 0.55 : 0.3)); p.spray = spray; const w = U.uWet.value; p.c = spray ? (ride.bike.surf === 'mud' ? [0.09, 0.06, 0.035] : [0.5, 0.55, 0.57]) : [0.42 - w * 0.2, 0.31 - w * 0.12, 0.2 - w * 0.05]; } }
let dustT = 0;
function update(dt, p) {
  const b = ride.bike, inp = input.state, t = U.uTime.value; U.uRider.value.set(p.x, p.y, p.z); rider.update(dt, p, mode === 'menu' ? {} : inp);
  // dust and spray
  dustT -= dt * p.v * (p.air || !dt ? 0 : 1); if (dustT < 0 && p.v > 2.5 && dt) { const wet = U.uWet.value > 0.35 || b.surf === 'mud'; if (wet) { dust(2, 1, true); dustT = 0.5; } else if (b.surf !== 'tar' || b.skid > 0.25) { dust(1, b.skid > 0.25 ? 1.2 : 0.7); dustT = b.skid > 0.25 ? 0.4 : 1.4; } else dustT = 0.5; }
  { const A = puffs.geometry.attributes.aP, C = puffs.geometry.attributes.aC, lum = 0.5 + 0.5 * sky.sun.intensity / 4; puffD.forEach((o, i) => { o.l += dt / o.m; const on = o.l < 1; if (on) { o.v.y += (o.spray ? -9 : -0.4) * dt; if (!o.spray) o.v.multiplyScalar(1 - 1.8 * dt); o.p.addScaledVector(o.v, dt); } A.array.set([o.p.x, o.p.y, o.p.z, on ? o.s * (o.spray ? 1 : 1 + o.l * 3.4) : 0], i * 4); C.array.set([o.c[0] * lum, o.c[1] * lum, o.c[2] * lum, on ? (o.spray ? 0.7 : 0.4) * (1 - o.l) : 0], i * 4); }); A.needsUpdate = C.needsUpdate = true; }
  if (mode === 'menu' && !freeCam) menuCam(dt); else if (freeCam) freeCam(cam, p); else chaseCam(dt, p, inp);
  const h = at(p.s, {}).h; if (!ride.bike.done) sky.update(dt, p.s, camFocus(p, h), cam, camReset); else sky.update(dt, Math.min(p.s, LENGTH), camFocus(p, h), cam, false); flora.update(p.x, p.z, h, Math.abs(p.s - lastFlora) > 30); lastFlora = p.s; water.update(p.x, p.z); props.update(dt, t, ride, 1); camReset = false;
  // people, cattle, dogs
  for (const f of folk) { const d = Math.hypot(f.x - p.x, f.z - p.z), front = (f.x - p.x) * Math.sin(h) + (f.z - p.z) * Math.cos(h) > -12, vis = d < q.people && front; f.r.root.visible = vis; if (vis) { f.r.mesh.castShadow = q.hq || d < 22; f.t += dt; const act = f.act === 'wave' && d > 32 ? 'idle' : f.act; f.w = damp(f.w || 0, act === 'wave' ? 1 : 0, 4, dt); animateStander(f.r, f.t, f.act === 'pluck' ? 'pluck' : f.w > 0.02 ? 'wave' : 'idle', f.w); } }
  ride.traffic.cows.forEach((c, i) => { const a = cows[i], d = c.s - p.s; a.root.visible = d < 110 && d > -14; if (!a.root.visible) return; const o = place(c.s, c.lat, {}); a.root.position.set(o.x, Math.abs(c.lat) < 4 ? TR.roadY(c.s, c.lat) : TR.height(o.x, o.z), o.z); const want = o.h + (c.face > 0 ? -1 : 1) * Math.PI / 2; a.root.rotation.y = a.yaw = a.yaw === undefined ? want : a.yaw + wrapPi(want - a.yaw) * (1 - Math.exp(-3 * dt)); a.root.scale.setScalar(0.93); a.animate(dt, Math.abs(c.v), { head: c.range === 0 && !c.spook ? -1.1 + 0.9 * smooth(0.6, 0.9, Math.sin(t * 0.3 + i)) : 0, look: c.spook ? 0.5 : 0 }); });
  ride.chases.dogs.forEach((d, i) => { const a = dogs[i], dd = d.s - p.s; a.root.visible = dd < 90 && dd > -45; if (!a.root.visible) return; const o = place(d.s, d.lat, {}), run = d.state === 'chase', sitting = d.state === 'home' || (d.state === 'caught' && d.t < 2.2), yaw = run ? o.h - Math.atan2(d.vl, Math.max(d.v, 2)) : d.v < -0.2 ? o.h + Math.PI : d.state === 'home' || d.state === 'warn' ? o.h + (d.gate.side > 0 ? 1 : -1) * 1.4 + Math.PI * 0 : o.h; a.root.position.set(o.x, Math.abs(d.lat) < 4.4 ? TR.roadY(d.s, d.lat) : TR.height(o.x, o.z) + 0.06, o.z); a.yaw = a.yaw === undefined ? yaw : a.yaw + wrapPi(yaw - a.yaw) * (1 - Math.exp(-7 * dt)); a.root.rotation.set(-Math.atan(o.grade) * Math.cos(a.yaw - o.h), a.yaw, 0, 'YXZ'); a.animate(dt, Math.hypot(d.v, d.vl), { bark: d.state === 'warn' || run ? 1 : 0, sit: sitting ? 1 : 0, head: d.state === 'warn' ? 0.3 : 0.1, wag: run ? 0 : 1 }); if (run || d.state === 'warn') { barkT -= dt; if (barkT < 0 && live0()) { barkT = 0.45 + Math.random() * 0.6; audio.play('bark', clamp(1.1 - Math.abs(d.gap) / 22, 0.15, 1)); } } });
  const wf = Math.hypot(TR.fall.x - p.x, TR.fall.z - p.z); audio.update(dt, { v: mode === 'menu' ? 0 : p.v, surf: b.surf, rain: sky.S.rain, air: p.air, skid: b.skid, crank: p.crank, wheel: p.wheel, pedal: inp.pedal, tired: smooth(35, 5, p.stamina), fall: smooth(150, 25, wf), bird: (1 - sky.S.rain) * (1 - smooth(1450, 1600, p.s) * 0.6), high: smooth(1400, 1650, p.s), chase: ride.chases.active, menu: mode === 'menu', quiet: mode === 'menu' });
  // fade out and in around the recovery
  const c = cur.crash; ui.fade(mode === 'menu' ? 0 : c > CRASH_TIME - 0.32 ? (c - CRASH_TIME + 0.32) / 0.32 : b.grace > 2.2 ? (b.grace - 2.2) / 0.4 : 0);
  if (post) { const P = post.C; P.exposure.value = sky.S.exposure * 1.12; P.focus.value = camP.distanceTo(V(p.x, p.y + 1, p.z)); P.dof.value = mode === 'menu' ? 0.75 : b.done ? 0.6 : 0.42; P.warm.value = smooth(1450, 1650, p.s); P.cool.value = sky.S.rain * 0.55; P.speed.value = damp(P.speed.value, smooth(8, 14, p.v), 3, dt); P.hurt.value = damp(P.hurt.value, c ? 0.5 : 0, 4, dt); } else renderer.toneMappingExposure = sky.S.exposure * 0.95;
}
const live0 = () => mode === 'ride' && !ui.kind, camFocus = (p, h) => V(p.x + Math.sin(h) * q.shadowR * 0.52, p.y, p.z + Math.cos(h) * q.shadowR * 0.52);
function menuCam(dt, snap) { menuT += dt; const p = at(cur.s, {}), a = p.h + 2.45 + Math.sin(menuT * 0.12) * 0.28, port = cam.aspect < 0.8, d = port ? 5.2 : 3.9; camP.set(cur.x + Math.sin(a) * d, cur.y + 1.15 + Math.sin(menuT * 0.17) * 0.18, cur.z + Math.cos(a) * d); camT.set(cur.x, cur.y + (port ? 0.45 : 0.95), cur.z); if (!port) camT.add(V(-Math.cos(a), 0, Math.sin(a)).multiplyScalar(-1.15)); cam.position.copy(camP); cam.fov = 46; cam.updateProjectionMatrix(); cam.lookAt(camT); cam.updateMatrixWorld(); }
let yawC = 0, fovC = 60, rollC = 0, heightC = 0, dogC = 0;
function chaseCam(dt, p, inp) {
  const road = at(p.s + clamp(p.v, 2, 12) * 0.9, {}).h, mv = p.h + wrapPi(road - p.h) * 0.42, port = cam.aspect < 0.8, fin = smooth(0.4, 3.4, finishT); if (camReset) { yawC = mv; heightC = p.y; rollC = 0; }
  yawC += wrapPi(mv - yawC) * (1 - Math.exp(-4.2 * dt)); heightC = damp(heightC, p.y, p.air ? 5 : 16, dt); const dog = ride.chases.active; dogC = damp(dogC, dog && dog.state === 'chase' && dog.gap > -1 && dog.gap < 12 ? clamp((dog.gap + 3.6 - 4.6) / 3.4, 0.35, 1) : 0, 1.8, dt); const dist = dogC * 3.3 + lerp(port ? 5.2 : 4.15, port ? 5.9 : 4.9, smooth(3, 13, p.v)) + (p.crash ? 1 : 0) + fin * 1.2, y = yawC + fin * 2.5, up = 1.95 + smooth(5, 13, p.v) * 0.12 + dogC * 1.05 + fin * -0.35, bx = p.x - Math.sin(y) * dist, bz = p.z - Math.cos(y) * dist, slope = clamp(p.slope, -0.12, 0.12);
  camP.set(bx, Math.max(heightC + up - slope * dist * 0.55, TR.height(bx, bz) + 0.55), bz); shake = Math.max(0, shake - dt * 1.6); const sh = shake * shake * 0.6, n = U.uTime.value * 38, rough = p.air ? 0 : p.v * 0.0004 * (ride.bike.surf === 'tar' ? 1 : 3); cam.position.copy(camP); cam.position.x += Math.sin(n) * sh + Math.sin(n * 0.7) * rough; cam.position.y += Math.sin(n * 1.3) * sh + Math.sin(n * 1.1) * rough;
  camT.set(p.x + Math.sin(y) * (3.4 - dogC * 2.6) * (1 - fin), heightC + 1.22 - dogC * 0.35 + slope * 2.4 + (port ? -0.25 : 0), p.z + Math.cos(y) * (3.4 - dogC * 2.6) * (1 - fin)); rollC = damp(rollC, p.lean * 0.13, 5, dt); fovC = damp(fovC, (port ? 72 : 58) + smooth(4, 14, p.v) * 13 - fin * 12, 3, dt); if (Math.abs(cam.fov - fovC) > 0.02) { cam.fov = fovC; cam.updateProjectionMatrix(); } cam.lookAt(camT); cam.rotateZ(-rollC); cam.updateMatrixWorld();
}
let drawn = 0;
function draw() { renderer.shadowMap.autoUpdate = tier !== 'low' || !(drawn++ & 1); /* low tier: shadows at half rate */ if (post) post.render(scene, cam); else { renderer.setRenderTarget(null); renderer.render(scene, cam); } }
function resize() { const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), want = Math.min(devicePixelRatio || 1, q.pr * (devicePixelRatio > 1.6 && !q.hq ? 1.25 : 1)), cap = Math.sqrt(q.maxPx / (w * h)), pr = Math.min(want, cap) * gov.scale; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); if (post) post.resize(w * pr, h * pr); cam.aspect = w / h; cam.updateProjectionMatrix(); }
/** Live quality change. Texture sizes stay as loaded; everything that costs time per frame changes. */
function useTier(t, riding) { if (t === tier && Boolean(TIERS[t].post) === Boolean(q.post)) return; tier = t; q = { ...TIERS[t], hq: q.hq, tex: q.tex, atlas: q.atlas }; if (riding && post) q.post = true; // dropping the image effects rebuilds every shader, so that waits until the ride is over
  if (q.post && !post) post = makePost(renderer, q); if (!q.post && post) post = null; if (post) post.setQuality(q); const tm = q.post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; if (renderer.toneMapping !== tm) { renderer.toneMapping = tm; } sky.setQuality(q); flora.setQuality(q); lastFlora = 1e9; resize(); }
function adapt(k) { if (k === 'down') { const i = ORDER.indexOf(tier); if (i <= 0) return false; useTier(ORDER[i - 1], true); store.set('tier', tier); gov.set(1); } resize(); return true; }
function restored() { clearTimeout(lostT); lost = false; sky.restore(); flora.bake(); if (post) post = makePost(renderer, q); resize(); lastFlora = 1e9; last = performance.now(); ui.shut(); if ((mode === 'ride' || mode === 'practice') && !ride.bike.done) ui.open('pause'); else if (ride.bike.done && mode === 'ride') ui.open('finish', { tally: ride.tally, score: ride.score }); gov.reset(); }
boot();
