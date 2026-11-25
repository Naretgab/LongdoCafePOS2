// Long Do POS — นำเข้าออเดอร์จากเว็บสั่งอาหาร (Order project) เป็นบิลขายอัตโนมัติ
// ทำงานแยกไฟล์ ไม่แก้ลอจิกเดิมของ POS: อ่านออเดอร์ที่ "สรุปแล้ว" ผ่าน RPC → สร้างบิลด้วยรูปแบบเดียวกับ confirmPayment
// → บันทึกผ่าน DB.set (ซิงค์ Supabase ของ POS เหมือนบิลปกติ) → แจ้งกลับฝั่ง Order ว่านำเข้าแล้ว
(function () {
  'use strict';
  const ORDER_URL = 'https://hidijpovftoklydqhxvr.supabase.co';
  const ORDER_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhpZGlqcG92ZnRva2x5ZHFoeHZyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ3MDA1MTEsImV4cCI6MjEwMDI3NjUxMX0.2pl2kgTWKtERJa-otzvw8IcHsSKaAUOok8ZvhXOusKA';
  const SOURCE = 'longdo-web';
  const LS_CFG = 'ldweb_cfg', LS_MAP = 'ldweb_menumap';
  const POLL_MS = 30000;

  let busy = false, timer = null;
  let state = { last: null, error: '', held: [], imported: 0, cancelled: 0 };

  // ── config / mapping storage (เก็บในเครื่องนี้เท่านั้น ไม่ซิงค์) ──
  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.error(e); } };
  const cfg = () => read(LS_CFG, { secret: '', enabled: false });
  const userMap = () => read(LS_MAP, {});

  // ── helpers ──
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9฀-๿]/g, '');
  const money2 = n => Math.round(Number(n) * 100) / 100;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const engName = web => { const m = String(web || '').match(/\(([^()]*)\)\s*$/); return m ? m[1] : web; };
  // ชื่อเมนูเว็บ (อังกฤษ) → ชื่อเมนูใน POS ที่สะกดไม่ตรงกัน
  const MENU_ALIAS = {
    cappucino: 'cappuccino', coconutmatchalatte: 'matchalattecoconut', matchacoconut: 'purematchacoconut',
    matcha: 'purematcha', matchalattewithkinako: 'matchalattekinako', thaiteacreamcheeze: 'thaiteacreamcheese',
    honeylemonblacktea: 'honeylemontea', peachjasmineteawithaiyujelly: 'peacejasmineteawithaiyujelly',
    lattecoldfoamcoconut: 'lattefoamcoconut', shiopanclassic: 'shiopan', sourdoughspinachcheesebread: 'sourdoughspinachwithcheese',
    toffeelattecoffee: 'toffelattecoffee',
  };

  function findMenu(webName, menus) {
    const um = userMap()[norm(webName)];
    if (um != null) { const m = menus.find(m => String(m.id) === String(um)); if (m) return m; }
    const e = norm(engName(webName));
    const target = MENU_ALIAS[e] || e;
    if (!target) return null;
    return menus.find(m => norm(m.name) === target) || menus.find(m => norm(m.name) === norm(webName)) || null;
  }

  // ── จับคู่ตัวเลือกเว็บ → add-on ใน POS ──
  function findOpt(groups, groupName, optName) {
    const g = groups.find(g => g.name === groupName);
    const o = g && (g.options || []).find(o => o.name === optName);
    return g && o ? { id: o.id, name: o.name, price: Number(o.price) || 0, groupId: g.id } : null;
  }
  function mapOptions(opts, menu, groups) {
    const addons = [], notes = [];
    const hasGroup = n => (menu.addonGroups || []).some(id => (groups.find(g => g.id === id) || {}).name === n);
    (opts || []).forEach(raw => {
      const t = String(raw || '').trim();
      if (!t) return;
      let a = null;
      let m;
      if ((m = t.match(/(\d{1,3})\s*%/)) && /หวาน|ไซรัป/.test(t)) {          // ความหวาน
        const g = groups.find(g => g.name === 'ความหวาน');
        const o = g && (g.options || []).find(o => String(o.name).startsWith(m[1] + '%'));
        if (g && o) a = { id: o.id, name: o.name, price: Number(o.price) || 0, groupId: g.id };
      } else if (/^นมโอ๊ต/.test(t)) a = findOpt(groups, 'นมทางเลือก', 'นมโอ๊ต');
      else if (/^เพิ่มช็อตกาแฟ/.test(t)) a = findOpt(groups, 'พิเศษ', 'Extra Shot Coffee');
      else if (/^เพิ่มช็อตมัทฉะ/.test(t)) a = findOpt(groups, 'พิเศษ', 'Extra Shot Matcha');
      else if (/^เพิ่มวุ้นกบ/.test(t)) a = findOpt(groups, 'พิเศษ', 'Aiyu Jelly');
      else if (/Roast/i.test(t)) {                                              // เมล็ดกาแฟ
        const name = /^Medium-Dark/i.test(t) ? 'Medium to Dark R.' : /^Light-Medium/i.test(t) ? 'Light to Medium R.'
          : /^Medium Roast: Brazil/i.test(t) ? 'Medium R. Dry' : /^Medium Roast/i.test(t) ? 'Medium R.'
          : /^Dark/i.test(t) ? 'Dark R.' : /^Light/i.test(t) ? 'Light R.' : '';
        a = name ? findOpt(groups, 'เมล็ดกาแฟ', name) : null;
      } else {                                                                  // เกรดมัทฉะ
        const grade = /^Ogura/i.test(t) ? 'Ogura' : /^Yame Premium/i.test(t) ? 'Yame' : /Unryu/i.test(t) ? 'Unryu'
          : /Yame Nutty/i.test(t) ? 'Yame Nutty' : /Isuzu/i.test(t) ? 'Isuzu' : '';
        if (grade) {
          const gName = hasGroup('Matcha Latte') ? 'Matcha Latte' : hasGroup('Matcha Clear') ? 'Matcha Clear' : '';
          if (gName) a = findOpt(groups, gName, grade) || (grade === 'Yame' ? findOpt(groups, gName, 'Yame Cafe') : null);
        }
      }
      if (a) addons.push(a); else notes.push(t);
    });
    return { addons, notes };
  }

  // ── สร้างบิล POS จากออเดอร์เว็บ (รูปแบบเดียวกับ confirmPayment / buildAIOrder) ──
  function buildPosOrder(w, ctx) {
    const { menus, groups, orders, customers, seq } = ctx;
    const problems = [];
    const items = [];
    (w.items || []).forEach(it => {
      const menu = findMenu(it.name, menus);
      if (!menu) { problems.push({ webName: it.name }); return; }
      const qty = Math.max(1, parseInt(it.qty, 10) || 1);
      const unit = Number(it.unitPrice) || 0;
      const { addons, notes } = mapOptions(it.opts, menu, groups);
      let addSum = addons.reduce((s, a) => s + a.price, 0);
      let ad = addons;
      if (addSum > unit) { ad = addons.map(a => ({ ...a, price: 0 })); addSum = 0; } // ราคา add-on ใน POS สูงกว่าที่ลูกค้าจ่ายจริง → คงยอดตามที่ลูกค้าจ่าย
      const noteParts = [...notes]; if (it.note) noteParts.push(it.note);
      items.push({
        id: menu.id, name: menu.name, icon: menu.icon || '🥤', qty,
        price: money2(unit - addSum), total: money2(unit * qty), cost: Number(menu.cost) || 0,
        addons: ad, note: noteParts.join(' · '), customPrice: null, itemDiscount: 0, itemDiscountType: 'thb',
      });
    });
    if (problems.length) return { problems };
    if (!items.length) return { problems: [{ webName: '(ไม่มีรายการสินค้า)' }] };

    const subtotal = money2(items.reduce((s, i) => s + i.total, 0));
    const cost = money2(items.reduce((s, i) => s + i.cost * i.qty, 0));
    const created = new Date(w.created_at);
    const ymd = (typeof formatYMD === 'function') ? formatYMD(created) : created.toISOString().slice(0, 10);
    const name = String(w.customer_name || '').trim();
    const same = name && name !== 'ลูกค้า' ? customers.filter(c => String(c.name || '').trim() === name) : [];
    const cust = same.length === 1 ? same[0] : null;
    const id = Math.max(Number(seq) || 1000001, ...orders.map(o => (Number(o.id) || 0) + 1));
    const noteBits = [`ออเดอร์เว็บ #${w.order_no}`, name && `ลูกค้า: ${name}`, w.order_type, w.time_text, w.address && `ที่อยู่: ${w.address}`, w.note && `หมายเหตุ: ${w.note}`].filter(Boolean);
    return {
      cust,
      order: {
        id, orderNo: String(id).padStart(7, '0'), date: ymd, time: created.toLocaleTimeString('th-TH'),
        type: 'instore', refNo: 'WEB-' + w.order_no,
        customer: cust ? { id: cust.id, name: cust.name } : null,
        items, subtotal, discount: 0, total: subtotal, cost, profit: money2(subtotal - cost),
        gpPct: 0, gpAmount: 0, netRevenue: subtotal, salesperson: null, isAdvertisement: false,
        payMethod: 'qr', received: subtotal, change: 0, status: 'completed', promoIds: [],
        importHash: SOURCE + ':' + w.id, importSource: SOURCE, importNotes: noteBits.join('\n'),
      },
    };
  }

  async function rpc(fn, args) {
    const r = await fetch(ORDER_URL + '/rest/v1/rpc/' + fn, {
      method: 'POST', headers: { apikey: ORDER_KEY, Authorization: 'Bearer ' + ORDER_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!r.ok) { const t = await r.text(); throw new Error(/unauthorized/.test(t) ? 'รหัสเชื่อมไม่ถูกต้อง' : t.slice(0, 160)); }
    return r.json();
  }

  async function withLock(fn) {
    if (navigator.locks && navigator.locks.request) return navigator.locks.request('longdo-ai-import', fn);
    return fn();
  }

  // ── รอบนำเข้า ──
  async function syncNow(manual) {
    const c = cfg();
    if (!c.secret || !c.enabled || busy) { if (manual && !c.secret) setStatus('ยังไม่ได้ใส่รหัสเชื่อม'); return; }
    busy = true; setStatus('กำลังตรวจออเดอร์เว็บ…');
    try {
      const list = await rpc('pos_pull_orders', { p_secret: c.secret });
      const marks = []; const held = []; let imp = 0, can = 0;
      await withLock(async () => {
        let orders = DB.get('orders'), customers = DB.get('customers');
        let seq = DB.get('orderSeq', 1000001);
        const menus = DB.get('menus'), groups = DB.get('addonGroups');
        let ordersChanged = false, custChanged = false;
        for (const w of list) {
          const hash = SOURCE + ':' + w.id;
          const existing = orders.find(o => o.importHash === hash);
          if (w.status === 'cancelled') {
            if (existing && existing.status !== 'cancelled') { existing.status = 'cancelled'; ordersChanged = true; can++; }
            marks.push({ id: w.id, action: 'cancelled' });
            continue;
          }
          if (existing) { marks.push({ id: w.id, action: 'imported', pos_order_no: existing.orderNo }); continue; } // เคยนำเข้าแล้ว แค่แจ้งกลับ
          const res = buildPosOrder(w, { menus, groups, orders, customers, seq });
          if (res.problems) { held.push({ w, problems: res.problems }); continue; }
          orders = [...orders, res.order]; seq = res.order.id + 1; ordersChanged = true; imp++;
          if (res.cust) {
            customers = customers.map(cu => cu.id === res.cust.id
              ? { ...cu, total: money2((Number(cu.total) || 0) + res.order.total), lastOrder: res.order.date } : cu);
            custChanged = true;
          }
          marks.push({ id: w.id, action: 'imported', pos_order_no: res.order.orderNo });
        }
        if (ordersChanged) {
          const rec = { orders, orderSeq: seq }; if (custChanged) rec.customers = customers;
          if (typeof commitAIImport === 'function') commitAIImport(rec);
          else { DB.set('orders', orders); DB.set('orderSeq', seq); if (custChanged) DB.set('customers', customers); }
        }
      });
      if (marks.length) await rpc('pos_mark_orders', { p_secret: c.secret, p_marks: marks });
      state = { last: new Date(), error: '', held, imported: state.imported + imp, cancelled: state.cancelled + can };
      if (imp || can) {
        if (typeof showToast === 'function') showToast(`🌐 รับออเดอร์เว็บเข้า POS ${imp ? imp + ' บิล' : ''}${can ? ' · ยกเลิก ' + can : ''}`, 'success');
        try { if (typeof renderOrdersTable === 'function' && typeof currentPage !== 'undefined' && currentPage === 'orders') renderOrdersTable(); } catch (e) { /* ignore */ }
      }
    } catch (e) {
      console.error('[web-import]', e);
      state.error = e.message || String(e);
    } finally { busy = false; render(); }
  }

  // ── UI (การ์ดในหน้า ตั้งค่า) ──
  function setStatus(t) { const el = document.getElementById('webLinkStatus'); if (el) el.textContent = t; }
  function render() {
    const el = document.getElementById('webLinkCard'); if (!el) return;
    const c = cfg(), menus = DB.get('menus');
    const st = document.getElementById('webLinkStatus');
    if (st) st.textContent = state.error ? '⚠️ ' + state.error
      : !c.secret ? 'ยังไม่ได้ใส่รหัสเชื่อม' : !c.enabled ? 'ปิดอยู่'
      : state.last ? `ตรวจล่าสุด ${state.last.toLocaleTimeString('th-TH')} · นำเข้าแล้ว ${state.imported} · ยกเลิก ${state.cancelled}` : 'เปิดอยู่';
    const box = document.getElementById('webLinkHeld'); if (!box) return;
    if (!state.held.length) { box.innerHTML = ''; return; }
    const names = [...new Set(state.held.flatMap(h => h.problems.map(p => p.webName)))];
    box.innerHTML = `<div style="margin-top:10px;font-size:.85rem;"><b>⏸ ออเดอร์ที่รอจับคู่เมนู (${state.held.length} ออเดอร์)</b> — เลือกเมนูใน POS ที่ตรงกัน ระบบจะจำไว้</div>` +
      names.map((n, i) => `<div style="display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap;"><span style="flex:1;min-width:160px;font-size:.82rem;">${esc(n)}</span>
        <select class="form-control" id="webMap${i}" style="max-width:220px;"><option value="">— เลือกเมนู POS —</option>${menus.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select>
        <button class="btn btn-ghost btn-sm" type="button" data-webmap="${i}">บันทึก</button></div>`).join('');
    box.querySelectorAll('[data-webmap]').forEach(b => b.onclick = () => {
      const i = +b.dataset.webmap, v = document.getElementById('webMap' + i).value; if (!v) return;
      const m = userMap(); m[norm(names[i])] = v; write(LS_MAP, m); syncNow(true);
    });
  }
  function injectCard() {
    const grid = document.querySelector('#page-settings .grid-2'); if (!grid || document.getElementById('webLinkCard')) return;
    const c = cfg(), d = document.createElement('div'); d.className = 'card'; d.id = 'webLinkCard';
    d.innerHTML = `<div class="card-title">🌐 รับออเดอร์จากเว็บสั่งอาหาร → บิลขาย</div>
      <p style="font-size:.82rem;color:var(--muted);">เมื่อร้านกด "สรุปแล้ว" ในหน้า bar ออเดอร์จะเข้า POS เป็นบิลอัตโนมัติ (ช่องทาง หน้าร้าน · ชำระ QR) — POS ต้องเปิดอยู่จึงจะรับเข้า ถ้าปิดอยู่ออเดอร์จะรอและเข้ามาเมื่อเปิด</p>
      <label>รหัสเชื่อม (ได้จาก SQL migration_pos_link.sql)<input class="form-control" id="webLinkSecret" type="password" autocomplete="off" value="${esc(c.secret || '')}"></label>
      <label style="display:flex;gap:8px;align-items:center;margin:8px 0;"><input type="checkbox" id="webLinkEnabled" ${c.enabled ? 'checked' : ''}> เปิดรับออเดอร์เว็บในเครื่องนี้</label>
      <p style="font-size:.78rem;color:var(--muted);">เปิดในเครื่องเดียวเท่านั้น (เครื่องแคชเชียร์) เพื่อไม่ให้ซ้ำ — ระบบกันซ้ำด้วยรหัสออเดอร์อยู่แล้ว</p>
      <button class="btn btn-primary" type="button" id="webLinkSave">บันทึก / ตรวจตอนนี้</button>
      <div id="webLinkStatus" role="status" style="font-size:.82rem;margin-top:8px;"></div><div id="webLinkHeld"></div>`;
    grid.prepend(d);
    document.getElementById('webLinkSave').onclick = () => {
      write(LS_CFG, { secret: document.getElementById('webLinkSecret').value.trim(), enabled: document.getElementById('webLinkEnabled').checked });
      state.error = ''; start(); syncNow(true);
    };
    render();
  }
  function start() {
    clearInterval(timer);
    if (cfg().enabled && cfg().secret) timer = setInterval(() => { if (!document.hidden) syncNow(); }, POLL_MS);
  }
  window.addEventListener('DOMContentLoaded', () => {
    injectCard(); start();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
    setTimeout(() => syncNow(), 4000); // รอให้ซิงค์/โหลดข้อมูลของ POS เสร็จก่อน
  });
  window.WebImport = { syncNow, buildPosOrder, mapOptions, findMenu, _state: () => state };
})();
