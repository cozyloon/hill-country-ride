import test from 'node:test'; import assert from 'node:assert/strict';
const mem = new Map(); globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
const { makeBoard, cleanName } = await import('../js/leaderboard.js'); const { total } = await import('../js/score.js');
const tally = o => ({ distance: 1714, coconuts: 2, flags: 1, jumps: 3, escapes: 1, crashes: 0, caught: 0, finished: true, time: 270.5, ...o });
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

test('nicknames lose markup and control characters but keep Sinhala', () => { assert.equal(cleanName('  <b>Ka\u0000sun</b>  '), 'bKasunb'); assert.equal(cleanName('කසුන්'), 'කසුන්'); assert.equal(cleanName('x'.repeat(40)).length, 16); });
test('without Supabase, scores stay on the device in the right order', async () => {
  mem.clear(); const b = makeBoard({ url: '', key: '' }); await b.begin(); await b.submit('Slow', tally({ time: 299.9, jumps: 3 })); await b.submit('Fast', tally({ time: 299.2 })); const r = await b.submit('Low', tally({ crashes: 2 }));
  assert.equal(r.where, 'local'); assert.deepEqual(r.rows.map(x => x.name).sort(), ['Fast', 'Low', 'Slow']); assert.ok(r.rows.findIndex(x => x.name === 'Fast') < r.rows.findIndex(x => x.name === 'Slow')); assert.equal(r.me.name, 'Low'); assert.equal(r.score, total(tally({ crashes: 2 })));
});
test('online ride signs in once, takes a ticket and sends no score', async () => {
  mem.clear(); const calls = []; const b = makeBoard({ url: 'https://x.test/', key: 'pub', fetcher: async (u, o) => { calls.push([u, JSON.parse(o.body), o.headers]); if (u.includes('signup')) return reply(200, { access_token: 'A', refresh_token: 'R', expires_in: 3600, user: { id: 'u' } }); if (u.endsWith('start_ride')) return reply(200, 'ticket'); if (u.endsWith('submit_ride')) return reply(200, { score: 9, improved: true }); return reply(200, { rows: [], me: { rank: 3 } }); } });
  await b.begin(); const r = await b.submit('Kasun', tally()); assert.equal(r.where, 'online'); assert.equal(r.me.rank, 3); assert.equal(calls.filter(c => c[0].includes('signup')).length, 1); const s = calls.find(c => c[0].endsWith('submit_ride')); assert.equal(s[1].p_ride, 'ticket'); assert.equal(s[1].p_time_ms, 270500); assert.ok(!('p_score' in s[1])); assert.equal(s[2].authorization, 'Bearer A');
});
test('an expired sign-in is refreshed and the call repeated', async () => {
  mem.clear(); let first = true; const seen = []; const b = makeBoard({ url: 'https://x.test', key: 'pub', fetcher: async u => { seen.push(u); if (u.includes('/auth/')) return reply(200, { access_token: 'B' + seen.length, refresh_token: 'R', expires_in: 3600 }); if (first) { first = false; return reply(401, { message: 'JWT expired' }); } return reply(200, { rows: [], me: null }); } });
  assert.equal((await b.top()).where, 'online'); assert.ok(seen.some(u => u.includes('refresh_token')));
});
test('if the server fails the score is still kept on the device', async () => {
  mem.clear(); const b = makeBoard({ url: 'https://x.test', key: 'pub', fetcher: async () => { throw new Error('offline'); } }); await b.begin(); const r = await b.submit('Kasun', tally()); assert.equal(r.where, 'local'); assert.ok(r.error); assert.equal(r.rows.length, 1);
});
