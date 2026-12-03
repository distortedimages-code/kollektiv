// KOLLEKTIV — where the jams live: Supabase (the versions in Postgres through security-definer functions, the samples in
// Storage, a realtime channel a jam for who is there and what was just sent). Without it (offline, or not configured),
// the jams stay in this browser (localStorage).
import { createClient } from '../vendor/supabase.js';

export const CONFIG = {
  url: 'https://xfdgyyphdzedktgjanyb.supabase.co',
  key: 'sb_publishable_R603g9wimi_V8toiFrWPYA_3ZftLElT',
  bucket: 'kv-samples',
};

let sb = null;
// (?local: this browser only, for testing without the network)
const LOCAL = typeof location !== 'undefined' && new URLSearchParams(location.search).has('local');
if (!LOCAL) try { sb = createClient(CONFIG.url, CONFIG.key, { auth: { persistSession: false, autoRefreshToken: false } }); } catch (e) { sb = null; }
export const online = () => !!sb;

// ---- this browser's copy (the fallback, and what was last opened)
const LK = 'kollektiv.local.';
const lget = (k, d) => { try { const v = localStorage.getItem(LK + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const lset = (k, v) => { try { localStorage.setItem(LK + k, JSON.stringify(v)); } catch (e) {} };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));

async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message || String(error));
  return data;
}

export async function createProject(id, name, by) {
  if (sb) { try { await rpc('kv_create_project', { p_id: id, p_name: name, p_by: by }); return; } catch (e) { console.warn('create', e); throw e; } }
  lset('p.' + id, { id, name, created_by: by, created_at: new Date().toISOString() });
}

export async function getProject(id) {
  if (sb) return rpc('kv_get_project', { p_id: id });
  return lget('p.' + id, null);
}

export async function listVersions(id) {
  if (sb) return (await rpc('kv_list_versions', { p_id: id })) || [];
  return lget('v.' + id, []).map(({ state, ...v }) => v);
}

const stateCache = new Map();
export async function getVersion(vid, pid) {
  if (stateCache.has(vid)) return stateCache.get(vid);
  let s;
  if (sb) s = await rpc('kv_get_version', { p_id: vid });
  else s = (lget('v.' + pid, []).find(v => v.id === vid) || {}).state;
  if (s) stateCache.set(vid, s);
  return s;
}

export async function addVersion(pid, parent, author, color, note, summary, state) {
  let id;
  if (sb) id = await rpc('kv_add_version', { p_project: pid, p_parent: parent || null, p_author: author, p_color: color, p_note: note || null, p_summary: summary, p_state: state });
  else {
    id = uuid();
    const L = lget('v.' + pid, []);
    L.push({ id, parent_id: parent || null, author, color, note, summary, state, created_at: new Date().toISOString() });
    lset('v.' + pid, L);
  }
  stateCache.set(id, state);
  return id;
}

// ---- samples: by the hash of their content, so the same sound is stored once a jam
export async function uploadSample(pid, hash, blob) {
  const path = pid + '/' + hash + '.wav';
  if (!sb) return null;
  const { error } = await sb.storage.from(CONFIG.bucket).upload(path, blob, { contentType: 'audio/wav', upsert: false });
  if (error && !/exist|duplicate|409/i.test(error.message || '')) throw new Error(error.message);
  return sb.storage.from(CONFIG.bucket).getPublicUrl(path).data.publicUrl;
}

// ---- who is here, what was just sent
export function joinRoom(pid, me, { onVersion, onPeers }) {
  if (!sb) return { announce() {}, leave() {} };
  // (a key a page: the same person on two devices shows twice, as two places)
  const key = me.id + '-' + Math.random().toString(36).slice(2, 7);
  const ch = sb.channel('kv:' + pid, { config: { presence: { key }, broadcast: { self: false } } });
  ch.on('broadcast', { event: 'version' }, ({ payload }) => onVersion && onVersion(payload));
  ch.on('presence', { event: 'sync' }, () => {
    const st = ch.presenceState();
    const peers = Object.values(st).map(a => a[0]).filter(Boolean);
    onPeers && onPeers(peers);
  });
  ch.subscribe(status => { if (status === 'SUBSCRIBED') ch.track({ id: me.id, key, nick: me.nick, color: me.color, at: Date.now() }); });
  return {
    announce(v) { ch.send({ type: 'broadcast', event: 'version', payload: v }); },
    update(st) { ch.track({ id: me.id, nick: me.nick, color: me.color, at: Date.now(), ...st }); },
    leave() { try { sb.removeChannel(ch); } catch (e) {} },
  };
}

// ---- the jams this browser has opened (the home page lists them)
export const recent = () => lget('recent', []);
export function remember(id, name) {
  const L = recent().filter(r => r.id !== id);
  L.unshift({ id, name, at: Date.now() });
  lset('recent', L.slice(0, 20));
}
// a draft of unsent changes, a jam each
export const draft = id => lget('draft.' + id, null);
export const saveDraft = (id, d) => lset('draft.' + id, d);
export const clearDraft = id => { try { localStorage.removeItem(LK + 'draft.' + id); } catch (e) {} };
// (0.4.0) the jams whose welcome card is not to be shown again
export const welcomeOff = id => lget('nowelcome', []).includes(id);
export const setWelcomeOff = id => { const L = lget('nowelcome', []); if (!L.includes(id)) { L.push(id); lset('nowelcome', L.slice(-200)); } };
// the user's own REC quantise (1/16, 1/8, OFF)
export const quant = () => lget('quant', 1);
export const setQuant = q => lset('quant', q);
export const me = () => lget('me', null);
export const setMe = m => lset('me', m);
