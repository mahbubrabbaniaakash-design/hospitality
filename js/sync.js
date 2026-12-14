/* sync.js — sign-in and two-way sync with Supabase (plain fetch, no library). The app keeps working offline. */
'use strict';
App.sync = (() => {
  const KEY = 'fmes.session';
  let session = null;
  const reload = () => { try { session = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {} };
  reload();
  window.addEventListener('storage', e => { if (e.key === KEY) reload(); });   // signed in/out or refreshed in another tab
  const state = { busy: false, error: '', pending: 0, last: 0, dirtyView: false };
  const store = () => { try { session ? localStorage.setItem(KEY, JSON.stringify(session)) : localStorage.removeItem(KEY); } catch (e) {} };
  App.db.hooks.tracking = () => !!session;   // an expired sign-in keeps queueing until the same person signs in again

  const fail = (status, code, message) => Object.assign(new Error(message || code), { status, code });
  const call = async (path, o) => {
    o = o || {};
    const headers = Object.assign({ apikey: App.CLOUD.key }, o.headers);
    if (o.auth !== false) headers.Authorization = 'Bearer ' + (await token());
    let body = o.body;
    if (body && !(body instanceof Blob)) { body = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    let r;
    try { r = await fetch(App.CLOUD.url + path, { method: o.method || 'GET', headers, body, signal: AbortSignal.timeout(o.timeout || 30000) }); }
    catch (e) { throw fail(0, 'network'); }
    if (!r.ok) {
      let j = {}; try { j = await r.json(); } catch (e) {}
      throw fail(r.status, j.error_code || j.error || j.code || String(r.status), j.msg || j.message || j.error_description);
    }
    if (o.blob) return r.blob();
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
  const keep = (j, extra) => { session = Object.assign({}, session, { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000, user: { id: j.user.id, email: j.user.email }, expired: false }, extra); store(); };
  const token = async () => {
    reload();   // another tab may already have rotated the refresh token
    if (!session || session.expired) throw fail(401, 'signed_out');
    if (Date.now() < session.expires_at - 60000) return session.access_token;
    try { keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: session.refresh_token } })); }
    catch (e) { if (e.status >= 400 && e.status < 500 && e.status !== 429) { session.expired = true; store(); } throw e; }
    return session.access_token;
  };

  const explain = e => {
    if (e.code === 'network') return L('No internet connection', 'ইন্টারনেট সংযোগ নেই');
    if (e.code === 'invalid_credentials' || e.code === 'invalid_grant') return L('Wrong email or password', 'ইমেইল বা পাসওয়ার্ড ভুল');
    if (e.code === 'code') return L('The code is wrong, used or expired', 'কোডটি ভুল, ব্যবহৃত বা মেয়াদোত্তীর্ণ');
    if (e.code === 'not_member') return L('This account has no access to the family records', 'এই অ্যাকাউন্টের পারিবারিক হিসাবে অনুমতি নেই');
    if (e.code === 'password' || e.code === 'weak_password') return L('Choose a stronger password (8+ characters)', 'আরও শক্ত পাসওয়ার্ড দিন (কমপক্ষে ৮ অক্ষর)');
    if (e.code === 'input') return L('Check the email, password (8+ characters) and code', 'ইমেইল, পাসওয়ার্ড (৮+ অক্ষর) ও কোড যাচাই করুন');
    if (e.code === 'signed_out' || e.status === 401) return L('Please sign in again', 'আবার লগইন করুন');
    if (e.status === 429) return L('Too many attempts, wait a minute', 'অনেকবার চেষ্টা হয়েছে, এক মিনিট অপেক্ষা করুন');
    if (e.status >= 500 || e.status === 540) return L('Server unavailable. A free project pauses after a week without use.', 'সার্ভার পাওয়া যাচ্ছে না। ফ্রি প্রজেক্ট এক সপ্তাহ অব্যবহৃত থাকলে বন্ধ হয়ে যায়।');
    return e.message || e.code;
  };

  const membership = async () => {
    const rows = await call('/rest/v1/members?select=user_id,email,role&order=created_at');
    const me = rows.find(m => m.user_id === session.user.id);
    if (!me) throw fail(403, 'not_member');
    session.role = me.role; store();
    return rows;
  };

  /* ---------- pull ---------- */
  const MIME = /^(image\/(jpeg|png)|application\/pdf)$/;
  const applyPage = async rows => {
    const pending = new Map((await App.db.all('outbox')).map(x => [x.id, x]));
    const ops = []; let changed = 0;
    for (const row of rows) {
      if (!App.STORES.includes(row.store)) continue;
      const key = row.store + '|' + row.id, mine = pending.get(key);
      if (mine && mine.at > row.updated_at) continue;   // our newer change will be pushed
      const known = App.db.stamps.get(key) || 0;
      if (mine) ops.push({ type: 'del', store: 'outbox', id: key });
      else if (known === row.updated_at) continue;      // our own change coming back
      if (row.deleted) ops.push({ type: 'del', store: row.store, id: row.id });
      else {
        const value = Object.assign({}, row.data, { id: row.id });
        if (row.store === 'files') {
          let blob;
          try { blob = await call('/storage/v1/object/authenticated/files/' + encodeURIComponent(row.id), { blob: true, timeout: 120000 }); }
          catch (e) { if (e.status === 400 || e.status === 404) continue; throw e; }
          value.type = MIME.test(value.type) ? value.type : 'application/octet-stream';
          value.blob = new Blob([blob], { type: value.type });
        }
        ops.push({ type: 'put', store: row.store, value });
      }
      ops.push({ type: 'put', store: 'stamps', value: { id: key, at: row.updated_at } });
      App.db.stamps.set(key, row.updated_at); changed++;
    }
    await App.db.batch(ops, { local: true });
    return changed;
  };
  const pull = async () => {
    let since = ((await App.db.get('stamps', '__rev')) || {}).at || 0, changed = 0;
    for (;;) {
      const rows = await call(`/rest/v1/records?select=store,id,data,deleted,updated_at,rev&rev=gt.${since}&order=rev.asc&limit=200`);
      if (!rows.length) break;
      changed += await applyPage(rows);
      since = rows[rows.length - 1].rev;
      await App.db.batch([{ type: 'put', store: 'stamps', value: { id: '__rev', at: since } }], { local: true });
    }
    return changed;
  };

  /* ---------- push ---------- */
  const settle = async sent => {   // forget queue entries unless they were edited again while uploading
    const now = new Map((await App.db.all('outbox')).map(x => [x.id, x.at]));
    await App.db.batch(sent.filter(x => now.get(x.id) === x.at).map(x => ({ type: 'del', store: 'outbox', id: x.id })), { local: true });
  };
  const upsert = rows => call('/rest/v1/records?on_conflict=store,id', { method: 'POST', body: rows, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
  const push = async () => {
    const queue = (await App.db.all('outbox')).sort((a, b) => (b.store === 'files') - (a.store === 'files') || a.at - b.at);
    let rows = [], sent = [];
    const flush = async () => { if (rows.length) await upsert(rows); if (sent.length) await settle(sent); rows = []; sent = []; };
    for (const q of queue) {
      const value = q.deleted ? null : await App.db.get(q.store, q.rid);
      if (!q.deleted && !value) { sent.push(q); continue; }
      let data = value;
      if (q.store === 'files' && value) {
        await call('/storage/v1/object/files/' + encodeURIComponent(q.rid), { method: 'POST', body: value.blob, headers: { 'x-upsert': 'true', 'Content-Type': value.type }, timeout: 120000 });
        data = { id: value.id, name: value.name, type: value.type, size: value.size, created: value.created };
      }
      rows.push({ store: q.store, id: q.rid, data, deleted: q.deleted, updated_at: q.at });
      sent.push(q);
      if (q.store === 'files' && q.deleted) { try { await call('/storage/v1/object/files/' + encodeURIComponent(q.rid), { method: 'DELETE' }); } catch (e) { if (e.code === 'network') throw e; } }
      if (rows.length >= 100) await flush();
    }
    await flush();
  };

  /* ---------- the sync cycle ---------- */
  const refreshView = () => {
    const el = document.activeElement, typing = el && /INPUT|SELECT|TEXTAREA/.test(el.tagName) && el.closest('#view, .modal');
    if (typing || $('.modal form') || $('#pform') || $('#lock') || $('#rf')) { state.dirtyView = true; return; }
    state.dirtyView = false; App.render();
  };
  const paint = async () => { state.pending = session ? (await App.db.keys('outbox')).length : 0; App.paintStatus(); };
  let running = null, again = false, timer;
  const cycle = async () => {
    state.busy = true; await paint();
    try {
      await membership();
      let changed = await pull();
      await push();
      changed += await pull();
      state.error = ''; state.last = Date.now();
      if (changed) { App.settings.lastSaved = Date.now(); App.saveSettings(); refreshView(); }
    } catch (e) { state.error = explain(e); if (e.code !== 'network') console.warn('sync', e.code, e.message); }
    finally { state.busy = false; await paint(); }
  };
  /* Never two syncs at once, even across tabs. */
  const run = () => {
    if (!session || session.expired || !navigator.onLine) return paint();
    if (running) { again = true; return running; }
    const job = navigator.locks ? () => navigator.locks.request('fmes-sync', cycle) : cycle;
    running = job().finally(() => { running = null; if (App.channel) App.channel.postMessage('synced'); if (again) { again = false; schedule(300); } });
    return running;
  };
  const schedule = ms => { if (!session) return; clearTimeout(timer); timer = setTimeout(run, ms == null ? 800 : ms); paint(); };

  /* ---------- account ---------- */
  const localCount = () => Object.keys(App.MODULES).reduce((n, m) => n + App.data[m].filter(r => !r.demo).length, 0);
  /* First connection of this device: drop demo data, then queue everything here. Newer cloud data still wins. */
  const link = async () => {
    const demo = [];
    Object.keys(App.MODULES).forEach(m => App.data[m].filter(r => r.demo).forEach(r => demo.push({ type: 'del', store: m, id: r.id })));
    await App.db.batch(demo.concat([{ type: 'clear', store: 'outbox' }, { type: 'clear', store: 'stamps' }]), { local: true });
    App.db.stamps.clear();
    const queue = [];
    for (const s of App.STORES) {
      const list = s === 'files' ? await App.db.all('files') : App.data[s];
      list.filter(r => !r.demo).forEach(r => { const id = s + '|' + r.id, at = r.updated || r.at || r.created || 1; queue.push({ type: 'put', store: 'outbox', value: { id, store: s, rid: r.id, deleted: false, at } }, { type: 'put', store: 'stamps', value: { id, at } }); App.db.stamps.set(id, at); });
    }
    await App.db.batch(queue, { local: true });
  };
  const signIn = async (email, password, confirmUpload) => {
    const j = await call('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: { email: email.trim(), password } });
    const previous = session;
    const same = previous && previous.user.id === j.user.id;
    session = null; keep(j);
    try { await membership(); } catch (e) { session = previous; store(); throw e; }
    if (!same) {
      if (localCount() && confirmUpload && !(await confirmUpload(localCount()))) { session = previous; store(); return false; }
      await link();
    }
    run();
    return true;
  };
  const join = (email, password, code) => call('/functions/v1/join', { method: 'POST', auth: false, body: { email: email.trim(), password, code } });
  const signOut = async wipe => {
    try { await call('/auth/v1/logout', { method: 'POST' }); } catch (e) {}
    session = null; store(); state.error = '';
    const ops = [{ type: 'clear', store: 'outbox' }, { type: 'clear', store: 'stamps' }];
    if (wipe) App.STORES.forEach(s => ops.push({ type: 'clear', store: s }));
    await App.db.batch(ops, { local: true }); App.db.stamps.clear(); await paint();
  };
  const invite = email => call('/rest/v1/rpc/create_invite', { method: 'POST', body: { member_email: email } });
  const removeMember = id => call('/rest/v1/rpc/remove_member', { method: 'POST', body: { member_id: id } });
  const changePassword = password => call('/auth/v1/user', { method: 'PUT', body: { password } });

  const statusText = () => {
    if (!session) return L('Saved on this device only', 'শুধু এই ডিভাইসে সংরক্ষিত');
    if (session.expired) return L('⚠ Sign in again to sync', '⚠ সিঙ্কের জন্য আবার লগইন করুন');
    const wait = state.pending ? L(` · ${state.pending} waiting`, ` · ${num(state.pending)}টি অপেক্ষায়`) : '';
    if (!navigator.onLine) return L('☁ Offline', '☁ অফলাইন') + wait;
    if (state.busy) return L('☁ Syncing…', '☁ সিঙ্ক হচ্ছে…');
    if (state.error) return '⚠ ' + state.error + wait;
    return (state.pending ? '☁ ' + L('Not synced yet', 'এখনো সিঙ্ক হয়নি') : '☁ ' + L('Synced', 'সিঙ্ক হয়েছে') + ' ✓') + wait;
  };
  const start = () => {
    window.addEventListener('online', () => schedule(200)); window.addEventListener('offline', paint);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(200); });
    setInterval(() => { if (!document.hidden) run(); if (state.dirtyView) refreshView(); }, 30000);
    paint(); schedule(100);
  };
  return { start, run, schedule, signIn, join, signOut, invite, removeMember, changePassword, members: membership, statusText, explain, state, get session() { return session; } };
})();
