/* db.js — IndexedDB with an in-memory cache. Every write is committed immediately.
   While an account is connected, each change is also queued in 'outbox' (same transaction) for cloud sync. */
'use strict';
App.DB_NAME = 'fmes-db';
App.STORES = ['meta', 'hospitals', 'admissions', 'stays', 'doctors', 'visits', 'medicines', 'expenses', 'tips', 'transport', 'food', 'others', 'contributions', 'loans', 'repayments', 'receivables', 'collections', 'documents', 'files', 'audit'];
App.data = {};   // cache of every store except 'files' (blobs stay on disk)

App.db = (() => {
  let db;
  const stamps = new Map();   // newest change time known per record, so a slow device clock cannot lose an edit
  const hooks = { tracking: () => false };
  const SYNC = ['outbox', 'stamps'];
  const open = () => new Promise((res, rej) => {
    const rq = indexedDB.open(App.DB_NAME, 2);
    rq.onupgradeneeded = () => App.STORES.concat(SYNC).forEach(s => { if (!rq.result.objectStoreNames.contains(s)) rq.result.createObjectStore(s, { keyPath: 'id' }); });
    rq.onsuccess = () => { db = rq.result; db.onversionchange = () => db.close(); res(); };
    rq.onerror = () => rej(rq.error);
    rq.onblocked = () => rej(new Error('Database blocked by another tab. Close other tabs of this app.'));
  });
  const request = (store, fn) => new Promise((res, rej) => { const r = fn(db.transaction(store).objectStore(store)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const all = store => request(store, s => s.getAll());
  const get = (store, id) => request(store, s => s.get(id));
  /* One transaction for a list of operations: all succeed or none do.
     opts.local = true: apply only on this device (used by sync itself and by sign-out). */
  const batch = async (ops, opts) => {
    if (!ops.length) return;
    const track = !(opts && opts.local) && hooks.tracking();
    const cleared = {};
    if (track) for (const o of ops) if (o.type === 'clear' && !SYNC.includes(o.store)) cleared[o.store] = await request(o.store, s => s.getAllKeys());
    const queued = [];
    await new Promise((res, rej) => {
      const names = new Set(ops.map(o => o.store));
      if (track) SYNC.forEach(s => names.add(s));
      const tx = db.transaction([...names], 'readwrite');
      const queue = (store, rid, deleted) => {
        const key = store + '|' + rid, at = Math.max(Date.now(), (stamps.get(key) || 0) + 1);
        tx.objectStore('outbox').put({ id: key, store, rid, deleted, at });
        tx.objectStore('stamps').put({ id: key, at });
        queued.push([key, at]);
      };
      ops.forEach(o => {
        const s = tx.objectStore(o.store);
        if (o.type === 'put') s.put(o.value); else if (o.type === 'del') s.delete(o.id); else s.clear();
        if (!track || SYNC.includes(o.store)) return;
        if (o.type === 'clear') cleared[o.store].forEach(id => queue(o.store, id, true));
        else queue(o.store, o.type === 'put' ? o.value.id : o.id, o.type === 'del');
      });
      tx.oncomplete = () => res();
      tx.onerror = tx.onabort = () => rej(tx.error || new Error('Save failed'));
    });
    queued.forEach(([k, at]) => stamps.set(k, at));
    ops.forEach(o => {
      if (o.store === 'files' || SYNC.includes(o.store)) return;
      const list = App.data[o.store];
      if (o.type === 'clear') { list.length = 0; return; }
      const id = o.type === 'put' ? o.value.id : o.id;
      const i = list.findIndex(r => r.id === id);
      if (o.type === 'del') { if (i > -1) list.splice(i, 1); }
      else if (i > -1) list[i] = o.value; else list.push(o.value);
    });
  };
  const loadAll = async () => {
    for (const s of App.STORES) App.data[s] = s === 'files' ? [] : await all(s);
    stamps.clear(); (await all('stamps')).forEach(x => stamps.set(x.id, x.at));
  };
  const keys = store => request(store, s => s.getAllKeys());
  return { open, batch, all, get, keys, loadAll, stamps, hooks };
})();
