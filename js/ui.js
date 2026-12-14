/* ui.js — toasts, dialogs, generated forms, record saving (with audit trail) and data tables. */
'use strict';
App.ui = (() => {
  const C = () => App.calc;
  const fl = f => L(f.en, f.bn);
  const title = mod => L(App.MODULES[mod].en, App.MODULES[mod].bn);

  const toast = (msg, type) => {
    const d = document.createElement('div'); d.className = 'toast ' + (type || 'ok'); d.textContent = msg;
    $('#toasts').appendChild(d); setTimeout(() => d.remove(), type === 'err' ? 6000 : 2800);
  };
  const modal = (heading, bodyHTML, wide) => {
    const wrap = document.createElement('div'); wrap.className = 'overlay';
    wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(heading)}"><header><h3>${esc(heading)}</h3><button class="x" type="button" aria-label="Close">×</button></header><div class="mbody">${bodyHTML}</div></div>`;
    document.body.appendChild(wrap);
    const prev = document.activeElement;
    const close = () => { wrap.remove(); document.removeEventListener('keydown', key); if (wrap.onclose2) wrap.onclose2(); if (prev && prev.focus) prev.focus(); };
    const key = e => { if (e.key === 'Escape' && wrap === $$('.overlay').pop()) close(); };
    document.addEventListener('keydown', key);
    $('.x', wrap).onclick = close;
    return { el: wrap, close };
  };
  const confirmBox = (msg, okText, danger) => new Promise(res => {
    const m = modal(L('Please confirm', 'নিশ্চিত করুন'), `<p class="pre">${esc(msg)}</p><div class="actions"><button type="button" class="btn ghost" data-v="0">${L('Cancel', 'বাতিল')}</button><button type="button" class="btn ${danger ? 'danger' : ''}" data-v="1">${esc(okText || L('Yes', 'হ্যাঁ'))}</button></div>`);
    let v = false; m.el.onclose2 = () => res(v);
    $$('[data-v]', m.el).forEach(b => b.onclick = () => { v = b.dataset.v === '1'; m.close(); });
  });

  /* ---------- values ---------- */
  const personNames = () => {
    const s = new Set(); const d = App.data;
    [['contributions', 'name'], ['loans', 'name'], ['receivables', 'name'], ['expenses', 'paidTo'], ['expenses', 'paidBy'], ['tips', 'staffName'], ['tips', 'paidBy'], ['others', 'paidTo'], ['doctors', 'name'], ['medicines', 'paidBy'], ['collections', 'receivedBy']]
      .forEach(([m, k]) => d[m].forEach(r => r[k] && s.add(r[k])));
    return [...s].sort();
  };
  const suggestions = kind => kind === 'person' ? personNames() : kind === 'pharmacy' ? [...new Set(App.data.medicines.map(r => r.pharmacy).filter(Boolean))] : [...new Set([...App.OPT.otherCat, ...App.data.others.map(r => r.category)])];
  const refOptions = f => App.data[f.ref].map(r => {
    let t = r.name;
    if (f.ref === 'loans') t = `${r.name} — ${fmtDate(r.date)} — ${L('balance', 'বাকি')} ${money(C().loanBalance(r))}`;
    if (f.ref === 'receivables') t = `${r.name} — ${L('balance', 'বাকি')} ${money(C().recvBalance(r))}`;
    return [r.id, t];
  });
  const display = (mod, f, r) => {
    const v = r[f.k];
    if (mod === 'medicines' && f.k === 'amount') return money(C().medTotal(r));
    if (mod === 'medicines' && f.k === 'paid') return money(C().medPaid(r));
    if (mod === 'stays' && f.k === 'totalCharge') return money(C().stayCharge(r));
    if (f.type === 'items') return (v || []).map(i => i.name).join(', ');
    if (f.type === 'files') return (r.attachments || []).length ? '📎 ' + num(r.attachments.length) : '';
    if (v === '' || v == null) return '';
    if (f.money) return money(v);
    if (f.type === 'date') return fmtDate(v);
    if (f.type === 'time') return fmtTime(v);
    if (f.type === 'select') return optLabel(f.opt, v);
    if (f.type === 'ref') return C().refName(f.ref, v);
    if (f.type === 'number') return num(v);
    return String(v);
  };

  /* ---------- form controls ---------- */
  const dateInput = (name, val, req) => `<span class="datebox"><input type="text" name="${name}" data-date inputmode="numeric" placeholder="DD-MM-YYYY" value="${esc(val ? val.split('-').reverse().join('-') : '')}" ${req ? 'required' : ''} autocomplete="off"><button type="button" class="cal" tabindex="-1" aria-label="${L('Pick date', 'তারিখ বাছুন')}">📅</button><input type="date" class="picker" tabindex="-1" aria-hidden="true"></span>`;
  const wireDates = root => $$('.datebox', root).forEach(box => {
    const t = $('[data-date]', box), p = $('.picker', box);
    $('.cal', box).onclick = () => { p.value = parseDate(t.value) || todayISO(); try { p.showPicker(); } catch (e) { p.focus(); p.click(); } };
    p.onchange = () => { if (p.value) { t.value = p.value.split('-').reverse().join('-'); t.dispatchEvent(new Event('input', { bubbles: true })); } };
  });
  const control = (f, v) => {
    const req = f.req ? 'required' : '', n = `name="${f.k}" id="f_${f.k}"`;
    if (f.type === 'textarea') return `<textarea ${n} rows="2" ${req}>${esc(v)}</textarea>`;
    if (f.type === 'date') return dateInput(f.k, v, f.req);
    if (f.type === 'select') return `<select ${n} ${req}>${f.def ? '' : '<option value="">—</option>'}${App.OPT[f.opt].map(o => `<option value="${esc(o.v)}" ${o.v === v ? 'selected' : ''}>${esc(L(o.en, o.bn))}</option>`).join('')}</select>`;
    if (f.type === 'ref') return `<select ${n} ${req}><option value="">—</option>${refOptions(f).map(([i, t]) => `<option value="${esc(i)}" ${i === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    if (f.type === 'number') return `<input ${n} type="number" min="0" step="any" inputmode="decimal" value="${esc(v)}" ${req} ${f.auto ? 'readonly' : ''}>`;
    if (f.suggest) return `<input ${n} type="text" list="dl_${f.k}" value="${esc(v)}" ${req} autocomplete="off"><datalist id="dl_${f.k}">${suggestions(f.suggest).map(s => `<option value="${esc(s)}">`).join('')}</datalist>`;
    return `<input ${n} type="${f.type === 'time' || f.type === 'tel' ? f.type : 'text'}" value="${esc(v)}" ${req} ${f.readonly ? 'readonly' : ''}>`;
  };
  const itemRow = i => `<tr>${App.ITEM_FIELDS.map(([k, en, bn, t]) => `<td data-l="${esc(L(en, bn))}"><input data-item="${k}" type="${t}" ${t === 'number' ? 'min="0" step="any"' : ''} value="${esc(i[k] == null ? '' : i[k])}" aria-label="${esc(L(en, bn))}"></td>`).join('')}<td class="r" data-line></td><td><button type="button" class="btn icon ghost" data-delrow aria-label="${L('Remove', 'বাদ দিন')}">✕</button></td></tr>`;

  const readFile = file => new Promise((res, rej) => {
    const ok = /\.(jpe?g|png|pdf)$/i.test(file.name) && /^(image\/(jpeg|png)|application\/pdf)$/.test(file.type);
    if (!ok) return rej(new Error(file.name + ': ' + L('only JPG, PNG or PDF', 'শুধু JPG, PNG বা PDF')));
    if (file.size > 10 * 1024 * 1024) return rej(new Error(file.name + ': ' + L('larger than 10 MB', '১০ MB এর বেশি')));
    res({ id: uid('F'), name: file.name, type: file.type, size: file.size, blob: file, created: Date.now() });
  });

  /* ---------- saving ---------- */
  const auditOp = (action, mod, before, after) => {
    const changes = [];
    const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
    keys.forEach(k => { if (['updated', 'created'].includes(k)) return; const a = before ? before[k] : undefined, b = after ? after[k] : undefined; if (JSON.stringify(a) !== JSON.stringify(b)) changes.push({ field: k, from: a == null ? '' : a, to: b == null ? '' : b }); });
    return { type: 'put', store: 'audit', value: { id: uid('AUD'), at: Date.now(), action, module: mod, recordId: (after || before).id, txnId: (after || before).txnId || '', changes } };
  };
  const afterWrite = () => {
    App.settings.lastSaved = Date.now(); App.settings.changes = (App.settings.changes || 0) + 1; App.saveSettings();
    App.paintStatus();
    if (App.channel) App.channel.postMessage('changed');
    App.sync.schedule();
  };
  const commit = async ops => { await App.db.batch(ops); afterWrite(); };

  const isDuplicate = (mod, rec) => {
    const key = r => {
      const amt = mod === 'medicines' ? C().medTotal(r) : Number(r.amount) || 0;
      if (!App.MODULES[mod].fields.some(f => f.k === 'amount')) return null;
      return [r.date, amt, (r.name || r.paidTo || r.pharmacy || r.staffName || r.item || r.doctorId || r.loanId || r.receivableId || r.from || '').toLowerCase().trim(), r.category || r.type || ''].join('|');
    };
    const k = key(rec);
    return k && App.data[mod].some(r => r.id !== rec.id && key(r) === k);
  };

  const validate = (mod, rec) => {
    const c = C();
    if (mod === 'repayments') {
      const loan = c.byId('loans', rec.loanId), own = App.data.repayments.find(x => x.id === rec.id);
      const bal = c.loanBalance(loan) + (own && own.loanId === rec.loanId ? Number(own.amount) : 0);
      if (paisa(rec.amount) > paisa(bal)) return L('Repayment is more than the remaining loan: ', 'পরিশোধ বাকি ঋণের চেয়ে বেশি: ') + money(bal);
      if (rec.date < loan.date) return L('Repayment date is before the loan date.', 'পরিশোধের তারিখ ঋণের তারিখের আগে।');
    }
    if (mod === 'collections') {
      const r = c.byId('receivables', rec.receivableId), own = App.data.collections.find(x => x.id === rec.id);
      const bal = c.recvBalance(r) + (own && own.receivableId === rec.receivableId ? Number(own.amount) : 0);
      if (paisa(rec.amount) > paisa(bal)) return L('Collection is more than the remaining balance: ', 'আদায় বাকি পাওনার চেয়ে বেশি: ') + money(bal);
    }
    if (mod === 'loans' && paisa(rec.amount) < paisa(c.repaid(rec.id))) return L('Loan cannot be less than what is already repaid.', 'ঋণ পরিশোধিত টাকার চেয়ে কম হতে পারে না।');
    if (mod === 'receivables' && paisa(rec.amount) < paisa(c.collected(rec.id))) return L('Amount due cannot be less than what is already collected.', 'পাওনা আদায়কৃত টাকার চেয়ে কম হতে পারে না।');
    if (mod === 'medicines' && !(rec.items || []).length) return L('Add at least one medicine with a name.', 'অন্তত একটি ওষুধের নাম দিন।');
    if (mod === 'medicines' && rec.paid !== '' && paisa(rec.paid) > paisa(rec.amount)) return L('Paid amount is more than the invoice total.', 'পরিশোধিত টাকা ইনভয়েসের চেয়ে বেশি।');
    if (rec.dischargeDate && rec.date && rec.dischargeDate < rec.date) return L('Discharge date is before admission.', 'ছাড়পত্রের তারিখ ভর্তির আগে।');
    if (rec.transferDate && rec.date && rec.transferDate < rec.date) return L('Transfer date is before admission.', 'স্থানান্তরের তারিখ ভর্তির আগে।');
    const amountField = App.MODULES[mod].fields.find(f => f.k === 'amount');
    if (amountField && !(rec.amount > 0)) return L('Amount must be greater than zero.', 'টাকার পরিমাণ শূন্যের বেশি হতে হবে।');
    return null;
  };

  const contributorId = (name, keep) => {
    const n = name.trim().toLowerCase(), hit = App.data.contributions.find(r => r.name.trim().toLowerCase() === n && r.contributorId && r.id !== keep);
    if (hit) return hit.contributorId;
    const max = App.data.contributions.reduce((m, r) => Math.max(m, +String(r.contributorId || '').replace(/\D/g, '') || 0), 0);
    return 'CON-' + String(max + 1).padStart(3, '0');
  };

  /* ---------- the generated add / edit form ---------- */
  const openForm = (mod, id, preset) => {
    const def = App.MODULES[mod];
    const old = id ? App.data[mod].find(r => r.id === id) : null;
    if (id && !old) return;
    const val = f => old ? (old[f.k] == null ? '' : old[f.k]) : preset && preset[f.k] != null ? preset[f.k] : f.def === 'today' ? todayISO() : f.def === 'now' ? nowTime() : f.def != null ? f.def : '';
    let keep = old ? (old.attachments || []).slice() : [], added = [];
    const body = def.fields.map(f => {
      let inner;
      if (f.type === 'items') {
        const rows = old && old.items && old.items.length ? old.items : [{ qty: 1 }];
        inner = `<table class="items"><thead><tr>${App.ITEM_FIELDS.map(x => `<th>${esc(L(x[1], x[2]))}</th>`).join('')}<th>${L('Line total', 'মোট')}</th><th></th></tr></thead><tbody>${rows.map(itemRow).join('')}</tbody></table><button type="button" class="btn ghost" data-addrow>+ ${L('Add medicine', 'ওষুধ যোগ করুন')}</button>`;
      } else if (f.type === 'files') inner = `<input type="file" data-files multiple accept=".jpg,.jpeg,.png,.pdf"><div class="chips" data-chips></div>`;
      else inner = control(f, val(f));
      const wide = ['textarea', 'items', 'files'].includes(f.type);
      return `<div class="field ${wide ? 'wide' : ''}"><label for="f_${f.k}">${esc(fl(f))}${f.req ? ' <b>*</b>' : ''}</label>${inner}${f.hint ? `<small>${esc(L(...f.hint))}</small>` : ''}</div>`;
    }).join('');
    const m = modal((old ? L('Edit: ', 'সম্পাদনা: ') : L('Add: ', 'নতুন: ')) + title(mod), `<form novalidate><div class="grid">${body}</div><p class="err" hidden></p><div class="actions"><button type="button" class="btn ghost" data-cancel>${L('Cancel', 'বাতিল')}</button><button class="btn" type="submit">${L('Save', 'সংরক্ষণ')}</button></div></form>`, true);
    const form = $('form', m.el);
    wireDates(form);
    $('[data-cancel]', form).onclick = m.close;

    const chips = () => {
      const box = $('[data-chips]', form); if (!box) return;
      box.innerHTML = keep.map((a, i) => `<span class="chip">📎 ${esc(a.name)} <button type="button" data-k="${i}">×</button></span>`).join('') + added.map((a, i) => `<span class="chip new">📎 ${esc(a.name)} <button type="button" data-a="${i}">×</button></span>`).join('');
      $$('[data-k]', box).forEach(b => b.onclick = () => { keep.splice(+b.dataset.k, 1); chips(); });
      $$('[data-a]', box).forEach(b => b.onclick = () => { added.splice(+b.dataset.a, 1); chips(); });
    };
    chips();
    const fin = $('[data-files]', form);
    if (fin) fin.onchange = async () => { for (const file of fin.files) { try { added.push(await readFile(file)); } catch (e) { toast(e.message, 'err'); } } fin.value = ''; chips(); };

    /* not form.elements[k]: a field called "item" would resolve to the collection's own item() method */
    const el = k => form.querySelector(`[name="${k}"]`);
    const readItems = () => $$('.items tbody tr', form).map(tr => { const o = {}; $$('[data-item]', tr).forEach(i => o[i.dataset.item] = i.type === 'number' ? (i.value === '' ? '' : Number(i.value)) : i.value.trim()); return o; }).filter(o => o.name);
    const recompute = changed => {
      if (mod === 'medicines') {
        $$('.items tbody tr', form).forEach(tr => { $('[data-line]', tr).textContent = money((+$('[data-item=qty]', tr).value || 0) * (+$('[data-item=price]', tr).value || 0)); });
        el('amount').value = sum(readItems(), i => (+i.qty || 0) * (+i.price || 0));
      }
      if (mod === 'transport') el('amount').value = sum([el('fare').value, el('extra').value], Number);
      if (mod === 'food' && changed && ['qty', 'unitPrice'].includes(changed.name) && el('unitPrice').value !== '') el('amount').value = paisa((+el('qty').value || 0) * (+el('unitPrice').value || 0)) / 100;
      if (mod === 'contributions' && !old) el('contributorId').value = el('name').value.trim() ? contributorId(el('name').value) : '';
    };
    form.addEventListener('input', e => recompute(e.target));
    const tbody = $('.items tbody', form);
    if (tbody) {
      $('[data-addrow]', form).onclick = () => { tbody.insertAdjacentHTML('beforeend', itemRow({ qty: 1 })); recompute(); };
      tbody.onclick = e => { if (e.target.closest('[data-delrow]')) { e.target.closest('tr').remove(); recompute(); } };
    }
    recompute();

    let busy = false;
    form.onsubmit = async e => {
      e.preventDefault();
      if (busy) return;
      const fail = msg => { const p = $('.err', form); p.textContent = msg; p.hidden = false; p.scrollIntoView({ block: 'nearest' }); };
      const rec = old ? Object.assign({}, old) : { id: uid(def.prefix), created: Date.now() };
      for (const f of def.fields) {
        if (f.type === 'items') { rec.items = readItems(); continue; }
        if (f.type === 'files') continue;
        let v = el(f.k).value.trim();
        if (f.type === 'date') { const d = parseDate(v); if (d === null) return fail(fl(f) + ': ' + L('write as DD-MM-YYYY', 'DD-MM-YYYY আকারে লিখুন')); v = d; }
        if (f.req && v === '') return fail(fl(f) + ' — ' + L('required', 'আবশ্যক'));
        if (f.type === 'number' && v !== '') { v = Number(v); if (!isFinite(v) || v < 0) return fail(fl(f) + ': ' + L('invalid number', 'সঠিক সংখ্যা দিন')); }
        rec[f.k] = v;
      }
      const attachNeeded = def.fields.find(f => f.type === 'files' && f.req);
      if (attachNeeded && !keep.length && !added.length) return fail(L('Attach at least one file.', 'অন্তত একটি ফাইল সংযুক্ত করুন।'));
      if (def.fields.some(f => f.type === 'files')) rec.attachments = keep.concat(added.map(a => ({ id: a.id, name: a.name, type: a.type, size: a.size })));

      /* A loan entered under "Money Received" is stored in the Loan register only, never as a gift. */
      let target = mod;
      if (mod === 'contributions' && rec.type === 'Loan') {
        if (old) return fail(L('To turn this into a loan, delete it and add it under Loan Management.', 'ঋণে বদলাতে এটি মুছে "ঋণ ব্যবস্থাপনা"-তে যোগ করুন।'));
        target = 'loans'; rec.id = uid('LON'); delete rec.type; delete rec.contributorId;
      }
      const problem = validate(target, rec);
      if (problem) return fail(problem);
      busy = true;
      try {
        if (isDuplicate(target, rec) && !(await confirmBox(L('A very similar entry already exists (same date, amount and person/category). Save anyway?', 'একই তারিখ, পরিমাণ ও ব্যক্তি/খাতের একটি এন্ট্রি আগে থেকেই আছে। তবুও সংরক্ষণ করবেন?'), L('Save anyway', 'তবুও সংরক্ষণ')))) return;
        if (mod === 'contributions' && target === mod && (!old || old.name !== rec.name)) rec.contributorId = contributorId(rec.name, rec.id);
        if (!rec.txnId && def.fields.some(f => f.k === 'amount')) rec.txnId = uid('TXN');
        rec.updated = Date.now();
        const ops = [{ type: 'put', store: target, value: rec }];
        added.forEach(a => ops.push({ type: 'put', store: 'files', value: a }));
        if (old) {
          (old.attachments || []).filter(a => !keep.some(k => k.id === a.id)).forEach(a => ops.push({ type: 'del', store: 'files', id: a.id }));
          ops.push(auditOp('edit', target, old, rec));
        }
        await commit(ops);
        m.close();
        toast(target !== mod ? L('Saved in the Loan register ✓', 'ঋণ খাতায় সংরক্ষিত ✓') : L('Saved automatically ✓', 'স্বয়ংক্রিয়ভাবে সংরক্ষিত ✓'));
        App.render();
      } catch (err) {
        fail(L('Could not save: ', 'সংরক্ষণ করা যায়নি: ') + (err && err.message || err));
      } finally { busy = false; }
    };
    const first = $('input:not([readonly]):not([type=file]),select', form); if (first && !old) first.focus();
  };

  const remove = async (mod, id) => {
    const rec = App.data[mod].find(r => r.id === id); if (!rec) return;
    const linked = [['loans', 'repayments', 'loanId'], ['receivables', 'collections', 'receivableId'], ['doctors', 'visits', 'doctorId']]
      .find(([p, c, k]) => p === mod && App.data[c].some(r => r[k] === id));
    const hospUse = mod === 'hospitals' && Object.keys(App.MODULES).some(x => App.data[x].some(r => r.hospitalId === id));
    if (linked || hospUse) return toast(L('Cannot delete: other records are linked to it. Delete or re-link those first.', 'মোছা যাবে না: অন্য রেকর্ড এর সাথে যুক্ত। আগে সেগুলো মুছুন বা বদলান।'), 'err');
    if (!(await confirmBox(L('Delete this record? This cannot be undone.', 'এই রেকর্ডটি মুছবেন? এটি আর ফেরানো যাবে না।'), L('Delete', 'মুছুন'), true))) return;
    const ops = [{ type: 'del', store: mod, id }, auditOp('delete', mod, rec, null)];
    (rec.attachments || []).forEach(a => ops.push({ type: 'del', store: 'files', id: a.id }));
    await commit(ops); toast(L('Deleted', 'মুছে ফেলা হয়েছে')); App.render();
  };

  const removeFile = async (mod, id, fileId) => {
    const rec = App.data[mod].find(r => r.id === id), a = rec && (rec.attachments || []).find(x => x.id === fileId); if (!a) return;
    const last = rec.attachments.length === 1 && App.MODULES[mod].fields.some(f => f.type === 'files' && f.req);
    if (last) return remove(mod, id);   /* a document entry cannot exist without a file */
    if (!(await confirmBox(L('Delete this file? The record itself stays.', 'এই ফাইলটি মুছবেন? মূল রেকর্ড থাকবে।') + '\n' + a.name, L('Delete', 'মুছুন'), true))) return;
    const next = Object.assign({}, rec, { attachments: rec.attachments.filter(x => x.id !== fileId), updated: Date.now() });
    await commit([{ type: 'put', store: mod, value: next }, { type: 'del', store: 'files', id: fileId }, auditOp('edit', mod, rec, next)]);
    toast(L('Deleted', 'মুছে ফেলা হয়েছে')); App.render();
  };

  const preview = async (atts) => {
    if (!atts || !atts.length) return;
    const m = modal(L('Documents', 'নথি'), '<div class="preview"></div>', true), box = $('.preview', m.el), urls = [];
    m.el.onclose2 = () => urls.forEach(URL.revokeObjectURL);
    for (const a of atts) {
      const f = await App.db.get('files', a.id);
      if (!f) { box.insertAdjacentHTML('beforeend', `<p class="err">${esc(a.name)}: ${L('file missing', 'ফাইল পাওয়া যায়নি')}</p>`); continue; }
      const u = URL.createObjectURL(f.blob); urls.push(u);
      box.insertAdjacentHTML('beforeend', `<figure>${a.type === 'application/pdf' ? `<iframe src="${u}" title="${esc(a.name)}"></iframe>` : `<img src="${u}" alt="${esc(a.name)}">`}<figcaption>${esc(a.name)} · ${num(Math.ceil(a.size / 1024))} KB · <a href="${u}" download="${esc(a.name)}">${L('Download', 'ডাউনলোড')}</a></figcaption></figure>`);
    }
  };

  /* ---------- tables ---------- */
  const exportButtons = () => `<span class="exp"><button class="btn ghost" data-x="xlsx">Excel</button><button class="btn ghost" data-x="pdf">PDF</button><button class="btn ghost" data-x="png">PNG</button><button class="btn ghost" data-x="jpg">JPEG</button><button class="btn ghost" data-x="print">${L('Print', 'প্রিন্ট')}</button></span>`;
  /* cfg: {id, title, columns:[{label, money, text(r), sort(r)}], rows, onEdit, onDelete, onFiles, extra(r), state} */
  const states = {};
  const table = (host, cfg) => {
    const st = states[cfg.id] || (states[cfg.id] = { q: '', sort: null, dir: -1, page: 1, sel: new Set(), scope: 'filtered' });
    host.innerHTML = `<div class="toolbar"><input type="search" class="q" placeholder="${L('Search in this list…', 'এই তালিকায় খুঁজুন…')}" value="${esc(st.q)}" aria-label="${L('Search', 'খুঁজুন')}"><select class="scope" aria-label="${L('What to export', 'কী এক্সপোর্ট হবে')}"><option value="filtered">${L('Export: filtered', 'এক্সপোর্ট: ফিল্টার করা')}</option><option value="selected">${L('Export: selected', 'এক্সপোর্ট: নির্বাচিত')}</option><option value="page">${L('Export: this page', 'এক্সপোর্ট: এই পাতা')}</option><option value="all">${L('Export: all', 'এক্সপোর্ট: সব')}</option></select>${exportButtons()}</div><div class="tbl"></div>`;
    $('.scope', host).value = st.scope;
    let filtered = [], pageRows = [];
    const compute = () => {
      const q = st.q.trim().toLowerCase();
      filtered = cfg.rows.filter(r => !q || cfg.columns.map(c => c.text(r)).concat(cfg.extra ? [cfg.extra(r)] : []).join(' ').toLowerCase().includes(q));
      if (st.sort != null && cfg.columns[st.sort]) {
        const key = cfg.columns[st.sort].sort || cfg.columns[st.sort].text;
        filtered.sort((a, b) => { const x = key(a), y = key(b); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y))) * st.dir; });
      }
    };
    const paint = () => {
      compute();
      const size = App.settings.pageSize, pages = Math.max(1, Math.ceil(filtered.length / size));
      st.page = Math.min(st.page, pages);
      pageRows = filtered.slice((st.page - 1) * size, st.page * size);
      const moneyCol = cfg.columns.findIndex(c => c.money);
      const acts = cfg.onEdit || cfg.onFiles;
      const more = r => cfg.rowAdd && (!cfg.rowAdd.when || cfg.rowAdd.when(r)) ? `<button class="btn ghost" data-a="more">+ ${esc(cfg.rowAdd.label)}</button>` : '';
      $('.tbl', host).innerHTML = !filtered.length ? `<div class="empty">${L('No records yet.', 'কোনো রেকর্ড নেই।')}</div>` :
        `<div class="scroll"><table class="data"><thead><tr><th><input type="checkbox" class="all" aria-label="${L('Select all', 'সব নির্বাচন')}"></th>${cfg.columns.map((c, i) => `<th class="${c.money ? 'r' : ''}"><button type="button" data-s="${i}">${esc(c.label)}${st.sort === i ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`).join('')}${acts ? '<th></th>' : ''}</tr></thead><tbody>${pageRows.map(r => `<tr data-id="${esc(r.id)}" data-rid="${esc(r.rid || r.id)}"><td class="ck"><input type="checkbox" ${st.sel.has(r.id) ? 'checked' : ''} aria-label="${L('Select', 'নির্বাচন')}"></td>${cfg.columns.map(c => `<td class="${c.money ? 'r' : ''}" data-l="${esc(c.label)}">${esc(c.text(r))}</td>`).join('')}${acts ? `<td class="acts">${more(r)}${cfg.onFiles && (r.attachments || []).length ? `<button class="btn icon ghost" data-a="files" title="${L('View documents', 'নথি দেখুন')}">📎</button>` : ''}${cfg.onEdit ? `<button class="btn icon ghost" data-a="edit" title="${L('Edit', 'সম্পাদনা')}">✎</button><button class="btn icon ghost" data-a="del" title="${L('Delete', 'মুছুন')}">🗑</button>` : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>` +
        `<div class="pager"><span>${L('Records', 'রেকর্ড')}: ${num(filtered.length)}${moneyCol > -1 ? ` · ${L('Total', 'মোট')} ${esc(cfg.columns[moneyCol].label)}: <b>${money(sum(filtered, cfg.columns[moneyCol].sort))}</b>` : ''}</span><span><button class="btn ghost" data-p="-1" ${st.page <= 1 ? 'disabled' : ''}>‹</button> ${num(st.page)} / ${num(pages)} <button class="btn ghost" data-p="1" ${st.page >= pages ? 'disabled' : ''}>›</button></span></div>`;
      const all = $('.all', host);
      if (all) { all.checked = pageRows.every(r => st.sel.has(r.id)); all.onchange = () => { pageRows.forEach(r => all.checked ? st.sel.add(r.id) : st.sel.delete(r.id)); paint(); }; }
      $$('[data-s]', host).forEach(b => b.onclick = () => { const i = +b.dataset.s; st.dir = st.sort === i ? -st.dir : 1; st.sort = i; paint(); });
      $$('[data-p]', host).forEach(b => b.onclick = () => { st.page += +b.dataset.p; paint(); });
      $$('tbody tr', host).forEach(tr => {
        const r = pageRows.find(x => x.id === tr.dataset.id);
        $('input', tr).onchange = e => { e.target.checked ? st.sel.add(r.id) : st.sel.delete(r.id); };
        $$('[data-a]', tr).forEach(b => b.onclick = () => ({ edit: cfg.onEdit, del: cfg.onDelete, files: cfg.onFiles, more: cfg.rowAdd && cfg.rowAdd.fn })[b.dataset.a](r));
      });
    };
    $('.q', host).oninput = e => { st.q = e.target.value; st.page = 1; paint(); };
    $('.scope', host).onchange = e => { st.scope = e.target.value; };
    $$('[data-x]', host).forEach(b => b.onclick = () => {
      compute();
      const rows = { filtered, all: cfg.rows, page: pageRows, selected: cfg.rows.filter(r => st.sel.has(r.id)) }[st.scope];
      if (!rows.length) return toast(L('Nothing to export — select or add records first.', 'এক্সপোর্টের মতো কিছু নেই — আগে রেকর্ড নির্বাচন বা যোগ করুন।'), 'err');
      App.export.run(b.dataset.x, { title: cfg.title, sections: [App.reports.section(cfg.title, cfg.columns, rows)] });
    });
    paint();
  };

  const moduleColumns = mod => {
    const cols = App.MODULES[mod].fields.filter(f => f.col && f.type !== 'files').map(f => ({
      label: L(f.en, f.bn).replace(/\s*\(.*\)$/, ''), money: !!f.money, date: f.type === 'date',
      text: r => display(mod, f, r),
      sort: f.money ? r => (mod === 'medicines' && f.k === 'amount') ? C().medTotal(r) : (mod === 'medicines' && f.k === 'paid') ? C().medPaid(r) : (mod === 'stays' && f.k === 'totalCharge') ? C().stayCharge(r) : Number(r[f.k]) || 0 : f.type === 'date' || f.type === 'time' ? r => r[f.k] || '' : f.type === 'number' ? r => Number(r[f.k]) || 0 : undefined,
    }));
    const calcCol = (en, bn, fn) => cols.push({ label: L(en, bn), money: true, text: r => money(fn(r)), sort: fn });
    if (mod === 'loans') { calcCol('Repaid', 'পরিশোধিত', r => C().repaid(r.id)); calcCol('Remaining', 'বাকি', r => C().loanBalance(r)); cols.push({ label: L('Status', 'অবস্থা'), text: r => ({ Settled: L('Settled', 'পরিশোধ সম্পন্ন'), Overdue: L('Overdue', 'মেয়াদোত্তীর্ণ'), Partial: L('Partially repaid', 'আংশিক পরিশোধ'), Open: L('Open', 'চলমান') })[C().loanStatus(r)] }); }
    if (mod === 'receivables') { calcCol('Collected', 'আদায়', r => C().collected(r.id)); calcCol('Balance', 'বাকি', r => C().recvBalance(r)); }
    if (mod === 'medicines') calcCol('Due', 'বাকি', r => C().medTotal(r) - C().medPaid(r));
    if (mod === 'repayments') cols.push({ label: L('Remaining Loan', 'অবশিষ্ট ঋণ'), text: r => { const l = C().byId('loans', r.loanId); if (!l) return ''; const upto = App.data.repayments.filter(x => x.loanId === r.loanId && (x.date + x.time + x.id) <= (r.date + r.time + r.id)); return money(l.amount - sum(upto, x => x.amount)); } });
    if (mod === 'collections') cols.push({ label: L('Remaining Balance', 'অবশিষ্ট পাওনা'), text: r => { const q = C().byId('receivables', r.receivableId); if (!q) return ''; const upto = App.data.collections.filter(x => x.receivableId === r.receivableId && (x.date + x.time + x.id) <= (r.date + r.time + r.id)); return money(q.amount - sum(upto, x => x.amount)); } });
    return cols;
  };
  const newestFirst = list => list.slice().sort((a, b) => ((b.date || '') + (b.time || '') + b.created).localeCompare((a.date || '') + (a.time || '') + a.created));
  const ROW_ADD = {
    loans: { to: 'repayments', key: 'loanId', en: 'Repay', bn: 'পরিশোধ', when: r => C().loanBalance(r) > 0 },
    receivables: { to: 'collections', key: 'receivableId', en: 'Collect', bn: 'আদায়', when: r => C().recvBalance(r) > 0 },
    doctors: { to: 'visits', key: 'doctorId', en: 'Visit', bn: 'ভিজিট' },
    hospitals: { to: 'admissions', key: 'hospitalId', en: 'Admission', bn: 'ভর্তি' },
  };
  const rowAdd = mod => { const a = ROW_ADD[mod]; return a && { label: L(a.en, a.bn), when: a.when, fn: r => openForm(a.to, null, { [a.key]: r.id }) }; };
  const moduleTable = (host, mod, opts) => {
    opts = opts || {};
    table(host, {
      id: opts.id || mod, title: opts.title || title(mod), columns: moduleColumns(mod),
      rows: newestFirst(App.data[mod].filter(opts.filter || (() => true))),
      extra: r => Object.values(r).filter(v => typeof v === 'string').join(' '),
      onEdit: r => openForm(mod, r.id), onDelete: r => remove(mod, r.id), onFiles: r => preview(r.attachments), rowAdd: rowAdd(mod),
    });
  };
  return { removeFile, toast, modal, confirmBox, openForm, remove, preview, table, moduleTable, moduleColumns, display, commit, auditOp, dateInput, wireDates, exportButtons, title, isDuplicate, contributorId, validate };
})();
