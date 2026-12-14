/* export.js — XLSX writer, canvas page renderer (PDF / PNG / JPEG) and browser printing. No libraries, fully offline. */
'use strict';
App.export = (() => {
  const enc = new TextEncoder();
  const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const slug = s => String(s).replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'report';
  const fileName = (title, ext) => `${slug(title)}-${todayISO().split('-').reverse().join('-')}.${ext}`;
  const patientLine = () => { const p = App.patient(); return [p.name && L('Patient: ', 'রোগী: ') + p.name, p.age && L('Age: ', 'বয়স: ') + digits(p.age), p.accidentDate && L('Accident: ', 'দুর্ঘটনা: ') + fmtDate(p.accidentDate), p.currentHospitalName && L('Hospital: ', 'হাসপাতাল: ') + p.currentHospitalName].filter(Boolean).join('  |  '); };

  /* ---------- ZIP (stored) ---------- */
  const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const zip = files => {
    const parts = [], central = []; let off = 0;
    const head = (size, fill) => { const u = new Uint8Array(size), v = new DataView(u.buffer); fill((o, x) => v.setUint16(o, x, true), (o, x) => v.setUint32(o, x, true)); return u; };
    files.forEach(([name, text]) => {
      const n = enc.encode(name), d = enc.encode(text), c = crc32(d);
      const lh = head(30, (w, d32) => { d32(0, 0x04034b50); w(4, 20); w(6, 0x800); w(12, 0x21); d32(14, c); d32(18, d.length); d32(22, d.length); w(26, n.length); });
      const ch = head(46, (w, d32) => { d32(0, 0x02014b50); w(4, 20); w(6, 20); w(8, 0x800); w(14, 0x21); d32(16, c); d32(20, d.length); d32(24, d.length); w(28, n.length); d32(42, off); });
      parts.push(lh, n, d); central.push(ch, n); off += 30 + n.length + d.length;
    });
    const csize = central.reduce((a, p) => a + p.length, 0);
    const end = head(22, (w, d32) => { d32(0, 0x06054b50); w(8, files.length); w(10, files.length); d32(12, csize); d32(16, off); });
    return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  };

  /* ---------- XLSX ---------- */
  const xml = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const colName = i => { let s = ''; i++; while (i) { s = String.fromCharCode(65 + (i - 1) % 26) + s; i = Math.floor((i - 1) / 26); } return s; };
  /* cell: string | number | {v, s} | {f, v, s}. Styles: 0 plain, 1 header, 2 money, 3 title, 4 total money, 5 total label, 6 date */
  const sheetXML = sh => {
    const rows = sh.rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((c, ci) => {
      if (c == null || c === '') return '';
      const ref = colName(ci) + (ri + 1), o = typeof c === 'object' ? c : { v: c };
      const s = o.s != null ? o.s : 0;
      if (o.f) return `<c r="${ref}" s="${s}"><f>${xml(o.f)}</f><v>${o.v}</v></c>`;
      if (typeof o.v === 'number') return `<c r="${ref}" s="${s}"><v>${o.v}</v></c>`;
      return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(o.v)}</t></is></c>`;
    }).join('') + '</row>').join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${sh.freeze ? `<pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${sh.filter ? `<autoFilter ref="${sh.filter}"/>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape"/><headerFooter><oddFooter>&amp;C&amp;P / &amp;N</oddFooter></headerFooter></worksheet>`;
  };
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;৳&quot;\\ #,##0.00;[Red]\\-&quot;৳&quot;\\ #,##0.00"/><numFmt numFmtId="165" formatCode="dd\\-mm\\-yyyy"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF00008E"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF00008E"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF0FA"/></patternFill></fill></fills><borders count="2"><border/><border><top style="thin"/><bottom style="thin"/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="2" applyFont="1"/><xf numFmtId="164" fontId="3" fillId="3" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/><xf fontId="3" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="165" applyNumberFormat="1"/></cellXfs></styleSheet>`;
  const workbook = sheets => {
    const used = new Set();
    const names = sheets.map(s => { let base = s.name.replace(/[\\\/\?\*\[\]:']/g, ' ').slice(0, 28).trim() || 'Sheet', n = base, i = 2; while (used.has(n.toLowerCase())) n = base + ' ' + i++; used.add(n.toLowerCase()); return n; });
    const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    return zip([
      ['[Content_Types].xml', `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${H}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr fullCalcOnLoad="1"/></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', STYLES],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXML(s)]),
    ]);
  };
  const excelDate = s => { const m = String(s).replace(/[০-৯]/g, d => BN.indexOf(d)).match(/^(\d{2})-(\d{2})-(\d{4})$/); return m ? { v: Date.UTC(+m[3], +m[2] - 1, +m[1]) / 864e5 + 25569, s: 6 } : s; };
  /* A header row, data rows and a SUM() total row. Returns where the totals landed for summary formulas. */
  const block = (rows, sec) => {
    rows.push(sec.head.map(v => ({ v, s: 1 })));
    const head = rows.length, first = head + 1;
    sec.rows.forEach(r => rows.push(r.map((v, i) => sec.moneyCols.includes(i) ? { v: Number(v) || 0, s: 2 } : typeof v === 'string' ? excelDate(v) : v)));
    const last = rows.length, totals = {};
    if (sec.totals && sec.rows.length) {
      rows.push(sec.head.map((_, i) => sec.moneyCols.includes(i) ? { f: `SUM(${colName(i)}${first}:${colName(i)}${last})`, v: sum(sec.rows, r => r[i]), s: 4 } : { v: i === 0 ? L('Total', 'মোট') : ' ', s: 5 }));
      sec.moneyCols.forEach(i => totals[i] = colName(i) + rows.length);
    }
    return { head, last, totals };
  };
  const widthsFor = secs => { const w = []; secs.forEach(s => [s.head, ...s.rows].forEach(r => r.forEach((v, i) => w[i] = Math.min(46, Math.max(w[i] || 12, String(v).length + 4))))); return w.length ? w : [20]; };
  const reportWorkbook = doc => workbook(doc.sections.map(sec => {
    const rows = [[{ v: doc.title + ' — ' + sec.title, s: 3 }], [patientLine()], [L('Period: ', 'সময়কাল: ') + (doc.period || L('Selected records', 'নির্বাচিত রেকর্ড')) + ' · ' + L('Generated: ', 'তৈরি: ') + fmtStamp(Date.now())], []];
    const b = block(rows, sec);
    return { name: sec.title, rows, widths: widthsFor([sec]), freeze: b.head };
  }));
  /* Full export: Summary sheet with live formulas + one sheet per register. */
  const allWorkbook = () => {
    const C = App.calc, sheets = [], where = {};
    const names = { patient: L('Patient', 'রোগী'), ledger: L('All Transactions', 'সব লেনদেন') };
    Object.keys(App.MODULES).forEach(mod => {
      const cols = App.ui.moduleColumns(mod);
      const full = App.MODULES[mod].fields.filter(f => !f.col && !['files', 'items'].includes(f.type)).map(f => ({ label: L(f.en, f.bn), money: !!f.money, text: r => App.ui.display(mod, f, r), sort: r => Number(r[f.k]) || 0 }));
      const all = cols.concat(full, mod === 'documents' ? [] : [], [{ label: 'ID', text: r => r.id }, { label: L('Transaction ID', 'ট্রানজেকশন আইডি'), text: r => r.txnId || '' }, { label: L('Files', 'ফাইল'), text: r => (r.attachments || []).map(a => a.name).join(', ') }]);
      const list = App.data[mod].slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      const sec = App.reports.section(App.ui.title(mod), all, list);
      /* reference-only money (bills, charges) is shown but never totalled into expenses */
      const rows = [], b = block(rows, sec), name = App.ui.title(mod).replace(/[\\\/\?\*\[\]:']/g, ' ').slice(0, 28).trim();
      const amountIdx = sec.head.findIndex((_, i) => sec.moneyCols.includes(i));
      where[mod] = { name, rows: b, cols: all, amountIdx, count: list.length };
      sheets.push({ name, rows, widths: widthsFor([sec]), freeze: 1, filter: `A1:${colName(sec.head.length - 1)}${Math.max(1, b.last)}` });
    });
    const medItems = [];
    App.data.medicines.forEach(r => (r.items || []).forEach(i => medItems.push([fmtDate(r.date), r.pharmacy, i.name, i.generic || '', i.strength || '', Number(i.qty) || 0, Number(i.price) || 0, paisa((+i.qty || 0) * (+i.price || 0)) / 100, r.id])));
    { const sec = App.reports.table(L('Medicine Items', 'ওষুধের বিস্তারিত'), [L('Date', 'তারিখ'), L('Pharmacy', 'ফার্মেসি'), L('Medicine', 'ওষুধ'), L('Generic', 'জেনেরিক'), L('Strength', 'শক্তি'), L('Qty', 'পরিমাণ'), L('Unit price', 'একক মূল্য'), L('Total', 'মোট'), 'ID'], medItems, [7]); const rows = []; block(rows, sec); sheets.push({ name: sec.title, rows, widths: widthsFor([sec]), freeze: 1 }); }
    const ledger = App.reports.txSection(names.ledger, C.ledger()); { const rows = []; block(rows, Object.assign({}, ledger, { totals: false })); sheets.push({ name: names.ledger, rows, widths: widthsFor([ledger]), freeze: 1 }); }
    const p = App.patient();
    sheets.unshift({ name: names.patient, rows: [[{ v: L('Field', 'তথ্য'), s: 1 }, { v: L('Value', 'মান'), s: 1 }], ...App.views.patientPairs(p)], widths: [30, 70], freeze: 1 });
    /* Summary */
    const t = C.totals(), ref = (mod, label) => { const w = where[mod], i = w.cols.findIndex(c => c.label === label); const cell = w.rows.totals[i]; return cell ? `'${w.name}'!${cell}` : '0'; };
    const lab = (mod, k) => { const f = App.MODULES[mod].fields.find(x => x.k === k); return L(f.en, f.bn).replace(/\s*\(.*\)$/, ''); };
    const amt = mod => ref(mod, lab(mod, 'amount'));
    const expCol = k => { const w = where.expenses, i = w.cols.findIndex(c => c.label === lab('expenses', k)); return `'${w.name}'!${colName(i)}:${colName(i)}`; };
    const catSum = cats => cats.map(c => `SUMIF(${expCol('category')},"${optLabel('expenseCat', c)}",${expCol('amount')})`).join('+');
    const rows = [[{ v: L('Financial Summary', 'আর্থিক সারসংক্ষেপ'), s: 3 }], [patientLine()], [L('Generated: ', 'তৈরি: ') + fmtStamp(Date.now())], [], [{ v: L('Item', 'খাত'), s: 1 }, { v: L('Amount', 'টাকা'), s: 1 }]];
    const add = (label, f, v, total) => { rows.push([total ? { v: label, s: 5 } : label, { f, v, s: total ? 4 : 2 }]); return 'B' + rows.length; };
    const docCats = ['Doctor Consultation', 'Surgeon Fees'];
    const e = [
      add(L('Hospital expenses', 'হাসপাতাল খরচ'), `${amt('expenses')}-(${catSum(docCats.concat('Ambulance'))})`, t.hospital),
      add(L('Medicine', 'ওষুধ'), amt('medicines'), t.medicine),
      add(L('Doctor fees', 'ডাক্তার ফি'), `${amt('visits')}+${catSum(docCats)}`, t.doctor),
      add(L('Tips / Gratuity', 'বকশিশ'), amt('tips'), t.tips),
      add(L('Transportation', 'যাতায়াত'), `${amt('transport')}+${catSum(['Ambulance'])}`, t.transport),
      add(L('Food & necessities', 'খাবার ও প্রয়োজনীয়'), amt('food'), t.food),
      add(L('Other', 'অন্যান্য'), amt('others'), t.other)];
    const te = add(L('TOTAL EXPENSES', 'মোট খরচ'), `SUM(${e[0]}:${e[6]})`, t.expenses, true);
    const c = add(L('Gifts, donations & support', 'উপহার, অনুদান ও সহায়তা'), amt('contributions'), t.contributions);
    const ln = add(L('Loans received', 'গৃহীত ঋণ'), amt('loans'), t.loans);
    const col = add(L('Receivables collected', 'আদায়কৃত পাওনা'), amt('collections'), t.collections);
    const tr = add(L('TOTAL MONEY RECEIVED', 'মোট প্রাপ্ত টাকা'), `${c}+${ln}+${col}`, t.received, true);
    const rp = add(L('Loan repayments', 'ঋণ পরিশোধ'), amt('repayments'), t.repayments);
    add(L('NET AVAILABLE FUNDS', 'নিট হাতে থাকা অর্থ'), `${tr}-${te}-${rp}`, t.net, true);
    add(L('Outstanding loan', 'বাকি ঋণ'), `${ln}-${rp}`, t.loanOutstanding);
    add(L('Outstanding receivable', 'বাকি পাওনা'), `${amt('receivables')}-${col}`, t.receivableOutstanding);
    sheets.unshift({ name: L('Summary', 'সারাংশ'), rows, widths: [44, 22] });
    return workbook(sheets);
  };

  /* ---------- canvas pages ---------- */
  const F = s => `${s} ${App.charts.FONT}`;
  const wrap = (g, text, w, maxLines) => {
    const words = String(text).split(/\s+/), lines = []; let cur = '';
    const push = () => { if (cur) lines.push(cur); cur = ''; };
    words.forEach(word => {
      if (g.measureText(cur ? cur + ' ' + word : word).width <= w) { cur = cur ? cur + ' ' + word : word; return; }
      push();
      if (g.measureText(word).width <= w) { cur = word; return; }
      /* break very long words by grapheme so Bangla conjuncts stay intact */
      const parts = window.Intl && Intl.Segmenter ? Array.from(new Intl.Segmenter().segment(word), x => x.segment) : Array.from(word);
      parts.forEach(ch => { if (g.measureText(cur + ch).width > w) push(); cur += ch; });
    });
    push();
    if (maxLines && lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] += '…'; }
    return lines.length ? lines : [''];
  };
  /* Lay a report out on A4 pages (96-dpi units, drawn at 2x). continuous=true makes one tall image instead. */
  const renderPages = (doc, orient, continuous) => {
    const W = orient === 'landscape' ? 1123 : 794, H = continuous ? 16000 : (orient === 'landscape' ? 794 : 1123), M = 36, S = 2;
    const pages = []; let g, y;
    const newPage = () => {
      const c = document.createElement('canvas'); c.width = W * S; c.height = H * S; g = c.getContext('2d'); g.scale(S, S);
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.textBaseline = 'top'; pages.push({ c, g }); y = M;
    };
    const text = (s, x, yy, size, color, bold, align) => { g.font = F((bold ? '700 ' : '400 ') + size + 'px'); g.fillStyle = color || '#111827'; g.textAlign = align || 'left'; g.fillText(s, x, yy); };
    const room = h => { if (!continuous && y + h > H - M - 22) { newPage(); return true; } if (continuous && y + h > H - M) throw new Error(L('Too long for one image — use PDF or a shorter date range.', 'একটি ছবিতে ধরছে না — PDF বা ছোট তারিখসীমা নিন।')); return false; };
    newPage();
    g.fillStyle = '#00008E'; g.fillRect(0, 0, W, 8);
    g.font = F('700 19px'); wrap(g, doc.title, W - 2 * M).forEach(l => { text(l, M, y, 19, '#00008E', true); y += 28; });
    g.font = F('400 11.5px'); wrap(g, patientLine(), W - 2 * M).forEach(l => { text(l, M, y, 11.5, '#374151'); y += 17; });
    text(L('Period: ', 'সময়কাল: ') + (doc.period || L('Selected records', 'নির্বাচিত রেকর্ড')) + '    ' + L('Generated: ', 'তৈরি: ') + fmtStamp(Date.now()), M, y, 11, '#6b7280'); y += 24;
    doc.sections.forEach(sec => {
      const n = sec.head.length, fs = n > 9 ? 9 : n > 6 ? 10 : 11, lh = fs * 1.55;
      g.font = F(`400 ${fs}px`);
      const totalText = i => sec.totals && sec.moneyCols.includes(i) ? money(sum(sec.rows, r => r[i])) : '';
      g.font = F(`700 ${fs}px`); const totalW = sec.head.map((_, i) => g.measureText(totalText(i)).width + 10); g.font = F(`400 ${fs}px`);
      const need = sec.head.map((h, i) => Math.max(totalW[i], Math.min(170, Math.max(34, ...[h, ...sec.rows.map(r => sec.moneyCols.includes(i) ? money(r[i]) : r[i])].map(v => g.measureText(String(v)).width)) + 10)));
      const total = need.reduce((a, b) => a + b, 0), avail = W - 2 * M;
      let widths = need.map(w => w * avail / total);
      /* never squeeze money columns */
      const fixed = sec.moneyCols.reduce((a, i) => a + Math.max(widths[i], need[i]), 0), rest = need.reduce((a, w, i) => a + (sec.moneyCols.includes(i) ? 0 : w), 0);
      widths = need.map((w, i) => sec.moneyCols.includes(i) ? Math.max(widths[i], w) : w * (avail - fixed) / (rest || 1));
      const row = (cells, style) => {
        g.font = F(`${style ? '700' : '400'} ${fs}px`);
        const lines = cells.map((v, i) => wrap(g, sec.moneyCols.includes(i) && typeof v === 'number' ? money(v) : v, widths[i] - 8, 4));
        const h = Math.max(...lines.map(l => l.length)) * lh + 6;
        if (style !== 'head' && room(h)) row(sec.head, 'head');
        if (style) { g.fillStyle = style === 'head' ? '#00008E' : '#eef0fa'; g.fillRect(M, y, avail, h); }
        let x = M;
        lines.forEach((l, i) => { const right = sec.moneyCols.includes(i); l.forEach((s, j) => text(s, right ? x + widths[i] - 4 : x + 4, y + 4 + j * lh, fs, style === 'head' ? '#fff' : '#111827', !!style, right ? 'right' : 'left')); x += widths[i]; });
        y += h; g.fillStyle = '#e5e7eb'; g.fillRect(M, y - 1, avail, 1);
      };
      room(90);
      text(sec.title, M, y, 13, '#111827', true); y += 22;
      row(sec.head, 'head');
      if (!sec.rows.length) row(sec.head.map((_, i) => i ? '' : L('No records', 'রেকর্ড নেই')));
      sec.rows.forEach(r => row(r));
      if (sec.totals && sec.rows.length) row(sec.head.map((_, i) => sec.moneyCols.includes(i) ? sum(sec.rows, r => r[i]) : i ? '' : L('Total', 'মোট')), 'total');
      y += 18;
    });
    (doc.charts || []).forEach(ch => { room(270); text(ch.title, M, y, 13, '#111827', true); y += 24; App.charts.draw(g, ch.type, ch.items, M, y, W - 2 * M, 220, ch.color); g.textBaseline = 'top'; y += 242; });
    if (continuous) {
      const out = document.createElement('canvas'); out.width = W * S; out.height = Math.ceil((y + M) * S);
      const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height); o.drawImage(pages[0].c, 0, 0);
      return [{ c: out, w: W, h: out.height / S }];
    }
    pages.forEach((p, i) => { g = p.g; g.textBaseline = 'top'; text(`${L('Page', 'পৃষ্ঠা')} ${digits(i + 1)} / ${digits(pages.length)}`, W / 2, H - 24, 10, '#6b7280', false, 'center'); text(L('Private family record', 'ব্যক্তিগত পারিবারিক হিসাব'), W - M, H - 24, 10, '#9ca3af', false, 'right'); });
    return pages.map(p => ({ c: p.c, w: W, h: H }));
  };
  const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Image too large for this device')), type, q));
  /* Minimal PDF: one JPEG per A4 page. */
  const pdf = async pages => {
    const chunks = [], offsets = []; let len = 0;
    const put = x => { const u = typeof x === 'string' ? enc.encode(x) : x; chunks.push(u); len += u.length; };
    const obj = (n, body) => { offsets[n] = len; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
    put('%PDF-1.4\n%âãÏÓ\n');
    obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => put(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`));
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i], base = 3 + i * 3, w = +(p.w * 0.75).toFixed(2), h = +(p.h * 0.75).toFixed(2);
      const jpg = new Uint8Array(await (await toBlob(p.c, 'image/jpeg', 0.92)).arrayBuffer());
      const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
      obj(base, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${base + 2} 0 R >> >> /Contents ${base + 1} 0 R >>`));
      obj(base + 1, () => put(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
      obj(base + 2, () => { put(`<< /Type /XObject /Subtype /Image /Width ${p.c.width} /Height ${p.c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); put(jpg); put('\nendstream'); });
    }
    const xref = len, n = 3 + pages.length * 3;
    put(`xref\n0 ${n}\n0000000000 65535 f \n${offsets.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  };

  const print = (doc, orient) => {
    const cell = (s, v, i) => `<td class="${s.moneyCols.includes(i) ? 'r' : ''}">${esc(s.moneyCols.includes(i) ? money(v) : v)}</td>`;
    $('#printArea').innerHTML = `<style>@page{size:A4 ${orient};margin:12mm 10mm 16mm;@bottom-center{content:counter(page) " / " counter(pages);font-size:9pt}}</style><h1>${esc(doc.title)}</h1><p>${esc(patientLine())}</p><p>${L('Period: ', 'সময়কাল: ')}${esc(doc.period || L('Selected records', 'নির্বাচিত রেকর্ড'))} · ${L('Generated: ', 'তৈরি: ')}${esc(fmtStamp(Date.now()))}</p>` +
      doc.sections.map(s => `<h2>${esc(s.title)}</h2><table><thead><tr>${s.head.map((h, i) => `<th class="${s.moneyCols.includes(i) ? 'r' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r => `<tr>${r.map((v, i) => cell(s, v, i)).join('')}</tr>`).join('')}${s.totals && s.rows.length ? `<tr class="tot">${s.head.map((_, i) => s.moneyCols.includes(i) ? cell(s, sum(s.rows, r => r[i]), i) : `<td>${i ? '' : L('Total', 'মোট')}</td>`).join('')}</tr>` : ''}</tbody></table>`).join('');
    window.print();
  };
  const orientation = doc => { const sel = $('#orient'); if (sel && sel.value !== 'auto') return sel.value; return doc.sections.some(s => s.head.length > 7) ? 'landscape' : 'portrait'; };

  const run = async (kind, doc) => {
    try {
      const o = orientation(doc);
      if (kind === 'print') return print(doc, o);
      if (kind === 'xlsx') download(reportWorkbook(doc), fileName(doc.title, 'xlsx'));
      else {
        App.ui.toast(L('Preparing file…', 'ফাইল তৈরি হচ্ছে…'));
        await document.fonts.load(F('400 12px'), 'অ'); await document.fonts.load(F('700 12px'), 'অ');
        if (kind === 'pdf') download(await pdf(renderPages(doc, o)), fileName(doc.title, 'pdf'));
        else { const [img] = renderPages(doc, o, true); download(await toBlob(img.c, kind === 'png' ? 'image/png' : 'image/jpeg', 0.94), fileName(doc.title, kind)); }
      }
      App.ui.toast(L('Downloaded ✓', 'ডাউনলোড হয়েছে ✓'));
    } catch (e) { console.error(e); App.ui.toast(L('Export failed: ', 'এক্সপোর্ট ব্যর্থ: ') + e.message, 'err'); }
  };

  /* Dashboard as one high-resolution image */
  const dashboard = async (kind) => {
    await document.fonts.load(F('400 12px'), 'অ'); await document.fonts.load(F('700 12px'), 'অ');
    const specs = App.charts.specs(), W = 1200, cards = App.views.kpis(), rowsK = Math.ceil(cards.length / 4);
    const H = 130 + rowsK * 88 + 3 * 300 + 30, c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2;
    const g = c.getContext('2d'); g.scale(2, 2); g.fillStyle = '#F5F7FB'; g.fillRect(0, 0, W, H); g.fillStyle = '#00008E'; g.fillRect(0, 0, W, 84);
    g.textBaseline = 'top'; g.fillStyle = '#fff'; g.font = F('700 24px'); g.fillText(L('Family Accident & Medical Finance — Dashboard', 'পারিবারিক দুর্ঘটনা ও চিকিৎসা হিসাব — ড্যাশবোর্ড'), 24, 14);
    g.font = F('400 13px'); g.fillText(patientLine() + '   ' + fmtStamp(Date.now()), 24, 52);
    const box = (x, y, w, h) => { g.fillStyle = '#fff'; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 12) : g.rect(x, y, w, h); g.fill(); };
    cards.forEach((k, i) => { const x = 24 + (i % 4) * 292, y = 100 + Math.floor(i / 4) * 88; box(x, y, 276, 76); g.textBaseline = 'top'; g.textAlign = 'left'; g.fillStyle = k.color; g.fillRect(x, y + 14, 4, 48); g.fillStyle = '#64748b'; g.font = F('400 12px'); g.fillText(k.label, x + 16, y + 14); g.fillStyle = '#111827'; g.font = F('700 22px'); g.fillText(money(k.value), x + 16, y + 36); });
    const y0 = 110 + rowsK * 88;
    specs.forEach((s, i) => { const x = 24 + (i % 2) * 584, y = y0 + Math.floor(i / 2) * 300; box(x, y, 568, 284); g.textBaseline = 'top'; g.textAlign = 'left'; g.fillStyle = '#111827'; g.font = F('700 14px'); g.fillText(s.title, x + 16, y + 14); App.charts.draw(g, s.type, s.items, x + 16, y + 44, 536, 224, s.color); });
    download(await toBlob(c, kind === 'png' ? 'image/png' : 'image/jpeg', 0.94), fileName('dashboard', kind));
    App.ui.toast(L('Downloaded ✓', 'ডাউনলোড হয়েছে ✓'));
  };
  return { download, run, dashboard, allWorkbook, fileName, renderPages, pdf };
})();
