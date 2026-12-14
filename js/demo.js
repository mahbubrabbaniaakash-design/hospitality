/* demo.js — optional sample data. Every demo record carries demo:true so it can be removed cleanly. */
'use strict';
App.demo = (() => {
  const day = (base, n) => { const d = new Date(Date.parse(base + 'T00:00:00Z') + n * 864e5); const s = d.toISOString().slice(0, 10); return s > todayISO() ? todayISO() : s; };
  const load = async () => {
    if (App.data.hospitals.some(r => r.demo)) return false;
    const p = App.patient(), base = p.accidentDate && p.accidentDate <= todayISO() ? p.accidentDate : day(todayISO(), -24);
    const ops = [];
    const put = (store, prefix, o) => { const n = ops.length; const r = Object.assign({ id: uid(prefix), demo: true, created: Date.now() + n, updated: Date.now() + n, attachments: [] }, o); if (App.MODULES[store] && App.MODULES[store].fields.some(f => f.k === 'amount')) r.txnId = uid('TXN'); ops.push({ type: 'put', store, value: r }); return r.id; };
    const h1 = put('hospitals', 'HSP', { name: 'Demo District Hospital', address: 'Demo Road, Mymensingh', phone: '01700-000001' });
    const h2 = put('hospitals', 'HSP', { name: 'Demo Neuro & Trauma Center', address: 'Demo Avenue, Dhaka', phone: '01700-000002' });
    put('admissions', 'ADM', { hospitalId: h1, date: day(base, 0), time: '18:30', dischargeDate: day(base, 1), dischargeTime: '10:00', reason: 'Road accident', department: 'Emergency', doctor: 'Dr. Demo Rahim', regNo: 'DDH-1001', bill: 8500, payStatus: 'Paid' });
    put('admissions', 'ADM', { hospitalId: h2, date: day(base, 1), time: '14:00', dischargeDate: '', reason: 'Head injury and fracture', department: 'Neurosurgery', doctor: 'Dr. Demo Karim', regNo: 'DNT-2045', bill: 145000, payStatus: 'Partial' });
    put('stays', 'STY', { hospitalId: h1, location: 'Emergency Department', room: 'ER', bed: '3', date: day(base, 0), time: '18:30', dischargeDate: day(base, 1), dailyCharge: 1500, totalCharge: '' });
    put('stays', 'STY', { hospitalId: h2, location: 'ICU', room: 'ICU-1', bed: '5', date: day(base, 1), time: '14:00', transferDate: day(base, 6), dailyCharge: 12000, totalCharge: '' });
    put('stays', 'STY', { hospitalId: h2, location: 'Cabin', room: '4th Floor', cabin: '402', date: day(base, 6), time: '11:00', transferDate: day(base, 12), dailyCharge: 4500, totalCharge: '' });
    put('stays', 'STY', { hospitalId: h2, location: 'General Ward', room: 'Ward B', bed: '17', date: day(base, 12), time: '12:00', dailyCharge: 1200, totalCharge: '' });
    const d1 = put('doctors', 'DOC', { name: 'Dr. Demo Karim', designation: 'Consultant', specialization: 'Neurosurgery', hospitalId: h2, phone: '01700-000010' });
    const d2 = put('doctors', 'DOC', { name: 'Dr. Demo Sultana', designation: 'Associate Professor', specialization: 'Orthopedics', hospitalId: h2, phone: '01700-000011' });
    [[2, d1, 1500, 'Paid'], [4, d2, 1200, 'Paid'], [8, d1, 1500, 'Paid'], [14, d2, 1200, 'Pending']].forEach(([n, d, a, s]) => put('visits', 'VIS', { doctorId: d, hospitalId: h2, date: day(base, n), time: '10:30', amount: a, payStatus: s, method: 'Cash' }));
    const med = (n, pharmacy, items, paid, method) => put('medicines', 'MED', { date: day(base, n), time: '20:00', pharmacy, items, amount: sum(items, i => i.qty * i.price), paid, method, paidBy: 'Demo Son' });
    med(0, 'Demo Care Pharmacy', [{ name: 'Demo Painkiller Injection', generic: 'Demo generic A', strength: '30 mg', qty: 4, price: 45 }, { name: 'Saline', generic: 'NaCl', strength: '1000 ml', qty: 3, price: 110 }], '', 'Cash');
    med(2, 'Demo Life Pharmacy', [{ name: 'Demo Antibiotic', generic: 'Demo generic B', strength: '1 g', qty: 14, price: 320 }], 3000, 'bKash');
    med(9, 'Demo Care Pharmacy', [{ name: 'Demo Capsule', generic: 'Demo generic C', strength: '20 mg', qty: 30, price: 7 }], '', 'Nagad');
    [[0, h1, 'Hospital Admission Fee', 2000], [0, h1, 'X-Ray', 900], [1, h2, 'CT Scan', 4500], [2, h2, 'Blood Test', 2800], [3, h2, 'MRI', 9000], [4, h2, 'Operation Charges', 55000], [4, h2, 'Surgeon Fees', 25000], [6, h2, 'ICU Charges', 60000], [12, h2, 'Cabin Rent', 27000], [10, h2, 'Physiotherapy', 1800]].forEach(([n, h, category, amount]) => put('expenses', 'EXP', { date: day(base, n), time: '12:00', hospitalId: h, category, description: category, amount, paidTo: 'Billing Counter', method: amount > 20000 ? 'Bank' : 'Cash', paidBy: 'Demo Son' }));
    [[1, 'Demo Jamal', 'Ward Boy', 200], [3, 'Demo Shirin', 'Nurse / Sister', 500], [7, 'Demo Rina', 'Aya', 300], [12, 'Demo Kabir', 'Security Guard', 100]].forEach(([n, staffName, category, amount]) => put('tips', 'TIP', { date: day(base, n), time: '09:00', hospitalId: h2, staffName, category, amount, purpose: 'Help with patient', paidBy: 'Demo Son', method: 'Cash' }));
    [[0, 'Emergency Ambulance', 'Accident spot', 'Demo District Hospital', 1500, 0], [1, 'Hospital Transfer Ambulance', 'Mymensingh', 'Dhaka', 6500, 500], [5, 'CNG', 'Home', 'Hospital', 350, 0]].forEach(([n, category, from, to, fare, extra]) => put('transport', 'TRN', { date: day(base, n), time: '08:00', category, from, to, fare, extra, amount: fare + extra, method: 'Cash' }));
    [[1, 'Lunch for attendants', 'Attendant Food', 3, 150], [2, 'Drinking water', 'Drinking Water', 6, 30], [5, 'Fruits', 'Fruits', 1, 650], [8, 'Towel and toiletries', 'Toiletries', 1, 480]].forEach(([n, item, category, qty, unitPrice]) => put('food', 'FOD', { date: day(base, n), item, category, qty, unitPrice, amount: qty * unitPrice, method: 'Cash' }));
    [[2, 'Mobile Recharge', 300], [9, 'Photocopy', 120], [13, 'Report Collection', 200]].forEach(([n, category, amount]) => put('others', 'OTH', { date: day(base, n), category, description: category, amount, method: 'Cash' }));
    [['CON-901', 'Demo Uncle Hasan', 'Uncle', 1, 50000, 'Relative Support', 'Bank Transfer'], ['CON-902', 'Demo Friend Nayeem', 'Friend', 2, 10000, 'Gift', 'bKash'], ['CON-903', 'Demo Neighbour Committee', 'Neighbour', 5, 25000, 'Donation', 'Cash'], ['CON-904', 'Demo Sister', 'Daughter', 7, 30000, 'Family Support', 'Nagad']].forEach(([contributorId, name, relationship, n, amount, type, method]) => put('contributions', 'CTB', { contributorId, name, relationship, date: day(base, n), time: '17:00', amount, type, method }));
    const l1 = put('loans', 'LON', { name: 'Demo Cousin Rafiq', relationship: 'Cousin', date: day(base, 3), time: '11:00', amount: 80000, method: 'Bank Transfer', deadline: day(todayISO(), 0), terms: 'Repay in instalments', purpose: 'Operation' });
    put('loans', 'LON', { name: 'Demo Colleague Sumon', relationship: 'Colleague', date: day(base, 6), time: '16:00', amount: 30000, method: 'bKash', purpose: 'ICU bill' });
    put('repayments', 'RPY', { loanId: l1, date: day(base, 15), time: '18:00', amount: 20000, method: 'Cash' });
    const r1 = put('receivables', 'RCV', { name: 'Demo Tenant Mizan', relationship: 'Tenant', date: day(base, 1), amount: 45000, dueDate: day(base, 20), reason: 'Unpaid rent', method: 'Cash' });
    put('collections', 'COL', { receivableId: r1, date: day(base, 4), time: '19:00', amount: 15000, method: 'Cash', receivedBy: 'Demo Son' });
    put('collections', 'COL', { receivableId: r1, date: day(base, 14), time: '19:00', amount: 10000, method: 'bKash', receivedBy: 'Demo Son' });
    await App.ui.commit(ops);
    return true;
  };
  /* Demo parents that real records now depend on are kept, so nothing of yours is ever orphaned. */
  const remove = async () => {
    const ops = []; let kept = 0;
    const used = id => Object.keys(App.MODULES).some(m => App.data[m].some(r => !r.demo && ['hospitalId', 'doctorId', 'loanId', 'receivableId'].some(k => r[k] === id)));
    Object.keys(App.MODULES).forEach(m => App.data[m].filter(r => r.demo).forEach(r => {
      if (used(r.id)) { kept++; return; }
      ops.push({ type: 'del', store: m, id: r.id });
      (r.attachments || []).forEach(a => ops.push({ type: 'del', store: 'files', id: a.id }));
    }));
    await App.ui.commit(ops);
    return { removed: ops.length, kept };
  };
  return { load, remove, has: () => Object.keys(App.MODULES).some(m => App.data[m].some(r => r.demo)) };
})();
