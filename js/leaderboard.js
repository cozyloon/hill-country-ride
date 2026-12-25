// Leaderboard: Supabase over plain fetch (anonymous sign-in, two server functions), or localStorage when it is not configured.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { rank, total } from './score.js';

const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('hcr.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('hcr.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
export { store };
export const cleanName = s => String(s || '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);

export function makeBoard({ url = SUPABASE_URL, key = SUPABASE_KEY, fetcher = (...a) => fetch(...a) } = {}) {
  const online = Boolean(url && key); let session = store.get('session', null), ride = null;
  const call = async (path, body, token) => {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
    try {
      const r = await fetcher(url.replace(/\/$/, '') + path, { method: 'POST', signal: ctl.signal, headers: { apikey: key, 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body || {}) });
      const j = await r.json().catch(() => null); if (!r.ok) throw Object.assign(new Error(j?.message || j?.msg || j?.error_description || 'HTTP ' + r.status), { status: r.status }); return j;
    } finally { clearTimeout(t); }
  };
  const keep = s => { session = { access: s.access_token, refresh: s.refresh_token, until: Date.now() + (s.expires_in - 60) * 1000, id: s.user?.id }; store.set('session', session); return session.access; };
  let signing = null;
  const token = () => (session && session.until > Date.now() ? Promise.resolve(session.access) : signing || (signing = (async () => {
    try { if (session?.refresh) { try { return keep(await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh })); } catch (e) { if (!e.status) throw e; } } return keep(await call('/auth/v1/signup', { data: {} })); } finally { signing = null; }
  })()));
  const rpc = async (fn, args) => { try { return await call('/rest/v1/rpc/' + fn, args, await token()); } catch (e) { if (e.status !== 401) throw e; session = session && { ...session, until: 0 }; return call('/rest/v1/rpc/' + fn, args, await token()); } };
  const local = { list: () => store.get('board', []).sort(rank), top() { const l = local.list(); return { where: 'local', rows: l.slice(0, 20).map((r, i) => ({ ...r, rank: i + 1 })), me: l.map((r, i) => ({ ...r, rank: i + 1 })).find(r => r.mine) || null }; },
    submit(name, tally) { const l = store.get('board', []).map(r => ({ ...r, mine: false })), row = { name, score: total(tally), time: Math.round(tally.time * 1000), finished: tally.finished, mine: true, at: Date.now() }; l.push(row); l.sort(rank); store.set('board', l.slice(0, 100)); return { ...local.top(), score: row.score, best: true }; } };
  return {
    online,
    /** Ask the server for a ride ticket; it notes the start time so impossible times can be refused. */
    async begin() { ride = null; if (!online) return; try { ride = await rpc('start_ride'); } catch { /* scores fall back to this device */ } },
    async top() { if (!online) return local.top(); try { const r = await rpc('get_leaderboard'); return { where: 'online', rows: r.rows, me: r.me }; } catch (e) { return { ...local.top(), error: e.message }; } },
    async submit(name, t) {
      name = cleanName(name); if (name.length < 2) throw new Error('Use at least 2 letters or numbers.'); store.set('name', name); if (!online) return local.submit(name, t);
      const args = { p_ride: ride, p_nickname: name, p_distance: Math.floor(t.distance), p_coconuts: t.coconuts, p_flags: t.flags, p_jumps: t.jumps, p_escapes: t.escapes, p_crashes: t.crashes, p_caught: t.caught, p_finished: t.finished, p_time_ms: Math.round(t.time * 1000) };
      try { if (!ride) throw new Error('This ride started offline.'); const r = await rpc('submit_ride', args); ride = null; const b = await this.top(); return { ...b, score: r.score, best: r.improved }; } catch (e) { return { ...local.submit(name, t), error: e.message }; }
    },
  };
}
