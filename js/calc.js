/* calc.js — derived figures. The ledger is built from the registers, so nothing is ever stored (or counted) twice. */
'use strict';
App.calc = (() => {
  const D = () => App.data;
  const byId = (store, id) => D()[store].find(r => r.id === id);
  const refName = (store, id) => {
    const r = byId(store, id); if (!r) return '';
    if (store === 'loans' || store === 'receivables') return r.name;
    return r.name;
  };
  const medTotal = r => r.items && r.items.length ? sum(r.items, i => (Number(i.qty) || 0) * (Number(i.price) || 0)) : Number(r.amount) || 0;
  const medPaid = r => r.paid === '' || r.paid == null ? medTotal(r) : Number(r.paid) || 0;
  const repaid = loanId => sum(D().repayments.filter(x => x.loanId === loanId), x => x.amount);
  const loanBalance = l => (paisa(l.amount) - paisa(repaid(l.id))) / 100;
  const collected = id => sum(D().collections.filter(x => x.receivableId === id), x => x.amount);
  const recvBalance = r => (paisa(r.amount) - paisa(collected(r.id))) / 100;
  const loanStatus = l => loanBalance(l) <= 0 ? 'Settled' : (l.deadline && l.deadline < todayISO() ? 'Overdue' : (repaid(l.id) > 0 ? 'Partial' : 'Open'));

  const BUCKETS = {
    hospital: ['Hospital', 'হাসপাতাল খরচ'], medicine: ['Medicine', 'ওষুধ'], doctor: ['Doctor Fees', 'ডাক্তার ফি'], tips: ['Tips / Gratuity', 'বকশিশ'],
    transport: ['Transportation', 'যাতায়াত'], food: ['Food & Necessities', 'খাবার ও প্রয়োজনীয়'], other: ['Other', 'অন্যান্য'],
  };
  const bucketOfExpense = c => c === 'Ambulance' ? 'transport' : (c === 'Doctor Consultation' || c === 'Surgeon Fees') ? 'doctor' : 'hospital';

  /* kind: expense | contribution | loan | collection | repayment */
  const ledger = () => {
    const out = [];
    const add = (module, r, kind, o) => out.push(Object.assign({
      id: r.txnId, rid: r.id, module, kind, date: r.date || '', time: r.time || '', method: r.method || '', reference: r.reference || '',
      bank: r.bank || '', hospitalId: r.hospitalId || '', hospital: refName('hospitals', r.hospitalId), notes: r.notes || '', attachments: r.attachments || [],
      amount: Number(r.amount) || 0, pending: 0, person: '', categoryLabel: '', description: '',
    }, o));
    D().expenses.forEach(r => add('expenses', r, 'expense', { bucket: bucketOfExpense(r.category), category: r.category, categoryLabel: optLabel('expenseCat', r.category), person: r.paidTo || '', description: r.description || '' }));
    D().medicines.forEach(r => add('medicines', r, 'expense', { bucket: 'medicine', category: 'Medicine', categoryLabel: L('Medicine', 'ওষুধ'), person: r.pharmacy || '', pharmacy: r.pharmacy, description: (r.items || []).map(i => i.name).join(', '), amount: medTotal(r), pending: Math.max(0, (paisa(medTotal(r)) - paisa(medPaid(r))) / 100) }));
    D().visits.forEach(r => add('visits', r, 'expense', { bucket: 'doctor', category: 'Doctor Consultation', categoryLabel: L('Doctor Fee', 'ডাক্তার ফি'), person: refName('doctors', r.doctorId), description: L('Consultation', 'পরামর্শ'), pending: r.payStatus === 'Pending' ? Number(r.amount) || 0 : 0 }));
    D().tips.forEach(r => add('tips', r, 'expense', { bucket: 'tips', category: r.category, categoryLabel: L('Tip: ', 'বকশিশ: ') + optLabel('staffCat', r.category), staffCat: r.category, person: r.staffName || '', description: r.purpose || '' }));
    D().transport.forEach(r => add('transport', r, 'expense', { bucket: 'transport', category: r.category, categoryLabel: optLabel('vehicle', r.category), person: r.driver || '', description: [r.from, r.to].filter(Boolean).join(' → ') }));
    D().food.forEach(r => add('food', r, 'expense', { bucket: 'food', category: r.category, categoryLabel: optLabel('foodCat', r.category), person: r.vendor || '', description: r.item || '' }));
    D().others.forEach(r => add('others', r, 'expense', { bucket: 'other', category: r.category, categoryLabel: r.category, person: r.paidTo || '', description: r.description || '' }));
    D().contributions.forEach(r => add('contributions', r, 'contribution', { category: r.type, categoryLabel: optLabel('contribType', r.type), person: r.name, description: r.purpose || '' }));
    D().loans.forEach(r => add('loans', r, 'loan', { category: 'Loan', categoryLabel: L('Loan received', 'ঋণ গ্রহণ'), person: r.name, description: r.purpose || '' }));
    D().repayments.forEach(r => add('repayments', r, 'repayment', { category: 'Loan Repayment', categoryLabel: L('Loan repayment', 'ঋণ পরিশোধ'), person: refName('loans', r.loanId), description: r.notes || '' }));
    D().collections.forEach(r => add('collections', r, 'collection', { category: 'Collection', categoryLabel: L('Collection', 'পাওনা আদায়'), person: refName('receivables', r.receivableId), description: (byId('receivables', r.receivableId) || {}).reason || '' }));
    return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  };
  const KINDS = { expense: ['Expense', 'খরচ'], contribution: ['Gift / Support', 'উপহার / সহায়তা'], loan: ['Loan Received', 'ঋণ গ্রহণ'], collection: ['Collection', 'আদায়'], repayment: ['Loan Repayment', 'ঋণ পরিশোধ'] };
  const kindLabel = k => L(...KINDS[k]);
  const inRange = (d, from, to) => (!from || d >= from) && (!to || d <= to);

  /* Totals of a ledger slice; loan and receivable balances are always "as of the end date". */
  const totals = (from, to) => {
    const all = ledger(), tx = all.filter(t => inRange(t.date, from, to));
    const k = kind => sum(tx.filter(t => t.kind === kind), t => t.amount);
    const b = name => sum(tx.filter(t => t.bucket === name), t => t.amount);
    const ct = types => sum(tx.filter(t => t.kind === 'contribution' && types.includes(t.category)), t => t.amount);
    const r = {
      hospital: b('hospital'), medicine: b('medicine'), doctor: b('doctor'), tips: b('tips'), transport: b('transport'), food: b('food'), other: b('other'),
      expenses: k('expense'), contributions: k('contribution'), loans: k('loan'), collections: k('collection'), repayments: k('repayment'),
      gift: ct(['Gift']), donation: ct(['Donation']), family: ct(['Family Support']), otherContrib: ct(['Friends Support', 'Relative Support', 'Advance', 'Other']),
      unpaid: sum(tx.filter(t => t.kind === 'expense'), t => t.pending),
    };
    r.medical = sum([r.hospital, r.medicine, r.doctor]);
    r.giftDonation = sum([r.gift, r.donation]);
    r.received = sum([r.contributions, r.loans, r.collections]);
    r.net = (paisa(r.received) - paisa(r.expenses) - paisa(r.repayments)) / 100;
    const upto = x => !to || x.date <= to;
    const loanAll = sum(D().loans.filter(upto), x => x.amount), repAll = sum(D().repayments.filter(upto), x => x.amount);
    const dueAll = sum(D().receivables.filter(upto), x => x.amount), colAll = sum(D().collections.filter(upto), x => x.amount);
    r.loanOutstanding = (paisa(loanAll) - paisa(repAll)) / 100; r.loanAll = loanAll; r.repAll = repAll;
    r.receivable = dueAll; r.collectedAll = colAll; r.receivableOutstanding = (paisa(dueAll) - paisa(colAll)) / 100;
    return r;
  };
  const group = (list, key, val) => {
    const m = new Map();
    list.forEach(x => { const k = key(x) || '—'; const g = m.get(k) || { key: k, count: 0, p: 0, items: [] }; g.count++; g.p += paisa(val(x)); g.items.push(x); m.set(k, g); });
    return Array.from(m.values(), g => ({ key: g.key, count: g.count, total: g.p / 100, items: g.items }));
  };
  /* Calendar days spent admitted; overlapping or back-to-back admissions count once. */
  const hospDays = () => {
    const days = new Set(), today = todayISO();
    D().admissions.forEach(a => {
      if (!a.date || a.date > today) return;
      let t = Date.parse(a.date + 'T00:00:00Z'); const end = Date.parse((a.dischargeDate || today) + 'T00:00:00Z');
      for (let i = 0; t <= end && i < 4000; i++, t += 864e5) days.add(t);
    });
    return days.size;
  };
  const current = () => {
    const latest = arr => arr.slice().sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')))[0];
    return { admission: latest(D().admissions.filter(a => !a.dischargeDate)), stay: latest(D().stays.filter(s => !s.dischargeDate && !s.transferDate)) };
  };
  const stayCharge = s => {
    if (s.totalCharge !== '' && s.totalCharge != null) return Number(s.totalCharge) || 0;
    const end = s.transferDate || s.dischargeDate || todayISO();
    const n = Math.max(1, Math.round((Date.parse(end) - Date.parse(s.date)) / 864e5));
    return (paisa(s.dailyCharge) * n) / 100;
  };
  return { byId, refName, medTotal, medPaid, repaid, loanBalance, collected, recvBalance, loanStatus, ledger, totals, group, inRange, hospDays, current, stayCharge, BUCKETS, kindLabel, KINDS };
})();
