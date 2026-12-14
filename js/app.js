/* app.js — start-up, routing, top bar and PIN screen. */
'use strict';
App.patientDefaults = () => ({ name: L('Abbu', 'আব্বু'), accidentDate: '2026-11-18', status: 'Under Treatment' });
App.patient = () => {
  const p = Object.assign({}, App.data.meta.find(r => r.id === 'patient') || App.patientDefaults());
  if (p.dob) { const a = new Date(p.dob), n = new Date(); let y = n.getFullYear() - a.getFullYear(); if (n.getMonth() < a.getMonth() || (n.getMonth() === a.getMonth() && n.getDate() < a.getDate())) y--; p.age = y; }
  const adm = App.calc.current().admission;
  p.currentHospitalName = (adm && App.calc.refName('hospitals', adm.hospitalId)) || p.currentHospital || '';
  return p;
};
App.paintStatus = () => { const el = $('#saved'); if (el) el.textContent = L('Last Saved: ', 'শেষ সংরক্ষণ: ') + fmtStamp(App.settings.lastSaved); const p = $('#privacy'); if (p) p.textContent = App.sync.statusText(); };
App.paintChrome = () => {
  document.documentElement.lang = App.settings.lang;
  document.title = L('Family Medical & Finance', 'পারিবারিক চিকিৎসা হিসাব');
  $('#brand').textContent = L('Family Medical & Finance', 'পারিবারিক চিকিৎসা হিসাব');
  $('#nav').innerHTML = App.views.NAV.map(([id, icon, en, bn]) => `<a href="#${id}" data-r="${id}"><i aria-hidden="true">${icon}</i>${esc(L(en, bn))}</a>`).join('');
  $('#gsearch').placeholder = L('Search all records…', 'সব রেকর্ডে খুঁজুন…');
  $('#langBtn').textContent = L('বাংলা', 'English');
  $('#lockBtn').hidden = !App.settings.pinHash;
  App.paintStatus();
};
App.render = () => {
  const [route, arg] = (location.hash.slice(1) || 'dashboard').split('/');
  const item = App.views.NAV.find(n => n[0] === route);
  $('#tip').hidden = true; App.views.onSearch = null;
  if (route === 'search') App.views.search(); else (item || App.views.NAV[0])[4](arg);
  $$('#nav a').forEach(a => { const on = a.dataset.r === (item ? route : route === 'search' ? '' : 'dashboard'); a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); });
  App.views.refresh();
  document.body.classList.remove('menu');
};
App.lock = () => {
  if (!App.settings.pinHash) return Promise.resolve();
  return new Promise(res => {
    const d = document.createElement('div'); d.id = 'lock';
    d.innerHTML = `<form><h2>🔒 ${L('Enter PIN', 'পিন দিন')}</h2><input type="password" inputmode="numeric" autocomplete="off" aria-label="PIN"><p class="err" hidden></p><button class="btn">${L('Unlock', 'খুলুন')}</button></form>`;
    document.body.appendChild(d); document.body.classList.add('locked');
    let wrong = 0; const i = $('input', d); i.focus();
    $('form', d).onsubmit = async e => {
      e.preventDefault(); const btn = $('button', d); btn.disabled = true;
      if (await App.backup.checkPin(i.value)) { d.remove(); document.body.classList.remove('locked'); res(); return; }
      wrong++; const p = $('.err', d); p.hidden = false; p.textContent = L('Wrong PIN', 'ভুল পিন'); i.value = '';
      setTimeout(() => { btn.disabled = false; i.focus(); }, Math.min(wrong, 10) * 700);
    };
  });
};
(async () => {
  try {
    await App.db.open(); await App.db.loadAll();
  } catch (e) {
    $('#view').innerHTML = `<div class="banner warn">${L('This browser cannot open local storage (IndexedDB). Use an up-to-date Chrome, Edge or Firefox, not in private mode.', 'এই ব্রাউজারে লোকাল স্টোরেজ (IndexedDB) খোলা যাচ্ছে না। হালনাগাদ Chrome, Edge বা Firefox ব্যবহার করুন, প্রাইভেট মোডে নয়।')}<br>${esc(e && e.message)}</div>`;
    return;
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  App.paintChrome();
  await App.lock();
  App.render();
  App.sync.start();
  window.addEventListener('hashchange', () => { $$('.overlay').forEach(o => o.remove()); App.render(); window.scrollTo(0, 0); });
  $('#menuBtn').onclick = () => document.body.classList.toggle('menu');
  $('#scrim').onclick = () => document.body.classList.remove('menu');
  $('#langBtn').onclick = () => { App.settings.lang = App.settings.lang === 'bn' ? 'en' : 'bn'; App.saveSettings(); $$('.overlay').forEach(o => o.remove()); App.paintChrome(); App.render(); };
  $('#lockBtn').onclick = () => App.lock();
  $('#gsearch').oninput = e => { App.views.q.text = e.target.value; if (location.hash !== '#search') location.hash = '#search'; else if (App.views.onSearch) App.views.onSearch(); };
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (/^#?(dashboard)?$/.test(location.hash) && !$('.overlay')) App.render(); }, 250); });
  if (window.BroadcastChannel) {   /* keep two open tabs in step */
    App.channel = new BroadcastChannel('fmes');
    App.channel.onmessage = async e => { if (e.data === 'synced') return App.sync.statusText && App.paintStatus(); await App.db.loadAll(); if (!$('.overlay') && !$('#pform') && !$('#lock')) App.render(); };
  }
  if (document.fonts) document.fonts.ready.then(() => { if (!location.hash || location.hash === '#dashboard') App.render(); });
  /* offline cache when served over http(s); opening the file directly is already offline */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
