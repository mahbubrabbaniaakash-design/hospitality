/* core.js — namespace, settings, language, formatting */
'use strict';
const App = window.App = {};
App.VERSION = '2.0.0';

const DEFAULTS = { lang: 'bn', clock: '12', bnDigits: false, pageSize: 20, backupDays: 7, lastBackup: null, lastSaved: null, changes: 0, pinHash: null, pinSalt: null };
App.settings = (() => {
  let s = {};
  try { s = JSON.parse(localStorage.getItem('fmes.settings') || '{}') || {}; } catch (e) {}
  return Object.assign({}, DEFAULTS, s);
})();
App.saveSettings = () => { try { localStorage.setItem('fmes.settings', JSON.stringify(App.settings)); } catch (e) {} };

const L = (en, bn) => (App.settings.lang === 'bn' ? bn : en);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BN = '০১২৩৪৫৬৭৮৯';
const digits = s => (App.settings.lang === 'bn' && App.settings.bnDigits) ? String(s).replace(/\d/g, d => BN[d]) : String(s);
/* Money is always summed in paisa so that decimals never drift. */
const paisa = v => Math.round((Number(v) || 0) * 100);
const sum = (arr, f) => arr.reduce((a, x) => a + paisa(f ? f(x) : x), 0) / 100;
const money = v => {
  const n = Number(v) || 0;
  return (n < 0 ? '-' : '') + '৳ ' + digits(Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: Math.round(Math.abs(n) * 100) % 100 ? 2 : 0 }));
};
const num = v => digits((Number(v) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
const pad = n => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const nowTime = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
/* Stored as YYYY-MM-DD (sortable); shown as DD-MM-YYYY. */
const fmtDate = iso => { if (!iso) return ''; const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? digits(`${m[3]}-${m[2]}-${m[1]}`) : String(iso); };
const parseDate = s => {
  s = String(s || '').replace(/[০-৯]/g, d => BN.indexOf(d)).trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/);
  if (!m) return null;
  const d = +m[1], mo = +m[2], y = +m[3];
  const x = new Date(Date.UTC(y, mo - 1, d));
  if (x.getUTCFullYear() !== y || x.getUTCMonth() !== mo - 1 || x.getUTCDate() !== d) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
};
const fmtTime = t => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  if (App.settings.clock === '24') return digits(pad(h) + ':' + pad(m));
  return digits(((h % 12) || 12) + ':' + pad(m)) + ' ' + (h < 12 ? L('AM', 'পূর্বাহ্ণ') : L('PM', 'অপরাহ্ণ'));
};
const fmtStamp = ms => { if (!ms) return '—'; const d = new Date(ms); return fmtDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`) + ' ' + fmtTime(pad(d.getHours()) + ':' + pad(d.getMinutes())); };
const uid = prefix => {
  const a = new Uint8Array(5); crypto.getRandomValues(a);
  return prefix + '-' + Date.now().toString(36).toUpperCase() + '-' + Array.from(a, b => b.toString(36).padStart(2, '0')).join('').toUpperCase().slice(0, 7);
};
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
