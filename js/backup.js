/* backup.js — JSON backup (optionally encrypted), restore, integrity check and PIN lock. */
'use strict';
App.backup = (() => {
  const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const derive = async (secret, salt, usage, algo) => {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey', 'deriveBits']);
    const p = { name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' };
    return algo === 'bits' ? crypto.subtle.deriveBits(p, base, 256) : crypto.subtle.deriveKey(p, base, { name: 'AES-GCM', length: 256 }, false, [usage]);
  };
  const create = async password => {
    const stores = {};
    for (const s of App.STORES) stores[s] = await App.db.all(s);
    stores.files = await Promise.all(stores.files.map(async f => ({ id: f.id, name: f.name, type: f.type, size: f.size, created: f.created, data: b64(await f.blob.arrayBuffer()) })));
    let text = JSON.stringify({ app: 'fmes', format: 1, version: App.VERSION, exported: new Date().toISOString(), stores });
    if (password) {
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derive(password, salt, 'encrypt'), new TextEncoder().encode(text));
      text = JSON.stringify({ app: 'fmes', encrypted: true, salt: b64(salt), iv: b64(iv), data: b64(data) });
    }
    return text;
  };
  const save = async password => {
    const text = await create(password);
    App.export.download(new Blob([text], { type: 'application/json' }), `family-medical-backup-${todayISO()}-${nowTime().replace(':', '')}${password ? '-encrypted' : ''}.json`);
    App.settings.lastBackup = Date.now(); App.settings.changes = 0; App.saveSettings();
  };
  /* Parse and validate completely before touching the database. */
  const read = async (text, password) => {
    let o;
    try { o = JSON.parse(text); } catch (e) { throw new Error(L('This is not a valid JSON file.', 'এটি সঠিক JSON ফাইল নয়।')); }
    if (!o || o.app !== 'fmes') throw new Error(L('This file is not a backup from this application.', 'এই ফাইলটি এই অ্যাপের ব্যাকআপ নয়।'));
    if (o.encrypted) {
      if (!password) throw new Error(L('This backup is encrypted. Enter its password.', 'ব্যাকআপটি এনক্রিপ্টেড। পাসওয়ার্ড দিন।'));
      try {
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, await derive(password, unb64(o.salt), 'decrypt'), unb64(o.data));
        o = JSON.parse(new TextDecoder().decode(plain));
      } catch (e) { throw new Error(L('Wrong password or damaged file.', 'ভুল পাসওয়ার্ড অথবা ফাইল নষ্ট।')); }
    }
    const bad = () => new Error(L('Backup file is damaged or incomplete.', 'ব্যাকআপ ফাইলটি নষ্ট বা অসম্পূর্ণ।'));
    if (!o.stores || typeof o.stores !== 'object' || o.format !== 1) throw bad();
    for (const s of App.STORES) {
      const list = o.stores[s] || [];
      if (!Array.isArray(list) || list.some(r => !r || typeof r.id !== 'string' || !/^[\w-]+$/.test(r.id))) throw bad();
      o.stores[s] = list;
    }
    try { o.stores.files = o.stores.files.map(f => ({ id: f.id, name: String(f.name), type: /^(image\/(jpeg|png)|application\/pdf)$/.test(f.type) ? f.type : 'application/octet-stream', size: f.size, created: f.created, blob: new Blob([unb64(f.data)], { type: /^(image\/(jpeg|png)|application\/pdf)$/.test(f.type) ? f.type : 'application/octet-stream' }) })); }
    catch (e) { throw bad(); }
    return o;
  };
  const restore = async (o, mode) => {
    const ops = [];
    for (const s of App.STORES) {
      if (mode === 'replace') { ops.push({ type: 'clear', store: s }); o.stores[s].forEach(r => ops.push({ type: 'put', store: s, value: r })); }
      else {
        const have = new Map((await App.db.all(s)).map(r => [r.id, r]));
        o.stores[s].forEach(r => { const cur = have.get(r.id); if (!cur || (r.updated || 0) > (cur.updated || 0)) ops.push({ type: 'put', store: s, value: r }); });
      }
    }
    await App.db.batch(ops);   /* a single transaction: either everything is restored or nothing changes */
    await App.db.loadAll();
    App.settings.lastSaved = Date.now(); App.saveSettings();
    return ops.filter(x => x.type === 'put').length;
  };

  const integrity = async () => {
    const d = App.data, C = App.calc, issues = [], add = (en, bn) => issues.push(L(en, bn));
    const files = await App.db.all('files'), fileIds = new Set(files.map(f => f.id)), used = new Set(), txn = new Map();
    Object.entries(App.MODULES).forEach(([mod, def]) => d[mod].forEach(r => {
      const tag = `${L(def.en, def.bn)} ${r.id}`;
      def.fields.forEach(f => {
        if (f.type === 'ref' && r[f.k] && !d[f.ref].some(x => x.id === r[f.k])) add(`${tag}: broken link (${f.en})`, `${tag}: ভাঙা সংযোগ (${f.bn})`);
        if (f.type === 'date' && r[f.k] && parseDate(String(r[f.k]).split('-').reverse().join('-')) === null) add(`${tag}: invalid date`, `${tag}: ভুল তারিখ`);
        if (f.money && r[f.k] !== '' && r[f.k] != null && !(Number(r[f.k]) >= 0)) add(`${tag}: invalid amount`, `${tag}: ভুল টাকার অঙ্ক`);
      });
      if (r.txnId) { if (txn.has(r.txnId)) add(`Duplicate transaction ID ${r.txnId}`, `একই ট্রানজেকশন আইডি দুইবার: ${r.txnId}`); txn.set(r.txnId, 1); }
      (r.attachments || []).forEach(a => { used.add(a.id); if (!fileIds.has(a.id)) add(`${tag}: file "${a.name}" is missing`, `${tag}: "${a.name}" ফাইলটি নেই`); });
    }));
    d.loans.forEach(l => { if (C.loanBalance(l) < 0) add(`Loan from ${l.name} is over-repaid`, `${l.name}-এর ঋণ বেশি পরিশোধ দেখাচ্ছে`); });
    d.receivables.forEach(r => { if (C.recvBalance(r) < 0) add(`Receivable of ${r.name} is over-collected`, `${r.name}-এর পাওনা বেশি আদায় দেখাচ্ছে`); });
    return { issues, orphans: files.filter(f => !used.has(f.id)).map(f => f.id), records: Object.keys(App.MODULES).reduce((a, m) => a + d[m].length, 0), files: files.length };
  };

  const pinHash = async (pin, salt) => b64(await derive(pin, unb64(salt), null, 'bits'));
  const setPin = async pin => {
    if (!pin) { App.settings.pinHash = App.settings.pinSalt = null; }
    else { App.settings.pinSalt = b64(crypto.getRandomValues(new Uint8Array(16))); App.settings.pinHash = await pinHash(pin, App.settings.pinSalt); }
    App.saveSettings();
  };
  const checkPin = async pin => (await pinHash(pin, App.settings.pinSalt)) === App.settings.pinHash;
  return { create, save, read, restore, integrity, setPin, checkPin };
})();
