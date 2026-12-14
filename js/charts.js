/* charts.js — small canvas bar charts (no library). The same code draws on screen and into exported images. */
'use strict';
App.charts = (() => {
  const INK = '#1f2937', MUTED = '#64748b', GRID = '#e5e7eb';
  const FONT = "'NotoBn', system-ui, 'Segoe UI', Roboto, Arial, sans-serif";
  const short = v => { const a = Math.abs(v); return digits(a >= 1e7 ? +(v / 1e7).toFixed(1) + L('Cr', ' কোটি') : a >= 1e5 ? +(v / 1e5).toFixed(1) + L('L', ' লাখ') : a >= 1e3 ? +(v / 1e3).toFixed(1) + 'k' : String(Math.round(v))); };
  const clip = (g, s, w) => { if (g.measureText(s).width <= w) return s; let t = String(s); while (t.length > 1 && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
  const bar = (g, x, y, w, h, dir) => { const r = Math.min(4, w / 2, h / 2); g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, dir === 'h' ? [0, r, r, 0] : [r, r, 0, 0]); else g.rect(x, y, w, h); g.fill(); };

  /* items: [{label, value, color?}] ; type 'column' (time series) or 'bar' (ranked categories). Returns hit boxes. */
  const draw = (g, type, items, x, y, w, h, color) => {
    const hits = [];
    g.save(); g.textBaseline = 'middle'; g.font = '12px ' + FONT;
    if (!items.length) { g.fillStyle = MUTED; g.textAlign = 'center'; g.fillText(L('No data yet', 'এখনো কোনো তথ্য নেই'), x + w / 2, y + h / 2); g.restore(); return hits; }
    const max = Math.max(...items.map(i => i.value), 0) || 1;
    if (type === 'bar') {
      const lw = Math.min(170, w * 0.34), vw = 90, row = Math.min(34, h / items.length), bw = w - lw - vw - 8;
      items.forEach((it, i) => {
        const cy = y + i * row + row / 2, len = Math.max(2, bw * it.value / max), th = Math.max(4, Math.min(18, row - 8));
        g.fillStyle = INK; g.textAlign = 'right'; g.fillText(clip(g, it.label, lw - 4), x + lw, cy);
        g.fillStyle = it.color || color; bar(g, x + lw + 8, cy - th / 2, len, th, 'h');
        g.fillStyle = INK; g.textAlign = 'left'; g.fillText(money(it.value), x + lw + 8 + len + 6, cy);
        hits.push({ x, y: cy - row / 2, w, h: row, tip: it.label + ': ' + money(it.value) });
      });
    } else {
      const left = 48, bottom = 24, pw = w - left, ph = h - bottom - 8;
      const step = Math.pow(10, Math.floor(Math.log10(max / 4 || 1))); const unit = [1, 2, 2.5, 3, 4, 5, 6, 8, 10].map(m => m * step).find(s => s * 4 >= max) || step * 10;
      for (let i = 0; i <= 4; i++) {
        const gy = y + 8 + ph - ph * i / 4; g.strokeStyle = GRID; g.beginPath(); g.moveTo(x + left, gy); g.lineTo(x + w, gy); g.stroke();
        g.fillStyle = MUTED; g.textAlign = 'right'; g.fillText(short(unit * i), x + left - 6, gy);
      }
      const slot = pw / items.length, bw = Math.max(2, Math.min(34, slot - 2)), every = Math.ceil(52 / slot);
      items.forEach((it, i) => {
        const cx = x + left + slot * i + slot / 2, bh = ph * it.value / (unit * 4);
        g.fillStyle = it.color || color; bar(g, cx - bw / 2, y + 8 + ph - bh, bw, bh, 'v');
        if (i % every === 0) { g.fillStyle = MUTED; g.textAlign = 'center'; g.fillText(it.short || it.label, cx, y + h - 10); }
        hits.push({ x: cx - slot / 2, y, w: slot, h, tip: it.label + ': ' + money(it.value) });
      });
    }
    g.restore(); return hits;
  };

  const specs = () => {
    const C = App.calc, tx = C.ledger().filter(t => t.kind === 'expense'), t = C.totals();
    const ranked = list => list.filter(x => x.total > 0).sort((a, b) => b.total - a.total).slice(0, 8).map(x => ({ label: x.key, value: x.total }));
    const series = (len, shortFn, labelFn, keep) => C.group(tx.filter(x => x.date), x => x.date.slice(0, len), x => x.amount).sort((a, b) => a.key.localeCompare(b.key)).slice(-keep).map(g => ({ label: labelFn(g.key), short: shortFn(g.key), value: g.total }));
    return [
      { id: 'daily', title: L('Daily expenses (last 30 active days)', 'দৈনিক খরচ (সর্বশেষ ৩০ দিন)'), type: 'column', color: '#DC2626', items: series(10, k => digits(k.slice(8) + '-' + k.slice(5, 7)), fmtDate, 30) },
      { id: 'monthly', title: L('Monthly expenses', 'মাসিক খরচ'), type: 'column', color: '#DC2626', items: series(7, k => digits(k.slice(5) + '-' + k.slice(0, 4)), k => digits(k.slice(5) + '-' + k.slice(0, 4)), 24) },
      { id: 'hospital', title: L('Hospital-wise expenses', 'হাসপাতালভিত্তিক খরচ'), type: 'bar', color: '#0000B0', items: ranked(C.group(tx, x => x.hospital || L('Not linked', 'হাসপাতাল উল্লেখ নেই'), x => x.amount)) },
      { id: 'category', title: L('Category-wise expenses', 'খাতভিত্তিক খরচ'), type: 'bar', color: '#0000B0', items: ranked(Object.keys(C.BUCKETS).map(k => ({ key: L(...C.BUCKETS[k]), total: t[k] }))) },
      { id: 'cve', title: L('Contribution vs expense', 'সহায়তা বনাম খরচ'), type: 'bar', items: t.contributions || t.expenses ? [{ label: L('Contributions', 'সহায়তা (ঋণ ছাড়া)'), value: t.contributions, color: '#16A34A' }, { label: L('Expenses', 'খরচ'), value: t.expenses, color: '#DC2626' }] : [] },
      { id: 'lvg', title: L('Loan vs gift', 'ঋণ বনাম উপহার'), type: 'bar', items: t.loans || t.giftDonation ? [{ label: L('Loan', 'ঋণ'), value: t.loans, color: '#F59E0B' }, { label: L('Gift', 'উপহার'), value: t.gift, color: '#16A34A' }, { label: L('Donation', 'অনুদান'), value: t.donation, color: '#0f766e' }] : [] },
    ];
  };

  const mount = (canvas, spec) => {
    const w = canvas.parentElement.clientWidth || 320, h = 230, r = window.devicePixelRatio || 1;
    canvas.width = w * r; canvas.height = h * r; canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const g = canvas.getContext('2d'); g.scale(r, r);
    const hits = draw(g, spec.type, spec.items, 0, 0, w, h, spec.color);
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', spec.title + '. ' + spec.items.map(i => i.label + ' ' + money(i.value)).join(', '));
    const tip = $('#tip');
    canvas.onmousemove = canvas.onclick = e => {
      const b = canvas.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
      const hit = hits.find(q => px >= q.x && px <= q.x + q.w && py >= q.y && py <= q.y + q.h);
      tip.hidden = !hit; if (hit) { tip.textContent = hit.tip; tip.style.left = Math.min(e.clientX + 12, innerWidth - 190) + 'px'; tip.style.top = e.clientY + 12 + 'px'; }
    };
    canvas.onmouseleave = () => { tip.hidden = true; };
  };
  return { draw, specs, mount, FONT };
})();
