/* reports.js — the 22 reports. Each returns {title, sections}; one structure feeds screen, Excel, PDF and images. */
'use strict';
App.reports = (() => {
  const C = () => App.calc;
  /* section: {title, head[], rows[][] (raw numbers in money columns), moneyCols[], totals} */
  const section = (title, columns, rows) => ({
    title, head: columns.map(c => c.label), moneyCols: columns.map((c, i) => c.money ? i : -1).filter(i => i > -1),
    rows: rows.map(r => columns.map(c => c.money ? Number(c.sort ? c.sort(r) : 0) : c.text(r))), totals: columns.some(c => c.money),
  });
  const table = (title, head, rows, moneyCols, totals) => ({ title, head, rows, moneyCols: moneyCols || [], totals: totals !== false && !!(moneyCols || []).length });

  const txSection = (title, tx) => table(title,
    [L('Date', 'তারিখ'), L('Transaction ID', 'ট্রানজেকশন আইডি'), L('Category', 'খাত'), L('Person / Organisation', 'ব্যক্তি / প্রতিষ্ঠান'), L('Description', 'বিবরণ'), L('Hospital', 'হাসপাতাল'), L('Method', 'পদ্ধতি'), L('Amount', 'টাকা')],
    tx.map(t => [fmtDate(t.date), t.id, t.categoryLabel, t.person, t.description, t.hospital, optLabel('method', t.method), t.amount]), [7]);
  const summary = (title, pairs) => table(title, [L('Item', 'খাত'), L('Amount', 'টাকা')], pairs, [1], false);
  const grouped = (title, label, list, key, val) => table(title, [label, L('Entries', 'সংখ্যা'), L('Total', 'মোট')],
    C().group(list, key, val || (x => x.amount)).sort((a, b) => b.total - a.total).map(g => [g.key, g.count, g.total]), [2]);
  const modSection = (mod, from, to, filter, title) => {
    const rows = App.data[mod].filter(r => (mod === 'receivables' || C().inRange(r.date || '', from, to)) && (!filter || filter(r)))
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    return section(title || App.ui.title(mod), App.ui.moduleColumns(mod), rows);
  };
  const financialSummary = (from, to) => {
    const t = C().totals(from, to);
    return summary(L('Financial summary', 'আর্থিক সারসংক্ষেপ'), [
      [L('Total expenses', 'মোট খরচ'), t.expenses], [L('— of which unpaid bills', '— এর মধ্যে অপরিশোধিত বিল'), t.unpaid],
      [L('Gifts, donations & support (not loans)', 'উপহার, অনুদান ও সহায়তা (ঋণ ছাড়া)'), t.contributions], [L('Loans received', 'গৃহীত ঋণ'), t.loans], [L('Receivables collected', 'আদায়কৃত পাওনা'), t.collections],
      [L('Total money received', 'মোট প্রাপ্ত টাকা'), t.received], [L('Loan repayments', 'ঋণ পরিশোধ'), t.repayments], [L('Net available funds', 'নিট হাতে থাকা অর্থ'), t.net],
      [L('Outstanding loan', 'বাকি ঋণ'), t.loanOutstanding], [L('Outstanding receivable', 'বাকি পাওনা'), t.receivableOutstanding]]);
  };
  const breakdown = (from, to) => { const t = C().totals(from, to); return table(L('Expense breakdown', 'খরচের বিভাজন'), [L('Category', 'খাত'), L('Amount', 'টাকা')], Object.keys(C().BUCKETS).map(k => [L(...C().BUCKETS[k]), t[k]]), [1]); };

  const led = (from, to, pred) => C().ledger().filter(t => C().inRange(t.date, from, to) && (!pred || pred(t)));
  const exp = t => t.kind === 'expense';
  const period = key => (from, to, title, label, len) => {
    const g = C().group(led(from, to), t => t.date.slice(0, len), () => 0).sort((a, b) => a.key.localeCompare(b.key));
    const s = (items, kind) => sum(items.filter(x => x.kind === kind), x => x.amount);
    return table(title, [label, L('Expenses', 'খরচ'), L('Gifts / Support', 'উপহার / সহায়তা'), L('Loans', 'ঋণ'), L('Collections', 'আদায়'), L('Repayments', 'ঋণ পরিশোধ'), L('Net', 'নিট')],
      g.map(x => { const e = s(x.items, 'expense'), c = s(x.items, 'contribution'), l = s(x.items, 'loan'), col = s(x.items, 'collection'), r = s(x.items, 'repayment'); return [len === 10 ? fmtDate(x.key) : digits(x.key.slice(5) + '-' + x.key.slice(0, 4)), e, c, l, col, r, (paisa(c) + paisa(l) + paisa(col) - paisa(e) - paisa(r)) / 100]; }), [1, 2, 3, 4, 5, 6]);
  };

  const LIST = [
    ['complete', 'Complete Accident Financial Report', 'দুর্ঘটনার পূর্ণাঙ্গ আর্থিক প্রতিবেদন', (f, t) => [financialSummary(f, t), breakdown(f, t), txSection(L('Date-wise expenses', 'তারিখভিত্তিক খরচ'), led(f, t, exp)), modSection('contributions', f, t), modSection('loans', f, t), modSection('repayments', f, t), modSection('receivables', f, t), modSection('collections', f, t)]],
    ['medical', 'Complete Medical Expense Report', 'পূর্ণাঙ্গ চিকিৎসা খরচ প্রতিবেদন', (f, t) => { const x = led(f, t, q => ['hospital', 'medicine', 'doctor'].includes(q.bucket)); return [grouped(L('By category', 'খাতভিত্তিক'), L('Category', 'খাত'), x, q => q.categoryLabel), txSection(L('Transactions', 'লেনদেন'), x)]; }],
    ['hospital', 'Hospital-wise Expense Report', 'হাসপাতালভিত্তিক খরচ প্রতিবেদন', (f, t) => { const x = led(f, t, exp); return [grouped(L('Summary', 'সারাংশ'), L('Hospital', 'হাসপাতাল'), x, q => q.hospital || L('Not linked', 'উল্লেখ নেই'))].concat(App.data.hospitals.map(h => txSection(h.name, x.filter(q => q.hospitalId === h.id))).filter(s => s.rows.length)); }],
    ['admissions', 'Hospital Admission History', 'হাসপাতালে ভর্তির ইতিহাস', (f, t) => [modSection('admissions', f, t)]],
    ['stays', 'ICU / Cabin / Ward History', 'আইসিইউ / কেবিন / ওয়ার্ড ইতিহাস', (f, t) => [modSection('stays', f, t)]],
    ['pharmacy', 'Pharmacy-wise Purchase Report', 'ফার্মেসিভিত্তিক ক্রয় প্রতিবেদন', (f, t) => { const rows = App.data.medicines.filter(r => C().inRange(r.date, f, t)); return [table(L('Pharmacy summary', 'ফার্মেসি সারাংশ'), [L('Pharmacy', 'ফার্মেসি'), L('Invoices', 'ইনভয়েস'), L('Purchased', 'ক্রয়'), L('Paid', 'পরিশোধ'), L('Outstanding', 'বাকি')], C().group(rows, r => r.pharmacy, C().medTotal).map(g => [g.key, g.count, g.total, sum(g.items, C().medPaid), sum(g.items, r => C().medTotal(r) - C().medPaid(r))]), [2, 3, 4]), grouped(L('Daily purchases', 'দৈনিক ক্রয়'), L('Date', 'তারিখ'), rows, r => fmtDate(r.date), C().medTotal), grouped(L('Monthly purchases', 'মাসিক ক্রয়'), L('Month', 'মাস'), rows, r => digits(r.date.slice(5, 7) + '-' + r.date.slice(0, 4)), C().medTotal), modSection('medicines', f, t)]; }],
    ['medicine', 'Medicine Purchase Report', 'ওষুধ ক্রয় প্রতিবেদন', (f, t) => { const items = []; App.data.medicines.filter(r => C().inRange(r.date, f, t)).sort((a, b) => a.date.localeCompare(b.date)).forEach(r => (r.items || []).forEach(i => items.push({ r, i, a: paisa((+i.qty || 0) * (+i.price || 0)) / 100 }))); return [grouped(L('Medicine-wise total', 'ওষুধভিত্তিক মোট'), L('Medicine', 'ওষুধ'), items, x => x.i.name + (x.i.strength ? ' ' + x.i.strength : ''), x => x.a), table(L('Purchase history', 'ক্রয়ের ইতিহাস'), [L('Date', 'তারিখ'), L('Medicine', 'ওষুধ'), L('Generic', 'জেনেরিক'), L('Strength', 'শক্তি'), L('Qty', 'পরিমাণ'), L('Unit price', 'একক মূল্য'), L('Pharmacy', 'ফার্মেসি'), L('Total', 'মোট')], items.map(x => [fmtDate(x.r.date), x.i.name, x.i.generic || '', x.i.strength || '', num(x.i.qty), money(x.i.price), x.r.pharmacy, x.a]), [7])]; }],
    ['doctor', 'Doctor Fee Report', 'ডাক্তার ফি প্রতিবেদন', (f, t) => { const x = led(f, t, q => q.bucket === 'doctor'); return [grouped(L('Doctor-wise', 'ডাক্তারভিত্তিক'), L('Doctor / Payee', 'ডাক্তার / প্রাপক'), x, q => q.person), txSection(L('Visits and fees', 'ভিজিট ও ফি'), x)]; }],
    ['tips', 'Staff Tips Report', 'বকশিশ প্রতিবেদন', (f, t) => { const x = led(f, t, q => q.module === 'tips'); return [grouped(L('Person-wise', 'ব্যক্তিভিত্তিক'), L('Staff', 'কর্মী'), x, q => q.person), grouped(L('Category-wise', 'ধরনভিত্তিক'), L('Staff category', 'কর্মীর ধরন'), x, q => optLabel('staffCat', q.staffCat)), grouped(L('Hospital-wise', 'হাসপাতালভিত্তিক'), L('Hospital', 'হাসপাতাল'), x, q => q.hospital), grouped(L('Daily', 'দৈনিক'), L('Date', 'তারিখ'), x, q => fmtDate(q.date)), grouped(L('Monthly', 'মাসিক'), L('Month', 'মাস'), x, q => digits(q.date.slice(5, 7) + '-' + q.date.slice(0, 4))), modSection('tips', f, t)]; }],
    ['transport', 'Ambulance & Transportation Report', 'অ্যাম্বুলেন্স ও যাতায়াত প্রতিবেদন', (f, t) => { const x = App.data.transport.filter(r => C().inRange(r.date, f, t)); return [grouped(L('Vehicle-wise', 'যানবাহনভিত্তিক'), L('Vehicle', 'যানবাহন'), x, r => optLabel('vehicle', r.category)), grouped(L('Journey-wise', 'যাত্রাভিত্তিক'), L('Route', 'রুট'), x, r => [r.from, r.to].filter(Boolean).join(' → ')), modSection('transport', f, t), txSection(L('Ambulance paid as hospital expense', 'হাসপাতাল খরচে দেওয়া অ্যাম্বুলেন্স'), led(f, t, q => q.module === 'expenses' && q.bucket === 'transport'))]; }],
    ['food', 'Food & Daily Necessities Report', 'খাবার ও দৈনন্দিন খরচ প্রতিবেদন', (f, t) => [grouped(L('By category', 'ধরনভিত্তিক'), L('Category', 'ধরন'), App.data.food.filter(r => C().inRange(r.date, f, t)), r => optLabel('foodCat', r.category)), modSection('food', f, t)]],
    ['others', 'Other Expense Report', 'অন্যান্য খরচ প্রতিবেদন', (f, t) => [grouped(L('By category', 'খাতভিত্তিক'), L('Category', 'খাত'), App.data.others.filter(r => C().inRange(r.date, f, t)), r => r.category), modSection('others', f, t)]],
    ['donation', 'Contributor-wise Donation Report', 'দাতাভিত্তিক উপহার ও অনুদান প্রতিবেদন', (f, t) => { const x = App.data.contributions.filter(r => C().inRange(r.date, f, t) && ['Gift', 'Donation'].includes(r.type)); return [grouped(L('Contributor-wise', 'দাতাভিত্তিক'), L('Contributor', 'দাতা'), x, r => r.name), modSection('contributions', f, t, r => ['Gift', 'Donation'].includes(r.type), L('Gifts and donations', 'উপহার ও অনুদান'))]; }],
    ['loans', 'Loan Received Report', 'গৃহীত ঋণ প্রতিবেদন', (f, t) => [modSection('loans', f, t)]],
    ['repayments', 'Loan Repayment Report', 'ঋণ পরিশোধ প্রতিবেদন', (f, t) => [modSection('repayments', f, t)]],
    ['outstanding', 'Outstanding Loan Report', 'বাকি ঋণ প্রতিবেদন', (f, t) => [modSection('loans', f, t, r => C().loanBalance(r) > 0, L('Loans not yet repaid (current balance)', 'অপরিশোধিত ঋণ (বর্তমান বাকি)'))]],
    ['receivable', 'Receivable Collection Report', 'পাওনা আদায় প্রতিবেদন', (f, t) => [modSection('receivables', f, t, null, L('All receivables (current balance)', 'সব পাওনা (বর্তমান বাকি)')), modSection('collections', f, t)]],
    ['method', 'Payment Method-wise Report', 'পরিশোধ পদ্ধতিভিত্তিক প্রতিবেদন', (f, t) => { const x = led(f, t).filter(q => q.method); const methods = C().group(x, q => q.method, () => 0); const s = (items, out) => sum(items.filter(q => ['expense', 'repayment'].includes(q.kind) === out), q => q.amount - q.pending); return [table(L('Money in and out by method', 'পদ্ধতি অনুযায়ী আয়-ব্যয়'), [L('Method', 'পদ্ধতি'), L('Money in', 'এসেছে'), L('Money out', 'গেছে')], methods.map(g => [optLabel('method', g.key), s(g.items, false), s(g.items, true)]), [1, 2]), txSection(L('Transactions', 'লেনদেন'), x)]; }],
    ['daily', 'Daily Financial Report', 'দৈনিক আর্থিক প্রতিবেদন', (f, t) => [period()(f, t, L('Day by day', 'দিনভিত্তিক'), L('Date', 'তারিখ'), 10)]],
    ['monthly', 'Monthly Financial Report', 'মাসিক আর্থিক প্রতিবেদন', (f, t) => [period()(f, t, L('Month by month', 'মাসভিত্তিক'), L('Month', 'মাস'), 7)]],
    ['statement', 'Complete Income & Expense Statement', 'পূর্ণাঙ্গ আয়-ব্যয় বিবরণী', (f, t) => [financialSummary(f, t), breakdown(f, t), txSection(L('Money received', 'প্রাপ্ত টাকা'), led(f, t, q => ['contribution', 'loan', 'collection'].includes(q.kind))), txSection(L('Expenses', 'খরচ'), led(f, t, exp)), txSection(L('Loan repayments', 'ঋণ পরিশোধ'), led(f, t, q => q.kind === 'repayment'))]],
    ['person', 'Person-wise Financial Contribution Report', 'ব্যক্তিভিত্তিক আর্থিক সহায়তা প্রতিবেদন', (f, t) => { const x = led(f, t, q => ['contribution', 'loan'].includes(q.kind)); const g = C().group(x, q => q.person.trim(), q => q.amount).sort((a, b) => b.total - a.total); return [table(L('Summary', 'সারাংশ'), [L('Person', 'ব্যক্তি'), L('Gift / Support', 'উপহার / সহায়তা'), L('Loan', 'ঋণ'), L('Total', 'মোট')], g.map(p => [p.key, sum(p.items.filter(q => q.kind === 'contribution'), q => q.amount), sum(p.items.filter(q => q.kind === 'loan'), q => q.amount), p.total]), [1, 2, 3]), txSection(L('Details', 'বিস্তারিত'), x)]; }],
  ];
  const build = (id, from, to) => {
    const r = LIST.find(x => x[0] === id);
    return { title: L(r[1], r[2]), period: from || to ? `${fmtDate(from) || '…'} — ${fmtDate(to) || '…'}` : L('All dates', 'সব তারিখ'), sections: r[3](from, to) };
  };
  return { LIST, build, section, table, financialSummary, breakdown, txSection };
})();
