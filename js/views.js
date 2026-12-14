/* views.js — every page in the sidebar. */
'use strict';
App.views = (() => {
  const C = () => App.calc, U = () => App.ui;
  const page = (title, html, actions) => { $('#view').innerHTML = `<div class="page-head"><h2>${esc(title)}</h2><div class="head-actions">${actions || ''}</div></div>${html}`; };
  const addBtn = (mod, label) => `<button class="btn" data-add="${mod}">+ ${esc(label)}</button>`;
  const wireAdd = () => $$('[data-add]').forEach(b => b.onclick = () => U().openForm(b.dataset.add));
  const card = (label, value, tone, sub) => `<div class="card kpi ${tone || ''}"><span>${esc(label)}</span><b>${esc(value)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
  const cards = list => `<div class="cards">${list.map(c => card(...c)).join('')}</div>`;
  /* page made of one or more registers */
  const registers = (title, mods, before) => {
    page(title, `${before || ''}${mods.map((m, i) => `<section class="panel">${mods.length > 1 ? `<div class="panel-head"><h3>${esc(U().title(m))}</h3></div>` : ''}<div id="t${i}"></div></section>`).join('')}`, mods.map(m => addBtn(m, U().title(m))).join(''));
    mods.forEach((m, i) => U().moduleTable($('#t' + i), m)); wireAdd();
  };

  const cloudWarn = () => App.sync.session ? '\n\n' + L('You are signed in: this also changes the cloud records and every other device.', 'আপনি লগইন করা আছেন: ক্লাউড ও অন্য সব ডিভাইসেও এই পরিবর্তন হবে।') : '';

  /* ---------- patient ---------- */
  const PF = [F('name', 'Patient Name', 'রোগীর নাম'), F('fatherName', "Father's Name", 'পিতার নাম'), F('dob', 'Date of Birth', 'জন্ম তারিখ', 'date'), F('age', 'Age (auto from birth date)', 'বয়স (জন্ম তারিখ থেকে স্বয়ংক্রিয়)', 'number'), F('blood', 'Blood Group', 'রক্তের গ্রুপ', 'select', { opt: 'blood' }), F('emergencyContact', 'Emergency Contact', 'জরুরি যোগাযোগ'), F('initialHospital', 'Initial Hospital', 'প্রথম হাসপাতাল'), F('currentHospital', 'Current Hospital', 'বর্তমান হাসপাতাল'), F('doctor', 'Attending Doctor', 'চিকিৎসক'), F('status', 'Patient Status', 'রোগীর অবস্থা', 'select', { opt: 'status' }), F('recovery', 'Recovery Status', 'সুস্থতার অবস্থা', 'select', { opt: 'recovery' })];
  const AF = [F('accidentDate', 'Accident Date', 'দুর্ঘটনার তারিখ', 'date'), F('accidentTime', 'Accident Time', 'দুর্ঘটনার সময়', 'time'), F('accidentLocation', 'Accident Location', 'দুর্ঘটনার স্থান'), F('accidentDescription', 'Accident Description', 'দুর্ঘটনার বিবরণ', 'textarea'), F('emergencyNotes', 'Emergency Notes', 'জরুরি নোট', 'textarea')];
  const show = (f, v) => v === '' || v == null ? '' : f.type === 'date' ? fmtDate(v) : f.type === 'time' ? fmtTime(v) : f.type === 'select' ? optLabel(f.opt, v) : f.type === 'number' ? digits(v) : String(v);
  const patientPairs = p => PF.concat(AF).map(f => [L(f.en, f.bn).replace(/\s*\(.*\)$/, ''), show(f, p[f.k])]);
  const patientForm = (heading, fields) => {
    const p = App.patient();
    page(heading, `<section class="panel"><form id="pform" novalidate><div class="grid">${fields.map(f => `<div class="field ${f.type === 'textarea' ? 'wide' : ''}"><label for="f_${f.k}">${esc(L(f.en, f.bn))}</label>${input(f, p[f.k] || '')}</div>`).join('')}</div><p class="err" hidden></p><div class="actions"><button class="btn">${L('Save', 'সংরক্ষণ')}</button></div></form></section>`);
    const form = $('#pform'); U().wireDates(form);
    form.onsubmit = async e => {
      e.preventDefault();
      const old = App.data.meta.find(r => r.id === 'patient'), rec = Object.assign({ id: 'patient' }, old || App.patientDefaults());
      for (const f of fields) {
        let v = form.querySelector(`[name="${f.k}"]`).value.trim();
        if (f.type === 'date') { v = parseDate(v); if (v === null) { const er = $('.err', form); er.hidden = false; er.textContent = L(f.en, f.bn) + ': DD-MM-YYYY'; return; } }
        rec[f.k] = v;
      }
      rec.updated = Date.now();
      try { await U().commit([{ type: 'put', store: 'meta', value: rec }, U().auditOp('edit', 'patient', old || null, rec)]); U().toast(L('Saved automatically ✓', 'স্বয়ংক্রিয়ভাবে সংরক্ষিত ✓')); App.render(); }
      catch (err) { U().toast(err.message, 'err'); }
    };
  };
  const input = (f, v) => {
    const n = `name="${f.k}" id="f_${f.k}"`;
    if (f.type === 'textarea') return `<textarea ${n} rows="3">${esc(v)}</textarea>`;
    if (f.type === 'date') return U().dateInput(f.k, v);
    if (f.type === 'select') return `<select ${n}><option value="">—</option>${App.OPT[f.opt].map(o => `<option value="${esc(o.v)}" ${o.v === v ? 'selected' : ''}>${esc(L(o.en, o.bn))}</option>`).join('')}</select>`;
    return `<input ${n} type="${f.type}" value="${esc(v)}" ${f.type === 'number' ? 'min="0"' : ''}>`;
  };

  /* ---------- manage the entries behind any total ---------- */
  /* Totals are always calculated, so "edit" means editing the entries that make them up. */
  const addOf = (mod, en, bn, preset) => ({ mod, en, bn, preset });
  const ADD = {
    hospital: addOf('expenses', 'Hospital expense', 'হাসপাতাল খরচ'), medicine: addOf('medicines', 'Medicine invoice', 'ওষুধ ক্রয়'),
    visit: addOf('visits', 'Doctor visit / fee', 'ডাক্তার ভিজিট / ফি'), surgeon: addOf('expenses', 'Surgeon fee', 'সার্জন ফি', { category: 'Surgeon Fees' }),
    tips: addOf('tips', 'Tip', 'বকশিশ'), transport: addOf('transport', 'Transport', 'যাতায়াত'), food: addOf('food', 'Food / necessity', 'খাবার / প্রয়োজনীয়'), other: addOf('others', 'Other expense', 'অন্যান্য খরচ'),
    gift: addOf('contributions', 'Gift', 'উপহার', { type: 'Gift' }), donation: addOf('contributions', 'Donation', 'অনুদান', { type: 'Donation' }),
    family: addOf('contributions', 'Family support', 'পারিবারিক সহায়তা', { type: 'Family Support' }), friends: addOf('contributions', 'Other support', 'অন্যান্য সহায়তা', { type: 'Friends Support' }),
    loan: addOf('loans', 'Loan', 'ঋণ'), repayment: addOf('repayments', 'Loan repayment', 'ঋণ পরিশোধ'), receivable: addOf('receivables', 'Receivable', 'পাওনা'), collection: addOf('collections', 'Collection', 'আদায়'),
  };
  const bucket = name => () => C().ledger().filter(t => t.bucket === name);
  const kind = (k, types) => () => C().ledger().filter(t => t.kind === k && (!types || types.includes(t.category)));
  /* rows: ledger entries; mod+filter: a register shown with its own columns */
  const DRILL = {
    expenses: { en: 'All expenses', bn: 'সব খরচ', add: ['hospital', 'medicine', 'visit', 'tips', 'transport', 'food', 'other'], rows: kind('expense') },
    medical: { en: 'Medical expenses', bn: 'চিকিৎসা খরচ', add: ['hospital', 'medicine', 'visit'], rows: () => C().ledger().filter(t => ['hospital', 'medicine', 'doctor'].includes(t.bucket)) },
    hospital: { en: 'Hospital expenses', bn: 'হাসপাতাল খরচ', add: ['hospital'], rows: bucket('hospital') },
    medicine: { en: 'Medicine', bn: 'ওষুধ', add: ['medicine'], rows: bucket('medicine') },
    doctor: { en: 'Doctor fees', bn: 'ডাক্তার ফি', add: ['visit', 'surgeon'], rows: bucket('doctor') },
    tips: { en: 'Staff tips', bn: 'কর্মী বকশিশ', add: ['tips'], rows: bucket('tips') },
    transport: { en: 'Transportation', bn: 'যাতায়াত', add: ['transport'], rows: bucket('transport') },
    food: { en: 'Food & necessities', bn: 'খাবার ও প্রয়োজনীয়', add: ['food'], rows: bucket('food') },
    other: { en: 'Other expenses', bn: 'অন্যান্য খরচ', add: ['other'], rows: bucket('other') },
    received: { en: 'Money received', bn: 'প্রাপ্ত টাকা', add: ['gift', 'loan', 'collection'], rows: () => C().ledger().filter(t => ['contribution', 'loan', 'collection'].includes(t.kind)) },
    gift: { en: 'Gift / Donation', bn: 'উপহার / অনুদান', add: ['gift', 'donation'], rows: kind('contribution', ['Gift', 'Donation']) },
    family: { en: 'Family contributions', bn: 'পারিবারিক সহায়তা', add: ['family'], rows: kind('contribution', ['Family Support']) },
    otherContrib: { en: 'Other contributions', bn: 'অন্যান্য সহায়তা', add: ['friends'], rows: kind('contribution', ['Friends Support', 'Relative Support', 'Advance', 'Other']) },
    loans: { en: 'Loans received', bn: 'গৃহীত ঋণ', add: ['loan'], mod: 'loans' },
    repayments: { en: 'Loan repayments', bn: 'ঋণ পরিশোধ', add: ['repayment'], mod: 'repayments' },
    loanDue: { en: 'Remaining loans', bn: 'বাকি ঋণ', add: ['repayment'], mod: 'loans', filter: r => C().loanBalance(r) > 0 },
    receivables: { en: 'Receivables', bn: 'পাওনা টাকা', add: ['receivable'], mod: 'receivables' },
    collections: { en: 'Collections', bn: 'আদায়', add: ['collection'], mod: 'collections' },
    recvDue: { en: 'Remaining receivables', bn: 'বাকি পাওনা', add: ['collection'], mod: 'receivables', filter: r => C().recvBalance(r) > 0 },
  };
  /* A list in a dialog; it repaints itself after every save or delete. */
  let live = null;
  const listDialog = (heading, addList, paintList) => {
    const m = U().modal(heading, `<div class="toolbar addbar">${addList.map((a, i) => `<button class="btn" type="button" data-n="${i}">+ ${esc(L(a.en, a.bn))}</button>`).join('')}</div><div class="dlist"></div>`, true);
    $$('[data-n]', m.el).forEach(b => b.onclick = () => { const a = addList[+b.dataset.n]; U().openForm(a.mod, null, a.preset); });
    const paint = () => paintList($('.dlist', m.el));
    paint(); live = { el: m.el, paint };
  };
  const refresh = () => { if (live && live.el.isConnected) live.paint(); };
  const ledgerList = (heading, id, addList, rows) => listDialog(heading, addList, host => {
    const cols = ledgerColumns().filter((c, i) => [0, 4, 5, 6, 10].includes(i));
    U().table(host, { id: 'drill-' + id, title: heading, columns: cols, rows: rows().reverse(), extra: t => [t.id, t.hospital, t.notes].join(' '), onEdit: t => U().openForm(t.module, t.rid), onDelete: t => U().remove(t.module, t.rid), onFiles: t => U().preview(t.attachments) });
  });
  const drill = key => {
    const d = DRILL[key], addList = d.add.map(k => ADD[k]);
    if (d.rows) ledgerList(L(d.en, d.bn), key, addList, d.rows);
    else listDialog(L(d.en, d.bn), addList, host => U().moduleTable(host, d.mod, { id: 'drill-' + key, title: L(d.en, d.bn), filter: d.filter }));
  };
  const cardButtons = key => `<div class="card-actions"><button type="button" class="btn ghost" data-cadd="${key}">+ ${L('Add', 'যোগ')}</button><button type="button" class="btn ghost" data-cview="${key}">✎ ${L('Edit / Delete', 'সম্পাদনা / মুছুন')}</button></div>`;
  const sumCard = (key, label, value, tone) => `<div class="card kpi ${tone || ''}"><span>${esc(label)}</span><b>${esc(value)}</b>${cardButtons(key)}</div>`;
  const wireCards = () => {
    $$('[data-cview]').forEach(b => b.onclick = () => drill(b.dataset.cview));
    $$('[data-cadd]').forEach(b => b.onclick = () => { const d = DRILL[b.dataset.cadd]; if (d.add.length === 1) { const a = ADD[d.add[0]]; U().openForm(a.mod, null, a.preset); } else drill(b.dataset.cadd); });
  };

  /* ---------- dashboard ---------- */
  const kpis = () => {
    const t = C().totals(), k = (en, bn, value, color) => ({ label: L(en, bn), value, color });
    return [k('Total Expenses', 'মোট খরচ', t.expenses, '#DC2626'), k('Total Money Received', 'মোট প্রাপ্ত টাকা', t.received, '#16A34A'), k('Net Available Funds', 'নিট হাতে থাকা অর্থ', t.net, '#00008E'), k('Unpaid Bills', 'অপরিশোধিত বিল', t.unpaid, '#F59E0B'),
      k('Medical Expenses', 'চিকিৎসা খরচ', t.medical, '#DC2626'), k('Medicine', 'ওষুধ', t.medicine, '#DC2626'), k('Gift / Donation', 'উপহার / অনুদান', t.giftDonation, '#16A34A'), k('Family Contributions', 'পারিবারিক সহায়তা', t.family, '#16A34A'),
      k('Loan Received', 'গৃহীত ঋণ', t.loans, '#F59E0B'), k('Remaining Loan', 'বাকি ঋণ', t.loanOutstanding, '#F59E0B'), k('Total Receivable', 'মোট পাওনা', t.receivable, '#0000B0'), k('Remaining Receivable', 'বাকি পাওনা', t.receivableOutstanding, '#F59E0B')];
  };
  const dashboard = () => {
    const t = C().totals(), p = App.patient(), cur = C().current(), s = App.settings;
    const stay = cur.stay ? [optLabel('location', cur.stay.location), cur.stay.room, cur.stay.cabin && L('Cabin ', 'কেবিন ') + cur.stay.cabin, cur.stay.bed && L('Bed ', 'বেড ') + cur.stay.bed].filter(Boolean).join(' · ') : '';
    const info = [[L('Patient Name', 'রোগীর নাম'), p.name], [L("Father's Name", 'পিতার নাম'), p.fatherName], [L('Age', 'বয়স'), p.age && digits(p.age)], [L('Accident Date', 'দুর্ঘটনার তারিখ'), fmtDate(p.accidentDate)], [L('Treatment Status', 'চিকিৎসার অবস্থা'), optLabel('status', p.status)], [L('Current Hospital', 'বর্তমান হাসপাতাল'), p.currentHospitalName], [L('Ward / Cabin / Bed', 'ওয়ার্ড / কেবিন / বেড'), stay], [L('Attending Doctor', 'চিকিৎসক'), (cur.admission && cur.admission.doctor) || p.doctor], [L('Emergency Contact', 'জরুরি যোগাযোগ'), p.emergencyContact], [L('Hospitalization Days', 'হাসপাতালে মোট দিন'), num(C().hospDays())]];
    const stale = s.changes > 0 && (s.lastBackup ? Date.now() - s.lastBackup > s.backupDays * 864e5 : s.changes >= 5);
    const empty = !Object.keys(App.MODULES).some(m => App.data[m].length);
    const group = (title, keys, list) => `<h3 class="sec">${esc(title)}</h3><div class="cards">${list.map(([en, bn, v, tone], i) => sumCard(keys[i], L(en, bn), money(v), tone)).join('')}</div>`;
    page(L('Dashboard', 'ড্যাশবোর্ড'), `
      ${!App.sync.session && /^https?:$/.test(location.protocol) ? `<div class="banner">☁ ${L('Sign in to see the same records on every device.', 'সব ডিভাইসে একই তথ্য দেখতে লগইন করুন।')} <a class="btn" href="#account">${L('Sign in', 'লগইন')}</a></div>` : ''}
      ${stale ? `<div class="banner warn">⚠ ${L('Backup is due. Data lives only in this browser.', 'ব্যাকআপ নেওয়ার সময় হয়েছে। তথ্য শুধু এই ব্রাউজারেই আছে।')} <a class="btn" href="#backup">${L('Back up now', 'এখনই ব্যাকআপ')}</a></div>` : ''}
      ${empty ? `<div class="banner">${L('No records yet. Fill in the patient profile, or try the demo data first.', 'এখনো কোনো রেকর্ড নেই। রোগীর তথ্য দিন, অথবা আগে ডেমো ডেটা দিয়ে দেখে নিন।')} <button class="btn" id="demoLoad">${L('Load demo data', 'ডেমো ডেটা লোড')}</button></div>` : ''}
      ${App.demo.has() ? `<div class="banner warn">${L('Demo data is included in these totals.', 'এই হিসাবে ডেমো ডেটা যুক্ত আছে।')} <button class="btn danger" id="demoRemove">${L('Remove all demo data', 'সব ডেমো ডেটা মুছুন')}</button></div>` : ''}
      <section class="panel"><div class="panel-head"><h3>${L('Patient Information', 'রোগীর তথ্য')}</h3><a href="#patient" class="btn ghost">✎ ${L('Edit', 'সম্পাদনা')}</a></div><dl class="info">${info.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b || '—')}</dd></div>`).join('')}</dl></section>
      <div class="hero"><div class="card kpi ${t.net < 0 ? 'bad' : 'good'}"><span>${L('Net Available Funds', 'নিট হাতে থাকা অর্থ')}</span><b>${money(t.net)}</b><small>${L('Money received − expenses − loan repayments', 'প্রাপ্ত টাকা − খরচ − ঋণ পরিশোধ')}</small></div><div class="card kpi bad"><span>${L('Total Expenses', 'মোট খরচ')}</span><b>${money(t.expenses)}</b><small>${t.unpaid ? L('Includes unpaid: ', 'অপরিশোধিত সহ: ') + money(t.unpaid) : L('All paid', 'সব পরিশোধিত')}</small>${cardButtons('expenses')}</div></div>
      ${group(L('Financial Summary', 'খরচের সারসংক্ষেপ'), ['medical', 'hospital', 'medicine', 'doctor', 'tips', 'transport', 'food', 'other'], [['Medical Expenses (hospital + medicine + doctor)', 'চিকিৎসা খরচ (হাসপাতাল + ওষুধ + ডাক্তার)', t.medical, 'bad'], ['Hospital Expenses', 'হাসপাতাল খরচ', t.hospital, 'bad'], ['Medicine', 'ওষুধ', t.medicine, 'bad'], ['Doctor Fees', 'ডাক্তার ফি', t.doctor, 'bad'], ['Staff Tips / Gratuity', 'কর্মী বকশিশ', t.tips, 'bad'], ['Transportation', 'যাতায়াত', t.transport, 'bad'], ['Food & Necessities', 'খাবার ও প্রয়োজনীয়', t.food, 'bad'], ['Other Expenses', 'অন্যান্য খরচ', t.other, 'bad']])}
      ${group(L('Financial Contributions', 'আর্থিক সহায়তা'), ['received', 'gift', 'loans', 'family', 'otherContrib'], [['Total Money Received', 'মোট প্রাপ্ত টাকা', t.received, 'good'], ['Gift / Donation', 'উপহার / অনুদান', t.giftDonation, 'good'], ['Loan Received', 'গৃহীত ঋণ', t.loans, 'warn'], ['Family Contributions', 'পারিবারিক সহায়তা', t.family, 'good'], ['Other Contributions', 'অন্যান্য সহায়তা', t.otherContrib, 'good']])}
      ${group(L('Outstanding Accounts', 'বাকি হিসাব'), ['loans', 'repayments', 'loanDue', 'receivables', 'collections', 'recvDue'], [['Total Loan Received', 'মোট ঋণ গ্রহণ', t.loanAll], ['Loan Repaid', 'ঋণ পরিশোধ', t.repAll], ['Remaining Loan', 'বাকি ঋণ', t.loanOutstanding, 'warn'], ['Total Receivable', 'মোট পাওনা', t.receivable], ['Total Collected', 'মোট আদায়', t.collectedAll, 'good'], ['Remaining Receivable', 'বাকি পাওনা', t.receivableOutstanding, 'warn']])}
      <div class="charts">${App.charts.specs().map(c => `<section class="panel"><h3>${esc(c.title)}</h3><div class="chartbox"><canvas data-chart="${c.id}"></canvas></div></section>`).join('')}</div>`,
      `<button class="btn ghost" id="dpng">PNG</button><button class="btn ghost" id="djpg">JPEG</button>`);
    const specs = App.charts.specs(); $$('[data-chart]').forEach(c => App.charts.mount(c, specs.find(s2 => s2.id === c.dataset.chart)));
    wireCards();
    $('#dpng').onclick = () => App.export.dashboard('png'); $('#djpg').onclick = () => App.export.dashboard('jpg');
    if ($('#demoLoad')) $('#demoLoad').onclick = async () => { await App.demo.load(); App.render(); };
    if ($('#demoRemove')) $('#demoRemove').onclick = removeDemo;
  };
  const removeDemo = async () => {
    if (!(await U().confirmBox(L('Remove all demo records? Your own records stay.', 'সব ডেমো রেকর্ড মুছবেন? আপনার নিজের রেকর্ড থাকবে।'), L('Remove', 'মুছুন'), true))) return;
    const r = await App.demo.remove();
    U().toast(L('Demo data removed', 'ডেমো ডেটা মুছে ফেলা হয়েছে') + (r.kept ? L(` (${r.kept} kept because your records use them)`, ` (${num(r.kept)}টি রাখা হলো, আপনার রেকর্ডে ব্যবহৃত)`) : '')); App.render();
  };

  /* ---------- ledger, search ---------- */
  const flt = { from: '', to: '', hospital: '', pharmacy: '', category: '', person: '', method: '', kind: '', staff: '', contributor: '', loan: '', pay: '' };
  const q = { text: '' };
  const ledgerColumns = () => [
    { label: L('Date', 'তারিখ'), text: t => fmtDate(t.date), sort: t => t.date + t.time }, { label: L('Time', 'সময়'), text: t => fmtTime(t.time) },
    { label: L('Transaction ID', 'ট্রানজেকশন আইডি'), text: t => t.id }, { label: L('Type', 'ধরন'), text: t => C().kindLabel(t.kind) }, { label: L('Category', 'খাত'), text: t => t.categoryLabel },
    { label: L('Description', 'বিবরণ'), text: t => t.description }, { label: L('Paid To / From', 'প্রাপক / দাতা'), text: t => t.person }, { label: L('Method', 'পদ্ধতি'), text: t => optLabel('method', t.method) },
    { label: L('Reference', 'রেফারেন্স'), text: t => t.reference }, { label: L('Hospital', 'হাসপাতাল'), text: t => t.hospital }, { label: L('Amount', 'টাকা'), money: true, text: t => money(t.amount), sort: t => t.amount }];
  const ledgerTable = (host, id, rows) => U().table(host, { id, title: L('Transaction History', 'লেনদেনের ইতিহাস'), columns: ledgerColumns(), rows, extra: t => [t.bank, t.notes, t.rid].join(' '), onEdit: t => U().openForm(t.module, t.rid), onDelete: t => U().remove(t.module, t.rid), onFiles: t => U().preview(t.attachments) });
  const filtered = () => {
    const loans = new Map(App.data.loans.map(l => [l.id, C().loanStatus(l)])), rep = new Map(App.data.repayments.map(r => [r.id, r.loanId]));
    const text = q.text.trim().toLowerCase();
    return C().ledger().reverse().filter(t => C().inRange(t.date, flt.from, flt.to) && (!flt.hospital || t.hospitalId === flt.hospital) && (!flt.pharmacy || t.pharmacy === flt.pharmacy) && (!flt.category || t.categoryLabel === flt.category) && (!flt.person || t.person === flt.person) && (!flt.method || t.method === flt.method) && (!flt.kind || t.kind === flt.kind) && (!flt.staff || t.staffCat === flt.staff) && (!flt.contributor || (t.kind === 'contribution' && t.person === flt.contributor))
      && (!flt.loan || (t.kind === 'loan' && loans.get(t.rid) === flt.loan) || (t.kind === 'repayment' && loans.get(rep.get(t.rid)) === flt.loan)) && (!flt.pay || (flt.pay === 'Pending' ? t.pending > 0 : t.pending === 0))
      && (!text || [t.id, t.person, t.description, t.categoryLabel, t.hospital, t.reference, t.notes, t.bank, fmtDate(t.date), t.amount, optLabel('method', t.method)].join(' ').toLowerCase().includes(text)));
  };
  const filterPanel = () => {
    const tx = C().ledger(), uniq = k => [...new Set(tx.map(t => t[k]).filter(Boolean))].sort().map(v => [v, v]);
    const sel = (k, label, opts) => `<label class="field"><span>${esc(label)}</span><select data-f="${k}"><option value="">${L('All', 'সব')}</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${flt[k] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    const o = list => App.OPT[list].map(x => [x.v, L(x.en, x.bn)]);
    return `<section class="panel filters"><div class="grid tight"><label class="field"><span>${L('From date', 'শুরুর তারিখ')}</span>${U().dateInput('from', flt.from)}</label><label class="field"><span>${L('To date', 'শেষ তারিখ')}</span>${U().dateInput('to', flt.to)}</label>
      ${sel('kind', L('Transaction Type', 'লেনদেনের ধরন'), Object.keys(C().KINDS).map(k => [k, C().kindLabel(k)]))}${sel('hospital', L('Hospital', 'হাসপাতাল'), App.data.hospitals.map(h => [h.id, h.name]))}${sel('pharmacy', L('Pharmacy', 'ফার্মেসি'), uniq('pharmacy'))}${sel('category', L('Category', 'খাত'), uniq('categoryLabel'))}${sel('person', L('Person', 'ব্যক্তি'), uniq('person'))}${sel('method', L('Payment Method', 'পরিশোধ পদ্ধতি'), o('method'))}${sel('staff', L('Staff Category', 'কর্মীর ধরন'), o('staffCat'))}${sel('contributor', L('Contributor', 'দাতা'), [...new Set(App.data.contributions.map(r => r.name))].sort().map(v => [v, v]))}${sel('loan', L('Loan Status', 'ঋণের অবস্থা'), [['Open', L('Open', 'চলমান')], ['Partial', L('Partially repaid', 'আংশিক')], ['Overdue', L('Overdue', 'মেয়াদোত্তীর্ণ')], ['Settled', L('Settled', 'সম্পন্ন')]])}${sel('pay', L('Payment Status', 'পরিশোধের অবস্থা'), [['Paid', L('Paid', 'পরিশোধিত')], ['Pending', L('Pending', 'বাকি')]])}</div><button class="btn ghost" id="clearF">${L('Clear filters', 'ফিল্টার মুছুন')}</button></section>`;
  };
  const wireFilters = refresh => {
    const box = $('.filters'); U().wireDates(box);
    $$('[data-f]', box).forEach(s => s.onchange = () => { flt[s.dataset.f] = s.value; refresh(); });
    ['from', 'to'].forEach(k => { const i = $(`[name=${k}]`, box); i.oninput = () => { const v = parseDate(i.value); if (v !== null) { flt[k] = v; refresh(); } }; });
    $('#clearF').onclick = () => { Object.keys(flt).forEach(k => flt[k] = ''); q.text = ''; const g = $('#gsearch'); if (g) g.value = ''; App.render(); };
  };
  const duplicates = () => C().group(C().ledger(), t => [t.date, t.amount, t.person.toLowerCase().trim(), t.category, t.kind].join('|'), t => t.amount).filter(g => g.count > 1).flatMap(g => g.items);
  let tab = 'all';
  const transactions = () => {
    const tabs = [['all', L('All transactions', 'সব লেনদেন')], ['dup', L('Possible duplicates', 'সম্ভাব্য ডুপ্লিকেট')], ['audit', L('Audit log', 'পরিবর্তনের লগ')]];
    page(L('Transaction History', 'লেনদেনের ইতিহাস'), `<div class="tabs">${tabs.map(([k, t]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${esc(t)}</button>`).join('')}</div>${tab === 'all' ? filterPanel() : ''}<section class="panel"><div id="t0"></div></section>`);
    $$('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; App.render(); });
    if (tab === 'all') { const r = () => ledgerTable($('#t0'), 'ledger', filtered()); r(); wireFilters(r); }
    else if (tab === 'dup') ledgerTable($('#t0'), 'dups', duplicates());
    else {
      const names = f => f.changes.filter(c => !['id', 'txnId'].includes(c.field)).map(c => { const def = App.MODULES[f.module], fd = def && def.fields.find(x => x.k === c.field); const v = x => typeof x === 'object' ? JSON.stringify(x) : String(x); return `${fd ? L(fd.en, fd.bn) : c.field}: ${v(c.from) || '∅'} → ${v(c.to) || '∅'}`; }).join('; ');
      U().table($('#t0'), { id: 'audit', title: L('Audit log', 'পরিবর্তনের লগ'), rows: App.data.audit.slice().sort((a, b) => b.at - a.at), columns: [
        { label: L('When', 'কখন'), text: r => fmtStamp(r.at), sort: r => r.at }, { label: L('Action', 'কাজ'), text: r => r.action === 'delete' ? L('Deleted', 'মুছে ফেলা') : L('Edited', 'সম্পাদনা') }, { label: L('Register', 'খাতা'), text: r => App.MODULES[r.module] ? U().title(r.module) : L('Patient', 'রোগী') }, { label: L('Record', 'রেকর্ড'), text: r => r.txnId || r.recordId }, { label: L('Changes', 'পরিবর্তন'), text: names }] });
    }
  };
  const search = () => {
    page(L('Search all records', 'সব রেকর্ডে খুঁজুন'), `${filterPanel()}<section class="panel"><h3>${L('Financial transactions', 'আর্থিক লেনদেন')}</h3><div id="t0"></div></section><div id="other"></div>`);
    const run = () => {
      ledgerTable($('#t0'), 'searchLedger', filtered());
      const text = q.text.trim().toLowerCase(), box = $('#other'); box.innerHTML = '';
      if (!text) return;
      ['hospitals', 'admissions', 'stays', 'doctors', 'receivables', 'documents'].forEach(mod => {
        const cols = U().moduleColumns(mod);
        const hit = r => (cols.map(c => c.text(r)).join(' ') + ' ' + Object.values(r).filter(v => typeof v === 'string').join(' ')).toLowerCase().includes(text) && (!flt.hospital || r.hospitalId === flt.hospital || r.id === flt.hospital) && (!r.date || C().inRange(r.date, flt.from, flt.to));
        if (!App.data[mod].some(hit)) return;
        const s = document.createElement('section'); s.className = 'panel'; s.innerHTML = `<h3>${esc(U().title(mod))}</h3><div></div>`; box.appendChild(s);
        U().moduleTable(s.lastChild, mod, { id: 'search-' + mod, filter: hit });
      });
    };
    run(); wireFilters(run); App.views.onSearch = run;
  };

  /* ---------- other pages ---------- */
  const stays = () => {
    const events = App.data.admissions.map(a => ({ mod: 'admissions', id: a.id, d: a.date, t: a.time, title: L('Admitted: ', 'ভর্তি: ') + C().refName('hospitals', a.hospitalId), sub: [a.reason, a.department, a.doctor].filter(Boolean).join(' · ') }))
      .concat(App.data.stays.map(s => ({ mod: 'stays', id: s.id, d: s.date, t: s.time, title: optLabel('location', s.location) + (s.cabin ? ' ' + s.cabin : '') + (s.bed ? ' · ' + L('Bed ', 'বেড ') + s.bed : ''), sub: [C().refName('hospitals', s.hospitalId), s.room, L('Bed charge (reference): ', 'বেড চার্জ (তথ্য): ') + money(C().stayCharge(s))].filter(Boolean).join(' · ') })))
      .concat(App.data.admissions.filter(a => a.dischargeDate).map(a => ({ mod: 'admissions', id: a.id, d: a.dischargeDate, t: a.dischargeTime, title: L('Discharged: ', 'ছাড়পত্র: ') + C().refName('hospitals', a.hospitalId), sub: '' })))
      .sort((a, b) => (a.d + (a.t || '')).localeCompare(b.d + (b.t || '')));
    registers(L('Admission & Bed History', 'ভর্তি ও বেড ইতিহাস'), ['stays'], events.length ? `<section class="panel"><div class="panel-head"><h3>${L('Hospitalization timeline', 'চিকিৎসার ধারাবাহিক ইতিহাস')}</h3><span>${L('Total days', 'মোট দিন')}: <b>${num(C().hospDays())}</b></span></div><ol class="timeline">${events.map(e => `<li><time>${esc(fmtDate(e.d))} ${esc(fmtTime(e.t))}</time><b>${esc(e.title)}</b><span>${esc(e.sub)}</span><div class="card-actions"><button type="button" class="btn ghost" data-ed="${e.mod}:${e.id}">✎ ${L('Edit', 'সম্পাদনা')}</button><button type="button" class="btn ghost" data-rm="${e.mod}:${e.id}">🗑 ${L('Delete', 'মুছুন')}</button></div></li>`).join('')}</ol></section>` : '');
    $$('[data-ed]').forEach(b => b.onclick = () => U().openForm(...b.dataset.ed.split(':')));
    $$('[data-rm]').forEach(b => b.onclick = () => U().remove(...b.dataset.rm.split(':')));
  };
  const miniTable = (head, rows, actions) => rows.length ? `<div class="scroll"><table class="data mini"><thead><tr>${head.map((h, i) => `<th class="${i ? 'r' : ''}">${esc(h)}</th>`).join('')}${actions ? '<th></th>' : ''}</tr></thead><tbody>${rows.map((r, n) => `<tr>${r.map((v, i) => `<td class="${i ? 'r' : ''}" data-l="${esc(head[i])}">${esc(v)}</td>`).join('')}${actions ? `<td class="acts">${actions(n)}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : `<div class="empty">${L('No records yet.', 'কোনো রেকর্ড নেই।')}</div>`;
  const hospitals = () => {
    const tx = C().ledger().filter(t => t.kind === 'expense');
    const rows = App.data.hospitals.map(h => { const bill = sum(App.data.admissions.filter(a => a.hospitalId === h.id), a => a.bill), rec = sum(tx.filter(t => t.module === 'expenses' && t.hospitalId === h.id), t => t.amount); return [h.name, money(bill), money(rec), money(Math.max(0, (paisa(bill) - paisa(rec)) / 100))]; });
    registers(L('Hospital Management', 'হাসপাতাল ব্যবস্থাপনা'), ['hospitals', 'admissions'], rows.length ? `<section class="panel"><h3>${L('Bill check', 'বিল মিলিয়ে দেখা')}</h3>${miniTable([L('Hospital', 'হাসপাতাল'), L('Stated bill', 'উল্লেখিত বিল'), L('Payments recorded', 'লিপিবদ্ধ পরিশোধ'), L('Not yet recorded', 'এখনো লেখা হয়নি')], rows, n => `<button type="button" class="btn ghost" data-mp="${n}">+ ${L('Payment', 'পেমেন্ট')}</button> <button type="button" class="btn ghost" data-mv="${n}">✎ ${L('Edit / Delete', 'সম্পাদনা / মুছুন')}</button>`)}</section>` : '');
    const hs = App.data.hospitals.slice(), pay = h => [addOf('expenses', 'Payment', 'পেমেন্ট', { hospitalId: h.id })];
    $$('[data-mp]').forEach(b => b.onclick = () => { const a = pay(hs[+b.dataset.mp])[0]; U().openForm(a.mod, null, a.preset); });
    $$('[data-mv]').forEach(b => b.onclick = () => { const h = hs[+b.dataset.mv]; ledgerList(h.name, 'hosp', pay(h), () => C().ledger().filter(t => t.kind === 'expense' && t.hospitalId === h.id)); });
  };
  const medicines = () => {
    const t = C().totals(), m = App.data.medicines;
    const groups = C().group(m, r => r.pharmacy, C().medTotal), ph = groups.map(g => [g.key, num(g.count), money(g.total), money(sum(g.items, C().medPaid)), money(sum(g.items, r => C().medTotal(r) - C().medPaid(r)))]);
    registers(L('Medicine & Pharmacy', 'ওষুধ ও ফার্মেসি'), ['medicines'], cards([[L('Total Purchases', 'মোট ক্রয়'), money(t.medicine), 'bad'], [L('Total Paid', 'মোট পরিশোধ'), money(sum(m, C().medPaid)), 'good'], [L('Outstanding Pharmacy Bills', 'ফার্মেসিতে বাকি'), money(sum(m, r => C().medTotal(r) - C().medPaid(r))), 'warn']]) +
      `<section class="panel"><div class="panel-head"><h3>${L('Pharmacy summary', 'ফার্মেসি সারাংশ')}</h3><span><a class="btn ghost" href="#reports/pharmacy">${L('Daily / monthly report', 'দৈনিক / মাসিক রিপোর্ট')}</a> <a class="btn ghost" href="#reports/medicine">${L('Medicine history', 'ওষুধভিত্তিক ইতিহাস')}</a></span></div>${miniTable([L('Pharmacy', 'ফার্মেসি'), L('Invoices', 'ইনভয়েস'), L('Total', 'মোট'), L('Paid', 'পরিশোধ'), L('Due', 'বাকি')], ph, n => `<button type="button" class="btn ghost" data-mp="${n}">+ ${L('Invoice', 'ইনভয়েস')}</button> <button type="button" class="btn ghost" data-mv="${n}">✎ ${L('Edit / Delete', 'সম্পাদনা / মুছুন')}</button>`)}</section>`);
    const inv = name => [addOf('medicines', 'Invoice', 'ইনভয়েস', { pharmacy: name })];
    $$('[data-mp]').forEach(b => b.onclick = () => { const a = inv(groups[+b.dataset.mp].key)[0]; U().openForm(a.mod, null, a.preset); });
    $$('[data-mv]').forEach(b => b.onclick = () => { const name = groups[+b.dataset.mv].key; ledgerList(name, 'pharm', inv(name), () => C().ledger().filter(t => t.module === 'medicines' && t.pharmacy === name)); });
  };
  const gifts = () => {
    const only = r => ['Gift', 'Donation'].includes(r.type), list = App.data.contributions.filter(only);
    page(L('Gift & Donation', 'উপহার ও অনুদান'), `${cards([[L('Gifts', 'উপহার'), money(sum(list.filter(r => r.type === 'Gift'), r => r.amount)), 'good'], [L('Donations', 'অনুদান'), money(sum(list.filter(r => r.type === 'Donation'), r => r.amount)), 'good']])}<section class="panel"><div id="t0"></div></section>`, `<button class="btn" id="addGift">+ ${L('Gift / Donation', 'উপহার / অনুদান')}</button>`);
    U().moduleTable($('#t0'), 'contributions', { id: 'gifts', title: L('Gift & Donation', 'উপহার ও অনুদান'), filter: only });
    $('#addGift').onclick = () => U().openForm('contributions', null, { type: 'Gift' });
  };
  const documents = () => {
    const linked = [];
    Object.keys(App.MODULES).forEach(mod => App.data[mod].forEach(r => (r.attachments || []).forEach(a => linked.push({ id: a.id, mod, rec: r, a }))));
    registers(L('Documents & Receipts', 'নথি ও রসিদ'), ['documents'], '');
    $('#view').insertAdjacentHTML('beforeend', `<section class="panel"><div class="panel-head"><h3>${L('All attached files', 'সব সংযুক্ত ফাইল')}</h3><span id="usage"></span></div><div class="gallery">${linked.map((x, i) => `<div class="doc"><button type="button" data-g="${i}"><span class="thumb">${x.a.type === 'application/pdf' ? 'PDF' : '🖼'}</span><b>${esc(x.a.name)}</b><small>${esc(U().title(x.mod))} · ${esc(fmtDate(x.rec.date))}</small></button><div class="card-actions"><button type="button" class="btn ghost" data-de="${i}">✎ ${L('Edit', 'সম্পাদনা')}</button><button type="button" class="btn ghost" data-dd="${i}">🗑 ${L('Delete', 'মুছুন')}</button></div></div>`).join('') || `<div class="empty">${L('No files yet.', 'কোনো ফাইল নেই।')}</div>`}</div></section>`);
    $$('[data-g]').forEach(b => b.onclick = () => U().preview([linked[+b.dataset.g].a]));
    $$('[data-de]').forEach(b => b.onclick = () => { const x = linked[+b.dataset.de]; U().openForm(x.mod, x.rec.id); });
    $$('[data-dd]').forEach(b => b.onclick = () => { const x = linked[+b.dataset.dd]; U().removeFile(x.mod, x.rec.id, x.a.id); });
    linked.forEach(async (x, i) => { if (x.a.type === 'application/pdf') return; const f = await App.db.get('files', x.id); const el = $(`[data-g="${i}"] .thumb`); if (f && el) { const u = URL.createObjectURL(f.blob), img = new Image(); img.onload = () => URL.revokeObjectURL(u); img.src = u; img.alt = ''; el.textContent = ''; el.appendChild(img); } });
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(e => { const el = $('#usage'); if (el) el.textContent = L('Browser storage used: ', 'ব্যবহৃত স্টোরেজ: ') + num((e.usage || 0) / 1048576) + ' MB / ' + num(Math.round((e.quota || 0) / 1048576)) + ' MB'; });
  };
  const rep = { id: 'complete', from: '', to: '' };
  const reports = arg => {
    if (arg && App.reports.LIST.some(r => r[0] === arg)) rep.id = arg;
    page(L('Reports & Analytics', 'রিপোর্ট ও বিশ্লেষণ'), `<section class="panel filters"><div class="grid tight"><label class="field wide2"><span>${L('Report', 'রিপোর্ট')}</span><select id="rid">${App.reports.LIST.map((r, i) => `<option value="${r[0]}" ${r[0] === rep.id ? 'selected' : ''}>${num(i + 1)}. ${esc(L(r[1], r[2]))}</option>`).join('')}</select></label><label class="field"><span>${L('From date', 'শুরুর তারিখ')}</span>${U().dateInput('from', rep.from)}</label><label class="field"><span>${L('To date', 'শেষ তারিখ')}</span>${U().dateInput('to', rep.to)}</label><label class="field"><span>${L('Paper', 'কাগজ')}</span><select id="orient"><option value="auto">A4 ${L('auto', 'স্বয়ংক্রিয়')}</option><option value="portrait">A4 ${L('portrait', 'লম্বালম্বি')}</option><option value="landscape">A4 ${L('landscape', 'আড়াআড়ি')}</option></select></label></div><div class="toolbar">${U().exportButtons()}</div></section><div id="out"></div>`);
    const box = $('.filters'); U().wireDates(box);
    let doc;
    const run = () => {
      doc = App.reports.build(rep.id, rep.from, rep.to);
      $('#out').innerHTML = `<section class="panel"><h3>${esc(doc.title)}</h3><p class="muted">${esc(doc.period)}</p>${doc.sections.map(s => `<h4>${esc(s.title)}</h4>${s.rows.length ? `<div class="scroll"><table class="data mini"><thead><tr>${s.head.map((h, i) => `<th class="${s.moneyCols.includes(i) ? 'r' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r => `<tr>${r.map((v, i) => `<td class="${s.moneyCols.includes(i) ? 'r' : ''}" data-l="${esc(s.head[i])}">${esc(s.moneyCols.includes(i) ? money(v) : typeof v === 'number' ? num(v) : v)}</td>`).join('')}</tr>`).join('')}${s.totals ? `<tr class="tot">${s.head.map((h, i) => `<td class="${s.moneyCols.includes(i) ? 'r' : ''}" data-l="${esc(h)}">${s.moneyCols.includes(i) ? money(sum(s.rows, r => r[i])) : i ? '' : L('Total', 'মোট')}</td>`).join('')}</tr>` : ''}</tbody></table></div>` : `<div class="empty">${L('No records in this period.', 'এই সময়ে কোনো রেকর্ড নেই।')}</div>`}`).join('')}</section>`;
    };
    run();
    $('#rid').onchange = e => { rep.id = e.target.value; run(); };
    ['from', 'to'].forEach(k => { const i = $(`[name=${k}]`, box); i.oninput = () => { const v = parseDate(i.value); if (v !== null) { rep[k] = v; run(); } }; });
    $$('[data-x]', box).forEach(b => b.onclick = () => App.export.run(b.dataset.x, doc));
  };
  const exportCenter = () => {
    const item = (id, en, bn, den, dbn, btns) => `<section class="panel"><h3>${L(en, bn)}</h3><p class="muted">${L(den, dbn)}</p><div class="toolbar">${btns.map(([k, t]) => `<button class="btn ${k === 'xlsx' ? '' : 'ghost'}" data-e="${id}:${k}">${t}</button>`).join('')}</div></section>`;
    const all = [['pdf', 'PDF'], ['png', 'PNG'], ['jpg', 'JPEG'], ['xlsx', 'Excel'], ['print', L('Print', 'প্রিন্ট')]];
    page(L('Export Center', 'এক্সপোর্ট সেন্টার'), `<div class="charts">${item('all', 'All data (Excel)', 'সব তথ্য (Excel)', 'Summary with formulas, plus one sheet per register.', 'ফর্মুলা-সহ সারাংশ ও প্রতিটি খাতার আলাদা শিট।', [['xlsx', L('Download XLSX', 'XLSX ডাউনলোড')]])}${item('dash', 'Dashboard image', 'ড্যাশবোর্ডের ছবি', 'High-resolution summary with charts.', 'চার্টসহ উচ্চ রেজোলিউশনের ছবি।', [['png', 'PNG'], ['jpg', 'JPEG']])}
      ${item('complete', 'Complete financial report', 'পূর্ণাঙ্গ আর্থিক প্রতিবেদন', 'Every transaction, date-wise.', 'তারিখ অনুযায়ী সব লেনদেন।', all)}${item('hospital', 'Hospital-wise summary', 'হাসপাতালভিত্তিক সারাংশ', '', '', all)}${item('person', 'Contributor summary', 'সহায়তাকারীদের সারাংশ', '', '', all)}${item('loanSum', 'Loan summary', 'ঋণের সারাংশ', 'Loans, repayments and receivables.', 'ঋণ, পরিশোধ ও পাওনা।', all)}${item('chart', 'Monthly expense charts', 'মাসিক খরচের চার্ট', '', '', [['pdf', 'PDF'], ['png', 'PNG'], ['jpg', 'JPEG']])}</div>
      <p class="muted">${L('To export selected or filtered records, use the buttons above any list.', 'নির্বাচিত বা ফিল্টার করা রেকর্ড এক্সপোর্ট করতে যেকোনো তালিকার উপরের বোতাম ব্যবহার করুন।')}</p>`);
    $$('[data-e]').forEach(b => b.onclick = async () => {
      const [id, k] = b.dataset.e.split(':');
      if (id === 'all') { try { App.export.download(App.export.allWorkbook(), App.export.fileName('family-medical-all-data', 'xlsx')); U().toast(L('Downloaded ✓', 'ডাউনলোড হয়েছে ✓')); } catch (e) { console.error(e); U().toast(e.message, 'err'); } return; }
      if (id === 'dash') return App.export.dashboard(k);
      let doc;
      if (id === 'chart') doc = { title: L('Monthly expense charts', 'মাসিক খরচের চার্ট'), sections: [], charts: App.charts.specs().filter(s => ['monthly', 'category'].includes(s.id)) };
      else if (id === 'loanSum') doc = { title: L('Loan summary', 'ঋণের সারাংশ'), period: L('All dates', 'সব তারিখ'), sections: ['loans', 'repayments', 'receivable'].flatMap(r => App.reports.build(r, '', '').sections) };
      else doc = App.reports.build(id, '', '');
      App.export.run(k, doc);
    });
  };
  const backup = () => {
    const s = App.settings;
    page(L('Backup & Restore', 'ব্যাকআপ ও রিস্টোর'), `<div class="banner warn"><b>${App.sync.session ? L('Records are on this device and in your cloud project. Keep your own backup too: a deletion syncs to every device.', 'তথ্য এই ডিভাইসে ও আপনার ক্লাউড প্রজেক্টে আছে। তবুও নিজের ব্যাকআপ রাখুন: কিছু মুছলে সব ডিভাইস থেকেই মুছে যায়।') : L('Your data is stored only in this browser on this device.', 'আপনার সব তথ্য শুধু এই ডিভাইসের এই ব্রাউজারে রাখা আছে।')}</b> ${L('It can be lost if you clear browsing data, use private mode, reinstall the browser, or the device is damaged or lost. Download a backup regularly and keep a copy somewhere else (pen drive, email or cloud drive).', 'ব্রাউজারের ডেটা মুছলে, প্রাইভেট মোডে চালালে, ব্রাউজার নতুন করে ইনস্টল করলে, বা ডিভাইস নষ্ট/হারালে সব তথ্য চলে যেতে পারে। নিয়মিত ব্যাকআপ নিন এবং একটি কপি অন্য জায়গায় রাখুন (পেনড্রাইভ, ইমেইল বা ক্লাউড ড্রাইভ)।')}</div>
      <div class="charts"><section class="panel"><h3>${L('Download backup', 'ব্যাকআপ ডাউনলোড')}</h3><p class="muted">${L('Last backup', 'শেষ ব্যাকআপ')}: ${esc(fmtStamp(s.lastBackup))}</p><label class="field"><span>${L('Password (optional, encrypts the file)', 'পাসওয়ার্ড (ঐচ্ছিক, ফাইল এনক্রিপ্ট হবে)')}</span><input type="password" id="bpw" autocomplete="new-password"></label><label class="field"><span>${L('Repeat password', 'পাসওয়ার্ড আবার')}</span><input type="password" id="bpw2" autocomplete="new-password"></label><button class="btn" id="bk">${L('Full JSON backup', 'সম্পূর্ণ JSON ব্যাকআপ')}</button><p class="muted">${L('A forgotten password cannot be recovered.', 'পাসওয়ার্ড ভুলে গেলে ফাইল আর খোলা যাবে না।')}</p></section>
      <section class="panel"><h3>${L('Restore / import', 'রিস্টোর / ইমপোর্ট')}</h3><label class="field"><span>${L('Backup file (.json)', 'ব্যাকআপ ফাইল (.json)')}</span><input type="file" id="rf" accept=".json,application/json"></label><label class="field"><span>${L('Password (if encrypted)', 'পাসওয়ার্ড (এনক্রিপ্টেড হলে)')}</span><input type="password" id="rpw"></label><label class="field"><span>${L('Mode', 'পদ্ধতি')}</span><select id="rmode"><option value="merge">${L('Merge — keep current records, add / update from file', 'মার্জ — বর্তমান রেকর্ড রেখে ফাইল থেকে যোগ/হালনাগাদ')}</option><option value="replace">${L('Replace — delete everything, then restore', 'রিপ্লেস — সব মুছে ফাইল থেকে ফেরত আনা')}</option></select></label><button class="btn" id="rs">${L('Restore', 'রিস্টোর')}</button></section>
      <section class="panel"><h3>${L('Database integrity check', 'ডেটাবেস যাচাই')}</h3><p class="muted">${L('Checks links, amounts, IDs and attached files.', 'সংযোগ, টাকার অঙ্ক, আইডি ও সংযুক্ত ফাইল যাচাই করে।')}</p><button class="btn ghost" id="ic">${L('Run check', 'যাচাই করুন')}</button><div id="icout"></div></section></div>`);
    $('#bk').onclick = async () => {
      const a = $('#bpw').value; if (a !== $('#bpw2').value) return U().toast(L('Passwords do not match.', 'পাসওয়ার্ড মেলেনি।'), 'err');
      try { await App.backup.save(a); U().toast(L('Backup downloaded ✓ Keep it somewhere safe.', 'ব্যাকআপ ডাউনলোড হয়েছে ✓ নিরাপদে রাখুন।')); App.render(); } catch (e) { U().toast(e.message, 'err'); }
    };
    $('#rs').onclick = async () => {
      const file = $('#rf').files[0]; if (!file) return U().toast(L('Choose a backup file.', 'ব্যাকআপ ফাইল বাছুন।'), 'err');
      try {
        const o = await App.backup.read(await file.text(), $('#rpw').value), mode = $('#rmode').value;
        const count = App.STORES.filter(x => App.MODULES[x]).reduce((a, x) => a + o.stores[x].length, 0);
        const msg = L(`Backup of ${fmtDate(String(o.exported).slice(0, 10))} with ${count} records.`, `${fmtDate(String(o.exported).slice(0, 10))} তারিখের ব্যাকআপ, ${num(count)}টি রেকর্ড।`) + '\n\n' + (mode === 'replace' ? L('ALL current data will be deleted and replaced. Download a backup of the current data first if unsure.', 'বর্তমান সব তথ্য মুছে যাবে। নিশ্চিত না হলে আগে বর্তমান তথ্যের ব্যাকআপ নিন।') : L('New and newer records will be added.', 'নতুন ও হালনাগাদ রেকর্ড যোগ হবে।'));
        if (!(await U().confirmBox(msg + cloudWarn(), L('Restore', 'রিস্টোর'), mode === 'replace'))) return;
        await App.backup.restore(o, mode); if (App.channel) App.channel.postMessage('changed'); U().toast(L('Data restored ✓', 'তথ্য ফেরত আনা হয়েছে ✓')); App.render();
      } catch (e) { U().toast(e.message, 'err'); }
    };
    $('#ic').onclick = async () => {
      const r = await App.backup.integrity(), out = $('#icout');
      out.innerHTML = `<p><b>${r.issues.length ? '⚠ ' + num(r.issues.length) + L(' problem(s) found', 'টি সমস্যা পাওয়া গেছে') : '✓ ' + L('No problems found', 'কোনো সমস্যা নেই')}</b> — ${num(r.records)} ${L('records', 'রেকর্ড')}, ${num(r.files)} ${L('files', 'ফাইল')}</p><ul>${r.issues.map(i => `<li>${esc(i)}</li>`).join('')}</ul>${r.orphans.length ? `<button class="btn ghost" id="clean">${L('Remove unused files', 'অব্যবহৃত ফাইল মুছুন')} (${num(r.orphans.length)})</button>` : ''}`;
      if (r.orphans.length) $('#clean').onclick = async () => { await U().commit(r.orphans.map(id => ({ type: 'del', store: 'files', id }))); $('#ic').click(); };
    };
  };
  const settings = () => {
    const s = App.settings, opt = (v, cur, t) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(t)}</option>`;
    page(L('Settings', 'সেটিংস'), `<div class="charts"><section class="panel"><h3>${L('Display', 'প্রদর্শন')}</h3>
      <label class="field"><span>${L('Language', 'ভাষা')}</span><select data-s="lang">${opt('bn', s.lang, 'বাংলা')}${opt('en', s.lang, 'English')}</select></label><label class="field"><span>${L('Time format', 'সময়ের ধরন')}</span><select data-s="clock">${opt('12', s.clock, L('12-hour', '১২ ঘণ্টা'))}${opt('24', s.clock, L('24-hour', '২৪ ঘণ্টা'))}</select></label><label class="field"><span>${L('Digits in Bengali view', 'বাংলায় সংখ্যা')}</span><select data-s="bnDigits">${opt('false', s.bnDigits, '0123')}${opt('true', s.bnDigits, '০১২৩')}</select></label><label class="field"><span>${L('Rows per page', 'প্রতি পাতায় সারি')}</span><select data-s="pageSize">${[10, 20, 50, 100].map(n => opt(n, s.pageSize, n)).join('')}</select></label><label class="field"><span>${L('Backup reminder', 'ব্যাকআপ রিমাইন্ডার')}</span><select data-s="backupDays">${[1, 3, 7, 14, 30].map(n => opt(n, s.backupDays, L(`Every ${n} days`, `প্রতি ${num(n)} দিনে`))).join('')}</select></label></section>
      <section class="panel"><h3>${L('PIN lock', 'পিন লক')}</h3><p class="muted">${L('Hides the app from casual viewers. It does not encrypt the data stored in the browser.', 'অন্য কেউ যেন সহজে দেখতে না পারে তার জন্য। এটি ব্রাউজারের ডেটা এনক্রিপ্ট করে না।')}</p>${s.pinHash ? `<label class="field"><span>${L('Current PIN', 'বর্তমান পিন')}</span><input type="password" id="oldpin" inputmode="numeric"></label>` : ''}<label class="field"><span>${L('New PIN (4–12 digits)', 'নতুন পিন (৪–১২ সংখ্যা)')}</span><input type="password" id="pin" inputmode="numeric"></label><button class="btn" id="setpin">${L('Set PIN', 'পিন সেট')}</button> ${s.pinHash ? `<button class="btn ghost" id="rmpin">${L('Remove PIN', 'পিন সরান')}</button>` : ''}</section>
      <section class="panel"><h3>${L('Data', 'তথ্য')}</h3><p><button class="btn ghost" id="dl">${L('Load demo data', 'ডেমো ডেটা লোড')}</button> <button class="btn ghost" id="dr">${L('Remove all demo data', 'সব ডেমো ডেটা মুছুন')}</button></p><p><button class="btn danger" id="wipe">${L('Delete ALL data', 'সব তথ্য মুছুন')}</button></p></section></div>`);
    $$('[data-s]').forEach(el => el.onchange = () => { const k = el.dataset.s; s[k] = k === 'bnDigits' ? el.value === 'true' : ['pageSize', 'backupDays'].includes(k) ? +el.value : el.value; App.saveSettings(); App.paintChrome(); App.render(); });
    const oldOk = async () => !s.pinHash || (await App.backup.checkPin($('#oldpin').value)) || (U().toast(L('Current PIN is wrong.', 'বর্তমান পিন ভুল।'), 'err'), false);
    $('#setpin').onclick = async () => { const v = $('#pin').value; if (!/^\d{4,12}$/.test(v)) return U().toast(L('PIN must be 4–12 digits.', 'পিন ৪–১২ সংখ্যার হতে হবে।'), 'err'); if (!(await oldOk())) return; await App.backup.setPin(v); U().toast(L('PIN set ✓', 'পিন সেট হয়েছে ✓')); App.paintChrome(); App.render(); };
    if ($('#rmpin')) $('#rmpin').onclick = async () => { if (!(await oldOk())) return; await App.backup.setPin(''); U().toast(L('PIN removed', 'পিন সরানো হয়েছে')); App.paintChrome(); App.render(); };
    $('#dl').onclick = async () => { U().toast((await App.demo.load()) ? L('Demo data loaded', 'ডেমো ডেটা যোগ হয়েছে') : L('Demo data is already loaded', 'ডেমো ডেটা আগেই আছে')); };
    $('#dr').onclick = removeDemo;
    $('#wipe').onclick = async () => {
      if (!(await oldOk())) return;
      if (!(await U().confirmBox(L('Delete every record, file and the audit log? Take a backup first.', 'সব রেকর্ড, ফাইল ও লগ মুছবেন? আগে ব্যাকআপ নিন।') + cloudWarn(), L('Continue', 'এগিয়ে যান'), true))) return;
      if (!(await U().confirmBox(L('Final confirmation: this cannot be undone.', 'শেষবার নিশ্চিত করুন: এটি আর ফেরানো যাবে না।'), L('Delete everything', 'সব মুছুন'), true))) return;
      await U().commit(App.STORES.map(x => ({ type: 'clear', store: x }))); U().toast(L('All data deleted', 'সব তথ্য মুছে ফেলা হয়েছে')); location.hash = '#dashboard';
    };
  };

  const account = () => {
    const S = App.sync, s = S.session, field = (id, label, type, ac) => `<label class="field"><span>${esc(label)}</span><input id="${id}" type="${type}" autocomplete="${ac || 'off'}"></label>`;
    const busy = async (btn, job) => { btn.disabled = true; try { await job(); } catch (e) { U().toast(S.explain(e), 'err'); } finally { btn.disabled = false; } };
    const ask = n => U().confirmBox(L(`This device has ${n} record(s). They will be added to the family cloud records.`, `এই ডিভাইসে ${num(n)}টি রেকর্ড আছে। এগুলো পারিবারিক ক্লাউড হিসাবে যোগ হবে।`), L('Add and sign in', 'যোগ করে লগইন'));
    const title = L('Account & Sync', 'অ্যাকাউন্ট ও সিঙ্ক');
    if (!s || s.expired) {
      page(title, `<div class="banner">${L('Signed in, records are copied to your private Supabase project and appear on every signed-in device. Without signing in they stay on this device only.', 'লগইন করলে তথ্য আপনার নিজস্ব Supabase প্রজেক্টে রাখা হয় এবং লগইন করা সব ডিভাইসে দেখা যায়। লগইন না করলে তথ্য শুধু এই ডিভাইসে থাকে।')}</div>
        <div class="charts"><section class="panel"><h3>${L('Sign in', 'লগইন')}</h3><form id="lin">${field('le', L('Email', 'ইমেইল'), 'email', 'username')}${field('lp', L('Password', 'পাসওয়ার্ড'), 'password', 'current-password')}<button class="btn">${L('Sign in', 'লগইন')}</button></form></section>
        <section class="panel"><h3>${L('First time? Create account with a code', 'প্রথমবার? কোড দিয়ে অ্যাকাউন্ট খুলুন')}</h3><form id="join">${field('je', L('Email', 'ইমেইল'), 'email', 'username')}${field('jp', L('New password (8+ characters)', 'নতুন পাসওয়ার্ড (৮+ অক্ষর)'), 'password', 'new-password')}${field('jc', L('Setup / invite code', 'সেটআপ / আমন্ত্রণ কোড'), 'text')}<button class="btn">${L('Create account', 'অ্যাকাউন্ট খুলুন')}</button></form></section></div>`);
      const enter = async (email, pw) => { if (await S.signIn(email, pw, ask)) { U().toast(L('Signed in ✓', 'লগইন হয়েছে ✓')); App.render(); } };
      $('#lin').onsubmit = e => { e.preventDefault(); busy(e.submitter, () => enter($('#le').value, $('#lp').value)); };
      $('#join').onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => { const email = $('#je').value, pw = $('#jp').value; await S.join(email, pw, $('#jc').value); await enter(email, pw); }); };
      return;
    }
    const owner = s.role === 'owner';
    page(title, `<div class="charts"><section class="panel"><h3>${L('Signed in', 'লগইন করা আছে')}</h3><p><b>${esc(s.user.email)}</b> · ${owner ? L('Owner', 'মালিক') : L('Member', 'সদস্য')}</p><p>${esc(S.statusText())}</p><button class="btn" id="now">${L('Sync now', 'এখনই সিঙ্ক')}</button> <button class="btn ghost" id="out">${L('Sign out', 'লগআউট')}</button></section>
      <section class="panel"><h3>${L('Change password', 'পাসওয়ার্ড বদলান')}</h3>${field('np', L('New password (8+ characters)', 'নতুন পাসওয়ার্ড (৮+ অক্ষর)'), 'password', 'new-password')}<button class="btn ghost" id="cp">${L('Change', 'বদলান')}</button></section>
      <section class="panel"><h3>${L('Family members', 'পরিবারের সদস্য')}</h3><div id="mem" class="muted">${L('Loading…', 'আসছে…')}</div>${owner ? `${field('ie', L('Invite by email', 'ইমেইল দিয়ে আমন্ত্রণ'), 'email')}<button class="btn" id="inv">${L('Create invite code', 'আমন্ত্রণ কোড তৈরি')}</button><div id="code"></div>` : ''}<p class="muted">${L('Every member can add, edit and delete all records.', 'প্রত্যেক সদস্য সব রেকর্ড যোগ, বদল ও মুছতে পারেন।')}</p></section></div>`);
    $('#now').onclick = e => busy(e.target, async () => { await S.run(); App.render(); });
    $('#out').onclick = () => {
      const m = U().modal(L('Sign out', 'লগআউট'), `${S.state.pending ? `<p class="err">${L('Some changes are not uploaded yet and would be lost if you remove the copy.', 'কিছু পরিবর্তন এখনো আপলোড হয়নি। কপি মুছলে সেগুলো হারাবে।')}</p>` : ''}<label><input type="checkbox" id="wipe" ${S.state.pending ? '' : 'checked'}> ${L('Also remove the copy on this device (cloud records stay)', 'এই ডিভাইসের কপিও মুছুন (ক্লাউডের তথ্য থাকবে)')}</label><div class="actions"><button class="btn" type="button" id="go">${L('Sign out', 'লগআউট')}</button></div>`);
      $('#go', m.el).onclick = async () => { const wipe = $('#wipe', m.el).checked; m.close(); await S.signOut(wipe); U().toast(L('Signed out', 'লগআউট হয়েছে')); App.render(); };
    };
    $('#cp').onclick = e => busy(e.target, async () => { const v = $('#np').value; if (v.length < 8) throw Object.assign(new Error(), { code: 'password' }); await S.changePassword(v); $('#np').value = ''; U().toast(L('Password changed ✓', 'পাসওয়ার্ড বদলেছে ✓')); });
    const list = async () => {
      try {
        const rows = await S.members(), box = $('#mem'); if (!box) return;
        box.classList.remove('muted');
        box.innerHTML = rows.map(m => `<p>${esc(m.email)} · ${m.role === 'owner' ? L('Owner', 'মালিক') : L('Member', 'সদস্য')} ${owner && m.role !== 'owner' ? `<button class="btn ghost" data-rmm="${esc(m.user_id)}">${L('Remove', 'বাদ দিন')}</button>` : ''}</p>`).join('');
        $$('[data-rmm]', box).forEach(b => b.onclick = async () => { if (await U().confirmBox(L('Remove this person\'s access?', 'এই সদস্যের অনুমতি বাতিল করবেন?'), L('Remove', 'বাদ দিন'), true)) busy(b, async () => { await S.removeMember(b.dataset.rmm); await list(); }); });
      } catch (e) { const box = $('#mem'); if (box) box.textContent = S.explain(e); }
    };
    list();
    if (owner) $('#inv').onclick = e => busy(e.target, async () => { const email = $('#ie').value.trim(); if (!/^\S+@\S+\.\S+$/.test(email)) throw Object.assign(new Error(), { code: 'input' }); const code = await S.invite(email); $('#code').innerHTML = `<div class="banner">${L('Give this code to', 'এই কোডটি দিন')} <b>${esc(email)}</b>: <code>${esc(code)}</code><br>${L('Works once, for 7 days.', 'একবার ব্যবহারযোগ্য, ৭ দিন মেয়াদ।')}</div>`; });
  };

  const NAV = [
    ['dashboard', '▦', 'Dashboard', 'ড্যাশবোর্ড', dashboard],
    ['patient', '👤', 'Patient Profile', 'রোগীর প্রোফাইল', () => patientForm(L('Patient Profile', 'রোগীর প্রোফাইল'), PF)],
    ['accident', '⚠', 'Accident Information', 'দুর্ঘটনার তথ্য', () => patientForm(L('Accident Information', 'দুর্ঘটনার তথ্য'), AF)],
    ['hospitals', '🏥', 'Hospital Management', 'হাসপাতাল ব্যবস্থাপনা', hospitals],
    ['stays', '🛏', 'Admission & Bed History', 'ভর্তি ও বেড ইতিহাস', stays],
    ['doctors', '🩺', 'Doctors & Treatment', 'ডাক্তার ও চিকিৎসা', () => registers(L('Doctors & Treatment', 'ডাক্তার ও চিকিৎসা'), ['doctors', 'visits'])],
    ['medicines', '💊', 'Medicine & Pharmacy', 'ওষুধ ও ফার্মেসি', medicines],
    ['expenses', '🧾', 'Medical Expenses', 'চিকিৎসা খরচ', () => registers(L('Medical Expenses', 'চিকিৎসা খরচ'), ['expenses'])],
    ['tips', '🤝', 'Tips & Gratuity', 'বকশিশ', () => registers(L('Tips & Gratuity', 'বকশিশ'), ['tips'], `<div class="banner">${L('Tips are kept separate from official hospital bills.', 'বকশিশ হাসপাতালের অফিসিয়াল বিল থেকে আলাদা রাখা হয়।')} <a href="#reports/tips">${L('Person / category / hospital reports →', 'ব্যক্তি / ধরন / হাসপাতালভিত্তিক রিপোর্ট →')}</a></div>`)],
    ['transport', '🚑', 'Ambulance & Transportation', 'অ্যাম্বুলেন্স ও যাতায়াত', () => registers(L('Ambulance & Transportation', 'অ্যাম্বুলেন্স ও যাতায়াত'), ['transport'])],
    ['food', '🍲', 'Food & Daily Expenses', 'খাবার ও দৈনন্দিন খরচ', () => registers(L('Food & Daily Expenses', 'খাবার ও দৈনন্দিন খরচ'), ['food'])],
    ['others', '🗂', 'Other Expenses', 'অন্যান্য খরচ', () => registers(L('Other Expenses', 'অন্যান্য খরচ'), ['others'])],
    ['received', '💰', 'Money Received', 'প্রাপ্ত টাকা', () => registers(L('Money Received', 'প্রাপ্ত টাকা'), ['contributions'], `<div class="banner">${L('Choosing type "Loan" saves the entry in Loan Management, never as a gift.', '"ঋণ" বেছে নিলে এন্ট্রিটি ঋণ খাতায় যায়, উপহার হিসেবে গোনা হয় না।')} <a href="#reports/person">${L('Contributor-wise report →', 'দাতাভিত্তিক রিপোর্ট →')}</a></div>`)],
    ['gifts', '🎁', 'Gift & Donation', 'উপহার ও অনুদান', gifts],
    ['loans', '🏦', 'Loan Management', 'ঋণ ব্যবস্থাপনা', () => { const t = C().totals(); registers(L('Loan Management', 'ঋণ ব্যবস্থাপনা'), ['loans', 'repayments'], cards([[L('Total Loan Received', 'মোট ঋণ গ্রহণ'), money(t.loanAll)], [L('Total Repaid', 'মোট পরিশোধ'), money(t.repAll), 'good'], [L('Remaining Balance', 'বাকি ঋণ'), money(t.loanOutstanding), 'warn']])); }],
    ['receivables', '📥', 'Receivable Collection', 'পাওনা আদায়', () => { const t = C().totals(); registers(L('Receivable Collection', 'পাওনা আদায়'), ['receivables', 'collections'], cards([[L('Total Receivable', 'মোট পাওনা'), money(t.receivable)], [L('Collected', 'আদায়'), money(t.collectedAll), 'good'], [L('Remaining', 'বাকি'), money(t.receivableOutstanding), 'warn']])); }],
    ['transactions', '⇄', 'Transaction History', 'লেনদেনের ইতিহাস', transactions],
    ['documents', '📎', 'Documents & Receipts', 'নথি ও রসিদ', documents],
    ['reports', '📊', 'Reports & Analytics', 'রিপোর্ট ও বিশ্লেষণ', reports],
    ['export', '⤓', 'Export Center', 'এক্সপোর্ট সেন্টার', exportCenter],
    ['backup', '🛟', 'Backup & Restore', 'ব্যাকআপ ও রিস্টোর', backup],
    ['settings', '⚙', 'Settings', 'সেটিংস', settings],
    ['account', '☁', 'Account & Sync', 'অ্যাকাউন্ট ও সিঙ্ক', account],
  ];
  return { NAV, refresh, search, q, patientPairs, kpis, onSearch: null };
})();
