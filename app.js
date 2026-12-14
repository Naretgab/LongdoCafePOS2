// ============================================================
// LONG DO CAFE & BAKERY — POS SYSTEM
// app.js — Main Application Logic
// ============================================================

// ── PERF: write-version counter ───────────────────────────────
// ทุกครั้งที่มีการเขียน/ลบ localStorage ให้บวกเลขเวอร์ชัน เพื่อให้ cache ของค่าที่คำนวณหนักๆ
// (การแบ่งค่าโฆษณา, รายจ่ายรวมคอมมิชชั่น ฯลฯ) รู้ว่าข้อมูลเปลี่ยนหรือยัง โดยไม่ต้องอ่าน/ต่อสตริงออเดอร์ทั้งก้อนซ้ำๆ
let LD_VER = 0;
(function(){
  try {
    const proto = Storage.prototype, _set = proto.setItem, _rem = proto.removeItem, _clr = proto.clear;
    proto.setItem = function(k,v){ LD_VER++; return _set.call(this,k,v); };
    proto.removeItem = function(k){ LD_VER++; return _rem.call(this,k); };
    proto.clear = function(){ LD_VER++; return _clr.call(this); };
  } catch(e) {}
  window.addEventListener('storage', () => { LD_VER++; }); // เขียนจากแท็บอื่น
})();
let _gpCache = {ver:-1, val:null};
function getGpSettingsCached() {
  if (_gpCache.ver !== LD_VER) _gpCache = {ver:LD_VER, val:DB.get('gpSettings', {instore:0,grab:32.1,lineman:32.1})};
  return _gpCache.val;
}

// ── DATA STORE ──────────────────────────────────────────────
let dbWriteErrors = []; // {key, time, message} — failed saves, most recent first (kept in memory only)
const DB = {
  get(k, def=[]) { try { const v=localStorage.getItem('ld_'+k); return v?JSON.parse(v):def; } catch { return def; } },
  set(k,v) {
    try {
      localStorage.setItem('ld_'+k, JSON.stringify(v));
      // Phase 1 of Supabase migration: only 'orders' and 'customers' sync;
      // everything else stays local-only, same as before. No-op if Supabase
      // isn't configured or SyncEngine hasn't loaded.
      if (typeof SyncEngine !== 'undefined') SyncEngine.onSet(k, v);
      return true;
    } catch(e) {
      dbWriteErrors.unshift({key:k, time:new Date().toISOString(), message:e.message||String(e)});
      if(dbWriteErrors.length>50) dbWriteErrors.length=50;
      console.error('DB.set failed for key', k, e);
      showToast('⚠️ บันทึกข้อมูล "'+k+'" ไม่สำเร็จ (พื้นที่จัดเก็บเต็ม) — กดปุ่ม "ตรวจสอบข้อมูล" ในหน้าตั้งค่า', 'error');
      return false;
    }
  },
};

// Default data
function initDB() {
  if (!DB.get('init',false)) {
    DB.set('categories', [
      {id:1,icon:'☕',name:'เครื่องดื่มร้อน'},
      {id:2,icon:'🧊',name:'เครื่องดื่มเย็น'},
      {id:3,icon:'🧁',name:'เบเกอรี่'},
      {id:4,icon:'🥤',name:'ปั่น/ชา'},
    ]);
    DB.set('menus', [
      {id:1,icon:'☕',name:'อเมริกาโน่ร้อน',cat:1,p1:60,p2:70,p3:70,cost:15},
      {id:2,icon:'☕',name:'ลาเต้ร้อน',cat:1,p1:65,p2:75,p3:75,cost:18},
      {id:3,icon:'🧊',name:'อเมริกาโน่เย็น',cat:2,p1:65,p2:75,p3:75,cost:15},
      {id:4,icon:'🧊',name:'ลาเต้เย็น',cat:2,p1:70,p2:80,p3:80,cost:18},
      {id:5,icon:'🥐',name:'ครัวซองต์เนย',cat:3,p1:55,p2:65,p3:65,cost:22},
      {id:6,icon:'🧁',name:'ชีสเค้ก',cat:3,p1:80,p2:90,p3:90,cost:30},
      {id:7,icon:'🥤',name:'ชาไทยเย็น',cat:4,p1:55,p2:65,p3:65,cost:12},
      {id:8,icon:'🥤',name:'มัทฉะปั่น',cat:4,p1:75,p2:85,p3:85,cost:25},
    ]);
    DB.set('customerTypes', [{id:1,name:'ลูกค้าทั่วไป'},{id:2,name:'สมาชิก'},{id:3,name:'VIP'}]);
    DB.set('customers', [
      {id:1,name:'คุณนภา',phone:'0812345678',type:2,total:2350,lastOrder:today()},
    ]);
    DB.set('promotions', [
      {id:1,name:'ลด 10%',value:10,type:'pct',used:5,totalDiscount:320,active:true,start:'',end:''},
      {id:2,name:'ลด 20 บาท',value:20,type:'thb',used:3,totalDiscount:60,active:true,start:'',end:''},
    ]);
    DB.set('ingredients', [
      {id:1,name:'กาแฟ Espresso',unit:'กรัม',price:1.5,stock:500,expiry:'2025-12-31'},
      {id:2,name:'นมสด',unit:'มล',price:0.05,stock:3000,expiry:'2025-07-10'},
      {id:3,name:'น้ำตาล',unit:'กรัม',price:0.02,stock:2000,expiry:'2026-01-01'},
    ]);
    DB.set('expenses', []);
    DB.set('orders', []);
    DB.set('shopInfo', {name:'Long Do Cafe & Bakery',address:'',phone:'',footer:'ขอบคุณที่ใช้บริการ 😊'});
    DB.set('gpSettings', {instore:0,grab:32.1,lineman:32.1});
    DB.set('printerSettings', {width:58,name:''});
    DB.set('addonGroups', [
      {id:1, name:'ขนาด', required:false, multi:false, options:[
        {id:101,name:'S',price:0},{id:102,name:'M',price:10},{id:103,name:'L',price:20}
      ]},
      {id:2, name:'ความหวาน', required:false, multi:false, options:[
        {id:201,name:'หวานน้อย',price:0},{id:202,name:'หวานปกติ',price:0},{id:203,name:'หวานมาก',price:0}
      ]},
      {id:3, name:'ท็อปปิ้ง', required:false, multi:true, options:[
        {id:301,name:'ไข่มุก',price:10},{id:302,name:'วิปครีม',price:15},{id:303,name:'เยลลี่',price:10}
      ]},
    ]);
    DB.set('orderSeq', 1000001);
    DB.set('init', true);
  }
}

// ── STATE ────────────────────────────────────────────────────
let cart = [];
let posType = 'instore'; // instore | grab | lineman
let cartCustomer = null; // customer object or null
let cartPromoOverrides = {}; // {promoId: ส่วนลดเป็นบาทที่แก้เอง} — ทับค่าส่วนลดตามสูตรของโปรโมชั่นเฉพาะออเดอร์นี้
let cartPromoIds = []; // array of promotion ids currently applied to the cart (supports multiple promos per order)
let editingId = null;
let currentPage = 'pos';
let reportPeriod = {sales:'day', profit:'day', products:'day', expenses:'all', hours:'month'};
let selectedOrderId = null;
let editingCartIdx = null; // index of cart item being edited in item-editor
let editingOrderId = null; // id of the order currently being edited via the POS cart, or null
let editingOrderOriginal = null; // {date,time,customerId,total} snapshot of the order before editing

// ── IMAGE STORE (IndexedDB) ───────────────────────────────────
// Photos (shop logo, QR codes, expense receipts) are the main thing that fills up
// localStorage's small (~5-10MB) quota. IndexedDB has a far larger quota (typically
// hundreds of MB to GB, tied to available disk space), so all image blobs live there
// instead. Everything else (orders, customers, menu, etc.) stays in localStorage as before.
const ImgDB = (() => {
  let dbPromise = null;
  function open() {
    if(dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if(!window.indexedDB) { reject(new Error('IndexedDB not supported')); return; }
      const req = indexedDB.open('longdo_pos_images', 1);
      req.onupgradeneeded = () => { if(!req.result.objectStoreNames.contains('images')) req.result.createObjectStore('images'); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }
  async function set(key, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('images', 'readwrite');
      tx.objectStore('images').put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }
  async function get(key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('images', 'readonly');
      const req = tx.objectStore('images').get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  }
  async function del(key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('images', 'readwrite');
      tx.objectStore('images').delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }
  async function keys() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('images', 'readonly');
      const req = tx.objectStore('images').getAllKeys();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }
  async function clearAll() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('images', 'readwrite');
      tx.objectStore('images').clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }
  return {set, get, del, keys, clearAll};
})();

// In-memory cache of the three singleton images so the rest of the app (receipt
// building, printing, etc.) can keep reading them synchronously, same as before.
let imageCache = { shopLogo:'', posQrImage:'', receiptQrImage:'' };

async function loadImageCache() {
  try {
    const [logo, posQr, rcptQr] = await Promise.all([
      ImgDB.get('shopLogo'), ImgDB.get('posQrImage'), ImgDB.get('receiptQrImage')
    ]);
    imageCache.shopLogo = logo || '';
    imageCache.posQrImage = posQr || '';
    imageCache.receiptQrImage = rcptQr || '';
  } catch(e) { console.error('loadImageCache failed', e); }
}

// One-time move of any images that are still sitting in localStorage (from before this
// change, or from an older imported backup) over to IndexedDB, freeing up quota.
async function migrateImagesToIndexedDB() {
  if(DB.get('imgMigrated', false)) return;
  try {
    for(const key of ['shopLogo','posQrImage','receiptQrImage']) {
      const val = DB.get(key, '');
      if(val) { await ImgDB.set(key, val); DB.set(key, ''); }
    }
    const exps = DB.get('expenses');
    let changed = false;
    for(const exp of exps) {
      if(exp.receipt && typeof exp.receipt === 'string' && exp.receipt.startsWith('data:')) {
        await ImgDB.set('exp_receipt_'+exp.id, exp.receipt);
        exp.receipt = true;
        changed = true;
      }
    }
    if(changed) DB.set('expenses', exps);
    DB.set('imgMigrated', true);
    await loadImageCache();
  } catch(e) { console.error('migrateImagesToIndexedDB failed', e); }
}
function loadSupabaseLib() {
  return new Promise(resolve => {
    if (typeof supabase !== 'undefined') return resolve();
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.min.js';
    sc.async = true; sc.onload = () => resolve(); sc.onerror = () => resolve(); // ล้มเหลว → ทำงานแบบ local-only
    document.head.appendChild(sc);
  });
}
window.addEventListener('DOMContentLoaded', async () => {
  initDB();
  renderStaffControls();
  // โหลด supabase-js แบบไม่บล็อกการเปิดแอป (เดิมต้องรอ CDN ก่อนจึงจะเริ่มทำงาน)
  loadSupabaseLib().then(() => { if (typeof SyncEngine !== 'undefined') SyncEngine.init(); });
  updateTopbarDate();
  setInterval(updateTopbarDate, 60000);

  await migrateImagesToIndexedDB();
  await loadImageCache();

  // Load all pages
  renderPosCats();
  renderPosMenu();
  updateCartUI();

  // Hide splash
  setTimeout(() => {
    const s = document.getElementById('splash');
    s.style.opacity = '0';
    setTimeout(() => s.remove(), 600);
  }, 400);
});

function today() {
  // ใช้เวลาท้องถิ่นของเครื่อง แทน toISOString() (ซึ่งเป็น UTC และทำให้วันที่เพี้ยนไป 1 วัน
  // ในช่วงกลางคืนสำหรับโซนเวลาไทย/GMT+7)
  return formatYMD(new Date());
}

function formatYMD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
// ราคาต่อหน่วย = ยอดรวมของรายการ / จำนวนชิ้น — ปัดให้อ่านง่าย (จำนวนเต็มถ้าลงตัว)
function unitPriceOf(item) {
  if (!item.qty) return 0;
  const u = item.total / item.qty;
  return Number.isInteger(u) ? u : Math.round(u * 100) / 100;
}
function monthKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function updateTopbarDate() {
  const d = new Date();
  document.getElementById('topbarDate').textContent =
    d.toLocaleDateString('th-TH', {weekday:'short',day:'numeric',month:'short',year:'numeric'});
}

// ── PAGE NAVIGATION ──────────────────────────────────────────
const pageTitles = {
  pos:'หน้าขาย POS', orders:'รายการออเดอร์', menu:'จัดการเมนู',
  categories:'หมวดหมู่สินค้า', customers:'ลูกค้า', promotions:'โปรโมชั่น',
  ingredients:'วัตถุดิบ', expenses:'รายจ่าย', 'report-sales':'รายงานยอดขาย',
  'report-profit':'กำไร-ขาดทุน', 'report-products':'สินค้าขายดี', 'report-hours':'ยอดขายตามช่วงเวลา',
  staff:'พนักงาน', settings:'ตั้งค่าระบบ'
};
function showPage(name) {
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
  document.getElementById('page-'+name)?.classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n=>{
    if(n.getAttribute('onclick')?.includes("'"+name+"'")) n.classList.add('active');
  });
  document.getElementById('pageTitle').textContent = pageTitles[name]||name;
  currentPage = name;
  // Close sidebar on mobile
  if(window.innerWidth<900) closeSidebar();
  // Render page-specific content
  if(name==='pos') renderStaffControls();
  if(name==='menu') { renderMenuTable(); renderAddonGroupList(); }
  if(name==='categories') renderCatGrid();
  if(name==='customers') renderCustomerTable();
  if(name==='promotions') renderPromoTable();
  if(name==='ingredients') renderIngTable();
  if(name==='staff') { renderStaffControls(); renderEmployeePage(); }
  if(name==='expenses') renderExpTable();
  if(name==='orders') renderOrdersTable();
  if(name==='report-sales') renderSalesReport();
  if(name==='report-profit') renderProfitReport();
  if(name==='report-products') renderTopProductsReport();
  if(name==='report-hours') renderHoursReport();
  if(name==='settings') { loadSettings(); renderStaffControls(); loadAIConnection(); loadLineConnection(); renderSyncHealth(); }
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebarOverlay').classList.toggle('open');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('open');
}

// ── MODAL HELPERS ─────────────────────────────────────────────
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); editingId=null; }

// ── TOAST ─────────────────────────────────────────────────────
function showToast(msg, type='') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show' + (type?' '+type:'');
  setTimeout(() => t.className='toast', 2800);
}

// ── POS ───────────────────────────────────────────────────────
function setPosType(t) {
  posType = t;
  document.querySelectorAll('.pos-type-btn').forEach(el=>el.classList.remove('active'));
  document.getElementById('posType-'+t)?.classList.add('active');
  renderPosMenu();
  updateCartUI();
}

function renderPosCats() {
  const cats = DB.get('categories');
  const el = document.getElementById('posCatTabs');
  el.innerHTML = `<div class="pos-cat-pill active" data-cat="all" onclick="filterCat('all')">🌟 ทั้งหมด</div>`;
  cats.forEach(c => {
    el.innerHTML += `<div class="pos-cat-pill" data-cat="${c.id}" onclick="filterCat(${c.id})">${c.icon} ${c.name}</div>`;
  });
}

let activeCat = 'all';
function filterCat(cat) {
  activeCat = cat;
  document.querySelectorAll('.pos-cat-pill').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll(`.pos-cat-pill[data-cat="${cat}"]`).forEach(t=>t.classList.add('active'));
  renderPosMenu();
}

function filterMenu() {
  renderPosMenu();
}

function renderPosMenu() {
  const menus = DB.get('menus');
  const q = document.getElementById('posSearch')?.value?.toLowerCase()||'';
  const el = document.getElementById('posMenuGrid');
  let filtered = menus.filter(m =>
    (activeCat==='all' || m.cat==activeCat) &&
    (!q || m.name.toLowerCase().includes(q))
  );
  const sortVal = document.getElementById('posMenuSort')?.value || 'name_asc';
  if(sortVal==='name_asc') filtered.sort((a,b)=>a.name.localeCompare(b.name,'th'));
  else if(sortVal==='name_desc') filtered.sort((a,b)=>b.name.localeCompare(a.name,'th'));
  else if(sortVal==='date_asc') filtered.sort((a,b)=>a.id-b.id);
  else if(sortVal==='date_desc') filtered.sort((a,b)=>b.id-a.id);
  if(!filtered.length) {
    el.innerHTML='<div class="empty-state"><div class="empty-icon">🔍</div><p>ไม่พบเมนู</p></div>';
    return;
  }
  const priceKey = posType==='grab'?'p2':posType==='lineman'?'p3':'p1';
  el.innerHTML = filtered.map(m=>{
    const hasAddon = (m.addonGroups||[]).length > 0;
    return `<div class="pos-card${hasAddon?' has-addon':''}" onclick="addToCart(${m.id})">
      ${hasAddon ? '<div class="pos-card-addon-dot"></div>' : ''}
      <span class="pos-card-emoji">${m.icon||'☕'}</span>
      <div class="pos-card-name">${m.name}</div>
      <div class="pos-card-price">฿${m[priceKey]||m.p1}</div>
    </div>`;
  }).join('');
}

function addToCart(menuId) {
  const menu = DB.get('menus').find(m=>m.id===menuId);
  if(!menu) return;
  const priceKey = posType==='grab'?'p2':posType==='lineman'?'p3':'p1';
  const price = menu[priceKey]||menu.p1;
  // If menu has addon groups → open item editor
  const linkedGroups = (menu.addonGroups||[]).length > 0;
  if(linkedGroups) {
    openItemEditor(menuId, null); // null = new item
    return;
  }
  // No addons: add/increment directly
  const existing = cart.findIndex(i=>i.menuId===menuId && !i.addons?.length && !i.customPrice);
  if(existing>=0) { cart[existing].qty++; cart[existing].total = cart[existing].qty * cart[existing].price; }
  else { cart.push({menuId,name:menu.name,icon:menu.icon,price,qty:1,total:price,cost:menu.cost||0,addons:[],note:'',customPrice:null}); }
  updateCartUI();
  showToast('เพิ่ม '+menu.name, 'success');
}

function changeQty(cartIdx, delta) {
  if(cartIdx<0||cartIdx>=cart.length) return;
  cart[cartIdx].qty += delta;
  if(cart[cartIdx].qty<=0) { cart.splice(cartIdx,1); }
  else {
    const base = cart[cartIdx].customPrice !== null ? cart[cartIdx].customPrice : cart[cartIdx].price;
    const addonSum = (cart[cartIdx].addons||[]).reduce((s,a)=>s+a.price,0);
    cart[cartIdx].total = cart[cartIdx].qty * (base + addonSum);
  }
  updateCartUI();
}

function updateCartUI() {
  const body = document.getElementById('cartBody');
  if(!cart.length) {
    body.innerHTML = `<div class="cart-empty"><div class="cart-empty-icon">🛒</div><div class="cart-empty-text">ยังไม่มีรายการ<br>แตะเมนูเพื่อเพิ่ม</div></div>`;
  } else {
    body.innerHTML = cart.map((item, idx) => {
      const addonSum = (item.addons||[]).reduce((s,a)=>s+a.price,0);
      const hasCustomPrice = item.customPrice !== null && item.customPrice !== undefined;
      const hasItemDisc = (item.itemDiscount||0) > 0 && !hasCustomPrice;
      const origUnitPrice = item.price + addonSum;

      // Tags row
      const addonTags = (item.addons||[]).map(a =>
        `<span class="cart-tag">${a.name}${a.price>0?' +฿'+a.price:''}</span>`
      ).join('');
      const customTag  = hasCustomPrice ? `<span class="cart-tag cart-tag-price">💰 ปรับราคา</span>` : '';
      const discTag    = hasItemDisc    ? `<span class="cart-tag cart-tag-disc">🏷️ ${item.itemDiscountType==='pct'?item.itemDiscount+'%':'฿'+item.itemDiscount}</span>` : '';
      const allTags    = addonTags + customTag + discTag;
      const noteHtml   = item.note ? `<div class="cart-item-note">📝 ${item.note}</div>` : '';
      const origHtml   = (hasCustomPrice||hasItemDisc) ? `<div class="cart-item-orig">฿${origUnitPrice}</div>` : '';

      return `<div class="cart-item">
        <div class="cart-item-top">
          <span class="cart-item-emoji">${item.icon||'☕'}</span>
          <div class="cart-item-info">
            <div class="cart-item-name">${item.name}</div>
            ${allTags ? `<div class="cart-item-tags">${allTags}</div>` : ''}
            ${noteHtml}
          </div>
          <button class="cart-edit-btn" onclick="openItemEditor(${item.menuId},${idx})">✏️</button>
        </div>
        <div class="cart-item-bottom">
          <div class="qty-ctrl">
            <button class="qty-btn" onclick="changeQty(${idx},-1)">−</button>
            <span class="qty-num">${item.qty}</span>
            <button class="qty-btn" onclick="changeQty(${idx},1)">+</button>
          </div>
          <div style="text-align:right;">
            ${origHtml}
            <div class="cart-item-price">฿${item.total}</div>
          </div>
        </div>
      </div>`;
    }).join('');
  }
  updateCartTotals();
}

// ส่วนลดจากโปรโมชั่นทั้งหมดที่เลือกไว้ (แต่ละตัวคำนวณแยกจากยอดรวม แล้วรวมกัน)
function calcPromoDiscountTotal(subtotal) {
  const promos = DB.get('promotions');
  return cartPromoIds.reduce((sum,pid)=>{
    const p = promos.find(x=>x.id===pid);
    if(!p) return sum;
    return sum + promoDiscountAmt(p, subtotal);
  }, 0);
}
// ส่วนลดของโปรโมชั่น 1 ตัว: ใช้ค่าที่แก้เอง (ถ้ามี) ไม่เช่นนั้นคำนวณตามสูตร
function promoDiscountAmt(p, subtotal) {
  const ov = cartPromoOverrides[p.id];
  if(ov!==undefined && ov!==null && Number.isFinite(Number(ov))) return Math.max(0, Number(ov));
  return p.type==='pct' ? Math.round(subtotal*p.value/100) : p.value;
}
function setPromoOverride(id, raw) {
  const t = String(raw).trim();
  if(t==='') delete cartPromoOverrides[id];
  else {
    const v = parseFloat(t);
    if(!Number.isFinite(v) || v<0) { showToast('ส่วนลดต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป','error'); updateCartTotals(); return; }
    cartPromoOverrides[id] = Math.round(v*100)/100;
    if(!cartPromoIds.includes(id)) cartPromoIds.push(id);
  }
  updateCartTotals();
}
// ส่วนลดที่กรอกเองเพิ่มเติม (นอกเหนือจากโปรโมชั่น)
function getManualDiscountAmt(subtotal) {
  const dval = parseFloat(document.getElementById('cartDiscount')?.value)||0;
  const dtype = document.getElementById('cartDiscountType')?.value||'thb';
  return dval>0 ? (dtype==='pct' ? Math.round(subtotal*dval/100) : dval) : 0;
}
function renderCartPromoChips() {
  const el = document.getElementById('cartPromoChips');
  if(!el) return;
  if(!cartPromoIds.length) { el.innerHTML=''; el.style.display='none'; return; }
  const subtotal = cart.reduce((s,i)=>s+i.total,0);
  const promos = DB.get('promotions');
  el.style.display='flex';
  el.innerHTML = cartPromoIds.map(pid=>{
    const p = promos.find(x=>x.id===pid);
    if(!p) return '';
    const amt = promoDiscountAmt(p, subtotal);
    const overridden = cartPromoOverrides[p.id]!==undefined;
    return `<span class="pill pill-green" style="display:inline-flex;align-items:center;gap:5px;font-size:0.72rem;padding:4px 8px;">🎁 ${p.name} -฿<input type="number" min="0" step="0.01" value="${amt}" aria-label="ส่วนลดโปรโมชั่น ${safeStaffText(p.name)} (บาท)" onfocus="this.select()" onchange="setPromoOverride(${p.id},this.value)" style="width:64px;padding:1px 4px;border:1px solid var(--border);border-radius:6px;font-size:0.72rem;background:#fff;color:inherit;">${overridden?`<button onclick="setPromoOverride(${p.id},'')" title="กลับไปใช้ส่วนลดตามโปรโมชั่น" style="background:none;border:none;color:inherit;cursor:pointer;font-size:0.8rem;padding:0;">↺</button>`:''}<button onclick="removeCartPromo(${p.id})" style="background:none;border:none;color:inherit;cursor:pointer;font-weight:700;padding:0;line-height:1;font-size:0.9rem;">×</button></span>`;
  }).join('');
}
function removeCartPromo(id) {
  cartPromoIds = cartPromoIds.filter(x=>x!==id);
  delete cartPromoOverrides[id];
  updateCartTotals();
}
function togglePromoPick(id, checked) {
  if(checked) { if(!cartPromoIds.includes(id)) cartPromoIds.push(id); }
  else { cartPromoIds = cartPromoIds.filter(x=>x!==id); delete cartPromoOverrides[id]; }
  updateCartTotals();
}
function openPromoPicker() {
  const promos = DB.get('promotions').filter(p=>p.active);
  const list = document.getElementById('promoPickerList');
  if(!promos.length) {
    list.innerHTML = '<div style="text-align:center;color:var(--muted);padding:24px;">ยังไม่มีโปรโมชั่นที่เปิดใช้งาน</div>';
  } else {
    list.innerHTML = promos.map(p=>`
      <label style="display:flex;align-items:center;gap:10px;padding:12px 4px;border-bottom:1px solid var(--border);cursor:pointer;">
        <input type="checkbox" style="width:18px;height:18px;accent-color:var(--caramel);flex-shrink:0;" ${cartPromoIds.includes(p.id)?'checked':''} onchange="togglePromoPick(${p.id}, this.checked)">
        <div style="flex:1;">
          <div style="font-weight:600;">${p.name}</div>
          <div style="font-size:0.78rem;color:var(--muted);">${p.type==='pct'?p.value+'%':'฿'+p.value}</div>
        </div>
        <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;" onclick="event.preventDefault();event.stopPropagation();">
          <span style="font-size:0.72rem;color:var(--muted);">ลด ฿</span>
          <input type="number" min="0" step="0.01" class="form-control" style="width:80px;padding:4px 6px;" placeholder="${p.type==='pct'?'(ตาม %)':p.value}" value="${cartPromoOverrides[p.id]??''}" aria-label="แก้ส่วนลด ${safeStaffText(p.name)} (บาท)" onchange="setPromoOverride(${p.id},this.value);openPromoPicker();">
        </div>
      </label>`).join('');
  }
  openModal('promoPickerModal');
}

function updateCartTotals() {
  const subtotal = cart.reduce((s,i)=>s+i.total,0);
  const promoDisc = calcPromoDiscountTotal(subtotal);
  const manualDisc = getManualDiscountAmt(subtotal);
  const discAmt = promoDisc + manualDisc;
  const total = Math.max(0, subtotal-discAmt);
  document.getElementById('ctSubtotal').textContent = '฿'+subtotal;
  document.getElementById('ctDiscount').textContent = '-฿'+discAmt;
  document.getElementById('ctTotal').textContent = '฿'+total;
  document.getElementById('topbarSales').textContent = '฿'+getDaySales();
  document.getElementById('payBtn').disabled = cart.length===0;
  updateCartFab(total);
  renderCartPromoChips();
}

// Keeps the floating cart button (mobile drawer trigger) in sync with item count/total
function updateCartFab(total) {
  const fabCount = document.getElementById('cartFabCount');
  const fabTotal = document.getElementById('cartFabTotal');
  if(!fabCount||!fabTotal) return;
  const count = cart.reduce((s,i)=>s+i.qty,0);
  fabCount.textContent = count;
  fabTotal.textContent = '฿'+(total??cart.reduce((s,i)=>s+i.total,0));
}

// Opens/closes the cart drawer on mobile. Pass true/false to force a state,
// or call with no argument to toggle.
function toggleCartPanel(forceState) {
  const panel = document.getElementById('posCartPanel');
  const backdrop = document.getElementById('cartBackdrop');
  if(!panel) return;
  const open = typeof forceState === 'boolean' ? forceState : !panel.classList.contains('open');
  panel.classList.toggle('open', open);
  backdrop?.classList.toggle('show', open);
}

function getDaySales() {
  return DB.get('orders').filter(o=>o.date===today()&&o.status!=='cancelled')
    .reduce((s,o)=>s+o.total,0);
}

function clearCart() {
  // Restore the current sales operator, never the historical snapshot from an edited order.
  const person = DB.get('salespeople').find(p=>String(p.id)===preferredSalespersonId&&!p.inactive);
  selectedSalesperson = person ? {...person} : null;
  renderStaffControls();
  document.getElementById("posAdvertisement").checked = false;
  cart=[];
  cartCustomer=null;
  cartPromoIds=[];
  cartPromoOverrides={};
  document.getElementById('cartCustomerName').textContent='ลูกค้า';
  document.getElementById('cartDiscount').value='';
  updateCartUI();
  toggleCartPanel(false);
}

// ── ITEM EDITOR (addons + custom price) ──────────────────────
function openItemEditor(menuId, cartIdx) {
  const menu = DB.get('menus').find(m=>m.id===menuId);
  if(!menu) return;
  editingCartIdx = cartIdx; // null = new item
  const priceKey = posType==='grab'?'p2':posType==='lineman'?'p3':'p1';
  const basePrice = menu[priceKey]||menu.p1;
  // Existing cart item data (if editing)
  const existing = cartIdx !== null ? cart[cartIdx] : null;
  const selAddons = existing ? [...(existing.addons||[])] : [];
  const customPriceVal = existing ? existing.customPrice : null;
  const noteVal = existing ? (existing.note||'') : '';

  // Get linked addon groups for this menu
  const allGroups = DB.get('addonGroups');
  const linkedGroupIds = menu.addonGroups||[];
  const groups = allGroups.filter(g=>linkedGroupIds.includes(g.id));

  // Build modal content
  let addonHTML = '';
  if(groups.length) {
    addonHTML = groups.map(g=>`
      <div style="margin-bottom:12px;">
        <div style="font-size:0.82rem;font-weight:600;color:var(--text);margin-bottom:6px;">
          ${g.name}${g.required?'<span style="color:var(--red);margin-left:4px;">*</span>':''}
          <span style="font-size:0.7rem;color:var(--muted);font-weight:400;">${g.multi?'(เลือกได้หลายอย่าง)':'(เลือก 1)'}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${g.options.map(opt=>{
            const isSelected = selAddons.some(a=>a.id===opt.id);
            return `<button type="button"
              id="addonopt_${opt.id}"
              onclick="toggleAddonOpt(${g.id},${opt.id},'${opt.name}',${opt.price},${g.multi})"
              style="padding:5px 12px;border-radius:20px;border:1.5px solid ${isSelected?'var(--caramel)':'var(--border)'};
                background:${isSelected?'var(--caramel)':'var(--card-bg)'};color:${isSelected?'white':'var(--text)'};
                font-family:'Sarabun',sans-serif;font-size:0.82rem;cursor:pointer;transition:all 0.15s;">
              ${opt.name}${opt.price>0?' +฿'+opt.price:''}
            </button>`;
          }).join('')}
        </div>
      </div>`).join('');
  }

  document.getElementById('itemEditorTitle').textContent = (existing?'แก้ไข':'เพิ่ม') + ' — ' + menu.name;
  document.getElementById('itemEditorMenuId').value = menuId;
  document.getElementById('itemEditorBasePrice').textContent = '฿'+basePrice;
  document.getElementById('itemEditorAddons').innerHTML = addonHTML || '<div style="font-size:0.82rem;color:var(--muted);padding:4px 0;">ไม่มี Add-on สำหรับเมนูนี้</div>';
  document.getElementById('itemEditorCustomPrice').value = customPriceVal !== null ? customPriceVal : '';
  document.getElementById('itemEditorNote').value = noteVal;
  // Item discount
  document.getElementById('itemEditorDiscount').value = existing?.itemDiscount || '';
  document.getElementById('itemEditorDiscountType').value = existing?.itemDiscountType || 'thb';
  // Show/hide delete button
  const delBtn = document.getElementById('btnRemoveCartItem');
  if(delBtn) delBtn.style.display = cartIdx !== null ? 'block' : 'none';
  // Update confirm button text
  const confirmBtn = document.querySelector('#itemEditorModal .btn-primary');
  if(confirmBtn) confirmBtn.textContent = cartIdx !== null ? '✅ อัปเดตรายการ' : '✅ เพิ่มลงบิล';
  // Store working addons in a temporary array on the modal
  window._editorAddons = selAddons;
  window._editorQty = existing ? existing.qty : 1;
  document.getElementById('itemEditorQty').textContent = window._editorQty;
  updateItemEditorTotal(basePrice);
  openModal('itemEditorModal');
}

function changeItemEditorQty(delta) {
  window._editorQty = Math.max(1, (window._editorQty||1) + delta);
  document.getElementById('itemEditorQty').textContent = window._editorQty;
  const menuId = parseInt(document.getElementById('itemEditorMenuId').value);
  const menu = DB.get('menus').find(m=>m.id===menuId);
  const priceKey = posType==='grab'?'p2':posType==='lineman'?'p3':'p1';
  const basePrice = menu ? (menu[priceKey]||menu.p1) : 0;
  updateItemEditorTotal(basePrice);
}

function toggleAddonOpt(groupId, optId, optName, optPrice, isMulti) {
  const menuId = parseInt(document.getElementById('itemEditorMenuId').value);
  const menu = DB.get('menus').find(m=>m.id===menuId);
  const priceKey = posType==='grab'?'p2':posType==='lineman'?'p3':'p1';
  const basePrice = menu ? (menu[priceKey]||menu.p1) : 0;
  const groups = DB.get('addonGroups');
  const grp = groups.find(g=>g.id===groupId);
  if(!grp) return;
  const addons = window._editorAddons;
  const existIdx = addons.findIndex(a=>a.id===optId);
  if(existIdx>=0) {
    // Deselect
    addons.splice(existIdx,1);
  } else {
    if(!isMulti) {
      // Remove others in same group
      grp.options.forEach(o=>{ const i=addons.findIndex(a=>a.id===o.id); if(i>=0) addons.splice(i,1); });
    }
    addons.push({id:optId, groupId, name:optName, price:optPrice});
  }
  // Re-render buttons
  grp.options.forEach(o=>{
    const btn = document.getElementById('addonopt_'+o.id);
    if(!btn) return;
    const sel = addons.some(a=>a.id===o.id);
    btn.style.border = `1.5px solid ${sel?'var(--caramel)':'var(--border)'}`;
    btn.style.background = sel?'var(--caramel)':'var(--card-bg)';
    btn.style.color = sel?'white':'var(--text)';
  });
  updateItemEditorTotal(basePrice);
}

function updateItemEditorTotal(basePrice) {
  const customPriceRaw = parseFloat(document.getElementById('itemEditorCustomPrice').value);
  const hasCustom = !isNaN(customPriceRaw) && document.getElementById('itemEditorCustomPrice').value !== '';
  const addonSum = (window._editorAddons||[]).reduce((s,a)=>s+a.price,0);
  let unitPrice = (hasCustom ? customPriceRaw : basePrice) + addonSum;
  // Apply item discount only if no custom price override
  if(!hasCustom) {
    const discVal = parseFloat(document.getElementById('itemEditorDiscount').value)||0;
    const discType = document.getElementById('itemEditorDiscountType').value||'thb';
    if(discVal>0) unitPrice -= discType==='pct' ? Math.round(unitPrice*discVal/100) : discVal;
  }
  unitPrice = Math.max(0, unitPrice);
  document.getElementById('itemEditorTotal').textContent = '฿'+unitPrice;
  const qty = window._editorQty||1;
  const lineRow = document.getElementById('itemEditorLineTotalRow');
  if(qty>1) {
    lineRow.style.display = 'flex';
    document.getElementById('itemEditorQtyLabel').textContent = qty;
    document.getElementById('itemEditorLineTotal').textContent = '฿'+(unitPrice*qty);
  } else {
    lineRow.style.display = 'none';
  }
}

function onItemEditorChange() {
  const menuId = parseInt(document.getElementById('itemEditorMenuId').value);
  const menu = DB.get('menus').find(m=>m.id===menuId);
  const priceKey = posType==='grab'?'p2':posType==='lineman'?'p3':'p1';
  const basePrice = menu ? (menu[priceKey]||menu.p1) : 0;
  updateItemEditorTotal(basePrice);
}

function confirmItemEditor() {
  const menuId = parseInt(document.getElementById('itemEditorMenuId').value);
  const menu = DB.get('menus').find(m=>m.id===menuId);
  if(!menu) return;
  const priceKey = posType==='grab'?'p2':posType==='lineman'?'p3':'p1';
  const basePrice = menu[priceKey]||menu.p1;
  const cpRaw = parseFloat(document.getElementById('itemEditorCustomPrice').value);
  const hasCustomPrice = !isNaN(cpRaw) && document.getElementById('itemEditorCustomPrice').value.trim()!=='';
  const customPrice = hasCustomPrice ? cpRaw : null;
  const note = document.getElementById('itemEditorNote').value.trim();
  const addons = [...(window._editorAddons||[])];
  const itemDiscountVal = parseFloat(document.getElementById('itemEditorDiscount').value)||0;
  const itemDiscountType = document.getElementById('itemEditorDiscountType').value||'thb';

  // Check required addon groups
  const allGroups = DB.get('addonGroups');
  const linkedGroupIds = menu.addonGroups||[];
  for(const gid of linkedGroupIds) {
    const grp = allGroups.find(g=>g.id===gid);
    if(grp?.required && !addons.some(a=>a.groupId===gid)) {
      showToast('กรุณาเลือก '+grp.name,'error'); return;
    }
  }

  // Calculate per-unit price
  const addonSum = addons.reduce((s,a)=>s+a.price,0);
  let unitPrice = (customPrice !== null ? customPrice : basePrice) + addonSum;
  if(customPrice === null && itemDiscountVal > 0) {
    const discAmt = itemDiscountType==='pct' ? Math.round(unitPrice*itemDiscountVal/100) : itemDiscountVal;
    unitPrice = Math.max(0, unitPrice - discAmt);
  }

  const itemData = {
    menuId, name:menu.name, icon:menu.icon, price:basePrice, cost:menu.cost||0,
    addons, note, customPrice, itemDiscount:itemDiscountVal, itemDiscountType
  };
  const qty = window._editorQty||1;

  if(editingCartIdx !== null) {
    const old = cart[editingCartIdx];
    cart[editingCartIdx] = {...old, ...itemData, qty, total:qty*unitPrice};
  } else {
    cart.push({...itemData, qty, total:qty*unitPrice});
  }
  closeModal('itemEditorModal');
  updateCartUI();
  showToast((editingCartIdx!==null?'✏️ แก้ไข':'✅ เพิ่ม')+' '+menu.name+(qty>1?' x'+qty:''), 'success');
}

function removeCartItem(cartIdx) {
  cart.splice(cartIdx,1);
  closeModal('itemEditorModal');
  updateCartUI();
}


function selectCartCustomer() { renderPosCustList(); openModal('selectCustModal'); }

// ค้นหาลูกค้าจากชื่อ หรือ เบอร์โทร (ไม่สนใจขีด/ช่องว่างในเบอร์ เช่น 081-234-5678 ค้นด้วย 0812345 ได้)
function customerMatchesQuery(c, rawQ) {
  const q = String(rawQ||'').trim().toLowerCase();
  if(!q) return true;
  if(String(c.name||'').toLowerCase().includes(q)) return true;
  const qd = q.replace(/\D/g,'');
  return qd.length>0 && String(c.phone||'').replace(/\D/g,'').includes(qd);
}
function renderPosCustList() {
  const q = document.getElementById('posCustSearch')?.value||'';
  const custs = DB.get('customers').filter(c=>customerMatchesQuery(c,q));
  const el = document.getElementById('posCustList');
  if(!custs.length) { el.innerHTML='<div class="empty-state" style="padding:20px;"><p>ไม่พบลูกค้า</p></div>'; return; }
  el.innerHTML = custs.map(c=>`
    <div style="padding:10px 12px;cursor:pointer;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;"
      onclick="setCartCustomer(${c.id}); closeModal('selectCustModal');">
      <div>
        <div style="font-weight:600;font-size:0.9rem;">${c.name}</div>
        <div style="font-size:0.78rem;color:var(--muted);">${c.phone||''}</div>
      </div>
      <span class="pill pill-blue" style="font-size:0.72rem;">${getCustTypeName(c.type)}</span>
    </div>
  `).join('');
}

function setCartCustomer(id) {
  if(!id) { cartCustomer=null; document.getElementById('cartCustomerName').textContent='ลูกค้า'; return; }
  const c = DB.get('customers').find(x=>x.id===id);
  if(c) { cartCustomer=c; document.getElementById('cartCustomerName').textContent=c.name; }
}

// (โปรโมชั่นตอนนี้เลือกได้หลายรายการผ่าน openPromoPicker() แทน dropdown เดี่ยวแบบเดิม)

// ── PAYMENT ───────────────────────────────────────────────────
function openPayment() {
  if(!cart.length) return;
  const total = getCartTotal();
  document.getElementById('payAmount').textContent = '฿'+total;
  document.getElementById('receivedAmount').value = '';
  document.getElementById('changeAmount').textContent = '฿0';
  const refGroup = document.getElementById('refOrderNoGroup');
  const refInput = document.getElementById('refOrderNo');
  if(posType==='grab' || posType==='lineman') {
    refGroup.style.display = '';
    document.getElementById('refOrderNoLabel').textContent = posType==='grab' ? 'หมายเลขออเดอร์ Grab' : 'หมายเลขออเดอร์ LINE MAN';
    refInput.value = '';
  } else {
    refGroup.style.display = 'none';
    refInput.value = '';
  }
  // GP %: ดึงค่าเริ่มต้นจากหน้าตั้งค่าตามช่องทาง แต่แก้ไขได้ต่อออเดอร์ (บางช่วง GP มีมากกว่า 1 ค่า)
  const gp = DB.get('gpSettings', {instore:0, grab:32.1, lineman:32.1});
  const defaultGp = gp[posType] ?? 0;
  const gpPctInput = document.getElementById('payGpPct');
  gpPctInput.value = (editingOrderId && editingOrderOriginal && editingOrderOriginal.gpPct!=null) ? editingOrderOriginal.gpPct : defaultGp;
  document.getElementById('payGpDefaultNote').textContent = `(ค่าเริ่มต้นจากตั้งค่า: ${defaultGp}%)`;
  // Default order date/time to now (or the original sale time when editing); editable for backdating.
  const dtInput = document.getElementById('orderDateTime');
  if(dtInput) {
    const base = (editingOrderId && editingOrderOriginal) ? new Date(editingOrderOriginal.date+'T'+(editingOrderOriginal.time||'00:00:00').replace(/^(\d{1,2}):(\d{2}).*$/,'$1:$2')) : new Date();
    dtInput.value = isNaN(base.getTime()) ? toDateTimeLocalValue(new Date()) : toDateTimeLocalValue(base);
  }
  buildQuickCash(total);
  setPayMethod((editingOrderId && editingOrderOriginal && editingOrderOriginal.payMethod) ? editingOrderOriginal.payMethod : 'qr'); // ขายใหม่ค่าเริ่มต้น = QR, แก้ไขออเดอร์ใช้วิธีเดิม
  buildReceiptPreview();
  document.getElementById('payModalTitle').textContent = editingOrderId ? '✏️ บันทึกการแก้ไขออเดอร์' : 'ชำระเงิน';
  document.getElementById('payAmountLabel').textContent = editingOrderId ? 'ยอดรวมออเดอร์' : 'ยอดที่ต้องชำระ';
  document.getElementById('confirmPayBtn').textContent = editingOrderId ? '💾 บันทึกการแก้ไข' : '✅ ยืนยันชำระเงิน';
  openModal('payModal');
}

// Formats a Date as "YYYY-MM-DDTHH:MM" (local time) for <input type="datetime-local">
function toDateTimeLocalValue(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const day = String(d.getDate()).padStart(2,'0');
  const h = String(d.getHours()).padStart(2,'0');
  const min = String(d.getMinutes()).padStart(2,'0');
  return `${y}-${m}-${day}T${h}:${min}`;
}

// Reads the order date/time field, falling back to now if empty/invalid.
function getOrderDateTime() {
  const val = document.getElementById('orderDateTime')?.value;
  const d = val ? new Date(val) : new Date();
  if(isNaN(d.getTime())) return new Date();
  return d;
}

function getCartTotal() {
  // ยอดสุทธิ = ยอดรวม − (ส่วนลดโปรโมชั่น + ส่วนลดที่กรอกเอง) ให้ตรงกับยอดที่โชว์ในตะกร้า
  const subtotal = cart.reduce((s,i)=>s+i.total,0);
  return Math.max(0, subtotal - getCartDiscount());
}

function getCartDiscount() {
  const subtotal = cart.reduce((s,i)=>s+i.total,0);
  return calcPromoDiscountTotal(subtotal) + getManualDiscountAmt(subtotal);
}

let payMethod = 'qr';
function setPayMethod(m) {
  payMethod = m;
  ['cash','qr','transfer'].forEach(x=>{
    document.getElementById('pm'+x.charAt(0).toUpperCase()+x.slice(1))?.classList.remove('btn-primary');
    document.getElementById('pm'+x.charAt(0).toUpperCase()+x.slice(1))?.classList.add('btn-ghost');
  });
  const key = 'pm'+m.charAt(0).toUpperCase()+m.slice(1);
  document.getElementById(key)?.classList.replace('btn-ghost','btn-primary');
  document.getElementById('cashSection').style.display = m==='cash'?'block':'none';
  document.getElementById('qrSection').style.display = m==='qr'?'block':'none';
  if(m==='qr') drawQR();
}

function buildQuickCash(total) {
  const amounts = [total, ...([20,50,100,500,1000].filter(a=>a>=total))].slice(0,5);
  const uniqueAmounts = [...new Set(amounts)];
  document.getElementById('quickCash').innerHTML = uniqueAmounts.map(a=>
    `<button class="btn btn-ghost btn-sm" onclick="document.getElementById('receivedAmount').value=${a};calcChange();">฿${a}</button>`
  ).join('');
}

function calcChange() {
  const total = getCartTotal();
  const rec = parseFloat(document.getElementById('receivedAmount').value)||0;
  const change = rec - total;
  document.getElementById('changeAmount').textContent = (change>=0?'฿'+change:'ไม่เพียงพอ');
  document.getElementById('changeAmount').style.color = change>=0?'var(--sage)':'var(--red)';
}

function drawQR() {
  const total = getCartTotal();
  document.getElementById('qrAmount').textContent = 'ยอด ฿' + total;
  const posQrData = imageCache.posQrImage;
  const imageWrap = document.getElementById('posQrImageWrap');
  const canvasWrap = document.getElementById('posQrCanvasWrap');
  if(posQrData) {
    document.getElementById('posQrImage').src = posQrData;
    if(imageWrap) imageWrap.style.display='block';
    if(canvasWrap) canvasWrap.style.display='none';
  } else {
    if(imageWrap) imageWrap.style.display='none';
    if(canvasWrap) canvasWrap.style.display='block';
    const canvas = document.getElementById('qrCanvas');
    if(!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0,0,180,180);
    ctx.fillStyle = '#1a0a00';
    const cell = 6;
    const pattern = generateQRPattern(total);
    for(let r=0;r<30;r++) for(let c=0;c<30;c++) {
      if(pattern[r*30+c]) { ctx.fillRect(c*cell,r*cell,cell-1,cell-1); }
    }
    [[0,0],[0,21],[21,0]].forEach(([r,c])=>{
      ctx.fillStyle='#1a0a00';
      ctx.fillRect(c*cell,r*cell,7*cell,7*cell);
      ctx.fillStyle='white';
      ctx.fillRect(c*cell+cell,r*cell+cell,5*cell,5*cell);
      ctx.fillStyle='#1a0a00';
      ctx.fillRect(c*cell+2*cell,r*cell+2*cell,3*cell,3*cell);
    });
  }
}

function generateQRPattern(seed) {
  // Pseudo-random pattern based on total amount
  const arr = new Array(900).fill(0);
  let s = seed+1;
  for(let i=0;i<900;i++) { s=(s*1103515245+12345)&0x7fffffff; arr[i]=s%2; }
  return arr;
}

function buildReceiptPreview() {
  const shopInfo = DB.get('shopInfo',{});
  const logoData = imageCache.shopLogo;
  const receiptQrData = imageCache.receiptQrImage;
  const subtotal = cart.reduce((s,i)=>s+i.total,0);
  const disc = getCartDiscount();
  const total = subtotal-disc;
  const seq = String(DB.get('orderSeq',1000001)).padStart(7,'0');
  const typeLabel = posType==='grab'?'Grab':posType==='lineman'?'LINE MAN':'หน้าร้าน';
  document.getElementById('receiptPreview').innerHTML = `
    <div class="receipt">
      ${logoData?`<div style="text-align:center;margin-bottom:6px;"><img src="${logoData}" style="max-width:100px;max-height:50px;object-fit:contain;"></div>`:''}
      <div class="receipt-logo">${shopInfo.name||'Long Do Cafe & Bakery'}</div>
      <div class="receipt-sub">${shopInfo.address||''}</div>
      <div class="receipt-sub">เลขที่: ${seq} · ${typeLabel}${(posType==='grab'||posType==='lineman')&&document.getElementById('refOrderNo')?.value.trim()?' #'+document.getElementById('refOrderNo').value.trim():''}</div>
      ${cartCustomer?`<div class="receipt-customer">👤 ${safeStaffText(cartCustomer.name)}</div>`:''}
      <div class="receipt-sub">${getOrderDateTime().toLocaleString('th-TH')}</div>
      <hr class="receipt-divider">
      ${cart.map(i=>{
        const addonStr=(i.addons&&i.addons.length)?i.addons.map(a=>a.name+(a.price>0?' +฿'+a.price:'')).join(', '):'';
        const hasCustom=i.customPrice!==null&&i.customPrice!==undefined;
        const hasDisc=(i.itemDiscount||0)>0&&!hasCustom;
        const discLabel=hasDisc?(i.itemDiscountType==='pct'?`-${i.itemDiscount}%`:`-฿${i.itemDiscount}`):'';
        return `<div class="receipt-row receipt-row-item"><span>${i.name} x${i.qty}${i.qty>1?` · ฿${unitPriceOf(i)}/ชิ้น`:''}</span><span>฿${i.total}</span></div>
        ${addonStr?`<div style="font-size:0.82rem;font-weight:700;color:var(--ink);padding-left:8px;">↳ ${addonStr}</div>`:''}
        ${hasCustom?`<div style="font-size:0.78rem;font-weight:700;color:var(--sage);padding-left:8px;">💰 ราคาพิเศษ</div>`:''}
        ${hasDisc?`<div style="font-size:0.78rem;font-weight:700;color:var(--red);padding-left:8px;">🏷️ ส่วนลด ${discLabel}</div>`:''}
        ${i.note?`<div style="font-size:0.78rem;font-weight:700;color:var(--ink);padding-left:8px;">📝 ${safeStaffText(i.note)}</div>`:''}`;
      }).join('')}
      <hr class="receipt-divider">
      <div class="receipt-row"><span>รวม</span><span>฿${subtotal}</span></div>
      ${disc>0?`<div class="receipt-row"><span>ส่วนลด</span><span>-฿${disc}</span></div>`:''}
      <div class="receipt-row receipt-total"><span>ยอดรวม</span><span>฿${total}</span></div>
      <hr class="receipt-divider">
      ${receiptQrData?`<div style="text-align:center;margin:6px 0;"><div style="font-size:10px;color:#888;margin-bottom:4px;">สแกน QR ชำระเงิน</div><img src="${receiptQrData}" style="width:95%;max-width:280px;height:auto;object-fit:contain;"></div>`:''}
      <div class="receipt-footer">${shopInfo.footer||'ขอบคุณที่ใช้บริการ 😊'}</div>
    </div>
  `;
}

function confirmPayment() {
  const total = getCartTotal();
  if(payMethod==='cash') {
    const rec = parseFloat(document.getElementById('receivedAmount').value)||0;
    if(rec < total) { showToast('รับเงินไม่เพียงพอ','error'); return; }
  }

  if(editingOrderId) { saveEditedOrder(total); return; }

  // Save order
  const orders = DB.get('orders');
  const seq = DB.get('orderSeq',1000001);
  const subtotal = cart.reduce((s,i)=>s+i.total,0);
  const disc = getCartDiscount();
  const cost = cart.reduce((s,i)=>s+(i.cost*i.qty),0);
  const promoIds = [...cartPromoIds];
  const promoOverrides = Object.fromEntries(promoIds.filter(id=>cartPromoOverrides[id]!==undefined).map(id=>[id,cartPromoOverrides[id]]));

  const orderDT = getOrderDateTime();
  const gpPct = parseFloat(document.getElementById('payGpPct').value)||0;
  const gpAmount = Math.round(total*gpPct/100*100)/100;
  const order = {
    id: seq, orderNo: String(seq).padStart(7,'0'),
    date: formatYMD(orderDT), time: orderDT.toLocaleTimeString('th-TH'),
    type: posType, refNo: (posType==='grab'||posType==='lineman') ? (document.getElementById('refOrderNo')?.value.trim()||'') : '',
    customer: cartCustomer?{id:cartCustomer.id,name:cartCustomer.name}:null,
    items: cart.map(i=>({id:i.menuId,name:i.name,icon:i.icon,qty:i.qty,price:i.price,total:i.total,cost:i.cost,addons:i.addons||[],note:i.note||'',customPrice:i.customPrice??null,itemDiscount:i.itemDiscount||0,itemDiscountType:i.itemDiscountType||'thb'})),
    ...salesMetadata(total),
    subtotal, discount:disc, total, cost, profit:total-cost,
    gpPct, gpAmount, netRevenue: total-gpAmount, // GP ที่โดนหักตอนขาย (บันทึกติดออเดอร์ ไม่ใช้ค่าตั้งค่าปัจจุบันย้อนหลัง)
    payMethod, promoIds, promoOverrides, status:'completed',
    received: payMethod==='cash'?(parseFloat(document.getElementById('receivedAmount').value)||total):total,
    change: payMethod==='cash'?Math.max(0,(parseFloat(document.getElementById('receivedAmount').value)||0)-total):0
  };
  orders.push(order);
  DB.set('orders', orders);
  DB.set('orderSeq', seq+1);

  // Update customer total
  if(cartCustomer) {
    const custs = DB.get('customers');
    const ci = custs.findIndex(c=>c.id===cartCustomer.id);
    if(ci>=0) { custs[ci].total=(custs[ci].total||0)+total; custs[ci].lastOrder=order.date; DB.set('customers',custs); }
  }

  // Update usage stats for every promotion applied to this order
  if(promoIds.length) {
    const promos = DB.get('promotions');
    let changed = false;
    promoIds.forEach(pid=>{
      const pi = promos.findIndex(p=>p.id===pid);
      if(pi>=0) {
        const amt = promoDiscountAmt(promos[pi], subtotal);
        promos[pi].used=(promos[pi].used||0)+1;
        promos[pi].totalDiscount=(promos[pi].totalDiscount||0)+amt;
        changed = true;
      }
    });
    if(changed) DB.set('promotions',promos);
  }

  closeModal('payModal');
  showToast('✅ ชำระเงินสำเร็จ เลขที่ '+order.orderNo, 'success');
  clearCart();
  updateCartTotals();

  // Auto print (simulated)
  setTimeout(()=>printReceipt(order), 300);
}

// Writes the current cart back onto the order being edited (in place of creating a new one)
// and reconciles the affected customer's running total.
function saveEditedOrder(total) {
  const orders = DB.get('orders');
  const idx = orders.findIndex(o=>o.id===editingOrderId);
  if(idx<0) { showToast('ไม่พบออเดอร์ที่จะแก้ไข','error'); editingOrderId=null; editingOrderOriginal=null; return; }

  const original = orders[idx];
  const subtotal = cart.reduce((s,i)=>s+i.total,0);
  const disc = getCartDiscount();
  const cost = cart.reduce((s,i)=>s+(i.cost*i.qty),0);
  const orderDT = getOrderDateTime();
  const gpPct = parseFloat(document.getElementById('payGpPct').value)||0;
  const gpAmount = Math.round(total*gpPct/100*100)/100;

  const updated = {
    ...original,
    date: formatYMD(orderDT), time: orderDT.toLocaleTimeString('th-TH'),
    type: posType, refNo: (posType==='grab'||posType==='lineman') ? (document.getElementById('refOrderNo')?.value.trim()||'') : '',
    customer: cartCustomer?{id:cartCustomer.id,name:cartCustomer.name}:null,
    items: cart.map(i=>({id:i.menuId,name:i.name,icon:i.icon,qty:i.qty,price:i.price,total:i.total,cost:i.cost,addons:i.addons||[],note:i.note||'',customPrice:i.customPrice??null,itemDiscount:i.itemDiscount||0,itemDiscountType:i.itemDiscountType||'thb'})),
    ...salesMetadata(total),
    subtotal, discount:disc, total, cost, profit:total-cost,
    gpPct, gpAmount, netRevenue: total-gpAmount,
    payMethod, promoIds: [...cartPromoIds], promoOverrides: Object.fromEntries(cartPromoIds.filter(id=>cartPromoOverrides[id]!==undefined).map(id=>[id,cartPromoOverrides[id]])),
    received: payMethod==='cash'?(parseFloat(document.getElementById('receivedAmount').value)||total):total,
    change: payMethod==='cash'?Math.max(0,(parseFloat(document.getElementById('receivedAmount').value)||0)-total):0
  };
  orders[idx] = updated;
  DB.set('orders', orders);

  // Reconcile customer totals: remove the order's old amount from its old customer,
  // then add the new amount to its (possibly different) new customer.
  const oldCustId = editingOrderOriginal?.customerId || null;
  const oldTotal = editingOrderOriginal?.total || 0;
  const newCustId = cartCustomer?.id || null;
  if(oldCustId !== newCustId || oldTotal !== total) {
    const custs = DB.get('customers');
    if(oldCustId) {
      const ci = custs.findIndex(c=>c.id===oldCustId);
      if(ci>=0) custs[ci].total = Math.max(0, (custs[ci].total||0) - oldTotal);
    }
    if(newCustId) {
      const ci = custs.findIndex(c=>c.id===newCustId);
      if(ci>=0) { custs[ci].total = (custs[ci].total||0) + total; custs[ci].lastOrder = updated.date; }
    }
    DB.set('customers', custs);
  }

  editingOrderId = null;
  editingOrderOriginal = null;
  document.getElementById('editOrderBanner').style.display = 'none';

  closeModal('payModal');
  showToast('💾 บันทึกการแก้ไขออเดอร์ #'+updated.orderNo+' แล้ว', 'success');
  clearCart();
  updateCartTotals();
  showPage('orders');
}

function printReceipt(order) {
  if(!order) return;
  const shopInfo = DB.get('shopInfo',{});
  const printerSettings = DB.get('printerSettings',{width:58,name:''});
  const logoData = imageCache.shopLogo;
  const receiptQrData = imageCache.receiptQrImage;
  const is80mm = printerSettings.width===80;
  const paperWidth = is80mm ? 302 : 216;
  const fontSize = is80mm ? 13 : 11;

  const logoHtml = logoData
    ? `<img src="${logoData}" style="max-width:${paperWidth-16}px;max-height:56px;object-fit:contain;margin-bottom:4px;">`
    : '';
  const qrPrintSize = paperWidth - 12; // ขยายให้เกือบเต็มหน้ากระดาษ
  const receiptQrHtml = receiptQrData
    ? `<div class="hr"></div><div class="center" style="font-size:10px;margin-bottom:4px;">สแกน QR ชำระเงิน</div><img src="${receiptQrData}" style="width:${qrPrintSize}px;height:${qrPrintSize}px;object-fit:contain;">`
    : '';

  const itemsHtml = order.items.map(i => {
    const addonStr = (i.addons&&i.addons.length) ? i.addons.map(a=>a.name+(a.price>0?' +฿'+a.price:'')).join(', ') : '';
    const hasCustom = i.customPrice!==null && i.customPrice!==undefined;
    const hasDisc = (i.itemDiscount||0)>0 && !hasCustom;
    const discLabel = hasDisc ? (i.itemDiscountType==='pct' ? `-${i.itemDiscount}%` : `-฿${i.itemDiscount}`) : '';
    return `<div class="row menu-row"><span>${i.name} x${i.qty}${i.qty>1?` · ฿${unitPriceOf(i)}/ชิ้น`:''}</span><span>฿${i.total}</span></div>
      ${addonStr ? `<div class="sub">&#8627; ${addonStr}</div>` : ''}
      ${hasCustom ? `<div class="sub green">&#128176; ราคาพิเศษ</div>` : ''}
      ${hasDisc ? `<div class="sub red">&#128247; ส่วนลด ${discLabel}</div>` : ''}
      ${i.note ? `<div class="sub gray">&#128221; ${safeStaffText(i.note)}</div>` : ''}`;
  }).join('');

  // Pre-build ESC/POS items string to embed safely in HTML
  const escItemLines = order.items.map(i => {
    const W = 32;
    const namepart = (i.name+' x'+i.qty).substring(0,W-8);
    const pricepart = String(i.total);
    const pad = Math.max(1, W - namepart.length - pricepart.length - 3);
    const addonStr = (i.addons&&i.addons.length) ? i.addons.map(a=>a.name).join(',') : '';
    const hasDisc = (i.itemDiscount||0)>0 && !i.customPrice;
    const discStr = hasDisc ? (i.itemDiscountType==='pct' ? '-'+i.itemDiscount+'%' : '-'+i.itemDiscount) : '';
    const unitStr = i.qty>1 ? ('Unit B'+unitPriceOf(i)) : '';
    return JSON.stringify({namepart, pricepart, pad, addonStr, hasDisc, discStr, unitStr, note:(i.note||'').substring(0,24)});
  });

  const shopName = JSON.stringify(shopInfo.name||'Long Do Cafe & Bakery');
  const shopAddr = JSON.stringify(shopInfo.address||'');
  const shopPhone= JSON.stringify(shopInfo.phone||'');
  const shopFoot = JSON.stringify(shopInfo.footer||'ขอบคุณที่ใช้บริการ');
  const orderNo  = order.orderNo.replace('#','');
  const orderType= order.type==='grab'?'Grab':order.type==='lineman'?'LINE MAN':'หน้าร้าน';
  const orderDate= order.date+' '+order.time;
  const custName = JSON.stringify(order.customer ? order.customer.name : '');
  const subtotal = order.subtotal;
  const discount = order.discount||0;
  const total    = order.total;
  const received = order.received||0;
  const change   = order.change||0;
  const isCash   = order.payMethod==='cash';
  const escItemsJSON = '['+escItemLines.join(',')+']';

  const html = `<!DOCTYPE html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<title>ใบเสร็จ ${order.orderNo}</title>
<script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"><\/script>
<style>
  *{box-sizing:border-box;margin:0;padding:0;}
  html,body{height:100%;}
  body{font-family:'Courier New',monospace;font-size:${fontSize}px;background:#ccc;display:flex;flex-direction:column;align-items:center;padding:14px 10px 0;}
  #receiptWrap{background:white;width:${paperWidth}px;max-width:100%;padding:10px 8px 14px;border-radius:2px;box-shadow:0 2px 16px rgba(0,0,0,.2);}
  .center{text-align:center;}.hr{border:none;border-top:1px dashed #bbb;margin:5px 0;}
  .row{display:flex;justify-content:space-between;font-size:${fontSize}px;padding:1px 0;}
  .menu-row{font-size:.95em;font-weight:700;}
  .bold{font-weight:bold;}.big{font-size:${fontSize+2}px;}
  .sub{font-size:.95em;font-weight:700;color:#222;padding-left:10px;}.green{color:#1d5c3f;}.red{color:#a5281d;}.gray{color:#333;}
  img{display:block;margin:0 auto;}
  .action-bar{width:${paperWidth}px;max-width:100%;display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:12px 0 6px;}
  .action-bar .full{grid-column:1/-1;}
  .action-bar button{padding:13px 0;border:none;border-radius:10px;font-size:14px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;transition:opacity .15s,transform .1s;font-family:'Sarabun','Courier New',sans-serif;}
  .action-bar button:active{opacity:.75;transform:scale(.97);}
  .btn-ble{background:#27ae60;color:white;}.btn-print{background:#c8821a;color:white;}.btn-png{background:#1a5276;color:white;}.btn-close{background:#888;color:white;}
  .ble-st{width:${paperWidth}px;max-width:100%;text-align:center;font-size:12px;color:#666;padding:4px 0 12px;min-height:22px;}
  @media print{body{background:white;padding:0;}#receiptWrap{box-shadow:none;width:100%;max-width:none;}.action-bar,.ble-st{display:none!important;}@page{margin:3mm;size:${is80mm?'80mm':'58mm'} auto;}}
</style></head><body>
<div id="receiptWrap">
  <div class="center">${logoHtml}</div>
  <div class="center bold big">${shopInfo.name||'Long Do Cafe & Bakery'}</div>
  ${shopInfo.address?`<div class="center">${shopInfo.address}</div>`:''}
  ${shopInfo.phone?`<div class="center">โทร: ${shopInfo.phone}</div>`:''}
  <div class="center">เลขที่: ${order.orderNo}</div>
  <div class="center">${orderType}${order.refNo?' #'+order.refNo:''}</div>
  ${order.customer?`<div class="center bold big">👤 ${order.customer.name}</div>`:''}
  <div class="center">${orderDate}</div>
  <hr class="hr">
  ${itemsHtml}
  <hr class="hr">
  <div class="row"><span>รวม</span><span>฿${subtotal}</span></div>
  ${discount>0?`<div class="row"><span>ส่วนลด</span><span>-฿${discount}</span></div>`:''}
  <div class="row bold big"><span>ยอดรวม</span><span>฿${total}</span></div>
  ${isCash?`<div class="row"><span>รับเงิน</span><span>฿${received}</span></div><div class="row"><span>เงินทอน</span><span>฿${change}</span></div>`:''}
  ${receiptQrHtml}
  <hr class="hr">
  <div class="center">${shopInfo.footer||'ขอบคุณที่ใช้บริการ &#128522;'}</div>
</div>
<div class="action-bar">
  <button class="btn-ble full" id="btnBle">&#128225; พิมพ์ Bluetooth</button>
  <button class="btn-print" onclick="window.print()">&#128424; พิมพ์ปกติ</button>
  <button class="btn-png"   id="btnPng">&#128247; บันทึก PNG</button>
  <button class="btn-close full" id="btnClose">&#10006; ปิดหน้านี้</button>
</div>
<div class="ble-st" id="bleSt">กด "พิมพ์ Bluetooth" เพื่อส่งไปยังเครื่องพิมพ์ 58mm</div>
<script>
var SVCS=['000018f0-0000-1000-8000-00805f9b34fb','0000ff00-0000-1000-8000-00805f9b34fb','49535343-fe7d-4ae5-8fa9-9fafd205e455','0000ffe0-0000-1000-8000-00805f9b34fb','e7810a71-73ae-499d-8c15-faa9aef0c3f2'];
var CHARS=['00002af1-0000-1000-8000-00805f9b34fb','0000ff02-0000-1000-8000-00805f9b34fb','0000ffe1-0000-1000-8000-00805f9b34fb','49535343-8841-43f4-a8d4-ecbe34729bb3','bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'];

async function write(ch,data){
  for(var i=0;i<data.length;i+=20){
    var c=data.slice(i,i+20);
    if(ch.properties.writeWithoutResponse) await ch.writeValueWithoutResponse(c);
    else await ch.writeValueWithResponse(c);
    await new Promise(function(r){setTimeout(r,20);});
  }
}

function buildESC(){
  var b=[],enc=new TextEncoder();
  var p=function(){for(var i=0;i<arguments.length;i++)b.push(arguments[i]);};
  var t=function(s){var x=enc.encode(s);for(var i=0;i<x.length;i++)b.push(x[i]);};
  var lf=function(){p(10);};
  var ESC=27,GS=29,W=32;
  p(ESC,64);p(ESC,116,21);p(ESC,97,1);
  p(GS,33,17);t(${shopName});lf();p(GS,33,0);
  ${shopAddr} && (t(JSON.parse(${shopAddr})),lf());
  ${shopPhone} && (t('Tel: '+JSON.parse(${shopPhone})),lf());
  p(ESC,97,0);
  t('--------------------------------');lf();
  t('No: ${order.orderNo}');lf();
  t('${orderType}${order.refNo?' #'+order.refNo.replace(/'/g,"") : ''}');lf();
  ${order.customer?`t('Cust: '+${custName});lf();`:''}
  t('${orderDate}');lf();
  t('--------------------------------');lf();
  var items=${escItemsJSON};
  items.forEach(function(i){
    var s=i.namepart+' '.repeat(i.pad)+'B'+i.pricepart;p(ESC,69,1);t(s);p(ESC,69,0);lf();
    if(i.unitStr){t('  '+i.unitStr);lf();}
    if(i.addonStr){p(ESC,69,1);t('  +'+i.addonStr.substring(0,30));p(ESC,69,0);lf();}
    if(i.hasDisc){p(ESC,69,1);t('  Disc: '+i.discStr);p(ESC,69,0);lf();}
    if(i.note){p(ESC,69,1);t('  '+i.note);p(ESC,69,0);lf();}
  });
  t('--------------------------------');lf();
  var line=function(l,r){var sp=W-l.length-r.length;t(l+' '.repeat(Math.max(1,sp))+r);lf();};
  line('Subtotal','B${subtotal}');
  ${discount>0?`line('Discount','-B${discount}');`:''}
  p(ESC,69,1);line('TOTAL','B${total}');p(ESC,69,0);
  ${isCash?`line('Cash','B${received}');line('Change','B${change}');`:''}
  t('--------------------------------');lf();
  p(ESC,97,1);t(${shopFoot});lf();lf();lf();
  p(GS,86,1);
  return new Uint8Array(b);
}

document.getElementById('btnBle').onclick=async function(){
  var btn=this,st=document.getElementById('bleSt');
  if(!navigator.bluetooth){st.textContent='❌ ใช้ Chrome บน Android/Windows';st.style.color='#c0392b';return;}
  btn.disabled=true;btn.textContent='🔍 ค้นหา...';st.style.color='#666';
  try{
    var d=await navigator.bluetooth.requestDevice({
      filters:[{namePrefix:'JP'},{namePrefix:'POS'},{namePrefix:'pos'},{namePrefix:'RPP'},{namePrefix:'PT'},{namePrefix:'Printer'}],
      optionalServices:SVCS
    });
    st.textContent='🔗 '+d.name+'...';
    var srv=await d.gatt.connect(),ch=null;
    for(var s=0;s<SVCS.length&&!ch;s++){
      try{
        var svc=await srv.getPrimaryService(SVCS[s]);
        for(var c=0;c<CHARS.length&&!ch;c++){try{var x=await svc.getCharacteristic(CHARS[c]);if(x.properties.write||x.properties.writeWithoutResponse)ch=x;}catch(e){}}
        if(!ch){try{var all=await svc.getCharacteristics();for(var k=0;k<all.length&&!ch;k++)if(all[k].properties.write||all[k].properties.writeWithoutResponse)ch=all[k];}catch(e){}}
      }catch(e){}
    }
    if(!ch)throw new Error('ไม่พบ characteristic');
    st.textContent='📡 กำลังส่ง...';
    await write(ch,buildESC());
    btn.textContent='✅ พิมพ์แล้ว';st.textContent='✅ '+d.name;st.style.color='#27ae60';
    setTimeout(function(){btn.textContent='📡 พิมพ์ Bluetooth';btn.disabled=false;},3000);
  }catch(e){
    btn.textContent='📡 พิมพ์ Bluetooth';btn.disabled=false;
    st.textContent='❌ '+e.message;st.style.color='#c0392b';
  }
};

document.getElementById('btnPng').onclick=function(){
  var btn=this;btn.textContent='⏳...';btn.disabled=true;
  function done(){btn.textContent='📷 บันทึก PNG';btn.disabled=false;}
  function showPreview(url,auto){
    var old=document.getElementById('pngPreviewBox');if(old)old.remove();
    var box=document.createElement('div');box.id='pngPreviewBox';
    box.style.cssText='width:${paperWidth}px;max-width:100%;margin-top:4px;padding:10px;background:#fff8e1;border-radius:10px;text-align:center;font-size:12px;color:#5c4a1a;line-height:1.5;';
    box.innerHTML='<div style="margin-bottom:8px;">'+(auto?'✅ ส่งไปบันทึกให้แล้ว ถ้าหาไฟล์ไม่เจอ':'📌')+' ให้กดค้างที่รูป (มือถือ) หรือคลิกขวา (คอมพิวเตอร์) แล้วเลือก "บันทึกรูปภาพเป็น"</div><img src="'+url+'" style="max-width:100%;border:1px solid #e0d3a8;border-radius:6px;">';
    var wrap=document.getElementById('receiptWrap');
    wrap.parentNode.insertBefore(box,wrap.nextSibling);
    box.scrollIntoView({behavior:'smooth',block:'center'});
  }
  html2canvas(document.getElementById('receiptWrap'),{scale:2,backgroundColor:'#fff',useCORS:true,logging:false})
  .then(function(cv){
    cv.toBlob(async function(blob){
      done();
      if(!blob)return;
      var url=URL.createObjectURL(blob);
      var file=new File([blob],'receipt-${orderNo}.png',{type:'image/png'});
      var auto=false;
      if(navigator.canShare&&navigator.canShare({files:[file]})){
        try{await navigator.share({files:[file],title:'Receipt'});auto=true;}catch(e){}
      }
      if(!auto){
        try{
          var a=document.createElement('a');
          a.download='receipt-${orderNo}.png';a.href=url;
          document.body.appendChild(a);a.click();document.body.removeChild(a);
        }catch(e){}
      }
      showPreview(url,auto);
    },'image/png');
  }).catch(function(){done();});
};
document.getElementById('btnClose').onclick=function(){
  try{window.close();}catch(e){}
  setTimeout(function(){
    document.body.innerHTML='<div style="text-align:center;padding:60px 16px;font-family:Sarabun,sans-serif;color:#444;font-size:15px;">ปิดแท็บ/หน้าต่างนี้ได้เลยครับ<br><span style="font-size:13px;color:#888;">(ระบบปิดอัตโนมัติให้ไม่ได้ในเบราว์เซอร์นี้)</span></div>';
  },300);
};
<\/script>
</body></html>`;

  const w = window.open('', '_blank', 'width='+(Math.min(paperWidth+60,440))+',height=780,resizable=yes');
  if(!w) { showToast('กรุณาอนุญาต popup เพื่อพิมพ์บิล','error'); return; }
  w.document.write(html);
  w.document.close();
}



// ── ORDERS ────────────────────────────────────────────────────
let ordersTypeFilter = 'all';

function renderOrdersTypeTabs() {
  const el = document.getElementById('ordersTypeTabs');
  if(!el) return;
  const types = [
    {id:'all', label:'🌟 ทั้งหมด'},
    {id:'instore', label:'🏠 หน้าร้าน'},
    {id:'grab', label:'🟢 Grab'},
    {id:'lineman', label:'🟡 LINE MAN'}
  ];
  el.innerHTML = types.map(t=>
    `<button class="tab-btn${ordersTypeFilter===t.id?' active':''}" onclick="filterOrdersByType('${t.id}')">${t.label}</button>`
  ).join('');
}

function filterOrdersByType(type) {
  ordersTypeFilter = type;
  renderOrdersTypeTabs();
  renderOrdersTable();
}

let ordersLimit = 300; // แสดงทีละ 300 ออเดอร์ล่าสุด กันหน้าค้างเมื่อมีออเดอร์เป็นพัน
function showMoreOrders(){ ordersLimit += 300; renderOrdersTable(); }
function renderOrdersTable() {
  renderOrdersTypeTabs();
  const sortVal = document.getElementById('ordersSort')?.value || 'date_desc';
  const gp = DB.get('gpSettings', {instore:0, grab:32.1, lineman:32.1});
  // Sort by the date/time actually recorded on the sale (not insertion order), so backdated
  // or edited orders land in the right place.
  const orders = DB.get('orders').slice().sort((a,b)=>{
    const ka = a.date+' '+(a.time||''), kb = b.date+' '+(b.time||'');
    return sortVal==='date_asc' ? (ka.localeCompare(kb) || a.id-b.id) : (kb.localeCompare(ka) || b.id-a.id);
  });
  syncOrdersSortHeaders(sortVal);
  const tbody = document.getElementById('ordersTable');
  const date = document.getElementById('ordersDate')?.value||'';
  let filtered = date ? orders.filter(o=>o.date===date) : orders;
  if(ordersTypeFilter!=='all') filtered = filtered.filter(o=>o.type===ordersTypeFilter);
  if(!filtered.length) { tbody.innerHTML=`<tr><td colspan="13" style="text-align:center;color:var(--muted);padding:24px;">ไม่มีรายการ</td></tr>`; return; }
  const totalFiltered = filtered.length;
  if(totalFiltered > ordersLimit) filtered = filtered.slice(0, ordersLimit);
  const moreRow = totalFiltered > ordersLimit ? `<tr><td colspan="13" style="text-align:center;padding:14px;"><button class="btn btn-ghost" onclick="showMoreOrders()">แสดงเพิ่ม (แสดง ${ordersLimit} จาก ${totalFiltered} ออเดอร์) — ใช้ตัวกรองวันที่เพื่อหาออเดอร์เก่า</button></td></tr>` : '';

  const rowHtml = (o,n) => {
    const gpAmt = getOrderGpAmount(o,gp);
    const gpPct = o.gpPct ?? gp[o.type] ?? 0;
    const estimated = o.gpAmount==null && gpAmt>0;
    return `<tr>
      <td>${n}</td>
      <td style="font-family:monospace;font-weight:600;">#${o.orderNo}</td>
      <td>${o.date} ${o.time}</td>
      <td>${safeStaffText(o.customer?.name||'—')}</td>
      <td><span class="pill ${o.type==='grab'?'pill-green':o.type==='lineman'?'pill-gold':'pill-blue'}">${o.type==='grab'?'Grab':o.type==='lineman'?'LINE MAN':'หน้าร้าน'}</span>${(o.type==='grab'||o.type==='lineman')?`<input class="form-control" style="width:130px;margin-top:4px;padding:4px 6px;font-size:0.78rem;" placeholder="เลขออเดอร์ ${o.type==='grab'?'Grab':'LINE MAN'}" aria-label="เลขออเดอร์ ${o.type==='grab'?'Grab':'LINE MAN'} ของออเดอร์ ${safeStaffText(String(o.orderNo))}" value="${safeStaffText(o.refNo||'')}" ${o.status==='cancelled'?'disabled':''} onchange="updateOrderRefNo(${o.id},this.value)">`:''}</td>
      <td>${orderSalespersonDropdown(o)}</td>
      <td style="text-align:center;"><input type="checkbox" style="width:20px;height:20px;accent-color:var(--caramel);" aria-label="ออเดอร์โฆษณา ${safeStaffText(String(o.orderNo))}" ${o.isAdvertisement?'checked':''} ${o.status==='cancelled'?'disabled':''} onchange="updateOrderAdvertisement(${o.id},this.checked)"> <span style="font-size:0.7rem;">📣</span></td>
      <td><input aria-label="ส่วนลดรวมออเดอร์ ${o.orderNo} (บาท)" type="number" min="0" max="${o.subtotal}" step="0.01" value="${o.discount||0}" style="width:90px;" ${o.status==='cancelled'?'disabled':''} onchange="updateOrderDiscount(${o.id},this.value)"></td>
      <td>${o.items.reduce((s,i)=>s+(i.qty||1),0)} รายการ</td>
      <td style="font-weight:600;">฿${o.total}</td>
      <td style="color:var(--red);">${gpAmt>0?'-฿'+gpAmt.toLocaleString()+' ('+gpPct+'%)'+(estimated?' <span class="pill pill-gold" style="font-size:0.6rem;">ประมาณ</span>':''):'—'}</td>
      <td><span class="pill ${o.status==='cancelled'?'pill-red':'pill-green'}">${o.status==='cancelled'?'ยกเลิก':'สำเร็จ'}</span></td>
      <td style="display:flex;gap:6px;">
        <button class="btn btn-ghost btn-sm" onclick="viewOrder(${o.id})">ดู</button>
        <button class="btn btn-ghost btn-sm" ${o.status==='cancelled'?'disabled':''} onclick="editOrder(${o.id})">✏️ แก้ไข</button>
      </td>
    </tr>`;
  };

  // Sorting by customer name doesn't fit the day-grouped view (orders from the same
  // customer can span many days), so show a flat, numbered list instead.
  if(sortVal!=='date_desc' && sortVal!=='date_asc') {
    const dir = /_desc$/.test(sortVal) ? -1 : 1;
    const typeLabel = o => o.type==='grab'?'Grab':o.type==='lineman'?'LINE MAN':'หน้าร้าน';
    const keyCmp = {
      name:  (a,b)=>(a.customer?.name||'').localeCompare(b.customer?.name||'','th'),
      order: (a,b)=>(Number(a.orderNo)||a.id)-(Number(b.orderNo)||b.id),
      type:  (a,b)=>typeLabel(a).localeCompare(typeLabel(b),'th'),
      emp:   (a,b)=>{ const na=a.salesperson?.name, nb=b.salesperson?.name; if(!na&&!nb) return 0; if(!na) return 1; if(!nb) return -1; return na.localeCompare(nb,'th')*dir; }
    }[sortVal.split('_')[0]];
    const isEmp = sortVal.startsWith('emp_');
    const byName = filtered.slice().sort((a,b)=>{
      const c = keyCmp(a,b);
      const primary = isEmp ? c : c*dir; // emp เรียงลำดับ "ไม่ระบุ" ไว้ท้ายเสมอ จึงคูณทิศทางไปแล้ว
      if(primary) return primary;
      return (b.date+' '+(b.time||'')).localeCompare(a.date+' '+(a.time||'')) || b.id-a.id; // เท่ากัน → ใหม่ก่อน
    });
    tbody.innerHTML = byName.map((o,idx)=>rowHtml(o,idx+1)).join('') + moreRow;
    return;
  }

  // Group by date (orders are already sorted by date/time direction above, so groups
  // come out in the matching order)
  const groups = [];
  filtered.forEach(o=>{
    let g = groups[groups.length-1];
    if(!g || g.date!==o.date){ g = {date:o.date, orders:[]}; groups.push(g); }
    g.orders.push(o);
  });

  let n = 0;
  tbody.innerHTML = groups.map(g=>{
    const dayTotal = g.orders.reduce((s,o)=>s+(o.status==='cancelled'?0:o.total),0);
    const header = `<tr>
      <td colspan="13" style="background:var(--foam);font-weight:700;padding:8px 10px;">
        📅 ${g.date} <span style="font-weight:400;color:var(--muted);margin-left:8px;">${g.orders.length} ออเดอร์</span>
        <span style="float:right;color:var(--sage);">รวม ฿${dayTotal.toLocaleString()}</span>
      </td>
    </tr>`;
    const rows = g.orders.map(o=>{ n++; return rowHtml(o,n); }).join('');
    return header + rows;
  }).join('') + moreRow;
}

function filterOrders() { ordersLimit = 300; renderOrdersTable(); }

// กดหัวคอลัมน์ (วันที่ / เลขที่ / ประเภท / พนักงาน) เพื่อเรียงลำดับ — กดซ้ำสลับ น้อย→มาก / มาก→น้อย
function sortOrdersBy(key) {
  const sel = document.getElementById('ordersSort'); if(!sel) return;
  const cur = sel.value;
  const firstDir = key==='date'||key==='order' ? 'desc' : 'asc'; // วันที่/เลขที่ เริ่มจากล่าสุดก่อน
  sel.value = cur===key+'_'+firstDir ? key+'_'+(firstDir==='asc'?'desc':'asc') : key+'_'+firstDir;
  ordersLimit = 300; renderOrdersTable();
}
function syncOrdersSortHeaders(sortVal) {
  document.querySelectorAll('#ordersHead th[data-sort]').forEach(th=>{
    const k = th.dataset.sort, on = sortVal.startsWith(k+'_');
    const arrow = on ? (/_desc$/.test(sortVal)?' ▼':' ▲') : '';
    th.textContent = th.dataset.label + arrow;
    th.style.color = on ? 'var(--caramel)' : '';
  });
}
function updateOrderAdvertisement(id, checked) {
  const orders = DB.get('orders'), o = orders.find(x=>x.id===id);
  if(!o || o.status==='cancelled') { renderOrdersTable(); return; }
  o.isAdvertisement = !!checked;
  if(!DB.set('orders', orders)) { renderOrdersTable(); return; }
  if(editingOrderId===id) { const el=document.getElementById('posAdvertisement'); if(el) el.checked=!!checked; }
  showToast(checked ? '📣 ทำเครื่องหมายเป็นออเดอร์โฆษณาแล้ว (คำนวณค่าโฆษณาใหม่)' : 'เอาเครื่องหมายโฆษณาออกแล้ว (คำนวณค่าโฆษณาใหม่)', 'success');
}
function updateOrderRefNo(id, value) {
  const orders = DB.get('orders'), o = orders.find(x=>x.id===id);
  if(!o || o.status==='cancelled' || (o.type!=='grab' && o.type!=='lineman')) { renderOrdersTable(); return; }
  const v = String(value||'').trim();
  if((o.refNo||'')===v) return;
  o.refNo = v;
  if(!DB.set('orders', orders)) { renderOrdersTable(); return; }
  if(editingOrderId===id) { const el=document.getElementById('refOrderNo'); if(el) el.value=v; }
  showToast('บันทึกเลขออเดอร์ '+(o.type==='grab'?'Grab':'LINE MAN')+' แล้ว','success');
}

function clearOrdersFilter() {
  document.getElementById('ordersDate').value = '';
  ordersLimit = 300;
  renderOrdersTable();
}

function viewOrder(id) {
  const order = DB.get('orders').find(o=>o.id===id);
  if(!order) return;
  selectedOrderId = id;
  const shopInfo = DB.get('shopInfo',{});
  const gp = DB.get('gpSettings', {instore:0, grab:32.1, lineman:32.1});
  const gpAmt = getOrderGpAmount(order, gp);
  const gpEstimated = order.gpAmount==null && gpAmt>0;
  document.getElementById('orderDetailContent').innerHTML = `
    ${order.importSource?`<div class="pill pill-blue">${order.importSource==='longdo-web'?'นำเข้าจากออเดอร์เว็บ (สรุปแล้วในหน้า bar)':'นำเข้าจากภาพและตรวจยืนยันแล้ว'}</div>`:''}
    ${order.importNotes?`<p style="white-space:pre-wrap;">${safeStaffText(order.importNotes)}</p>`:''}
    <div class="grid-2" style="gap:16px;margin-bottom:16px;">
      <div>
        <div style="font-size:0.82rem;color:var(--muted);">เลขที่</div>
        <div style="font-family:monospace;font-size:1.1rem;font-weight:700;">#${order.orderNo}</div>
      </div>
      <div>
        <div style="font-size:0.82rem;color:var(--muted);">วันที่</div>
        <div>${order.date} ${order.time}</div>
      </div>
      <div>
        <div style="font-size:0.82rem;color:var(--muted);">ลูกค้า</div>
        <div>${safeStaffText(order.customer?.name||'—')}</div>
      </div>
      <div>
        <div style="font-size:0.82rem;color:var(--muted);">ประเภท</div>
        <div>${order.type==='grab'?'Grab':order.type==='lineman'?'LINE MAN':'หน้าร้าน'}${order.refNo?` · เลขที่ #${safeStaffText(order.refNo)}`:''}</div>
      </div>
      ${gpAmt>0?`<div>
        <div style="font-size:0.82rem;color:var(--muted);">หัก GP</div>
        <div style="color:var(--red);font-weight:600;">-฿${gpAmt.toLocaleString()} (${(order.gpPct??gp[order.type]??0)}%)${gpEstimated?' <span class="pill pill-gold" style="font-size:0.6rem;">ประมาณ</span>':''}</div>
      </div>
      <div>
        <div style="font-size:0.82rem;color:var(--muted);">ร้านได้รับจริง</div>
        <div style="font-weight:600;">฿${(order.total-gpAmt).toLocaleString()}</div>
      </div>`:''}
    </div>
    <div class="receipt">
      ${imageCache.shopLogo?`<div style="text-align:center;margin-bottom:6px;"><img src="${imageCache.shopLogo}" style="max-width:100px;max-height:50px;object-fit:contain;"></div>`:''}
      <div class="receipt-logo">${shopInfo.name||'Long Do Cafe & Bakery'}</div>
      <div class="receipt-sub">เลขที่: ${order.orderNo}</div>
      <hr class="receipt-divider">
      ${order.items.map(i=>{
        const addonStr=(i.addons&&i.addons.length)?i.addons.map(a=>a.name+(a.price>0?' +฿'+a.price:'')).join(', '):'';
        const hasCustom=i.customPrice!==null&&i.customPrice!==undefined;
        const hasDisc=(i.itemDiscount||0)>0&&!hasCustom;
        const discLabel=hasDisc?(i.itemDiscountType==='pct'?`-${i.itemDiscount}%`:`-฿${i.itemDiscount}`):'';
        return `<div class="receipt-row receipt-row-item"><span>${i.icon||''} ${i.name} x${i.qty}${i.qty>1?` · ฿${unitPriceOf(i)}/ชิ้น`:''}</span><span>฿${i.total}</span></div>
        ${addonStr?`<div style="font-size:0.82rem;font-weight:700;color:var(--ink);padding-left:8px;">↳ ${addonStr}</div>`:''}
        ${hasCustom?`<div style="font-size:0.78rem;font-weight:700;color:var(--sage);padding-left:8px;">💰 ราคาพิเศษ</div>`:''}
        ${hasDisc?`<div style="font-size:0.78rem;font-weight:700;color:var(--red);padding-left:8px;">🏷️ ส่วนลด ${discLabel}</div>`:''}
        ${i.note?`<div style="font-size:0.78rem;font-weight:700;color:var(--ink);padding-left:8px;">📝 ${safeStaffText(i.note)}</div>`:''}`;
      }).join('')}
      <hr class="receipt-divider">
      <div class="receipt-row"><span>รวม</span><span>฿${order.subtotal}</span></div>
      ${order.discount>0?`<div class="receipt-row"><span>ส่วนลด</span><span>-฿${order.discount}</span></div>`:''}
      <div class="receipt-row receipt-total"><span>ยอดรวม</span><span>฿${order.total}</span></div>
      ${order.payMethod==='cash'?`<div class="receipt-row"><span>รับเงิน</span><span>฿${order.received}</span></div><div class="receipt-row"><span>เงินทอน</span><span>฿${order.change}</span></div>`:''}
      ${imageCache.receiptQrImage?`<hr class="receipt-divider"><div style="text-align:center;margin:6px 0;"><div style="font-size:10px;color:#888;margin-bottom:4px;">สแกน QR ชำระเงิน</div><img src="${imageCache.receiptQrImage}" style="width:95%;max-width:280px;height:auto;object-fit:contain;"></div>`:''}
    </div>
  `;
  const cancelBtn = document.getElementById('cancelOrderBtn');
  if(order.status==='cancelled') {
    cancelBtn.disabled=true; cancelBtn.textContent='ยกเลิกแล้ว';
  } else {
    cancelBtn.disabled=false; cancelBtn.textContent='🚫 ยกเลิกออเดอร์';
    cancelBtn.onclick=()=>cancelOrder(id);
  }
  openModal('orderDetailModal');
}

// Loads an existing order back into the POS cart so its items, customer, type,
// discount, and date/time can be changed, then saved back over the original order.
function editOrder(id) {
  const order = DB.get('orders').find(o=>o.id===id);
  if(!order) return;
  if(order.status==='cancelled') { showToast('ไม่สามารถแก้ไขออเดอร์ที่ยกเลิกแล้วได้','error'); return; }

  editingOrderId = id;
  editingOrderOriginal = {date:order.date, time:order.time, customerId:order.customer?.id||null, total:order.total, gpPct:order.gpPct};

  cart = order.items.map(i=>({
    menuId:i.id, name:i.name, icon:i.icon, price:i.price, qty:i.qty, total:i.total, cost:i.cost||0,
    addons:i.addons||[], note:i.note||'', customPrice:i.customPrice??null,
    itemDiscount:i.itemDiscount||0, itemDiscountType:i.itemDiscountType||'thb'
  }));

  cartCustomer = order.customer ? (DB.get('customers').find(c=>c.id===order.customer.id) || order.customer) : null;
  selectedSalesperson = order.salesperson || null;
  renderStaffControls();
  document.getElementById("posAdvertisement").checked = !!order.isAdvertisement;
  posType = order.type;
  cartPromoIds = order.promoIds ? [...order.promoIds] : [];
  cartPromoOverrides = order.promoOverrides ? {...order.promoOverrides} : {};

  closeModal('orderDetailModal');
  showPage('pos');
  setPosType(posType);
  document.getElementById('cartCustomerName').textContent = cartCustomer ? cartCustomer.name : 'ลูกค้า';
  // ส่วนลดที่โชว์ในช่องกรอกเอง = ส่วนลดรวมเดิม หักส่วนที่มาจากโปรโมชั่นที่กู้คืนมาแล้ว (กันไม่ให้นับซ้ำ)
  const subtotalForEdit = cart.reduce((s,i)=>s+i.total,0);
  const promoDiscForEdit = calcPromoDiscountTotal(subtotalForEdit);
  const leftoverDisc = Math.max(0, (order.discount||0) - promoDiscForEdit);
  document.getElementById('cartDiscount').value = leftoverDisc>0 ? leftoverDisc : '';
  document.getElementById('cartDiscountType').value = 'thb';
  updateCartUI();

  const banner = document.getElementById('editOrderBanner');
  document.getElementById('editOrderBannerText').textContent = `✏️ กำลังแก้ไขออเดอร์ #${order.orderNo}`;
  banner.style.display = 'flex';
}

function cancelEditOrder() {
  if(!confirm('ยกเลิกการแก้ไขออเดอร์นี้? การเปลี่ยนแปลงที่ยังไม่บันทึกจะหายไป')) return;
  editingOrderId = null;
  editingOrderOriginal = null;
  clearCart();
  document.getElementById('editOrderBanner').style.display = 'none';
  showPage('orders');
}

function cancelOrder(id) {
  if(!confirm('ยืนยันยกเลิกออเดอร์ #'+String(id).padStart(7,'0')+'?')) return;
  const orders = DB.get('orders');
  const i = orders.findIndex(o=>o.id===id);
  if(i>=0) { orders[i].status='cancelled'; DB.set('orders',orders); }
  closeModal('orderDetailModal');
  renderOrdersTable();
  showToast('ยกเลิกออเดอร์แล้ว','error');
}

function printOrder() {
  if(!selectedOrderId) return;
  const order = DB.get('orders').find(o=>o.id===selectedOrderId);
  if(order) printReceipt(order);
}

// ── ADDON GROUP MANAGEMENT ────────────────────────────────────
function renderAddonGroupList() {
  const groups = DB.get('addonGroups');
  const el = document.getElementById('addonGroupList');
  if(!el) return;
  if(!groups.length) { el.innerHTML='<div style="color:var(--muted);font-size:0.85rem;padding:8px 0;">ยังไม่มีกลุ่ม Add-on</div>'; return; }
  el.innerHTML = groups.map(g=>`
    <div class="card" style="margin-bottom:10px;padding:14px 16px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
        <div>
          <span style="font-weight:600;font-size:0.9rem;">${g.name}</span>
          <span style="margin-left:8px;font-size:0.72rem;color:var(--ink-muted);background:var(--cream);border-radius:10px;padding:2px 8px;">
            ${g.required?'จำเป็น':'ไม่บังคับ'} · ${g.multi?'หลายตัว':'1 ตัว'}
          </span>
        </div>
        <div style="display:flex;gap:6px;">
          <button class="btn btn-ghost btn-sm" onclick="openAddonGroupModal(${g.id})">✏️ แก้ไข</button>
          <button class="btn btn-danger btn-sm" onclick="deleteAddonGroup(${g.id})">🗑️</button>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">
        ${g.options.map(o=>`<span style="padding:3px 10px;border-radius:14px;background:var(--cream);border:1px solid var(--border);font-size:0.78rem;color:var(--ink);">
          ${o.name}${o.price>0?' +฿'+o.price:''}
        </span>`).join('')}
      </div>
    </div>`).join('');
}

let editingAddonGroupId = null;
let addonGroupOptions = []; // [{id,name,price}]

function openAddonGroupModal(id=null) {
  editingAddonGroupId = id;
  const groups = DB.get('addonGroups');
  if(id) {
    const g = groups.find(x=>x.id===id);
    if(!g) return;
    document.getElementById('agName').value = g.name;
    document.getElementById('agRequired').checked = g.required;
    document.getElementById('agMulti').checked = g.multi;
    addonGroupOptions = JSON.parse(JSON.stringify(g.options));
  } else {
    document.getElementById('agName').value = '';
    document.getElementById('agRequired').checked = false;
    document.getElementById('agMulti').checked = false;
    addonGroupOptions = [];
  }
  document.getElementById('agOptName').value='';
  document.getElementById('agOptPrice').value='';
  renderAddonOptList();
  openModal('addonGroupModal');
}

function renderAddonOptList() {
  const el = document.getElementById('agOptList');
  if(!el) return;
  if(!addonGroupOptions.length) { el.innerHTML='<div style="color:var(--muted);font-size:0.8rem;">ยังไม่มีตัวเลือก</div>'; return; }
  el.innerHTML = addonGroupOptions.map((o,i)=>`
    <div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--border);">
      <span style="flex:1;font-size:0.85rem;">${o.name}</span>
      <span style="font-size:0.82rem;color:var(--caramel);min-width:40px;">${o.price>0?'+฿'+o.price:'ฟรี'}</span>
      <button onclick="removeAddonOpt(${i})" style="background:none;border:none;cursor:pointer;color:var(--muted);font-size:0.9rem;">✕</button>
    </div>`).join('');
}

function addAddonOpt() {
  const name = document.getElementById('agOptName').value.trim();
  const price = parseFloat(document.getElementById('agOptPrice').value)||0;
  if(!name) { showToast('กรุณาใส่ชื่อตัวเลือก','error'); return; }
  addonGroupOptions.push({id: Date.now()+Math.floor(Math.random()*1000), name, price});
  document.getElementById('agOptName').value='';
  document.getElementById('agOptPrice').value='';
  renderAddonOptList();
}

function removeAddonOpt(idx) {
  addonGroupOptions.splice(idx,1);
  renderAddonOptList();
}

function saveAddonGroup() {
  const name = document.getElementById('agName').value.trim();
  if(!name) { showToast('กรุณาใส่ชื่อกลุ่ม','error'); return; }
  if(!addonGroupOptions.length) { showToast('กรุณาเพิ่มตัวเลือกอย่างน้อย 1 รายการ','error'); return; }
  const groups = DB.get('addonGroups');
  const item = {
    name,
    required: document.getElementById('agRequired').checked,
    multi: document.getElementById('agMulti').checked,
    options: addonGroupOptions
  };
  if(editingAddonGroupId) {
    const i = groups.findIndex(g=>g.id===editingAddonGroupId);
    if(i>=0) groups[i]={...groups[i],...item};
  } else {
    item.id = Date.now(); groups.push(item);
  }
  DB.set('addonGroups',groups);
  closeModal('addonGroupModal');
  renderAddonGroupList();
  showToast('บันทึกกลุ่ม Add-on แล้ว','success');
}

function deleteAddonGroup(id) {
  if(!confirm('ลบกลุ่ม Add-on นี้?')) return;
  DB.set('addonGroups', DB.get('addonGroups').filter(g=>g.id!==id));
  // Remove from all menus
  const menus = DB.get('menus');
  menus.forEach(m=>{ if(m.addonGroups) m.addonGroups=m.addonGroups.filter(gid=>gid!==id); });
  DB.set('menus',menus);
  renderAddonGroupList();
  showToast('ลบกลุ่ม Add-on แล้ว');
}

// ── MENU MANAGEMENT ───────────────────────────────────────────
// Shared "เรียงตาม" (sort) helper for list pages: sorts by name (Thai-aware) or by a
// date-like key (falls back to no reordering for 'default').
function applySortOption(list, sortVal, nameField, dateField) {
  if(!sortVal || sortVal==='default') return list;
  const arr = list.slice();
  if(sortVal==='name_asc') arr.sort((a,b)=>String(a[nameField]||'').localeCompare(String(b[nameField]||''),'th'));
  else if(sortVal==='name_desc') arr.sort((a,b)=>String(b[nameField]||'').localeCompare(String(a[nameField]||''),'th'));
  else if(sortVal==='date_asc') arr.sort((a,b)=>(a[dateField]||0)>(b[dateField]||0)?1:-1);
  else if(sortVal==='date_desc') arr.sort((a,b)=>(a[dateField]||0)>(b[dateField]||0)?-1:1);
  return arr;
}

function renderMenuTable() {
  const menus = DB.get('menus');
  const cats = DB.get('categories');
  const ings = DB.get('ingredients');
  const q = document.getElementById('menuSearch')?.value?.toLowerCase()||'';
  let filtered = q ? menus.filter(m=>m.name.toLowerCase().includes(q)) : menus;
  filtered = applySortOption(filtered, document.getElementById('menuSort')?.value, 'name', 'id');
  const tbody = document.getElementById('menuTable');
  if(!filtered.length) { tbody.innerHTML=`<tr><td colspan="9" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีเมนู</td></tr>`; return; }
  tbody.innerHTML = filtered.map(m=>{
    const cat = cats.find(c=>c.id===m.cat);
    // Recalculate live cost from recipe if exists
    let liveCost = m.cost||0;
    let hasRecipe = m.recipe && m.recipe.length>0;
    if(hasRecipe) {
      liveCost = Math.round(m.recipe.reduce((s,r)=>{
        const ing=ings.find(i=>i.id===r.ingId);
        return s+(ing?ing.price*r.qty:0);
      },0)*100)/100;
    }
    const gp = m.p1>0 ? Math.round((m.p1-liveCost)/m.p1*100) : 0;
    const costDisplay = hasRecipe
      ? `<span style="font-weight:600;">฿${liveCost}</span> <span style="font-size:0.7rem;color:var(--sage);" title="คำนวณจากสูตรวัตถุดิบ">🧪</span>`
      : `฿${liveCost}`;
    const addonBadge = (m.addonGroups&&m.addonGroups.length)
      ? `<span style="font-size:0.68rem;background:var(--caramel);color:white;border-radius:10px;padding:1px 7px;margin-left:4px;">+${m.addonGroups.length} Add-on</span>`
      : '';
    return `<tr>
      <td style="font-size:1.4rem;">${m.icon||'☕'}</td>
      <td style="font-weight:600;">${m.name}${addonBadge}</td>
      <td>${cat?cat.icon+' '+cat.name:'—'}</td>
      <td>฿${m.p1}</td>
      <td>฿${m.p2||'-'}</td>
      <td>฿${m.p3||'-'}</td>
      <td>${costDisplay}</td>
      <td><span class="pill ${gp>=50?'pill-green':gp>=30?'pill-gold':'pill-red'}">${gp}%</span></td>
      <td>
        <div class="td-actions">
          <button class="btn btn-ghost btn-sm btn-icon" onclick="openMenuModal(${m.id})" title="แก้ไข">✏️</button>
          <button class="btn btn-danger btn-sm btn-icon" onclick="deleteMenu(${m.id})" title="ลบ">🗑️</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

// ── RECIPE (per-menu ingredient linking) ─────────────────────
let currentRecipe = []; // [{ingId, qty}]

function refreshIngSelect() {
  const ings = DB.get('ingredients');
  const sel = document.getElementById('recipeIngSel');
  if(!sel) return;
  sel.innerHTML = ings.length
    ? ings.map(i=>`<option value="${i.id}">${i.name}${i.unit?` (${i.unit})`:''} — ${i.priceType==='pct'?i.price+'%':'฿'+i.price}${i.unit?'/'+i.unit:''}</option>`).join('')
    : '<option value="">ไม่มีวัตถุดิบ</option>';
}

function calcRecipeCost() {
  const ings = DB.get('ingredients');
  let total = 0;
  currentRecipe.forEach(r => {
    const ing = ings.find(i=>i.id===r.ingId);
    if(ing) total += ing.price * r.qty;
  });
  return Math.round(total * 100) / 100;
}

function renderRecipeList() {
  const ings = DB.get('ingredients');
  const list = document.getElementById('recipeList');
  const totalBox = document.getElementById('recipeTotalBox');
  const totalVal = document.getElementById('recipeTotalVal');
  const costNote = document.getElementById('mCostNote');
  if(!list) return;

  if(!currentRecipe.length) {
    list.innerHTML = '<div style="font-size:0.8rem;color:var(--muted);padding:8px 0;">ยังไม่มีวัตถุดิบในสูตร</div>';
    if(totalBox) totalBox.style.display='none';
    if(costNote) costNote.style.display='block';
    return;
  }

  list.innerHTML = currentRecipe.map((r,idx) => {
    const ing = ings.find(i=>i.id===r.ingId);
    if(!ing) return '';
    const lineCost = Math.round(ing.price * r.qty * 100)/100;
    return `<div style="display:flex;align-items:center;gap:6px;padding:6px 8px;background:var(--cream);border-radius:8px;margin-bottom:6px;border:1px solid var(--border);color:var(--ink);">
      <div style="flex:1;font-size:0.82rem;">
        <span style="font-weight:600;">${ing.name}</span>
        <span style="color:var(--ink-muted);"> ${r.qty} ${ing.unit}</span>
      </div>
      <div style="font-size:0.82rem;color:var(--caramel);font-weight:600;min-width:60px;text-align:right;">${ing.priceType==='pct'?lineCost+'%':'฿'+lineCost}</div>
      <button onclick="removeRecipeRow(${idx})" style="background:none;border:none;cursor:pointer;color:var(--ink-muted);font-size:1rem;padding:0 2px;" title="ลบ">✕</button>
    </div>`;
  }).join('');

  const total = calcRecipeCost();
  if(totalBox) { totalBox.style.display='block'; }
  if(totalVal) totalVal.textContent = total;
  // Auto-fill cost field
  const costField = document.getElementById('mCost');
  if(costField) costField.value = total;
  document.getElementById('mCostFromRecipe').textContent = `← คำนวณจากสูตร`;
  if(costNote) costNote.style.display='none';
}

function addRecipeRow() {
  const sel = document.getElementById('recipeIngSel');
  const qtyEl = document.getElementById('recipeIngQty');
  const ingId = parseInt(sel?.value);
  const qty = parseFloat(qtyEl?.value);
  if(!ingId) { showToast('กรุณาเลือกวัตถุดิบ','error'); return; }
  if(!qty || qty<=0) { showToast('กรุณาใส่ปริมาณ','error'); return; }
  // Merge if same ingredient
  const existing = currentRecipe.findIndex(r=>r.ingId===ingId);
  if(existing>=0) { currentRecipe[existing].qty = Math.round((currentRecipe[existing].qty + qty)*1000)/1000; }
  else { currentRecipe.push({ingId, qty}); }
  qtyEl.value = '';
  renderRecipeList();
}

function removeRecipeRow(idx) {
  currentRecipe.splice(idx,1);
  if(!currentRecipe.length) {
    document.getElementById('mCostFromRecipe').textContent='';
  }
  renderRecipeList();
}

function onManualCostEdit() {
  // When user types manually, clear recipe-linked label
  if(!currentRecipe.length) {
    document.getElementById('mCostFromRecipe').textContent='';
  }
}

function openMenuModal(id=null) {
  editingId=id;
  document.getElementById('menuModalTitle').textContent = id?'แก้ไขเมนู':'เพิ่มเมนู';
  // Fill category select
  const cats = DB.get('categories');
  const sel = document.getElementById('mCat');
  sel.innerHTML = cats.map(c=>`<option value="${c.id}">${c.icon} ${c.name}</option>`).join('');
  // Fill ingredient select
  refreshIngSelect();
  // Fill addon group checkboxes
  const allGroups = DB.get('addonGroups');
  const addonGroupsEl = document.getElementById('mAddonGroups');
  if(addonGroupsEl) {
    addonGroupsEl.innerHTML = allGroups.length
      ? allGroups.map(g=>`<label style="display:flex;align-items:center;gap:6px;font-size:0.82rem;cursor:pointer;padding:3px 0;">
          <input type="checkbox" id="mag_${g.id}" value="${g.id}" style="accent-color:var(--caramel);">
          <span>${g.name}</span>
          <span style="font-size:0.7rem;color:var(--muted);">(${g.options.length} ตัวเลือก)</span>
        </label>`).join('')
      : '<div style="font-size:0.78rem;color:var(--muted);">ยังไม่มีกลุ่ม Add-on — สร้างได้ที่หน้าจัดการเมนู</div>';
  }
  // Init data
  if(id) {
    const m = DB.get('menus').find(x=>x.id===id);
    if(m) {
      document.getElementById('mIcon').value=m.icon||'';
      document.getElementById('mName').value=m.name;
      sel.value=m.cat;
      document.getElementById('mP1').value=m.p1||'';
      document.getElementById('mP2').value=m.p2||'';
      document.getElementById('mP3').value=m.p3||'';
      document.getElementById('mCost').value=m.cost||'';
      currentRecipe = m.recipe ? JSON.parse(JSON.stringify(m.recipe)) : [];
      // Check linked addon groups
      const linkedGroups = m.addonGroups||[];
      allGroups.forEach(g=>{ const cb=document.getElementById('mag_'+g.id); if(cb) cb.checked=linkedGroups.includes(g.id); });
    }
  } else {
    ['mIcon','mName','mP1','mP2','mP3','mCost'].forEach(id=>document.getElementById(id).value='');
    currentRecipe = [];
    allGroups.forEach(g=>{ const cb=document.getElementById('mag_'+g.id); if(cb) cb.checked=false; });
  }
  document.getElementById('mCostFromRecipe').textContent = currentRecipe.length ? '← คำนวณจากสูตร' : '';
  document.getElementById('recipeIngQty').value='';
  renderRecipeList();
  openModal('menuModal');
}

function saveMenu() {
  const name = document.getElementById('mName').value.trim();
  if(!name) { showToast('กรุณาใส่ชื่อเมนู','error'); return; }
  const menus = DB.get('menus');
  // Use recipe cost if recipe exists, else use manual cost
  const recipeCost = currentRecipe.length ? calcRecipeCost() : null;
  const manualCost = parseFloat(document.getElementById('mCost').value)||0;
  const finalCost = recipeCost !== null ? recipeCost : manualCost;
  const allGroups = DB.get('addonGroups');
  const linkedAddonGroups = allGroups.filter(g=>{ const cb=document.getElementById('mag_'+g.id); return cb&&cb.checked; }).map(g=>g.id);
  const item = {
    icon: document.getElementById('mIcon').value||'☕',
    name, cat: parseInt(document.getElementById('mCat').value)||1,
    p1: parseFloat(document.getElementById('mP1').value)||0,
    p2: parseFloat(document.getElementById('mP2').value)||0,
    p3: parseFloat(document.getElementById('mP3').value)||0,
    cost: finalCost,
    recipe: currentRecipe.length ? JSON.parse(JSON.stringify(currentRecipe)) : [],
    addonGroups: linkedAddonGroups,
  };
  if(editingId) {
    const i=menus.findIndex(m=>m.id===editingId); if(i>=0){menus[i]={...menus[i],...item};}
  } else {
    item.id = Date.now(); menus.push(item);
  }
  DB.set('menus',menus);
  closeModal('menuModal');
  renderMenuTable();
  renderPosCats();
  renderPosMenu();
  showToast('บันทึกเมนูแล้ว','success');
}

function deleteMenu(id) {
  if(!confirm('ลบเมนูนี้?')) return;
  DB.set('menus', DB.get('menus').filter(m=>m.id!==id));
  renderMenuTable();
  renderPosMenu();
  showToast('ลบเมนูแล้ว');
}

// ── CATEGORIES ────────────────────────────────────────────────
function renderCatGrid() {
  const cats = DB.get('categories');
  const el = document.getElementById('catGrid');
  if(!cats.length) { el.innerHTML='<div class="empty-state"><div class="empty-icon">🏷️</div><p>ไม่มีหมวดหมู่</p></div>'; return; }
  el.innerHTML = cats.map(c=>`
    <div class="card" style="text-align:center;">
      <div style="font-size:2.5rem;margin-bottom:8px;">${c.icon}</div>
      <div style="font-weight:600;font-size:1rem;margin-bottom:12px;">${c.name}</div>
      <div style="display:flex;gap:6px;justify-content:center;">
        <button class="btn btn-ghost btn-sm" onclick="openCatModal(${c.id})">✏️</button>
        <button class="btn btn-danger btn-sm" onclick="deleteCat(${c.id})">🗑️</button>
      </div>
    </div>
  `).join('');
}

function openCatModal(id=null) {
  editingId=id;
  if(id) {
    const c=DB.get('categories').find(x=>x.id===id);
    if(c){ document.getElementById('cIcon').value=c.icon||''; document.getElementById('cName').value=c.name; }
  } else { document.getElementById('cIcon').value=''; document.getElementById('cName').value=''; }
  openModal('catModal');
}

function saveCat() {
  const name=document.getElementById('cName').value.trim();
  if(!name){showToast('กรุณาใส่ชื่อหมวดหมู่','error');return;}
  const cats=DB.get('categories');
  const item={icon:document.getElementById('cIcon').value||'🏷️',name};
  if(editingId){const i=cats.findIndex(c=>c.id===editingId);if(i>=0)cats[i]={...cats[i],...item};}
  else{item.id=Date.now();cats.push(item);}
  DB.set('categories',cats);
  closeModal('catModal');
  renderCatGrid();
  renderPosCats();
  showToast('บันทึกหมวดหมู่แล้ว','success');
}

function deleteCat(id) {
  if(!confirm('ลบหมวดหมู่นี้?'))return;
  DB.set('categories',DB.get('categories').filter(c=>c.id!==id));
  renderCatGrid();
  renderPosCats();
  showToast('ลบหมวดหมู่แล้ว');
}

// ── CUSTOMERS ─────────────────────────────────────────────────
let custTypeFilter = 'all';

function filterCustByType(typeId) {
  custTypeFilter = typeId;
  renderCustomerTable();
}

function renderCustomerTable() {
  renderCustTypeTabs('custTypeTabs', custTypeFilter, 'filterCustByType');
  const custs=DB.get('customers');
  const orders=DB.get('orders').filter(o=>o.status!=='cancelled');
  const q=document.getElementById('custSearch')?.value||'';
  let filtered = custs;
  if(custTypeFilter!=='all') filtered = filtered.filter(c=>String(c.type)===String(custTypeFilter));
  if(q.trim()) filtered = filtered.filter(c=>customerMatchesQuery(c,q));

  // Compute live order stats per customer (more accurate than any stored total/lastOrder field)
  let rows = filtered.map(c=>{
    const custOrders=orders.filter(o=>o.customer?.id===c.id);
    const totalRev=custOrders.reduce((s,o)=>s+o.total,0);
    const avg=custOrders.length>0?Math.round(totalRev/custOrders.length):0;
    const lastOrder=custOrders.length>0?custOrders.slice().sort((a,b)=>(a.date+a.time)<(b.date+b.time)?1:-1)[0]:null;
    return {...c, orderCount:custOrders.length, totalRev, avg, lastDate: lastOrder?lastOrder.date+' '+lastOrder.time:'', lastDisplay: lastOrder?lastOrder.date:'—'};
  });

  const sortVal = document.getElementById('custSort')?.value || 'default';
  if(sortVal==='name_asc') rows.sort((a,b)=>a.name.localeCompare(b.name,'th'));
  else if(sortVal==='name_desc') rows.sort((a,b)=>b.name.localeCompare(a.name,'th'));
  else if(sortVal==='date_asc') rows.sort((a,b)=>a.id-b.id);
  else if(sortVal==='date_desc') rows.sort((a,b)=>b.id-a.id);
  else if(sortVal==='order_desc') rows.sort((a,b)=>b.orderCount-a.orderCount);
  else if(sortVal==='order_asc') rows.sort((a,b)=>a.orderCount-b.orderCount);
  else if(sortVal==='orderdate_desc') rows.sort((a,b)=>b.lastDate.localeCompare(a.lastDate));
  else if(sortVal==='orderdate_asc') rows.sort((a,b)=>a.lastDate.localeCompare(b.lastDate));
  else if(sortVal==='total_desc') rows.sort((a,b)=>b.totalRev-a.totalRev);
  else if(sortVal==='total_asc') rows.sort((a,b)=>a.totalRev-b.totalRev);

  const tbody=document.getElementById('custTable');
  if(!rows.length){tbody.innerHTML=`<tr><td colspan="8" style="text-align:center;padding:20px;color:var(--muted);">${q?'ไม่พบลูกค้าที่ค้นหา':'ไม่มีลูกค้า'}</td></tr>`;return;}
  tbody.innerHTML=rows.map(c=>`<tr style="cursor:pointer;" onclick="openCustDetailModal(${c.id})">
    <td style="font-weight:600;">${c.name}</td>
    <td>${c.phone||'—'}</td>
    <td><span class="pill pill-blue">${getCustTypeName(c.type)}</span></td>
    <td>${c.orderCount}</td>
    <td style="font-weight:700;">฿${c.totalRev.toLocaleString()}</td>
    <td>฿${c.avg.toLocaleString()}</td>
    <td>${c.lastDisplay}</td>
    <td><div class="td-actions" onclick="event.stopPropagation()">
      <button class="btn btn-ghost btn-sm btn-icon" onclick="openCustomerModal(${c.id})">✏️</button>
      <button class="btn btn-danger btn-sm btn-icon" onclick="deleteCust(${c.id})">🗑️</button>
    </div></td>
  </tr>`).join('');
}

function getCustTypeName(typeId){
  const t=DB.get('customerTypes').find(x=>x.id==typeId);
  return t?t.name:'—';
}

function openCustomerModal(id=null){
  editingId=id;
  document.getElementById('custModalTitle').textContent=id?'แก้ไขลูกค้า':'เพิ่มลูกค้า';
  const types=DB.get('customerTypes');
  const sel=document.getElementById('custType');
  sel.innerHTML=types.map(t=>`<option value="${t.id}">${t.name}</option>`).join('');
  if(id){const c=DB.get('customers').find(x=>x.id===id);if(c){document.getElementById('custName').value=c.name;document.getElementById('custPhone').value=c.phone||'';sel.value=c.type;}}
  else{['custName','custPhone'].forEach(i=>document.getElementById(i).value='');}
  openModal('custModal');
}

function saveCust(){
  const name=document.getElementById('custName').value.trim();
  if(!name){showToast('กรุณาใส่ชื่อลูกค้า','error');return;}
  const custs=DB.get('customers');
  const item={name,phone:document.getElementById('custPhone').value,type:parseInt(document.getElementById('custType').value)||1};
  if(editingId){const i=custs.findIndex(c=>c.id===editingId);if(i>=0)custs[i]={...custs[i],...item};}
  else{item.id=Date.now();item.total=0;item.lastOrder='';custs.push(item);}
  DB.set('customers',custs);
  closeModal('custModal');
  renderCustomerTable();
  showToast('บันทึกลูกค้าแล้ว','success');
}

function deleteCust(id){
  if(!confirm('ลบลูกค้านี้?'))return;
  DB.set('customers',DB.get('customers').filter(c=>c.id!==id));
  renderCustomerTable();
  showToast('ลบลูกค้าแล้ว');
}

function openCustTypeModal(){
  renderCustTypeList();
  openModal('custTypeModal');
}

function renderCustTypeList(){
  const types=DB.get('customerTypes');
  document.getElementById('custTypeList').innerHTML=types.map(t=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);">
      <span>${t.name}</span>
      <button class="btn btn-danger btn-sm btn-icon" onclick="deleteCustType(${t.id})">🗑️</button>
    </div>
  `).join('');
}

function addCustType(){
  const name=document.getElementById('newCustTypeName').value.trim();
  if(!name)return;
  const types=DB.get('customerTypes');
  types.push({id:Date.now(),name});
  DB.set('customerTypes',types);
  document.getElementById('newCustTypeName').value='';
  renderCustTypeList();
  showToast('เพิ่มประเภทลูกค้าแล้ว','success');
}

function deleteCustType(id){
  DB.set('customerTypes',DB.get('customerTypes').filter(t=>t.id!==id));
  renderCustTypeList();
}

// ── PROMOTIONS ────────────────────────────────────────────────
function renderPromoTable(){
  const promos=DB.get('promotions');
  const tbody=document.getElementById('promoTable');
  if(!promos.length){tbody.innerHTML=`<tr><td colspan="7" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีโปรโมชั่น</td></tr>`;return;}
  tbody.innerHTML=promos.map(p=>`<tr>
    <td style="font-weight:600;">${p.name}</td>
    <td style="font-weight:700;color:var(--caramel);">${p.type==='pct'?p.value+'%':'฿'+p.value}</td>
    <td>${p.type==='pct'?'เปอร์เซ็นต์':'บาท'}</td>
    <td>${p.used||0} ครั้ง</td>
    <td>฿${(p.totalDiscount||0).toLocaleString()}</td>
    <td><span class="pill ${p.active?'pill-green':'pill-gray'}">${p.active?'ใช้งาน':'ปิด'}</span></td>
    <td><div class="td-actions">
      <button class="btn btn-ghost btn-sm btn-icon" onclick="togglePromo(${p.id})">${p.active?'🔴':'🟢'}</button>
      <button class="btn btn-ghost btn-sm btn-icon" onclick="openPromoModal(${p.id})">✏️</button>
      <button class="btn btn-danger btn-sm btn-icon" onclick="deletePromo(${p.id})">🗑️</button>
    </div></td>
  </tr>`).join('');
}

function openPromoModal(id=null){
  editingId=id;
  document.getElementById('promoModalTitle').textContent=id?'แก้ไขโปรโมชั่น':'เพิ่มโปรโมชั่น';
  if(id){const p=DB.get('promotions').find(x=>x.id===id);if(p){document.getElementById('promoName').value=p.name;document.getElementById('promoValue').value=p.value;document.getElementById('promoType').value=p.type;document.getElementById('promoStart').value=p.start||'';document.getElementById('promoEnd').value=p.end||'';}}
  else{['promoName','promoValue','promoStart','promoEnd'].forEach(i=>document.getElementById(i).value='');document.getElementById('promoType').value='thb';}
  openModal('promoModal');
}

function savePromo(){
  const name=document.getElementById('promoName').value.trim();
  if(!name){showToast('กรุณาใส่ชื่อโปรโมชั่น','error');return;}
  const promos=DB.get('promotions');
  const item={name,value:parseFloat(document.getElementById('promoValue').value)||0,type:document.getElementById('promoType').value,start:document.getElementById('promoStart').value,end:document.getElementById('promoEnd').value,active:true};
  if(editingId){const i=promos.findIndex(p=>p.id===editingId);if(i>=0)promos[i]={...promos[i],...item};}
  else{item.id=Date.now();item.used=0;item.totalDiscount=0;promos.push(item);}
  DB.set('promotions',promos);
  closeModal('promoModal');
  renderPromoTable();
  showToast('บันทึกโปรโมชั่นแล้ว','success');
}

function togglePromo(id){
  const promos=DB.get('promotions');
  const i=promos.findIndex(p=>p.id===id);
  if(i>=0)promos[i].active=!promos[i].active;
  DB.set('promotions',promos);
  renderPromoTable();
}

function deletePromo(id){
  if(!confirm('ลบโปรโมชั่นนี้?'))return;
  DB.set('promotions',DB.get('promotions').filter(p=>p.id!==id));
  renderPromoTable();
  showToast('ลบโปรโมชั่นแล้ว');
}

// ── INGREDIENTS ───────────────────────────────────────────────
let ingSelectMode = false;
let ingSelectedIds = new Set();

function startIngSelectMode(){
  ingSelectMode = true;
  ingSelectedIds.clear();
  document.getElementById('ingToolbarNormal').style.display = 'none';
  document.getElementById('ingToolbarSelect').style.display = 'flex';
  document.getElementById('ingSelectTh').style.display = '';
  updateIngSelectCount();
  renderIngTable();
}

function cancelIngSelectMode(){
  ingSelectMode = false;
  ingSelectedIds.clear();
  document.getElementById('ingToolbarNormal').style.display = 'flex';
  document.getElementById('ingToolbarSelect').style.display = 'none';
  document.getElementById('ingSelectTh').style.display = 'none';
  renderIngTable();
}

function ingSelectAll(){
  const ings = applySortOption(DB.get('ingredients'), document.getElementById('ingSort')?.value, 'name', 'id');
  ings.forEach(i => ingSelectedIds.add(i.id));
  updateIngSelectCount();
  renderIngTable();
}

function toggleIngSelect(id){
  if(ingSelectedIds.has(id)) ingSelectedIds.delete(id);
  else ingSelectedIds.add(id);
  updateIngSelectCount();
}

function updateIngSelectCount(){
  const el = document.getElementById('ingSelectCount');
  if(el) el.textContent = `เลือกแล้ว ${ingSelectedIds.size} รายการ`;
}

function renderIngTable(){
  let ings=DB.get('ingredients');
  ings = applySortOption(ings, document.getElementById('ingSort')?.value, 'name', 'id');
  const tbody=document.getElementById('ingTable');
  if(!ings.length){tbody.innerHTML=`<tr><td colspan="8" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีวัตถุดิบ</td></tr>`;return;}
  const now=new Date();
  tbody.innerHTML=ings.map(i=>{
    const exp=i.expiry?new Date(i.expiry):null;
    const daysLeft=exp?Math.ceil((exp-now)/86400000):null;
    let status='pill-green',statusTxt='ปกติ';
    if(daysLeft!==null&&daysLeft<0){status='pill-red';statusTxt='หมดอายุ';}
    else if(daysLeft!==null&&daysLeft<=7){status='pill-gold';statusTxt='ใกล้หมด '+(daysLeft)+'วัน';}
    const priceLabel = i.priceType==='pct' ? `${i.price}%${i.unit?'/'+i.unit:''}` : `฿${Number.isInteger(i.price)?i.price:i.price.toFixed(2)}${i.unit?'/'+i.unit:''}`;
    const priceSub = (i.priceType!=='pct' && i.purchasePrice!=null && i.purchaseQty) ? `<div style="font-size:0.7rem;color:var(--muted);">฿${i.purchasePrice}/${i.purchaseQty}${i.unit?(' '+i.unit):''}</div>` : '';
    const checkCell = ingSelectMode ? `<td><input type="checkbox" style="accent-color:var(--caramel);width:18px;height:18px;" ${ingSelectedIds.has(i.id)?'checked':''} onchange="toggleIngSelect(${i.id})"></td>` : '';
    return `<tr>
      ${checkCell}
      <td style="font-weight:600;">${i.name}</td>
      <td>${i.unit||'—'}</td>
      <td>${priceLabel}${priceSub}</td>
      <td>${i.stock}${i.unit?' '+i.unit:''}</td>
      <td>${i.expiry||'—'}</td>
      <td><span class="pill ${status}">${statusTxt}</span></td>
      <td><div class="td-actions">
        <button class="btn btn-ghost btn-sm btn-icon" onclick="openIngModal(${i.id})">✏️</button>
        <button class="btn btn-danger btn-sm btn-icon" onclick="deleteIng(${i.id})">🗑️</button>
      </div></td>
    </tr>`;
  }).join('');
}

// ใช้ตอนกดปุ่ม "สลับ": ค่าเริ่มต้นสลับทุกรายการที่มีข้อมูลราคา/ปริมาณ หรือถ้า onlySelected=true
// จะสลับเฉพาะรายการที่ติ๊กเลือกไว้ในโหมด "เลือก" (สำหรับตอนที่รู้ตัวว่ามีบางรายการกรอกผิด ไม่อยากสลับทั้งหมด)
// แล้วคำนวณราคาต่อหน่วยใหม่ + อัปเดตต้นทุนเมนูที่เกี่ยวข้องให้ตรงกัน
function fixSwappedIngredientPricing(onlySelected){
  const ings = DB.get('ingredients');
  let affected;
  if(onlySelected){
    // เลือกเองแบบติ๊กช่อง — เชื่อการเลือกของผู้ใช้ตรงๆ ไม่กรองซ้ำว่ามีข้อมูลครบหรือไม่
    affected = ings.filter(i => (i.priceType||'thb')!=='pct' && ingSelectedIds.has(i.id));
  } else {
    affected = ings.filter(i => (i.priceType||'thb')!=='pct' && i.unit && i.purchaseQty!=null);
  }
  if(!affected.length){ showToast(onlySelected ? 'รายการที่เลือกไม่ใช่วัตถุดิบแบบราคาบาท (โหมด % สลับไม่ได้)' : 'ไม่พบวัตถุดิบที่มีข้อมูลหน่วย/ปริมาณให้สลับ', 'error'); return; }
  if(!confirm(`จะสลับค่า "หน่วย" กับ "ปริมาณ/แพ็ค" ของวัตถุดิบ ${affected.length} รายการ แล้วคำนวณราคาต่อหน่วยใหม่ทั้งหมด ต้องการดำเนินการต่อหรือไม่?`)) return;
  affected.forEach(i => {
    const oldUnit = i.unit!=null ? i.unit : '';
    const oldQty = i.purchaseQty!=null ? i.purchaseQty : 1;
    i.unit = String(oldQty);           // ค่าที่เคยอยู่ในช่องปริมาณ/แพ็ค ย้ายไปเป็นหน่วยแทน
    i.purchaseQty = parseFloat(oldUnit)||0; // ค่าที่เคยอยู่ในช่องหน่วย (ตัวเลข) ย้ายมาเป็นปริมาณ/แพ็คแทน
    i.price = i.purchaseQty>0 && i.purchasePrice!=null ? i.purchasePrice/i.purchaseQty : i.price;
  });
  DB.set('ingredients', ings);
  // Recalculate cost for all menus using these ingredients
  const menus=DB.get('menus');
  let updated=false;
  menus.forEach((m,idx)=>{
    if(m.recipe&&m.recipe.length){
      const newCost=Math.round(m.recipe.reduce((s,r)=>{
        const ing=ings.find(i=>i.id===r.ingId);
        return s+(ing?ing.price*r.qty:0);
      },0)*100)/100;
      if(menus[idx].cost!==newCost){menus[idx].cost=newCost;updated=true;}
    }
  });
  if(updated) DB.set('menus',menus);
  if(ingSelectMode) cancelIngSelectMode(); else renderIngTable();
  showToast(`✅ สลับค่าให้แล้ว ${affected.length} รายการ`, 'success');
}

let ingPriceTypeSel = 'thb';

function setIngPriceType(type) {
  ingPriceTypeSel = type;
  document.getElementById('ingPriceTypeThbBtn').classList.toggle('active', type==='thb');
  document.getElementById('ingPriceTypePctBtn').classList.toggle('active', type==='pct');
  document.getElementById('ingPriceLabel').textContent = type==='pct' ? '% ต่อหน่วย' : 'ราคาต่อชิ้น ฿';
  document.getElementById('ingPurchaseQtyGroup').style.display = type==='pct' ? 'none' : '';
  document.getElementById('ingUnitPriceCalcRow').style.display = type==='pct' ? 'none' : '';
  updateIngUnitPriceCalc();
}

// อัปเดตตัวเลข "ราคาต่อหน่วย" แบบสด = ราคาต่อชิ้น ÷ ปริมาณ/แพ็ค (เฉพาะโหมดราคาบาท ไม่ใช่ %)
function updateIngUnitPriceCalc(){
  if(ingPriceTypeSel==='pct') return;
  const price = parseFloat(document.getElementById('ingPrice').value)||0;
  const qty = parseFloat(document.getElementById('ingPurchaseQty').value)||0;
  const unitPrice = qty>0 ? price/qty : 0;
  document.getElementById('ingUnitPriceCalcRow').textContent = '= ฿'+(Number.isInteger(unitPrice)?unitPrice:unitPrice.toFixed(2))+' / หน่วย';
}

function openIngModal(id=null){
  editingId=id;
  document.getElementById('ingModalTitle').textContent=id?'แก้ไขวัตถุดิบ':'เพิ่มวัตถุดิบ';
  if(id){
    const i=DB.get('ingredients').find(x=>x.id===id);
    if(i){
      document.getElementById('ingName').value=i.name;
      document.getElementById('ingStock').value=i.stock;
      document.getElementById('ingExpiry').value=i.expiry||'';
      setIngPriceType(i.priceType||'thb');
      if((i.priceType||'thb')==='pct'){
        document.getElementById('ingPrice').value=i.price;
        document.getElementById('ingPurchaseQty').value='';
      } else {
        // วัตถุดิบเก่าที่บันทึกไว้ก่อนมีช่อง "ปริมาณ/แพ็ค" จะยังไม่มี purchasePrice/purchaseQty —
        // ให้ถือว่าซื้อมา 1 หน่วยในราคาต่อหน่วยเดิม (ไม่กระทบต้นทุนที่คำนวณไว้เดิม)
        document.getElementById('ingPrice').value = i.purchasePrice!=null ? i.purchasePrice : i.price;
        document.getElementById('ingPurchaseQty').value = i.purchaseQty!=null ? i.purchaseQty : 1;
      }
      updateIngUnitPriceCalc();
    }
  }
  else{
    ['ingName','ingPrice','ingPurchaseQty','ingStock','ingExpiry'].forEach(i=>document.getElementById(i).value='');
    setIngPriceType('thb');
    updateIngUnitPriceCalc();
  }
  openModal('ingModal');
}

function saveIng(){
  const name=document.getElementById('ingName').value.trim();
  if(!name){showToast('กรุณาใส่ชื่อวัตถุดิบ','error');return;}
  const ings=DB.get('ingredients');
  const rawPrice=parseFloat(document.getElementById('ingPrice').value)||0; // ราคาต่อชิ้นที่ซื้อ (thb) หรือ % (pct)
  let unitPrice, purchasePrice=null, purchaseQty=null;
  if(ingPriceTypeSel==='pct'){
    unitPrice = rawPrice;
  } else {
    purchaseQty = parseFloat(document.getElementById('ingPurchaseQty').value)||1;
    purchasePrice = rawPrice;
    unitPrice = purchaseQty>0 ? purchasePrice/purchaseQty : 0; // ← ราคาต่อหน่วยที่คำนวณอัตโนมัติ ใช้ผูกกับต้นทุนเมนู
  }
  const item={name,price:unitPrice,priceType:ingPriceTypeSel,purchasePrice,purchaseQty,stock:parseFloat(document.getElementById('ingStock').value)||0,expiry:document.getElementById('ingExpiry').value||''};
  if(editingId){const i=ings.findIndex(x=>x.id===editingId);if(i>=0)ings[i]={...ings[i],...item};}
  else{item.id=Date.now();ings.push(item);}
  DB.set('ingredients',ings);
  // Recalculate cost for all menus that have recipe linked to this ingredient
  const menus=DB.get('menus');
  let updated=false;
  menus.forEach((m,idx)=>{
    if(m.recipe&&m.recipe.length){
      const newCost=Math.round(m.recipe.reduce((s,r)=>{
        const ing=ings.find(i=>i.id===r.ingId);
        return s+(ing?ing.price*r.qty:0);
      },0)*100)/100;
      if(menus[idx].cost!==newCost){menus[idx].cost=newCost;updated=true;}
    }
  });
  if(updated) DB.set('menus',menus);
  closeModal('ingModal');
  renderIngTable();
  if(updated) renderMenuTable();
  showToast('บันทึกวัตถุดิบแล้ว'+(updated?' (อัปเดตต้นทุนเมนูแล้ว)':''),'success');
}

function deleteIng(id){
  if(!confirm('ลบวัตถุดิบนี้?'))return;
  DB.set('ingredients',DB.get('ingredients').filter(i=>i.id!==id));
  renderIngTable();
  showToast('ลบวัตถุดิบแล้ว');
}


function downloadReportCSV(filename, headers, rows){
  const quote = value => '"' + String(value ?? '').replace(/"/g,'""') + '"';
  const csv = '\uFEFF' + [headers, ...rows].map(row=>row.map(quote).join(',')).join('\r\n');
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = filename; document.body.appendChild(link);
  link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function reportExportPeriodLabel(period,key){
  if(period==='all') return 'ทั้งหมด';
  if(period==='custom') return String(key||'').replace('|','_ถึง_');
  return String(key||today());
}
function exportExpensesCSV(){
  const period=reportPeriod.expenses||'all';
  const key=syncExpPickers(period);
  const rows=[];
  getAllExpenses().filter(e=>!key||dateMatchesPeriod(e.date,period,key)).forEach(e=>{
    rows.push([e.date,e.automatic?'ค่าคอมมิชชั่น':'รายจ่ายปกติ',e.name,e.cat||'', '',Number(e.amount)||0,e.note||'']);
  });
  DB.get('adExpenses').filter(a=>!key||dateMatchesPeriod(a.date,period,key)).forEach(a=>{
    rows.push([a.date,a.kind==='campaign'?'แคมเปญ':'โฆษณา',a.name||'', '',adChannelLabel(a.channel),Number(a.amount)||0,a.note||'']);
  });
  rows.sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  if(!rows.length){showToast('ไม่มีข้อมูลรายจ่ายในช่วงที่เลือก','error');return;}
  downloadReportCSV('LongDo_รายจ่าย_'+reportExportPeriodLabel(period,key)+'.csv',
    ['วันที่','ประเภท','รายการ','หมวดหมู่','ช่องทาง','จำนวนเงิน (บาท)','หมายเหตุ'],rows);
  showToast('ส่งออกข้อมูลรายจ่ายแล้ว','success');
}
function exportTopProductsCSV(){
  const period=reportPeriod.products||'day';
  const key=syncProductsPickers(period);
  const cats=DB.get('categories');
  const rows=Object.values(topProductsDetail).sort((a,b)=>b.qty-a.qty).map((r,index)=>{
    const cat=cats.find(c=>String(c.id)===String(r.cat));
    return [index+1,r.name,cat?cat.name:'',Number(r.qty)||0,Number(r.revenue)||0,r.buyers?.length||0];
  });
  if(!rows.length){showToast('ไม่มีข้อมูลสินค้าสำหรับส่งออก','error');return;}
  const type=DB.get('customerTypes').find(t=>String(t.id)===String(productsCustTypeFilter));
  const suffix=productsCustTypeFilter==='all'?'ลูกค้าทั้งหมด':(type?.name||'ประเภทลูกค้า');
  downloadReportCSV('LongDo_สินค้าขายดี_'+reportExportPeriodLabel(period,key)+'_'+suffix+'.csv',
    ['อันดับ','เมนู','หมวดหมู่','จำนวนขาย (ชิ้น)','ยอดขาย (บาท)','จำนวนรายการซื้อ'],rows);
  showToast('ส่งออกข้อมูลสินค้าขายดีแล้ว','success');
}

// ── EXPENSES ──────────────────────────────────────────────────
let _expReceiptData = '';

// ── EXPENSE CATEGORIES ───────────────────────────────────────
function getExpenseCategories(){
  return DB.get('expenseCategories', ['วัตถุดิบ','ค่าเช่า','ค่าแรง','ค่าสาธารณูปโภค','อื่นๆ']);
}

function populateExpCatSelect(selectedValue){
  const sel = document.getElementById('expCat');
  if(!sel) return;
  const cats = getExpenseCategories();
  sel.innerHTML = cats.map(c=>`<option>${c}</option>`).join('');
  if(selectedValue && cats.includes(selectedValue)) sel.value = selectedValue;
}

function openCatManageModal(){
  renderCatManageList();
  document.getElementById('newExpCatName').value='';
  openModal('catManageModal');
}

function renderCatManageList(){
  const cats = getExpenseCategories();
  const exps = DB.get('expenses');
  const el = document.getElementById('catManageList');
  if(!el) return;
  el.innerHTML = cats.map(c=>{
    const count = exps.filter(e=>e.cat===c).length;
    return `<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin-bottom:6px;">
      <span>${c}${count>0?` <span style="color:var(--muted);font-size:0.75rem;">(ใช้อยู่ ${count} รายการ)</span>`:''}</span>
      <button class="btn btn-danger btn-sm btn-icon" onclick="deleteExpCat('${c.replace(/'/g,"\\'")}')">🗑️</button>
    </div>`;
  }).join('');
}

function addExpCat(){
  const input = document.getElementById('newExpCatName');
  const name = input.value.trim();
  if(!name){showToast('กรุณาใส่ชื่อหมวดหมู่','error');return;}
  const cats = getExpenseCategories();
  if(cats.includes(name)){showToast('มีหมวดหมู่นี้อยู่แล้ว','error');return;}
  cats.push(name);
  DB.set('expenseCategories', cats);
  input.value='';
  renderCatManageList();
  populateExpCatSelect();
  renderSalesReport?.();
  showToast('เพิ่มหมวดหมู่แล้ว','success');
}

function deleteExpCat(name){
  const exps = DB.get('expenses');
  const count = exps.filter(e=>e.cat===name).length;
  if(count>0 && !confirm(`หมวดหมู่ "${name}" ถูกใช้อยู่ ${count} รายการ ลบแล้วรายจ่ายเดิมจะยังแสดงชื่อหมวดหมู่นี้อยู่ (แค่จะเลือกใหม่ไม่ได้) ต้องการลบหรือไม่?`)) return;
  const cats = getExpenseCategories().filter(c=>c!==name);
  if(!cats.length){showToast('ต้องมีอย่างน้อย 1 หมวดหมู่','error');return;}
  DB.set('expenseCategories', cats);
  renderCatManageList();
  populateExpCatSelect();
  showToast('ลบหมวดหมู่แล้ว','success');
}

function renderCommissionExpenses(period,refKey){
  const tbody=document.getElementById('commissionTable'); if(!tbody) return;
  let rows=getAllExpenses().filter(e=>e.automatic).reverse();
  if(refKey) rows=rows.filter(e=>dateMatchesPeriod(e.date,period,refKey));
  rows=applySortOption(rows,document.getElementById('expSort')?.value||'date_desc','name','date');
  const total=money2(rows.reduce((s,e)=>s+e.amount,0));
  const totalEl=document.getElementById('commissionPeriodTotal');
  if(totalEl) totalEl.textContent=`รวม ฿${total.toLocaleString()} (${rows.length} รายการ)`;
  if(!rows.length){tbody.innerHTML='<tr><td colspan="4" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีค่าคอมมิชชั่น</td></tr>';return;}
  tbody.innerHTML=rows.map(e=>`<tr><td>${e.date}</td><td style="font-weight:600;">${e.name}</td><td>${e.note||'—'}</td><td style="font-weight:600;color:var(--red);">฿${e.amount.toLocaleString()}</td></tr>`).join('');
}

function renderExpTable(){
  const period = reportPeriod.expenses||'all';
  const refKey = syncExpPickers(period);
  renderAdExpenses(period,refKey);
  renderCommissionExpenses(period,refKey);
  const allExps = getAllExpenses().filter(e=>!e.automatic).reverse(); // ค่าคอมมิชชั่นแสดงในตารางแยกต่างหาก
  let exps = refKey ? allExps.filter(e=>dateMatchesPeriod(e.date, period, refKey)) : allExps;
  exps = applySortOption(exps, document.getElementById('expSort')?.value||'date_desc', 'name', 'date');
  const tbody=document.getElementById('expTable');
  const totalEl=document.getElementById('expPeriodTotal');
  if(totalEl){
    const sum = exps.reduce((s,e)=>s+e.amount,0);
    totalEl.textContent = `รวม ฿${sum.toLocaleString()} (${exps.length} รายการ)`;
  }
  if(!exps.length){tbody.innerHTML=`<tr><td colspan="7" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีรายจ่าย</td></tr>`;return;}
  tbody.innerHTML=exps.map(e=>`<tr>
    <td>${e.date}</td>
    <td style="font-weight:600;">${e.name}</td>
    <td><span class="pill pill-gray">${e.cat}</span></td>
    <td style="font-weight:600;color:var(--red);">฿${e.amount.toLocaleString()}</td>
    <td>${e.note||'—'}</td>
    <td>${e.receipt?`<img class="receipt-thumb" id="expThumb-${e.id}" data-exp-id="${e.id}" onclick="viewReceiptFor(${e.id})">`:'—'}</td>
    <td>
      <div style="display:flex;gap:4px;">
        ${e.automatic ? '<span class="pill pill-gray">คำนวณอัตโนมัติ</span>' : `<button class="btn btn-ghost btn-sm btn-icon" onclick="editExpense(${e.id})">✏️</button>
        <button class="btn btn-danger btn-sm btn-icon" onclick="deleteExp(${e.id})">🗑️</button>`}
      </div>
    </td>
  </tr>`).join('');
  // Thumbnails live in IndexedDB now, so fill them in asynchronously after the table paints.
  exps.filter(e=>e.receipt).forEach(e=>{
    ImgDB.get('exp_receipt_'+e.id).then(dataUrl=>{
      const img = document.getElementById('expThumb-'+e.id);
      if(img && dataUrl) img.src = dataUrl;
    }).catch(err=>console.error('load receipt thumb failed', err));
  });
}

let editingExpId = null;

function openExpenseModal(){
  editingExpId = null;
  document.getElementById('expModalTitle').textContent = 'บันทึกรายจ่าย';
  document.getElementById('expSaveBtn').textContent = '💾 บันทึก';
  document.getElementById('expDate').value=today();
  ['expName','expAmount','expNote'].forEach(i=>document.getElementById(i).value='');
  populateExpCatSelect();
  document.getElementById('expReceiptUpload').value='';
  _expReceiptData='';
  document.getElementById('expReceiptPreview').style.display='none';
  document.getElementById('expReceiptPreview').src='';
  document.getElementById('expReceiptRemoveWrap').style.display='none';
  openModal('expenseModal');
}

async function editExpense(id){
  const exp = DB.get('expenses').find(e=>e.id===id);
  if(!exp) return;
  editingExpId = id;
  document.getElementById('expModalTitle').textContent = 'แก้ไขรายจ่าย';
  document.getElementById('expSaveBtn').textContent = '💾 บันทึกการแก้ไข';
  document.getElementById('expName').value = exp.name;
  document.getElementById('expAmount').value = exp.amount;
  document.getElementById('expDate').value = exp.date;
  document.getElementById('expNote').value = exp.note||'';
  populateExpCatSelect(exp.cat);
  document.getElementById('expReceiptUpload').value='';
  _expReceiptData = exp.receipt ? await ImgDB.get('exp_receipt_'+id).catch(()=>null) : '';
  if(_expReceiptData){
    document.getElementById('expReceiptPreview').src=_expReceiptData;
    document.getElementById('expReceiptPreview').style.display='block';
    document.getElementById('expReceiptRemoveWrap').style.display='block';
  } else {
    document.getElementById('expReceiptPreview').style.display='none';
    document.getElementById('expReceiptPreview').src='';
    document.getElementById('expReceiptRemoveWrap').style.display='none';
  }
  openModal('expenseModal');
}

function handleExpReceiptUpload(event){
  const file=event.target.files[0];
  if(!file)return;
  compressImage(file, 1000, 0.7, (dataUrl)=>{
    _expReceiptData=dataUrl;
    const prev=document.getElementById('expReceiptPreview');
    prev.src=dataUrl;
    prev.style.display='block';
    document.getElementById('expReceiptRemoveWrap').style.display='block';
  });
}

function removeExpReceipt(){
  _expReceiptData='';
  document.getElementById('expReceiptUpload').value='';
  document.getElementById('expReceiptPreview').style.display='none';
  document.getElementById('expReceiptPreview').src='';
  document.getElementById('expReceiptRemoveWrap').style.display='none';
}

function viewReceipt(src){
  document.getElementById('receiptLightboxImg').src=src;
  document.getElementById('receiptLightbox').classList.add('open');
}

// Looks a receipt up in IndexedDB by expense id, then opens the lightbox with it.
function viewReceiptFor(expId){
  ImgDB.get('exp_receipt_'+expId).then(dataUrl=>{
    if(dataUrl) viewReceipt(dataUrl);
  }).catch(err=>console.error('viewReceiptFor failed', err));
}

function closeReceiptLightbox(){
  document.getElementById('receiptLightbox').classList.remove('open');
}

async function saveExpense(){
  const name=document.getElementById('expName').value.trim();
  const amount=parseFloat(document.getElementById('expAmount').value);
  if(!name||!amount){showToast('กรุณาใส่ข้อมูลให้ครบ','error');return;}
  const exps=DB.get('expenses');
  const hasReceipt = !!_expReceiptData;
  const data={cat:document.getElementById('expCat').value,name,amount,date:document.getElementById('expDate').value,note:document.getElementById('expNote').value,receipt:hasReceipt};
  const wasEditing = !!editingExpId;
  const id = editingExpId || Date.now();
  if(editingExpId){
    const idx=exps.findIndex(e=>e.id===editingExpId);
    if(idx>=0) exps[idx]={...exps[idx],...data};
  } else {
    exps.push({id,...data});
  }
  DB.set('expenses',exps);

  // Receipt image itself goes to IndexedDB, keyed by the expense id, not localStorage.
  try {
    if(hasReceipt) await ImgDB.set('exp_receipt_'+id, _expReceiptData);
    else await ImgDB.del('exp_receipt_'+id);
  } catch(e) { console.error('saving expense receipt failed', e); }

  editingExpId=null;
  closeModal('expenseModal');
  renderExpTable();
  showToast(wasEditing?'แก้ไขรายจ่ายแล้ว':'บันทึกรายจ่ายแล้ว','success');
}

function deleteExp(id){
  if(!confirm('ลบรายจ่ายนี้?'))return;
  DB.set('expenses',DB.get('expenses').filter(e=>e.id!==id));
  ImgDB.del('exp_receipt_'+id).catch(err=>console.error(err));
  renderExpTable();
}

// ── REPORTS ───────────────────────────────────────────────────
function switchReportTab(period, page) {
  reportPeriod[page.replace('report-','')] = period;
  const pageEl = document.getElementById('page-'+page);
  pageEl.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
  event.target.classList.add('active');
  if(page==='report-sales') renderSalesReport();
  if(page==='report-profit') renderProfitReport();
  if(page==='report-products') renderTopProductsReport();
  if(page==='report-hours') renderHoursReport();
  if(page==='expenses') renderExpTable();
}

// Matches a date string ("YYYY-MM-DD") against the selected report period.
// For 'custom', refKey is a "start|end" pair (inclusive) built by the picker helpers below.
function dateMatchesPeriod(dateStr, period, refKey) {
  if(period==='day') return dateStr === (refKey||today());
  if(period==='month') return dateStr.startsWith(refKey||monthKey(new Date()));
  if(period==='year') return dateStr.startsWith(refKey||String(new Date().getFullYear()));
  if(period==='custom') {
    const [s,e] = String(refKey||'').split('|');
    if(!s||!e) return true;
    return dateStr>=s && dateStr<=e;
  }
  return true; // 'all'
}

function getFilteredOrders(period, refKey) {
  const orders = DB.get('orders').filter(o=>o.status!=='cancelled');
  return orders.filter(o=>dateMatchesPeriod(o.date, period, refKey));
}

// Shared logic behind syncSalesPickers/syncProfitPickers/syncProductsPickers/syncExpPickers.
// `prefix` matches the id prefix used in the HTML (e.g. 'sales' -> #salesDayPicker).
// `allowAll` lets the expenses page keep its "ทั้งหมด" (no filter) option.
function syncPeriodPickers(prefix, period, allowAll) {
  const dayP = document.getElementById(prefix+'DayPicker');
  const monthP = document.getElementById(prefix+'MonthPicker');
  const yearP = document.getElementById(prefix+'YearPicker');
  const startP = document.getElementById(prefix+'CustomStart');
  const endP = document.getElementById(prefix+'CustomEnd');
  const sepP = document.getElementById(prefix+'CustomSep');
  if(dayP){ dayP.style.display = period==='day'?'':'none'; if(!dayP.value) dayP.value=today(); }
  if(monthP){ monthP.style.display = period==='month'?'':'none'; if(!monthP.value) monthP.value=monthKey(new Date()); }
  if(yearP){ yearP.style.display = period==='year'?'':'none'; if(!yearP.value) yearP.value=String(new Date().getFullYear()); }
  if(startP){ startP.style.display = period==='custom'?'':'none'; if(!startP.value) startP.value=today(); }
  if(endP){ endP.style.display = period==='custom'?'':'none'; if(!endP.value) endP.value=today(); }
  if(sepP){ sepP.style.display = period==='custom'?'':'none'; }
  if(period==='day') return dayP?.value || today();
  if(period==='month') return monthP?.value || monthKey(new Date());
  if(period==='year') return yearP?.value || String(new Date().getFullYear());
  if(period==='custom') {
    let s = startP?.value || today();
    let e = endP?.value || today();
    if(s>e) { const t=s; s=e; e=t; } // tolerate start/end picked out of order
    return s+'|'+e;
  }
  return allowAll ? null : String(new Date().getFullYear()); // 'all'
}

// Resets whichever picker is active back to "now" for a given report page, then re-renders.
function resetPeriodPickerToNow(prefix, period, renderFn) {
  if(period==='day') document.getElementById(prefix+'DayPicker').value=today();
  else if(period==='month') document.getElementById(prefix+'MonthPicker').value=monthKey(new Date());
  else if(period==='year') document.getElementById(prefix+'YearPicker').value=String(new Date().getFullYear());
  else if(period==='custom') { document.getElementById(prefix+'CustomStart').value=today(); document.getElementById(prefix+'CustomEnd').value=today(); }
  renderFn();
}

// Reads/defaults the day/month/year/custom picker for the sales report and returns its current value.
function syncSalesPickers(period){ return syncPeriodPickers('sales', period, false); }

// Jumps the currently active picker back to the current day/month/year.
function resetSalesPickerToNow(){ resetPeriodPickerToNow('sales', reportPeriod.sales||'day', renderSalesReport); }

function syncProfitPickers(period){ return syncPeriodPickers('profit', period, false); }
function resetProfitPickerToNow(){ resetPeriodPickerToNow('profit', reportPeriod.profit||'day', renderProfitReport); }

function syncProductsPickers(period){ return syncPeriodPickers('products', period, false); }
function resetProductsPickerToNow(){ resetPeriodPickerToNow('products', reportPeriod.products||'day', renderTopProductsReport); }

// Expenses page has an extra "all" option (shows every expense, no date filtering) alongside day/month/year/custom.
function syncExpPickers(period){ return syncPeriodPickers('exp', period, true); }
function resetExpPickerToNow(){ resetPeriodPickerToNow('exp', reportPeriod.expenses||'all', renderExpTable); }

function renderSalesReport(){
  const period = reportPeriod.sales||'day';
  const refKey = syncSalesPickers(period);
  const orders = getFilteredOrders(period, refKey);
  const gp = DB.get('gpSettings', {instore:0, grab:32.1, lineman:32.1});
  const menuMap = new Map(DB.get('menus').map(m=>[m.id,m]));
  const total = orders.reduce((s,o)=>s+o.total,0);
  const totalDisc = orders.reduce((s,o)=>s+(o.discount||0),0);
  const gpAmountTotal = orders.reduce((s,o)=>s+getOrderGpAmount(o,gp),0);
  const ads = getPeriodAds(period,refKey);
  const adTotal = money2(ads.reduce((s,a)=>s+a.amount,0));
  const netAfterGp = money2(total-gpAmountTotal-adTotal);
  // ต้นทุนใช้ราคาวัตถุดิบปัจจุบัน (เหมือนหน้ากำไรขาดทุน) เพื่อให้กำไรสุทธิตรงกันทั้งสองหน้า
  const cost = orders.reduce((s,o)=>s+o.items.reduce((s2,i)=>{
    const m = menuMap.get(i.id);
    return s2+(m?(m.cost||0):(i.cost||0))*i.qty;
  },0),0);
  const expenses = getAllExpenses().filter(e=>dateMatchesPeriod(e.date, period, refKey));
  const expTotal = expenses.reduce((s,e)=>s+e.amount,0);          // รวมค่าคอมมิชชั่น — ใช้คิดกำไรสุทธิ
  const netProfit = netAfterGp-cost-expTotal;
  // การ์ด "รายจ่าย" แสดงเฉพาะรายจ่ายอื่น ไม่รวมค่าคอมมิชชั่น (ค่าคอมแสดงเป็นการ์ดแยก) — กำไรสุทธิยังหักค่าคอมครบ
  const expShown = money2(expenses.filter(e=>e.cat!=='ค่าคอมมิชชั่นพนักงาน').reduce((s,e)=>s+e.amount,0));
  // "ยอดขายรวม" = ยอดขายก่อนหักส่วนลด (ราคาขายที่ตั้งไว้) — เปอร์เซ็นต์ของ GP / โฆษณา / รายจ่าย เทียบกับยอดนี้
  const pctOfTotal = v => `<div style="font-size:0.78rem;color:var(--muted);margin-top:2px;">${grossBeforeDisc>0?(Number(v)/grossBeforeDisc*100).toFixed(1):'0.0'}% ของยอดขายรวม</div>`;
  // ส่วนลด: เทียบกับยอดขายก่อนหักส่วนลด (ราคาขายที่ตั้งไว้) เพื่อให้เห็นว่าส่วนลดกินราคาขายไปกี่ %
  const grossBeforeDisc = orders.reduce((s,o)=>s+Number(o.subtotal ?? (o.total+(o.discount||0))),0);
  const pctOfGross = v => `<div style="font-size:0.78rem;color:var(--muted);margin-top:2px;">${grossBeforeDisc>0?(Number(v)/grossBeforeDisc*100).toFixed(1):'0.0'}% ของยอดขายรวม</div>`;

  document.getElementById('salesStatCards').innerHTML = `
    <div class="stat-card"><div class="stat-label">ยอดขายรวม (ก่อนหักส่วนลด)</div><div class="stat-value">฿${money2(grossBeforeDisc).toLocaleString()}</div></div>
    <div class="stat-card"><div class="stat-label">จำนวนออเดอร์</div><div class="stat-value">${orders.length}</div></div>
    <div class="stat-card"><div class="stat-label">ส่วนลดรวม</div><div class="stat-value red">฿${totalDisc.toLocaleString()}</div>${pctOfGross(totalDisc)}</div>
    <div class="stat-card"><div class="stat-label">ค่า GP ที่ถูกหัก</div><div class="stat-value red">฿${gpAmountTotal.toLocaleString()}</div>${pctOfTotal(gpAmountTotal)}</div>
    <div class="stat-card"><div class="stat-label">ค่าโฆษณา + แคมเปญ</div><div class="stat-value red">฿${adTotal.toLocaleString()}</div>${pctOfTotal(adTotal)}</div>
    <div class="stat-card"><div class="stat-label">ยอดขายสุทธิ (หลังส่วนลด GP และโฆษณา + แคมเปญ)</div><div class="stat-value">฿${netAfterGp.toLocaleString()}</div></div>
    <div class="stat-card"><div class="stat-label">รายจ่าย (ไม่รวมค่าคอมมิชชั่น)</div><div class="stat-value red">฿${expShown.toLocaleString()}</div>${pctOfTotal(expShown)}</div>
    <div class="stat-card"><div class="stat-label">กำไรสุทธิ (หลังหักรายจ่ายและค่าคอมมิชชั่น)</div><div class="stat-value ${netProfit>=0?'green':'red'}">฿${netProfit.toLocaleString()}</div></div>
  `;

  const missingAds=getAdAllocation().unallocated.filter(a=>dateMatchesPeriod(a.date,period,refKey));
  if(missingAds.length) document.getElementById('salesStatCards').insertAdjacentHTML('beforeend',`<div class="stat-card"><div class="stat-label">ค่าโฆษณา + แคมเปญที่ยังไม่มีออเดอร์สำหรับแบ่ง</div><div class="stat-value red">฿${money2(missingAds.reduce((s,a)=>s+a.amount,0)).toLocaleString()}</div><p>หักจากยอดขายสุทธิรวมแล้ว แต่ยังไม่หักฐานคอมมิชชั่นพนักงาน</p></div>`);

  // Simple chart
  renderSalesChart(orders, period, refKey);
  renderCompareChart(period, refKey);
  renderSalesByType(orders,ads);
  renderStaffSummary(orders);
  document.getElementById("salesStatCards").insertAdjacentHTML("beforeend", `<div class="stat-card"><div class="stat-label">ออเดอร์จากโฆษณา</div><div class="stat-value">${orders.filter(o=>o.isAdvertisement).length}</div></div><div class="stat-card"><div class="stat-label">ค่าคอมมิชชั่น</div><div class="stat-value red">฿${money2(orders.reduce((s,o)=>s+orderCommission(o),0)+periodCommissionExtras(period,refKey).reduce((s,x)=>s+Number(x.amount),0)).toLocaleString()}</div></div>`);
  renderSalesByCustType(orders);
  renderCustomerAnalysis(orders, period, refKey);
  renderExpByCat(expenses);

  // Table
  const tbody=document.getElementById('salesReportTable');
  if(!orders.length){tbody.innerHTML=`<tr><td colspan="10" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูล</td></tr>`;return;}
  tbody.innerHTML=orders.slice().reverse().map(o=>{
    const gpAmt = getOrderGpAmount(o,gp);
    const gpPct = o.gpPct ?? gp[o.type] ?? 0;
    const estimated = o.gpAmount==null && gpAmt>0;
    return `<tr>
    <td style="font-family:monospace;">#${o.orderNo}</td>
    <td>${o.date} ${o.time}</td>
    <td>${safeStaffText(o.customer?.name||'—')}</td>
    <td><span class="pill pill-blue">${o.type==='grab'?'Grab':o.type==='lineman'?'LINE MAN':'หน้าร้าน'}</span>${o.refNo?`<div style="font-size:0.72rem;color:var(--muted);font-weight:700;margin-top:2px;">#${safeStaffText(o.refNo)}</div>`:''}</td>
    <td>฿${o.subtotal}</td>
    <td style="color:var(--red);">${o.discount>0?'-฿'+o.discount:'—'}</td>
    <td style="font-weight:600;">฿${o.total}</td>
    <td style="color:var(--red);">${gpAmt>0?'-฿'+gpAmt.toLocaleString()+' ('+gpPct+'%)'+(estimated?' <span class="pill pill-gold" style="font-size:0.6rem;">ประมาณ</span>':''):'—'}</td>
    <td style="color:var(--red);">฿${getOrderAdCost(o).toLocaleString()}</td>
    <td style="font-weight:600;">฿${orderNetSales(o).toLocaleString()}</td>
  </tr>`;}).join('');
}

function renderSalesChart(orders, period, refKey) {
  const el = document.getElementById('salesChart');
  const labelEl = document.getElementById('salesChartLabels');
  const pad = n => String(n).padStart(2,'0');
  let buckets = [];
  if(period==='day') {
    for(let h=6;h<=22;h++){buckets.push({label:h+':00',val:0});}
    orders.forEach(o=>{const h=parseInt(o.time?.split(':')[0]||'0');const i=h-6;if(i>=0&&i<17)buckets[i].val+=o.total;});
  } else if(period==='month') {
    const [y,m] = (refKey||monthKey(new Date())).split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    for(let d=1;d<=days;d++)buckets.push({label:d,val:0});
    orders.forEach(o=>{const d=parseInt(o.date.split('-')[2]||'1')-1;if(buckets[d])buckets[d].val+=o.total;});
  } else if(period==='custom') {
    const [s,e] = String(refKey||'').split('|');
    if(s&&e){
      const cur = new Date(s+'T00:00:00'), end = new Date(e+'T00:00:00');
      while(cur<=end){
        const ds = `${cur.getFullYear()}-${pad(cur.getMonth()+1)}-${pad(cur.getDate())}`;
        buckets.push({label:`${cur.getDate()}/${cur.getMonth()+1}`, ds, val:0});
        cur.setDate(cur.getDate()+1);
      }
    }
    orders.forEach(o=>{const b=buckets.find(x=>x.ds===o.date);if(b)b.val+=o.total;});
  } else {
    const months=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
    months.forEach(m=>buckets.push({label:m,val:0}));
    orders.forEach(o=>{const m=parseInt(o.date.split('-')[1]||'1')-1;if(buckets[m])buckets[m].val+=o.total;});
  }
  const max=Math.max(...buckets.map(b=>b.val),1);
  el.innerHTML=buckets.map(b=>`<div class="bar" style="height:${Math.max(4,b.val/max*110)}px;" title="${b.label}: ฿${b.val}"></div>`).join('');
  labelEl.innerHTML=buckets.map(b=>`<div class="bar-label" style="flex:1;">${b.label}</div>`).join('');
}

// Sales vs expenses comparison chart. Since expenses only carry a date (no time-of-day),
// buckets are always date-based: 7 days around the selected day / every day of the selected
// month (split into two rows so all 28-31 days fit) / each month of the selected year / each
// day of a custom range.
function renderCompareChart(period, refKey){
  const container = document.getElementById('compareChartContainer');
  const netEl = document.getElementById('compareNet');
  if(!container) return;

  const allOrders = DB.get('orders').filter(o=>o.status!=='cancelled');
  const allExpenses = getAllExpenses();
  const pad = n => String(n).padStart(2,'0');
  let buckets = [];

  if(period==='day'){
    const refD = new Date((refKey||today())+'T00:00:00');
    for(let i=6;i>=0;i--){
      const d=new Date(refD); d.setDate(d.getDate()-i);
      const ds=`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
      buckets.push({label:`${d.getDate()}/${d.getMonth()+1}`, match:o=>o.date===ds});
    }
  } else if(period==='month'){
    const [y,m] = (refKey||monthKey(new Date())).split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    for(let d=1; d<=days; d++){
      const ds=`${y}-${pad(m)}-${pad(d)}`;
      buckets.push({label:String(d), match:o=>o.date===ds});
    }
  } else if(period==='custom'){
    const [s,e] = String(refKey||'').split('|');
    if(s&&e){
      const cur = new Date(s+'T00:00:00'), end = new Date(e+'T00:00:00');
      while(cur<=end){
        const ds = `${cur.getFullYear()}-${pad(cur.getMonth()+1)}-${pad(cur.getDate())}`;
        buckets.push({label:`${cur.getDate()}/${cur.getMonth()+1}`, match:o=>o.date===ds});
        cur.setDate(cur.getDate()+1);
      }
    }
  } else {
    const months=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
    const year=String(refKey||new Date().getFullYear());
    months.forEach((m,i)=>buckets.push({label:m, match:o=>o.date.startsWith(`${year}-${pad(i+1)}`)}));
  }

  buckets.forEach(b=>{
    b.sales = money2(allOrders.filter(b.match).reduce((s,o)=>s+orderAfterGp(o),0)-DB.get('adExpenses').filter(b.match).reduce((s,a)=>s+a.amount,0));
    b.exp = allExpenses.filter(b.match).reduce((s,e)=>s+e.amount,0);
  });

  const max = Math.max(...buckets.map(b=>Math.max(Math.abs(b.sales),b.exp)), 1);

  const renderRow = rowBuckets => `
    <div class="chart-compare">${rowBuckets.map(b=>`
      <div class="bar-group">
        <div class="bar-sales" style="height:${Math.max(3,Math.abs(b.sales)/max*120)}px;background:${b.sales<0?'var(--red)':'var(--sage)'};" title="ยอดขายสุทธิ ${b.label}: ฿${b.sales.toLocaleString()}">${b.sales!==0?`<span class="bar-val v-sales">${fmtCompact(b.sales)}</span>`:''}</div>
        <div class="bar-expense" style="height:${Math.max(3,b.exp/max*120)}px;" title="รายจ่าย ${b.label}: ฿${b.exp.toLocaleString()}">${b.exp>0?`<span class="bar-val v-expense">${fmtCompact(b.exp)}</span>`:''}</div>
      </div>`).join('')}</div>
    <div style="display:flex;gap:2px;">${rowBuckets.map(b=>`<div class="bar-label" style="flex:1;">${b.label}</div>`).join('')}</div>`;

  if(period==='month'){
    const half = Math.ceil(buckets.length/2);
    container.innerHTML = renderRow(buckets.slice(0,half)) + '<div style="height:18px;"></div>' + renderRow(buckets.slice(half));
  } else {
    container.innerHTML = renderRow(buckets);
  }

  const totalSales = buckets.reduce((s,b)=>s+b.sales,0);
  const totalExp = buckets.reduce((s,b)=>s+b.exp,0);
  const net = totalSales - totalExp;
  if(netEl){
    netEl.style.color = net>=0 ? 'var(--sage)' : 'var(--red)';
    netEl.textContent = `สุทธิ: ${net>=0?'+':''}฿${net.toLocaleString()}`;
  }
}

// Compact number format for on-bar labels, e.g. 12500 -> "12.5K"
function fmtCompact(n){
  if(n>=1000000) return (n/1000000).toFixed(n%1000000===0?0:1)+'M';
  if(n>=1000) return (n/1000).toFixed(n%1000===0?0:1)+'K';
  return String(Math.round(n));
}

// Full daily history: every single day (from the earliest record to today) that has
// any sales or expenses, shown in a scrollable modal chart + table.
function openCompareHistoryModal(){
  renderCompareHistoryChart();
  openModal('compareHistoryModal');
}

function renderCompareHistoryChart(){
  const chartEl = document.getElementById('compareHistoryChart');
  const labelEl = document.getElementById('compareHistoryLabels');
  const netEl = document.getElementById('compareHistoryNet');
  const rangeEl = document.getElementById('compareHistoryRange');
  const tableEl = document.getElementById('compareHistoryTable');
  if(!chartEl) return;

  const allOrders = DB.get('orders').filter(o=>o.status!=='cancelled');
  const allExpenses = getAllExpenses();

  const dateSet = new Set();
  allOrders.forEach(o=>o.date && dateSet.add(o.date));
  allExpenses.forEach(e=>e.date && dateSet.add(e.date));
  DB.get('adExpenses').forEach(a=>a.date&&dateSet.add(a.date));

  if(!dateSet.size){
    chartEl.innerHTML='';
    labelEl.innerHTML='';
    tableEl.innerHTML=`<tr><td colspan="4" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูล</td></tr>`;
    netEl.textContent='';
    rangeEl.textContent='';
    return;
  }

  // Fill every date between the earliest and latest record so the chart has no gaps.
  const dates = Array.from(dateSet).sort();
  const start = new Date(dates[0]);
  const end = new Date(dates[dates.length-1]);
  const days = [];
  for(let d=new Date(start); d<=end; d.setDate(d.getDate()+1)){
    const ds = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    days.push({date:ds, label:`${d.getDate()}/${d.getMonth()+1}`});
  }

  days.forEach(b=>{
    b.sales = money2(allOrders.filter(o=>o.date===b.date).reduce((s,o)=>s+orderAfterGp(o),0)-DB.get('adExpenses').filter(a=>a.date===b.date).reduce((s,a)=>s+a.amount,0));
    b.exp = allExpenses.filter(e=>e.date===b.date).reduce((s,e)=>s+e.amount,0);
  });

  const max = Math.max(...days.map(b=>Math.max(Math.abs(b.sales),b.exp)), 1);

  chartEl.innerHTML = days.map(b=>`
    <div class="chh-group">
      <div class="bar-sales" style="height:${Math.max(3,Math.abs(b.sales)/max*150)}px;background:${b.sales<0?'var(--red)':'var(--sage)'};" title="ยอดขายสุทธิ ${b.label}: ฿${b.sales.toLocaleString()}">${b.sales!==0?`<span class="bar-val v-sales">${fmtCompact(b.sales)}</span>`:''}</div>
      <div class="bar-expense" style="height:${Math.max(3,b.exp/max*150)}px;" title="รายจ่าย ${b.label}: ฿${b.exp.toLocaleString()}">${b.exp>0?`<span class="bar-val v-expense">${fmtCompact(b.exp)}</span>`:''}</div>
    </div>`).join('');
  labelEl.innerHTML = days.map(b=>`<div class="chh-label">${b.label}</div>`).join('');

  const totalSales = days.reduce((s,b)=>s+b.sales,0);
  const totalExp = days.reduce((s,b)=>s+b.exp,0);
  const net = totalSales - totalExp;
  netEl.style.color = net>=0 ? 'var(--sage)' : 'var(--red)';
  netEl.textContent = `สุทธิ: ${net>=0?'+':''}฿${net.toLocaleString()}`;
  rangeEl.textContent = `${days[0].label} – ${days[days.length-1].label} (${days.length} วัน)`;

  tableEl.innerHTML = days.slice().reverse().map(b=>{
    const n = b.sales - b.exp;
    return `<tr>
      <td>${b.date}</td>
      <td>฿${b.sales.toLocaleString()}</td>
      <td style="color:var(--red);">${b.exp>0?'฿'+b.exp.toLocaleString():'—'}</td>
      <td style="font-weight:600;color:${n>=0?'var(--sage)':'var(--red)'};">${n>=0?'+':''}฿${n.toLocaleString()}</td>
    </tr>`;
  }).join('');

  // Scroll the chart to the most recent day by default.
  const wrap = chartEl.parentElement;
  if(wrap) wrap.scrollLeft = wrap.scrollWidth;
}

// Breakdown of sales by order channel/type (หน้าร้าน / Grab / LINE MAN)
function renderSalesByType(orders,ads=[]){
  const tbody = document.getElementById('salesByTypeTable');
  if(!tbody) return;
  const types = [
    {key:'instore',label:'หน้าร้าน', match:o=>!o.type||o.type==='instore'},
    {key:'grab',label:'Grab', match:o=>o.type==='grab'},
    {key:'lineman',label:'LINE MAN', match:o=>o.type==='lineman'}
  ];
  const total = orders.reduce((s,o)=>s+o.total,0);
  const rows = types.map(t=>{
    const list = orders.filter(t.match);
    const sum = list.reduce((s,o)=>s+o.total,0);
    const avg = list.length>0 ? Math.round(sum/list.length) : 0;
    const gpSum=money2(list.reduce((s,o)=>s+getOrderGpAmount(o,DB.get('gpSettings',{})),0)),adCost=money2(ads.filter(a=>a.channel===t.key).reduce((s,a)=>s+a.amount,0));
    return {gpSum,adCost,net:money2(sum-gpSum-adCost),label:t.label, ads:list.filter(o=>o.isAdvertisement).length, count:list.length, sum, avg, pct: total>0?Math.round(sum/total*100):0};
  });
  if(!orders.length&&!ads.length){
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูล</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(r=>`<tr>
    <td>${r.label}</td>
    <td>${r.count}</td><td>${r.ads}</td>
    <td style="font-weight:600;">฿${r.sum.toLocaleString()}</td>
    <td>฿${r.gpSum.toLocaleString()}</td><td>฿${r.adCost.toLocaleString()}</td><td>฿${r.net.toLocaleString()}</td>
    <td>฿${r.avg.toLocaleString()}</td>
    <td>
      <div style="display:flex;align-items:center;gap:6px;">
        <div style="flex:1;background:var(--border);border-radius:4px;height:6px;overflow:hidden;">
          <div style="width:${r.pct}%;height:100%;background:var(--sage);"></div>
        </div>
        <span style="font-size:12px;color:var(--muted);min-width:32px;text-align:right;">${r.pct}%</span>
      </div>
    </td>
  </tr>`).join('');
}

// Breakdown of sales by customer category (user-managed list, see customerTypes DB e.g. DC, Boonrawd, VIP)
// นับลูกค้าใหม่/เก่าในช่วงเวลาที่กำลังดูรายงานอยู่ — "ใหม่" คือคนที่ซื้อครั้งแรกในชีวิตตรงกับ
// ช่วงเวลานี้พอดี (เทียบกับประวัติการซื้อ "ทั้งหมด" ไม่ใช่แค่ที่กรองอยู่) ส่วน "เก่า" คือเคยซื้อมาก่อนแล้ว
function renderCustomerAnalysis(orders, period, refKey){
  const tbody = document.getElementById('custNewOldTable');
  if(!tbody) return;
  const allOrders = DB.get('orders').filter(o=>o.status!=='cancelled');

  // วันที่ซื้อครั้งแรกของลูกค้าแต่ละคน (จากประวัติทั้งหมด)
  const firstOrderDate = {};
  allOrders.forEach(o=>{
    if(!o.customer) return;
    const id = o.customer.id;
    if(!firstOrderDate[id] || o.date < firstOrderDate[id]) firstOrderDate[id] = o.date;
  });

  // ลูกค้าที่มีออเดอร์อยู่ในช่วงที่กรองอยู่ตอนนี้
  const customersInPeriod = new Map(); // id -> {sum}
  orders.forEach(o=>{
    if(!o.customer) return;
    const id = o.customer.id;
    if(!customersInPeriod.has(id)) customersInPeriod.set(id, {sum:0});
    customersInPeriod.get(id).sum += o.total;
  });

  let newCount=0, newSum=0, oldCount=0, oldSum=0;
  customersInPeriod.forEach((c,id)=>{
    const isNew = dateMatchesPeriod(firstOrderDate[id], period, refKey);
    if(isNew) { newCount++; newSum+=c.sum; } else { oldCount++; oldSum+=c.sum; }
  });

  const noCustOrders = orders.filter(o=>!o.customer);
  const noCustSum = noCustOrders.reduce((s,o)=>s+o.total,0);
  const totalCust = newCount+oldCount;

  if(!totalCust && !noCustOrders.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูล</td></tr>`;
    return;
  }

  const rows = [
    {label:'🆕 ลูกค้าใหม่', count:newCount, sum:newSum},
    {label:'🔁 ลูกค้าเก่า', count:oldCount, sum:oldSum},
  ].filter(r=>r.count>0);

  tbody.innerHTML = rows.map(r=>`<tr>
    <td style="font-weight:600;">${r.label}</td>
    <td>${r.count} คน</td>
    <td><span class="pill pill-blue">${totalCust>0?Math.round(r.count/totalCust*100):0}%</span></td>
    <td>฿${r.sum.toLocaleString()}</td>
    <td>฿${Math.round(r.sum/r.count).toLocaleString()}</td>
  </tr>`).join('') + (noCustOrders.length ? `<tr style="color:var(--muted);">
    <td>❔ ไม่ระบุลูกค้า</td>
    <td>${noCustOrders.length} ออเดอร์</td>
    <td>—</td>
    <td>฿${noCustSum.toLocaleString()}</td>
    <td>—</td>
  </tr>` : '');
}

function renderSalesByCustType(orders){
  const tbody = document.getElementById('salesByCustTypeTable');
  if(!tbody) return;
  const custTypes = DB.get('customerTypes');
  const custs = DB.get('customers');
  // Look up each order's customer category at report time (a customer's type may have
  // changed since the order was placed, so we resolve via the current customers list).
  const typeOfOrder = (o)=>{
    if(!o.customer) return null;
    const c = custs.find(x=>x.id===o.customer.id);
    return c ? c.type : null;
  };
  const groups = custTypes.map(t=>({
    id:t.id, label:t.name,
    match:o=>String(typeOfOrder(o))===String(t.id)
  }));
  groups.push({id:'none', label:'ไม่ระบุ/ลูกค้าทั่วไป', match:o=>typeOfOrder(o)==null});
  const total = orders.reduce((s,o)=>s+o.total,0);
  const rows = groups.map(g=>{
    const list = orders.filter(g.match);
    const sum = list.reduce((s,o)=>s+o.total,0);
    const avg = list.length>0 ? Math.round(sum/list.length) : 0;
    return {label:g.label, count:list.length, sum, avg, pct: total>0?Math.round(sum/total*100):0};
  }).filter(r=>r.count>0);
  if(!orders.length || !rows.length){
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูล</td></tr>`;
    return;
  }
  rows.sort((a,b)=>b.sum-a.sum);
  tbody.innerHTML = rows.map(r=>`<tr>
    <td>${r.label}</td>
    <td>${r.count}</td>
    <td style="font-weight:600;">฿${r.sum.toLocaleString()}</td>
    <td>฿${r.avg.toLocaleString()}</td>
    <td>
      <div style="display:flex;align-items:center;gap:6px;">
        <div style="flex:1;background:var(--border);border-radius:4px;height:6px;overflow:hidden;">
          <div style="width:${r.pct}%;height:100%;background:var(--gold, var(--sage));"></div>
        </div>
        <span style="font-size:12px;color:var(--muted);min-width:32px;text-align:right;">${r.pct}%</span>
      </div>
    </td>
  </tr>`).join('');
}

// Breakdown of expenses by category (user-managed list, see getExpenseCategories)
function renderExpByCat(expenses){
  const tbody = document.getElementById('expByCatTable');
  if(!tbody) return;
  const cats = [...new Set([...getExpenseCategories(), ...expenses.map(e=>e.cat||'อื่นๆ')])];
  const total = expenses.reduce((s,e)=>s+e.amount,0);
  const rows = cats.map(c=>{
    const list = expenses.filter(e=>(e.cat||'อื่นๆ')===c);
    const sum = list.reduce((s,e)=>s+e.amount,0);
    return {label:c, count:list.length, sum, pct: total>0?Math.round(sum/total*100):0};
  }).filter(r=>r.count>0 || cats.length<=8);
  if(!expenses.length){
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูล</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(r=>`<tr>
    <td>${r.label}</td>
    <td>${r.count}</td>
    <td style="font-weight:600;color:var(--red);">฿${r.sum.toLocaleString()}</td>
    <td>
      <div style="display:flex;align-items:center;gap:6px;">
        <div style="flex:1;background:var(--border);border-radius:4px;height:6px;overflow:hidden;">
          <div style="width:${r.pct}%;height:100%;background:var(--red);"></div>
        </div>
        <span style="font-size:12px;color:var(--muted);min-width:32px;text-align:right;">${r.pct}%</span>
      </div>
    </td>
  </tr>`).join('');
}

// GP ที่โดนหักสำหรับ order หนึ่งใบ: ใช้ค่าที่บันทึกติดออเดอร์ไว้ตอนขาย ถ้าไม่มี (ออเดอร์เก่าก่อนมีฟีเจอร์นี้)
// ให้ประมาณจาก % GP ปัจจุบันในหน้าตั้งค่าตามช่องทางแทน
function getOrderGpAmount(o, gp) {
  if(o.gpAmount!=null) return o.gpAmount;
  const pct = o.gpPct ?? gp[o.type] ?? 0;
  return Math.round(o.total*pct/100*100)/100;
}

function renderProfitReport(){
  const period = reportPeriod.profit||'day';
  const refKey = syncProfitPickers(period);
  const orders = getFilteredOrders(period, refKey);
  const gp = DB.get('gpSettings', {instore:0, grab:32.1, lineman:32.1});
  const menus = DB.get('menus');
  const menuMap = new Map(menus.map(m=>[m.id,m]));
  // ใช้ต้นทุนวัตถุดิบ "ปัจจุบัน" ของเมนู (อัปเดตอัตโนมัติทุกครั้งที่แก้ราคาวัตถุดิบ)
  // แทนต้นทุนที่บันทึกแช่แข็งไว้ตอนขาย เพื่อให้เห็นกำไรที่แท้จริง ณ ตอนนี้
  // ถ้าเมนูถูกลบไปแล้วค่อย fallback ไปใช้ต้นทุนที่บันทึกไว้ตอนขายแทน
  function currentItemCost(item){
    const m = menuMap.get(item.id);
    return m ? (m.cost||0) : (item.cost||0);
  }
  function currentOrderCost(o){
    return o.items.reduce((s,i)=>s+currentItemCost(i)*i.qty,0);
  }

  const channels = ['instore','grab','lineman'];
  const channelLabel = {instore:'🏠 หน้าร้าน', grab:'🛵 Grab', lineman:'📗 LINE MAN'};
  const byChannel = {};
  channels.forEach(ch=>{ byChannel[ch] = {revenue:0, gpAmount:0, cost:0, estimated:false}; });

  let cost = 0;
  orders.forEach(o=>{
    const ch = channels.includes(o.type) ? o.type : 'instore';
    const c = byChannel[ch];
    const gpAmt = getOrderGpAmount(o, gp);
    if(o.gpAmount==null && gpAmt>0) c.estimated = true;
    const oCost = currentOrderCost(o);
    c.revenue += o.total;
    c.gpAmount += gpAmt;
    c.cost += oCost;
    cost += oCost;
  });

  const revenue = orders.reduce((s,o)=>s+o.total,0);
  const gpAmountTotal = channels.reduce((s,ch)=>s+byChannel[ch].gpAmount,0);
  const ads = getPeriodAds(period,refKey);
  const adTotal=money2(ads.reduce((s,a)=>s+a.amount,0));
  const netRevenueTotal = money2(revenue - gpAmountTotal - adTotal);
  const profit = netRevenueTotal-cost; // กำไรขั้นต้นหลังหัก GP แล้ว (ต้นทุนคำนวณจากราคาวัตถุดิบปัจจุบัน)
  const gpPctOfRevenue = revenue>0?Math.round(profit/revenue*100):0;
  const expenses = getAllExpenses().filter(e=>dateMatchesPeriod(e.date, period, refKey));
  const expTotal = expenses.reduce((s,e)=>s+e.amount,0);
  const netProfit = profit-expTotal;
  const anyEstimated = channels.some(ch=>byChannel[ch].estimated);

  document.getElementById('profitStatCards').innerHTML = `
    <div class="stat-card"><div class="stat-label">รายได้รวม</div><div class="stat-value">฿${revenue.toLocaleString()}</div></div>
    <div class="stat-card"><div class="stat-label">ค่า GP ที่ถูกหัก</div><div class="stat-value red">฿${gpAmountTotal.toLocaleString()}</div></div>
    <div class="stat-card"><div class="stat-label">ต้นทุนสินค้า <span style="font-weight:400;font-size:0.7rem;">(ราคาวัตถุดิบล่าสุด)</span></div><div class="stat-value red">฿${cost.toLocaleString()}</div></div>
    <div class="stat-card"><div class="stat-label">กำไรหลังหักต้นทุน GP และโฆษณา</div><div class="stat-value ${profit>=0?'green':'red'}">฿${profit.toLocaleString()} (${gpPctOfRevenue}%)</div></div>
    <div class="stat-card"><div class="stat-label">ยอดรายจ่าย</div><div class="stat-value red">฿${expTotal.toLocaleString()}</div></div>
    <div class="stat-card"><div class="stat-label">กำไรสุทธิ (หลังหักรายจ่าย)</div><div class="stat-value ${netProfit>=0?'green':'red'}">฿${netProfit.toLocaleString()}</div></div>
  `;

  document.getElementById('profitStatCards').insertAdjacentHTML('beforeend',`<div class="stat-card"><div class="stat-label">ค่าโฆษณา + แคมเปญ</div><div class="stat-value red">฿${adTotal.toLocaleString()}</div></div><div class="stat-card"><div class="stat-label">ยอดขายสุทธิ (หลังส่วนลด GP และโฆษณา + แคมเปญ)</div><div class="stat-value">฿${netRevenueTotal.toLocaleString()}</div></div>`);
  const chTbody = document.getElementById('profitChannelTable');
  const chRows = channels.map(ch=>{
    const c = byChannel[ch];
    const adCost=money2(ads.filter(a=>a.channel===ch).reduce((s,a)=>s+a.amount,0));
    const net = money2(c.revenue - c.gpAmount - adCost);
    const chProfit = net - c.cost;
    const chPct = c.revenue>0 ? Math.round(chProfit/c.revenue*100) : 0;
    return {ch, ...c, adCost, net, chProfit, chPct};
  }).filter(r=>r.revenue>0||r.adCost>0);
  if(!chRows.length){
    chTbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูล</td></tr>`;
  } else {
    chTbody.innerHTML = chRows.map(r=>`<tr>
      <td style="font-weight:600;">${channelLabel[r.ch]}${r.estimated?' <span class="pill pill-gold" style="font-size:0.65rem;">ประมาณการ</span>':''}</td>
      <td>฿${r.revenue.toLocaleString()}</td>
      <td style="color:var(--red);">฿${r.gpAmount.toLocaleString()}</td>
      <td style="color:var(--red);">฿${r.adCost.toLocaleString()}</td><td>฿${r.net.toLocaleString()}</td>
      <td style="color:var(--red);">฿${r.cost.toLocaleString()}</td>
      <td style="font-weight:700;color:${r.chProfit>=0?'var(--sage)':'var(--red)'};">฿${r.chProfit.toLocaleString()}</td>
      <td><span class="pill ${r.chPct>=30?'pill-green':r.chPct>=10?'pill-gold':'pill-red'}">${r.chPct}%</span></td>
    </tr>`).join('');
  }
  document.getElementById('profitGpEstimateNote').style.display = anyEstimated ? '' : 'none';

  // Per-product profit (ต้นทุนต่อชิ้นก็ใช้ราคาวัตถุดิบปัจจุบันเช่นกัน)
  const itemSales = {};
  orders.forEach(o=>o.items.forEach(i=>{
    if(!itemSales[i.id])itemSales[i.id]={name:i.name,qty:0,revenue:0,cost:0};
    itemSales[i.id].qty+=i.qty;
    itemSales[i.id].revenue+=i.total;
    itemSales[i.id].cost+=currentItemCost(i)*i.qty;
  }));

  const tbody=document.getElementById('profitTable');
  const rows=Object.values(itemSales).sort((a,b)=>b.revenue-a.revenue);
  if(!rows.length){tbody.innerHTML=`<tr><td colspan="8" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูล</td></tr>`;return;}
  tbody.innerHTML=rows.map(r=>{
    const menu=menus.find(m=>m.name===r.name)||{p1:r.revenue/Math.max(r.qty,1),cost:r.cost/Math.max(r.qty,1)};
    const pricePerUnit=Math.round(r.revenue/Math.max(r.qty,1));
    const costPerUnit=Math.round(r.cost/Math.max(r.qty,1));
    const profitPerUnit=pricePerUnit-costPerUnit;
    const gp=pricePerUnit>0?Math.round(profitPerUnit/pricePerUnit*100):0;
    const totalP=r.revenue-r.cost;
    return `<tr>
      <td style="font-weight:600;">${r.name}</td>
      <td>${r.qty} ชิ้น</td>
      <td>฿${costPerUnit}</td>
      <td>฿${pricePerUnit}</td>
      <td style="color:${profitPerUnit>=0?'var(--sage)':'var(--red)'};">฿${profitPerUnit}</td>
      <td><span class="pill ${gp>=50?'pill-green':gp>=30?'pill-gold':'pill-red'}">${gp}%</span></td>
      <td>${r.qty}</td>
      <td style="font-weight:700;color:${totalP>=0?'var(--sage)':'var(--red)'};">฿${totalP.toLocaleString()}</td>
    </tr>`;
  }).join('');
}

let productsCustTypeFilter = 'all';
let topProductsDetail = {};
let currentProductDetailId = null;
let productDetailSort = {key:'date', dir:'desc'};

function renderCustTypeTabs(containerId, activeFilter, onClickFn) {
  const el = document.getElementById(containerId);
  if(!el) return;
  const types = DB.get('customerTypes');
  const tabs = [{id:'all', name:'🌟 ทั้งหมด'}, ...types];
  el.innerHTML = tabs.map(t=>
    `<button class="tab-btn${String(activeFilter)===String(t.id)?' active':''}" onclick="${onClickFn}('${t.id}')">${t.name}</button>`
  ).join('');
}

function filterProductsByCustType(typeId) {
  productsCustTypeFilter = typeId;
  renderTopProductsReport();
}

function renderTopProductsReport(){
  renderCustTypeTabs('productsCustTypeTabs', productsCustTypeFilter, 'filterProductsByCustType');
  const period = reportPeriod.products||'day';
  const refKey = syncProductsPickers(period);
  let orders = getFilteredOrders(period, refKey);
  if(productsCustTypeFilter!=='all') {
    const custs = DB.get('customers');
    orders = orders.filter(o=>{
      if(!o.customer) return false;
      const c = custs.find(x=>x.id===o.customer.id);
      return c && String(c.type)===String(productsCustTypeFilter);
    });
  }
  const itemSales = {};
  // Daily view: start from every menu item (even ones with zero sales that day) so the
  // full menu's performance is visible at a glance, not just items that happened to sell.
  if(period==='day'){
    DB.get('menus').forEach(m=>{ itemSales[m.id] = {name:m.name, cat:m.cat, qty:0, revenue:0, buyers:[]}; });
  }
  orders.forEach(o=>o.items.forEach(i=>{
    if(!itemSales[i.id]){const m=DB.get('menus').find(x=>x.id===i.id)||{};itemSales[i.id]={name:i.name,cat:m.cat,qty:0,revenue:0,buyers:[]};}
    itemSales[i.id].qty+=i.qty;
    itemSales[i.id].revenue+=i.total;
    itemSales[i.id].buyers.push({
      custName: o.customer?.name || (o.type==='grab'?'Grab (ไม่ระบุชื่อ)':o.type==='lineman'?'LINE MAN (ไม่ระบุชื่อ)':'หน้าร้าน (ไม่ระบุลูกค้า)'),
      date:o.date, time:o.time, qty:i.qty, orderId:o.id, orderNo:o.orderNo
    });
  }));
  topProductsDetail = itemSales;
  const cats=DB.get('categories');
  const rows=Object.values(itemSales).sort((a,b)=>b.qty-a.qty);
  const tbody=document.getElementById('topProductsTable');
  if(!rows.length){tbody.innerHTML=`<tr><td colspan="7" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูล</td></tr>`;return;}
  tbody.innerHTML=rows.map((r,idx)=>{
    const cat=cats.find(c=>c.id===r.cat);
    const medals=['🥇','🥈','🥉'];
    const itemId=Object.keys(itemSales).find(k=>itemSales[k]===r);
    return `<tr>
      <td style="font-size:1.2rem;">${medals[idx]||idx+1}</td>
      <td style="font-weight:600;">${r.name}</td>
      <td>${cat?cat.icon+' '+cat.name:'—'}</td>
      <td style="font-weight:700;">${r.qty} ชิ้น</td>
      <td>฿${r.revenue.toLocaleString()}</td>
      <td>${r.qty>0?`<span class="pill pill-green">+${Math.round(r.qty/Math.max(rows[0].qty,1)*100)}%</span>`:`<span class="pill pill-gray">ไม่มียอดขาย</span>`}</td>
      <td>${r.buyers.length?`<button class="btn btn-ghost btn-sm" onclick="openProductDetailModal('${itemId}')">ดู</button>`:'—'}</td>
    </tr>`;
  }).join('');
}

function openProductDetailModal(itemId){
  const r = topProductsDetail[itemId];
  if(!r) return;
  currentProductDetailId = itemId;
  productDetailSort = {key:'date', dir:'desc'};
  const custCount = new Set((r.buyers||[]).map(b=>b.custName)).size;
  document.getElementById('productDetailTitle').textContent = `${r.name} — ใครซื้อไปบ้าง`;
  document.getElementById('productDetailStats').innerHTML = `
    <div class="stat-card"><div class="stat-label">จำนวนที่ขายได้</div><div class="stat-value">${r.qty} ชิ้น</div></div>
    <div class="stat-card"><div class="stat-label">ยอดขายรวม</div><div class="stat-value">฿${r.revenue.toLocaleString()}</div></div>
    <div class="stat-card"><div class="stat-label">จำนวนลูกค้า/ออเดอร์</div><div class="stat-value">${custCount} / ${(r.buyers||[]).length}</div></div>
  `;
  renderProductDetailBuyers();
  openModal('productDetailModal');
}

function setProductDetailSort(key){
  if(productDetailSort.key===key){
    productDetailSort.dir = productDetailSort.dir==='asc'?'desc':'asc';
  } else {
    // sensible default direction per field: newest date first, A-Z name, highest qty first
    productDetailSort = {key, dir: key==='name'?'asc':'desc'};
  }
  renderProductDetailBuyers();
}

function renderProductDetailBuyers(){
  const r = topProductsDetail[currentProductDetailId];
  const el = document.getElementById('productDetailBuyers');
  if(!r){ el.innerHTML=''; return; }
  // Group raw per-order purchases by customer so qty reflects their running total for this item
  const grouped = {};
  (r.buyers||[]).forEach(b=>{
    if(!grouped[b.custName]) grouped[b.custName] = {custName:b.custName, qty:0, orders:[]};
    grouped[b.custName].qty += b.qty;
    grouped[b.custName].orders.push({orderId:b.orderId, orderNo:b.orderNo, date:b.date, time:b.time, qty:b.qty});
  });
  Object.values(grouped).forEach(g=>g.orders.sort((a,b)=>(a.date+a.time)<(b.date+b.time)?1:-1));
  const {key, dir} = productDetailSort;
  const mult = dir==='asc'?1:-1;
  const rows = Object.values(grouped).sort((a,b)=>{
    let av,bv;
    if(key==='date'){ av=a.orders[0].date+' '+a.orders[0].time; bv=b.orders[0].date+' '+b.orders[0].time; }
    else if(key==='name'){ av=a.custName; bv=b.custName; }
    else { av=a.qty; bv=b.qty; }
    if(av<bv) return -1*mult;
    if(av>bv) return 1*mult;
    return 0;
  });
  ['sortByDate','sortByName','sortByQty'].forEach(id=>document.getElementById(id).classList.remove('btn-active'));
  const arrow = dir==='asc'?' ▲':' ▼';
  if(key==='date') document.getElementById('sortByDate').textContent='วันที่ออเดอร์'+arrow;
  else document.getElementById('sortByDate').textContent='วันที่ออเดอร์';
  if(key==='name') document.getElementById('sortByName').textContent='ชื่อลูกค้า'+arrow;
  else document.getElementById('sortByName').textContent='ชื่อลูกค้า';
  if(key==='qty') document.getElementById('sortByQty').textContent='จำนวนที่ซื้อ'+arrow;
  else document.getElementById('sortByQty').textContent='จำนวนที่ซื้อ';
  document.getElementById(key==='date'?'sortByDate':key==='name'?'sortByName':'sortByQty').classList.add('btn-active');
  if(!rows.length){
    el.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูล</td></tr>`;
  } else {
    el.innerHTML = rows.map(g=>{
      const latest = g.orders[0];
      const dateCell = g.orders.length>1
        ? `${latest.date} ${latest.time} <span style="color:var(--muted);font-size:11px;">(ล่าสุดจาก ${g.orders.length} ออเดอร์)</span>`
        : `${latest.date} ${latest.time}`;
      const orderBtns = g.orders.map(o=>`<button class="btn btn-ghost btn-sm" style="margin:2px;" onclick="closeModal('productDetailModal');viewOrder(${o.orderId})">#${o.orderNo}${g.orders.length>1?` (${o.qty})`:''}</button>`).join('');
      return `<tr>
      <td style="font-weight:600;">${g.custName}</td>
      <td>${dateCell}</td>
      <td style="font-weight:700;">${g.qty}</td>
      <td>${orderBtns}</td>
    </tr>`;
    }).join('');
  }
}

function openCustDetailModal(custId){
  const custs=DB.get('customers');
  const c = custs.find(x=>x.id===custId);
  if(!c) return;
  const orders = DB.get('orders').filter(o=>o.status!=='cancelled' && o.customer?.id===custId).sort((a,b)=>(a.date+a.time)<(b.date+b.time)?1:-1);

  const total = orders.reduce((s,o)=>s+o.total,0);
  const avg = orders.length>0 ? Math.round(total/orders.length) : 0;

  document.getElementById('custDetailTitle').textContent = `${c.name} — รายละเอียดการสั่งซื้อ`;
  document.getElementById('custDetailStats').innerHTML = `
    <div class="stat-card"><div class="stat-label">จำนวนออเดอร์</div><div class="stat-value">${orders.length}</div></div>
    <div class="stat-card"><div class="stat-label">ยอดขายรวม</div><div class="stat-value">฿${total.toLocaleString()}</div></div>
    <div class="stat-card"><div class="stat-label">เฉลี่ย/บิล</div><div class="stat-value">฿${avg.toLocaleString()}</div></div>
  `;

  // Orders breakdown
  const ordersEl = document.getElementById('custDetailOrders');
  if(!orders.length){
    ordersEl.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--muted);">ยังไม่มีออเดอร์</td></tr>`;
  } else {
    ordersEl.innerHTML = orders.map(o=>`<tr>
      <td style="font-family:monospace;">#${o.orderNo}</td>
      <td>${o.date} ${o.time}</td>
      <td><span class="pill pill-blue">${o.type==='grab'?'Grab':o.type==='lineman'?'LINE MAN':'หน้าร้าน'}</span></td>
      <td>${(o.items||[]).map(i=>`${i.name} x${i.qty}`).join(', ')}</td>
      <td style="font-weight:600;">฿${o.total.toLocaleString()}</td>
    </tr>`).join('');
  }

  // Aggregated product summary across all this customer's orders
  const itemMap = {};
  orders.forEach(o=>(o.items||[]).forEach(i=>{
    if(!itemMap[i.name]) itemMap[i.name]={name:i.name,qty:0,total:0};
    itemMap[i.name].qty += i.qty;
    itemMap[i.name].total += i.total;
  }));
  const itemRows = Object.values(itemMap).sort((a,b)=>b.total-a.total);
  const itemsEl = document.getElementById('custDetailItems');
  if(!itemRows.length){
    itemsEl.innerHTML = `<tr><td colspan="3" style="text-align:center;padding:20px;color:var(--muted);">ไม่มีข้อมูลสินค้า</td></tr>`;
  } else {
    itemsEl.innerHTML = itemRows.map(i=>`<tr>
      <td style="font-weight:600;">${i.name}</td>
      <td>${i.qty}</td>
      <td style="font-weight:600;">฿${i.total.toLocaleString()}</td>
    </tr>`).join('');
  }

  openModal('custDetailModal');
}

// ── SETTINGS ──────────────────────────────────────────────────
function loadSettings(){
  updateStorageUsageNote();
  const si=DB.get('shopInfo',{});
  let gp=DB.get('gpSettings',{instore:0,grab:32.1,lineman:32.1});
  const ps=DB.get('printerSettings',{width:58,name:''});
  // Migrate from old defaults if exactly equal to old defaults
  if(gp.instore===60 && gp.grab===55 && gp.lineman===55) {
    gp={instore:0,grab:32.1,lineman:32.1};
    DB.set('gpSettings', gp);
  }
  document.getElementById('shopName').value=si.name||'Long Do Cafe & Bakery';
  document.getElementById('shopAddress').value=si.address||'';
  document.getElementById('shopPhone').value=si.phone||'';
  document.getElementById('shopFooter').value=si.footer||'ขอบคุณที่ใช้บริการ 😊';
  document.getElementById('gpInstore').value=gp.instore!==undefined?gp.instore:0;
  document.getElementById('gpGrab').value=gp.grab!==undefined?gp.grab:32.1;
  document.getElementById('gpLineman').value=gp.lineman!==undefined?gp.lineman:32.1;
  // Printer
  document.getElementById('printerWidth').value=ps.width||58;
  document.getElementById('printerName').value=ps.name||'';
  // Logo preview
  const logoData=imageCache.shopLogo;
  if(logoData){
    document.getElementById('logoPreview').src=logoData;
    document.getElementById('logoPreviewWrap').style.display='block';
  }
  // Receipt QR preview
  const rqData=imageCache.receiptQrImage;
  if(rqData){
    document.getElementById('receiptQrPreview').src=rqData;
    document.getElementById('receiptQrPreviewWrap').style.display='block';
  }
  // POS QR preview
  const pqData=imageCache.posQrImage;
  if(pqData){
    document.getElementById('posQrPreview').src=pqData;
    document.getElementById('posQrPreviewWrap').style.display='block';
  }
}

function saveGP(){
  const instoreVal=parseFloat(document.getElementById('gpInstore').value);
  const grabVal=parseFloat(document.getElementById('gpGrab').value);
  const linemanVal=parseFloat(document.getElementById('gpLineman').value);
  DB.set('gpSettings',{
    instore:isNaN(instoreVal)?0:instoreVal,
    grab:isNaN(grabVal)?32.1:grabVal,
    lineman:isNaN(linemanVal)?32.1:linemanVal,
  });
  showToast('บันทึกค่า GP แล้ว','success');
}

function saveShopInfo(){
  DB.set('shopInfo',{
    name:document.getElementById('shopName').value,
    address:document.getElementById('shopAddress').value,
    phone:document.getElementById('shopPhone').value,
    footer:document.getElementById('shopFooter').value,
  });
  showToast('บันทึกข้อมูลร้านแล้ว','success');
}

function savePrinterSettings(){
  const w=parseInt(document.getElementById('printerWidth').value)||58;
  const n=document.getElementById('printerName').value.trim();
  DB.set('printerSettings',{width:w,name:n});
  showToast('บันทึกการตั้งค่าเครื่องพิมพ์แล้ว','success');
}

// ── BLE PRINTER ENGINE ────────────────────────────────────────
// Supports JP-58, POS-58, PT-210, RPP02 and most ESC/POS 58mm BLE printers
// Service UUIDs tried in order
const BLE_PRINT_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb', // common thermal
  '0000ff00-0000-1000-8000-00805f9b34fb', // alt thermal
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISP BLE serial
  '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-10 BLE
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // RPP02
];
const BLE_PRINT_CHARS = [
  '00002af1-0000-1000-8000-00805f9b34fb',
  '0000ff02-0000-1000-8000-00805f9b34fb',
  '0000ffe1-0000-1000-8000-00805f9b34fb',
  '49535343-8841-43f4-a8d4-ecbe34729bb3',
  'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
];

let _btDevice = null;
let _btChar   = null;

async function btConnect(statusEl, nameHint) {
  if(!navigator.bluetooth) throw new Error('บราวเซอร์ไม่รองรับ Bluetooth (ใช้ Chrome/Edge)');
  if(statusEl) { statusEl.textContent='🔍 กำลังค้นหาเครื่องพิมพ์...'; statusEl.style.color='var(--muted)'; }

  const filters = [];
  if(nameHint) filters.push({name: nameHint});
  ['JP-58','JP58','POS-58','POS58','pos58','RPP','PT-210','Printer'].forEach(p => filters.push({namePrefix:p}));

  const device = await navigator.bluetooth.requestDevice({
    filters,
    optionalServices: BLE_PRINT_SERVICES,
  });

  if(statusEl) { statusEl.textContent='🔗 กำลังเชื่อมต่อ '+device.name+'...'; }

  const server = await device.gatt.connect();
  let char = null;

  for(const svcUUID of BLE_PRINT_SERVICES) {
    try {
      const svc = await server.getPrimaryService(svcUUID);
      for(const charUUID of BLE_PRINT_CHARS) {
        try {
          const c = await svc.getCharacteristic(charUUID);
          const props = c.properties;
          if(props.write || props.writeWithoutResponse) { char = c; break; }
        } catch(_){}
      }
      // Also enumerate all characteristics of this service
      if(!char) {
        try {
          const allChars = await svc.getCharacteristics();
          for(const c of allChars) {
            if(c.properties.write || c.properties.writeWithoutResponse) { char = c; break; }
          }
        } catch(_){}
      }
      if(char) break;
    } catch(_){}
  }

  if(!char) throw new Error('ไม่พบ characteristic สำหรับพิมพ์ — ลองเครื่องพิมพ์รุ่นอื่น');

  _btDevice = device;
  _btChar   = char;

  device.addEventListener('gattserverdisconnected', () => {
    _btDevice = null; _btChar = null;
    const el = document.getElementById('printerStatus');
    if(el) { el.textContent = '🔌 เครื่องพิมพ์ตัดการเชื่อมต่อ'; el.style.color = 'var(--red)'; }
  });

  return device.name;
}

// Write in 20-byte chunks (BLE MTU safe size)
async function btWrite(char, data) {
  const CHUNK = 20;
  for(let i = 0; i < data.length; i += CHUNK) {
    const chunk = data.slice(i, i + CHUNK);
    if(char.properties.writeWithoutResponse) await char.writeValueWithoutResponse(chunk);
    else await char.writeValueWithResponse(chunk);
    await new Promise(r => setTimeout(r, 20)); // pace the stream
  }
}

// Build ESC/POS byte array for 58mm receipt
function buildEscPos(order) {
  const shopInfo = DB.get('shopInfo',{});
  const logoData = imageCache.shopLogo; // logo not printable over ESC/POS without image raster — skip

  const enc = new TextEncoder(); // UTF-8; printer must support or use TIS-620
  const bytes = [];

  const cmd = (...b) => bytes.push(...b);
  const text = (s) => { const b = enc.encode(s); bytes.push(...b); };
  const lf = () => cmd(0x0A);
  const ESC = 0x1B; const GS = 0x1D;

  // Init
  cmd(ESC,0x40);                       // ESC @ — initialize
  cmd(ESC,0x74,0x15);                  // ESC t 21 — CP874 Thai codepage (TIS-620)
  cmd(ESC,0x61,0x01);                  // ESC a 1 — center align

  // Shop name — double height+width
  cmd(GS,0x21,0x11);
  text(shopInfo.name||'Long Do Cafe');  lf();
  cmd(GS,0x21,0x00);                   // normal size

  if(shopInfo.address) { text(shopInfo.address); lf(); }
  if(shopInfo.phone)   { text('Tel: '+shopInfo.phone); lf(); }

  cmd(ESC,0x61,0x00);                  // left align
  text('--------------------------------'); lf();
  text('No: '+order.orderNo); lf();
  const typeLabel = order.type==='grab'?'Grab':order.type==='lineman'?'LINE MAN':'หน้าร้าน';
  text('ช่องทาง: '+typeLabel+(order.refNo?' #'+order.refNo:'')); lf();
  if(order.customer) { cmd(ESC,0x45,0x01); text('ลูกค้า: '+order.customer.name); cmd(ESC,0x45,0x00); lf(); }
  text(order.date+' '+order.time); lf();
  text('--------------------------------'); lf();

  // Items
  order.items.forEach(i => {
    const W = 32; // chars per line on 58mm
    const nameStr = (i.name+' x'+i.qty).substring(0,W-8);
    const priceStr = '฿'+i.total;
    const pad = W - nameStr.length - priceStr.length;
    text(nameStr + ' '.repeat(Math.max(1,pad)) + priceStr); lf();
    const addonStr = (i.addons&&i.addons.length) ? '  +'+i.addons.map(a=>a.name).join(',') : '';
    if(addonStr) { text(addonStr.substring(0,W)); lf(); }
    const hasDisc = (i.itemDiscount||0)>0 && !i.customPrice;
    if(hasDisc) {
      const d = i.itemDiscountType==='pct' ? '-'+i.itemDiscount+'%' : '-฿'+i.itemDiscount;
      text('  ส่วนลด: '+d); lf();
    }
    if(i.note) { text('  note: '+i.note.substring(0,W-8)); lf(); }
  });

  text('--------------------------------'); lf();

  // Totals
  const W = 32;
  const line = (l,r) => {
    const pad = W - l.length - r.length;
    text(l + ' '.repeat(Math.max(1,pad)) + r); lf();
  };
  line('รวม', '฿'+order.subtotal);
  if(order.discount>0) line('ส่วนลด', '-฿'+order.discount);

  // Grand total — bold
  cmd(ESC,0x45,0x01);
  line('ยอดรวม', '฿'+order.total);
  cmd(ESC,0x45,0x00);

  if(order.payMethod==='cash') {
    line('รับเงิน','฿'+order.received);
    line('เงินทอน','฿'+order.change);
  }

  text('--------------------------------'); lf();
  cmd(ESC,0x61,0x01); // center
  text(shopInfo.footer||'ขอบคุณที่ใช้บริการ :)'); lf(); lf(); lf();

  // Cut paper
  cmd(GS,0x56,0x01);  // GS V 1 — partial cut

  return new Uint8Array(bytes);
}

async function testPrinterConnect(){
  const btn    = document.getElementById('btnConnectPrinter');
  const status = document.getElementById('printerStatus');
  btn.disabled = true;
  try {
    const nameHint = document.getElementById('printerName').value.trim();
    const name = await btConnect(status, nameHint);
    status.textContent = '✅ เชื่อมต่อแล้ว: '+name;
    status.style.color = 'var(--sage)';
    document.getElementById('printerName').value = name;
    DB.set('printerSettings',{
      width: parseInt(document.getElementById('printerWidth').value)||58,
      name
    });
    showToast('เชื่อมต่อ '+name+' สำเร็จ ✅','success');
  } catch(e) {
    status.textContent = '❌ '+e.message;
    status.style.color = 'var(--red)';
  }
  btn.disabled = false;
}

async function btPrint(order) {
  // If not connected yet, try to connect first using saved name
  if(!_btChar) {
    const ps = DB.get('printerSettings',{});
    const status = document.getElementById('printerStatus');
    try { await btConnect(status, ps.name||''); }
    catch(e) { return false; }
  }
  if(!_btChar) return false;
  try {
    const data = buildEscPos(order);
    await btWrite(_btChar, data);
    return true;
  } catch(e) {
    _btDevice = null; _btChar = null;
    return false;
  }
}

// Resize + compress an uploaded image file to a JPEG data URL, to keep localStorage lean.
function compressImage(file, maxDim, quality, callback){
  const reader=new FileReader();
  reader.onload=function(e){
    const img=new Image();
    img.onload=function(){
      let w=img.width, h=img.height;
      if(w>maxDim||h>maxDim){
        if(w>h){h=Math.round(h*maxDim/w);w=maxDim;}
        else{w=Math.round(w*maxDim/h);h=maxDim;}
      }
      const canvas=document.createElement('canvas');
      canvas.width=w; canvas.height=h;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fff';
      ctx.fillRect(0,0,w,h);
      ctx.drawImage(img,0,0,w,h);
      callback(canvas.toDataURL('image/jpeg',quality));
    };
    img.src=e.target.result;
  };
  reader.readAsDataURL(file);
}

function handleLogoUpload(event){
  const file=event.target.files[0];
  if(!file)return;
  const reader=new FileReader();
  reader.onload=function(e){
    const data=e.target.result;
    imageCache.shopLogo = data; // update immediately so the UI reflects it right away
    document.getElementById('logoPreview').src=data;
    document.getElementById('logoPreviewWrap').style.display='block';
    ImgDB.set('shopLogo', data)
      .then(()=>showToast('อัปโหลดโลโก้แล้ว','success'))
      .catch(err=>{ console.error(err); showToast('บันทึกโลโก้ไม่สำเร็จ','error'); });
  };
  reader.readAsDataURL(file);
}
function removeLogo(){
  imageCache.shopLogo = '';
  document.getElementById('logoPreviewWrap').style.display='none';
  document.getElementById('logoUpload').value='';
  ImgDB.del('shopLogo').catch(err=>console.error(err));
  showToast('ลบโลโก้แล้ว','success');
}

function handleReceiptQrUpload(event){
  const file=event.target.files[0];
  if(!file)return;
  const reader=new FileReader();
  reader.onload=function(e){
    const data=e.target.result;
    imageCache.receiptQrImage = data;
    document.getElementById('receiptQrPreview').src=data;
    document.getElementById('receiptQrPreviewWrap').style.display='block';
    ImgDB.set('receiptQrImage', data)
      .then(()=>showToast('อัปโหลด QR ใบเสร็จแล้ว','success'))
      .catch(err=>{ console.error(err); showToast('บันทึก QR ไม่สำเร็จ','error'); });
  };
  reader.readAsDataURL(file);
}
function removeReceiptQr(){
  imageCache.receiptQrImage = '';
  document.getElementById('receiptQrPreviewWrap').style.display='none';
  document.getElementById('receiptQrUpload').value='';
  ImgDB.del('receiptQrImage').catch(err=>console.error(err));
  showToast('ลบ QR ใบเสร็จแล้ว','success');
}

function handlePosQrUpload(event){
  const file=event.target.files[0];
  if(!file)return;
  const reader=new FileReader();
  reader.onload=function(e){
    const data=e.target.result;
    imageCache.posQrImage = data;
    document.getElementById('posQrPreview').src=data;
    document.getElementById('posQrPreviewWrap').style.display='block';
    ImgDB.set('posQrImage', data)
      .then(()=>showToast('อัปโหลด QR หน้าขายแล้ว','success'))
      .catch(err=>{ console.error(err); showToast('บันทึก QR ไม่สำเร็จ','error'); });
  };
  reader.readAsDataURL(file);
}
function removePosQr(){
  imageCache.posQrImage = '';
  document.getElementById('posQrPreviewWrap').style.display='none';
  document.getElementById('posQrUpload').value='';
  ImgDB.del('posQrImage').catch(err=>console.error(err));
  showToast('ลบ QR หน้าขายแล้ว','success');
}

// ── DATA BACKUP (EXPORT / IMPORT) ─────────────────────────────
// Keys the app is expected to always have (seeded on first run by initDB()).
// If any of these is completely missing from localStorage, that's a strong
// signal a previous save silently failed (e.g. storage quota exceeded).
const BACKUP_CORE_KEYS = {
  shopInfo:'ข้อมูลร้าน', gpSettings:'ตั้งค่า GP/ค่าคอม', printerSettings:'ตั้งค่าเครื่องพิมพ์',
  categories:'หมวดหมู่สินค้า', menus:'เมนู/สินค้า', addonGroups:'กลุ่มตัวเลือกเสริม',
  ingredients:'วัตถุดิบ', orders:'ออเดอร์', orderSeq:'เลขที่ออเดอร์ล่าสุด',
  customers:'ลูกค้า', customerTypes:'ประเภทลูกค้า', expenses:'รายจ่าย', promotions:'โปรโมชั่น'
};
// Keys that are only created once the operator actually uses that feature — fine to be absent.
const BACKUP_OPTIONAL_KEYS = { expenseCategories:'หมวดหมู่รายจ่าย', salespeople:'พนักงานขาย', adExpenses:'ค่าโฆษณา + แคมเปญ', commissionExtras:'Extra ค่าคอมมิชชั่นพิเศษ' };
// Singleton images now live in IndexedDB rather than localStorage.
const BACKUP_IMAGE_KEYS = { shopLogo:'โลโก้ร้าน', posQrImage:'QR หน้าขาย', receiptQrImage:'QR ในใบเสร็จ' };

// Reads every ld_ key straight from localStorage and scores each one: present/missing,
// parses cleanly or not, and a record count where that's meaningful. This is the
// single source of truth used both right after export and right after import,
// so "ครบ/ไม่ครบ" always reflects what's actually on disk, not what's in memory.
function buildBackupManifest(rawDataMap) {
  const allKeys = {...BACKUP_CORE_KEYS, ...BACKUP_OPTIONAL_KEYS};
  const rows = [];
  let missingCore = [];
  let corrupt = [];
  for(const key of Object.keys(allKeys)) {
    const raw = rawDataMap['ld_'+key];
    const isCore = key in BACKUP_CORE_KEYS;
    let present = raw !== undefined && raw !== null;
    let count = null, parseOk = true;
    if(present) {
      try {
        const v = JSON.parse(raw);
        if(Array.isArray(v)) count = v.length;
        else if(v && typeof v==='object') count = Object.keys(v).length>0 ? null : 0;
      } catch(e) { parseOk = false; corrupt.push(key); }
    } else if(isCore) {
      missingCore.push(key);
    }
    rows.push({key, label:allKeys[key], isCore, present, parseOk, count});
  }
  return { rows, missingCore, corrupt, ok: !missingCore.length && !corrupt.length };
}

// Adds rows for images (which live in IndexedDB, not localStorage) onto an existing manifest.
// `imageKeysPresent` is the list of keys actually found in IndexedDB (from ImgDB.keys() or a backup file's `images` map).
// `expenses` is the current expenses list, used to know how many receipt photos *should* exist.
function addImageRowsToManifest(manifest, imageKeysPresent, expenses) {
  const presentSet = new Set(imageKeysPresent);
  for(const key of Object.keys(BACKUP_IMAGE_KEYS)) {
    manifest.rows.push({key, label:BACKUP_IMAGE_KEYS[key], isCore:false, present:presentSet.has(key), parseOk:true, count:null});
  }
  const expectedReceipts = (expenses||[]).filter(e=>e.receipt).length;
  const foundReceipts = imageKeysPresent.filter(k=>k.startsWith('exp_receipt_')).length;
  const receiptsOk = foundReceipts >= expectedReceipts;
  manifest.rows.push({key:'exp_receipts', label:'รูปใบเสร็จรายจ่าย', isCore:false, present:foundReceipts>0||expectedReceipts===0, parseOk:true, count:foundReceipts});
  if(!receiptsOk) { manifest.missingCore.push('exp_receipts'); manifest.ok = false; }
  return manifest;
}

const BACKUP_LABEL_LOOKUP = { exp_receipts: 'รูปใบเสร็จรายจ่าย' };
function backupLabelFor(k) { return BACKUP_CORE_KEYS[k]||BACKUP_OPTIONAL_KEYS[k]||BACKUP_IMAGE_KEYS[k]||BACKUP_LABEL_LOOKUP[k]||k; }

function renderBackupCheckModal(manifest, opts={}) {
  const {title='ผลการตรวจสอบข้อมูล', extraNote=''} = opts;
  document.getElementById('backupCheckTitle').textContent = title;
  const statusBanner = manifest.ok
    ? `<div style="background:#e8f5ec;color:#1e7a3d;padding:10px 14px;border-radius:10px;font-weight:600;margin-bottom:14px;">✅ ข้อมูลครบถ้วน ไม่พบความผิดปกติ</div>`
    : `<div style="background:#fdecea;color:#c0392b;padding:10px 14px;border-radius:10px;font-weight:600;margin-bottom:14px;">⚠️ พบข้อมูลไม่ครบ ${manifest.missingCore.length?`— ขาดหาย: ${manifest.missingCore.map(backupLabelFor).join(', ')}`:''}${manifest.corrupt.length?` — อ่านไม่ได้: ${manifest.corrupt.map(backupLabelFor).join(', ')}`:''}</div>`;
  const rowsHtml = manifest.rows.map(r=>{
    let statusTxt, statusColor;
    if(!r.present) { statusTxt = r.isCore ? '❌ ขาดหาย' : '— ยังไม่ตั้งค่า'; statusColor = r.isCore ? 'var(--red)' : 'var(--muted)'; }
    else if(!r.parseOk) { statusTxt = '❌ ข้อมูลเสีย'; statusColor = 'var(--red)'; }
    else { statusTxt = '✅ ปกติ'; statusColor = 'var(--green,#1e7a3d)'; }
    const countTxt = r.count===null ? '—' : `${r.count} รายการ`;
    return `<tr><td>${r.label}</td><td>${countTxt}</td><td style="color:${statusColor};font-weight:600;">${statusTxt}</td></tr>`;
  }).join('');
  document.getElementById('backupCheckContent').innerHTML = `
    ${statusBanner}
    ${extraNote?`<div style="font-size:0.8rem;color:var(--muted);margin-bottom:10px;">${extraNote}</div>`:''}
    <div class="table-wrap"><table>
      <thead><tr><th>ข้อมูล</th><th>จำนวน</th><th>สถานะ</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table></div>`;
  openModal('backupCheckModal');
}

// Reads current localStorage into a {ld_key: rawString} map (same shape used for export/import).
function readRawLdData() {
  const data = {};
  for(let i=0;i<localStorage.length;i++){
    const key = localStorage.key(i);
    if(key && key.startsWith('ld_')) data[key] = localStorage.getItem(key);
  }
  return data;
}

// Pulls every image out of IndexedDB into a plain {key: dataUrl} map — used for both
// exporting (embed in the backup file) and the integrity check (what's actually there).
async function readAllImages() {
  const keys = await ImgDB.keys();
  const entries = await Promise.all(keys.map(async k => [k, await ImgDB.get(k)]));
  return Object.fromEntries(entries);
}

// On-demand health check — no export/import involved, just "is anything missing right now".
async function checkDataIntegrity() {
  const manifest = buildBackupManifest(readRawLdData());
  const images = await readAllImages();
  addImageRowsToManifest(manifest, Object.keys(images), DB.get('expenses'));
  let note = '';
  if(dbWriteErrors.length) {
    note = `⚠️ พบการบันทึกข้อมูลที่ล้มเหลว ${dbWriteErrors.length} ครั้งในเซสชันนี้ (ล่าสุด: "${dbWriteErrors[0].key}") — มักเกิดจากพื้นที่จัดเก็บของเบราว์เซอร์เต็ม ลองลบรูปภาพที่ไม่จำเป็น (โลโก้/QR/รูปใบเสร็จ) แล้วตรวจสอบอีกครั้ง`;
  }
  renderBackupCheckModal(manifest, {title:'🩺 ตรวจสอบความครบถ้วนของข้อมูล', extraNote:note});
}

// Rough storage usage indicator so an operator can see trouble coming before a save ever fails.
// Shows localStorage (small, ~5-10MB quota — where saves can fail) separately from the
// browser's overall storage estimate (covers IndexedDB too, where images now live and have
// much more headroom).
async function updateStorageUsageNote() {
  const el = document.getElementById('storageUsageNote');
  if(!el) return;
  let bytes = 0;
  for(let i=0;i<localStorage.length;i++){
    const k = localStorage.key(i);
    bytes += (k.length + (localStorage.getItem(k)||'').length) * 2; // rough UTF-16 byte estimate
  }
  const kb = (bytes/1024).toFixed(0);
  const approxQuotaKb = 5*1024; // typical browser localStorage quota (~5MB)
  const pct = Math.min(100, Math.round(bytes/1024/approxQuotaKb*100));
  const warn = pct>=70;
  let overallLine = '';
  if(navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if(est.usage!==undefined && est.quota) {
        const usedMb = (est.usage/1024/1024).toFixed(1);
        const quotaMb = (est.quota/1024/1024).toFixed(0);
        overallLine = `<br>พื้นที่รวมของเบราว์เซอร์ (รวมรูปภาพใน IndexedDB): ${usedMb} MB จาก ${quotaMb} MB ที่มีให้`;
      }
    } catch(e) { /* not critical if unsupported */ }
  }
  el.innerHTML = `พื้นที่ข้อมูลหลัก (localStorage) ที่ใช้: ประมาณ ${kb} KB${warn?` <span style="color:var(--red);font-weight:600;">(~${pct}% ของโควตาเบราว์เซอร์ทั่วไป — ใกล้เต็มแล้ว)</span>`:''}${overallLine}`;
}

async function exportData(){
  try{
    const data = readRawLdData();
    if(!Object.keys(data).length){
      showToast('ไม่พบข้อมูลให้สำรอง','error');
      return;
    }
    const images = await readAllImages();
    const manifest = buildBackupManifest(data);
    addImageRowsToManifest(manifest, Object.keys(images), DB.get('expenses'));
    const payload = {
      app: 'Long Do POS',
      version: 2, // v2: images moved out of localStorage into a separate `images` map (IndexedDB)
      exportedAt: new Date().toISOString(),
      manifest, // snapshot of what *should* be in `data`/`images` below, used to verify completeness after import
      data,
      images
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `longdo-pos-backup-${today()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(()=>URL.revokeObjectURL(url), 3000);
    showToast(manifest.ok ? 'ส่งออกข้อมูลสำเร็จ ✅ ข้อมูลครบถ้วน' : '⚠️ ส่งออกข้อมูลแล้ว แต่พบข้อมูลไม่ครบ — ดูรายละเอียด', manifest.ok?'success':'error');
    renderBackupCheckModal(manifest, {title:'📦 ผลตรวจสอบไฟล์สำรองที่เพิ่งส่งออก'});
  }catch(e){
    console.error('exportData error:', e);
    showToast('ส่งออกข้อมูลไม่สำเร็จ','error');
  }
}

function triggerImportFile(){
  document.getElementById('importFileInput')?.click();
}

function importData(event){
  const file = event.target.files[0];
  if(!file) return;
  if(!confirm('การนำเข้าข้อมูลจะเขียนทับข้อมูลปัจจุบันทั้งหมดในเครื่องนี้ (เมนู, ออเดอร์, ลูกค้า, รูปภาพ ฯลฯ)\nต้องการดำเนินการต่อหรือไม่?')){
    event.target.value='';
    return;
  }
  const reader = new FileReader();
  reader.onload = async function(e){
    try{
      const parsed = JSON.parse(e.target.result);
      // รองรับทั้งไฟล์ที่ห่อด้วย {data:{...}} และไฟล์ที่เป็น object ล้วน
      const data = (parsed && typeof parsed==='object' && parsed.data && typeof parsed.data==='object') ? parsed.data : parsed;
      const images = (parsed && typeof parsed==='object' && parsed.images && typeof parsed.images==='object') ? parsed.images : {};
      if(!data || typeof data !== 'object') throw new Error('รูปแบบไฟล์ไม่ถูกต้อง');
      const keys = Object.keys(data).filter(k=>k.startsWith('ld_'));
      if(!keys.length) throw new Error('ไม่พบข้อมูล Long Do POS ในไฟล์นี้');

      // ตรวจสอบไฟล์ก่อนนำเข้าจริง: ถ้าไฟล์สำรองเองก็ไม่ครบตั้งแต่ตอนส่งออก ให้แจ้งเตือนก่อน
      const fileManifest = buildBackupManifest(data);
      const expensesForCount = keys.includes('ld_expenses') ? JSON.parse(data['ld_expenses']) : [];
      addImageRowsToManifest(fileManifest, Object.keys(images), expensesForCount);
      if(!fileManifest.ok) {
        const proceedAnyway = confirm('⚠️ ไฟล์สำรองนี้มีข้อมูลไม่ครบตั้งแต่ตอนส่งออก (' +
          [...fileManifest.missingCore.map(backupLabelFor), ...fileManifest.corrupt.map(backupLabelFor)].join(', ') +
          ')\nต้องการนำเข้าต่อหรือไม่? (ข้อมูลส่วนที่ขาดจะไม่ถูกกู้คืน)');
        if(!proceedAnyway) { event.target.value=''; return; }
      }

      // ลบข้อมูลเดิมทั้งหมดก่อน (ป้องกันข้อมูลเก่าตกค้าง)
      for(let i=localStorage.length-1;i>=0;i--){
        const k = localStorage.key(i);
        if(k && k.startsWith('ld_')) localStorage.removeItem(k);
      }
      let writeFailed = false;
      keys.forEach(k=>{
        try { localStorage.setItem(k, data[k]); }
        catch(err) { writeFailed = true; console.error('import write failed for', k, err); }
      });

      // นำเข้ารูปภาพเข้า IndexedDB (ล้างของเก่าก่อน กันรูปเก่าตกค้างปนกับชุดใหม่)
      try {
        await ImgDB.clearAll();
        for(const [k,v] of Object.entries(images)) { if(v) await ImgDB.set(k, v); }
        await loadImageCache();
      } catch(err) { writeFailed = true; console.error('import images failed', err); }

      // ตรวจสอบอีกครั้งหลังเขียนจริงลงเครื่อง ว่าที่กู้คืนมาตรงกับที่ควรจะมีหรือไม่
      const restoredData = readRawLdData();
      const restoredManifest = buildBackupManifest(restoredData);
      const restoredImages = await readAllImages();
      addImageRowsToManifest(restoredManifest, Object.keys(restoredImages), DB.get('expenses'));
      if(writeFailed || !restoredManifest.ok) {
        showToast('⚠️ นำเข้าข้อมูลเสร็จ แต่พื้นที่จัดเก็บอาจไม่พอ ทำให้บางส่วนไม่ถูกบันทึก', 'error');
      } else {
        showToast('นำเข้าข้อมูลสำเร็จ ✅ ข้อมูลครบถ้วน กำลังโหลดใหม่...','success');
      }
      setTimeout(()=>location.reload(), 1600);
    }catch(err){
      console.error('importData error:', err);
      showToast('นำเข้าข้อมูลไม่สำเร็จ: '+err.message, 'error');
    }finally{
      event.target.value='';
    }
  };
  reader.onerror = function(){
    showToast('อ่านไฟล์ไม่สำเร็จ','error');
    event.target.value='';
  };
  reader.readAsText(file);
}

// ── SERVICE WORKER REGISTER ───────────────────────────────────
if('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(()=>{});
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data && e.data.type === 'update-ready') showToast('มีเวอร์ชันใหม่แล้ว — ปิดแอปแล้วเปิดใหม่เพื่ออัปเดต','success');
  });
}
// ── PWA: ปุ่มติดตั้งแอป (Android Chrome) ─────────────────────
let _deferredInstall = null;
function _isStandalone(){ return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone===true; }
function _showInstallButtons(show){ document.querySelectorAll('.btn-install-app').forEach(b=>b.style.display=show?'':'none'); }
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); _deferredInstall = e; if(!_isStandalone()) _showInstallButtons(true); });
window.addEventListener('appinstalled', () => { _deferredInstall = null; _showInstallButtons(false); showToast('ติดตั้งแอปเรียบร้อยแล้ว','success'); });
async function installApp(){
  if(!_deferredInstall){ showToast('เปิดเมนู ⋮ ของ Chrome แล้วเลือก "ติดตั้งแอป" หรือ "เพิ่มลงหน้าจอหลัก"','info'); return; }
  _deferredInstall.prompt();
  try { await _deferredInstall.userChoice; } catch(e) {}
  _deferredInstall = null; _showInstallButtons(false);
}

// Phase 6: staff snapshots, advertising attribution and inline total discounts.
let selectedSalesperson = null;
let preferredSalespersonId = "";
const money2 = n => Math.round((Number(n)+Number.EPSILON)*100)/100;
function safeStaffText(v) { return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function orderCommission(o) {
  if(o.status==='cancelled'||!o.salesperson) return 0;
  const rate = Math.max(0,Number(o.salesperson.rate)||0);
  // Discount is already included in total; subtract GP and allocated advertising once.
  const gp = getGpSettingsCached();
  const gpAmount = Number(o.gpAmount ?? (o.gpPct != null ? money2(o.total*o.gpPct/100) : getOrderGpAmount(o,gp)));
  const commissionBase = Math.max(0,money2(Number(o.total)-gpAmount-getOrderAdCost(o)));
  return money2(o.salesperson.commissionType==='pct' ? commissionBase*rate/100 : rate);
}
let _allExpCache = {ver:-1, val:null};
function getAllExpenses() {
  if (_allExpCache.ver === LD_VER) return _allExpCache.val.slice();
  const val = _buildAllExpenses();
  _allExpCache = {ver:LD_VER, val};
  return val.slice();
}
function _buildAllExpenses() {
  return [...DB.get('expenses'), ...DB.get('orders').filter(o=>o.status!=='cancelled'&&o.salesperson&&orderCommission(o)>0).map(o=>({
    id:'commission-'+o.id, date:o.date, name:'ค่าคอมมิชชั่น '+safeStaffText(o.salesperson.name),
    cat:'ค่าคอมมิชชั่นพนักงาน', amount:orderCommission(o), note:'ออเดอร์ #'+o.orderNo, automatic:true
  })), ...getCommissionExtras().map(x=>({
    id:'commission-extra-'+x.id, date:x.date, name:'Extra คอมมิชชั่นพิเศษ '+safeStaffText(x.staffName),
    cat:'ค่าคอมมิชชั่นพนักงาน', amount:x.amount, note:'Extra: '+safeStaffText(x.note||''), automatic:true
  }))];
}
// Extra (special) commission: manual per-employee bonus records {id,date,staffId,staffName,amount,note}
function getCommissionExtras(){ const v=DB.get('commissionExtras',[]); return Array.isArray(v)?v.filter(x=>x&&Number(x.amount)>0&&x.date):[]; }
function periodCommissionExtras(period,key){ return getCommissionExtras().filter(x=>dateMatchesPeriod(x.date,period,key)); }
function salesMetadata(total) {
  return {salesperson:selectedSalesperson?{...selectedSalesperson}:null, isAdvertisement:!!document.getElementById('posAdvertisement')?.checked};
}
function selectSalesperson(id) {
  if(!editingOrderId) preferredSalespersonId = id;
  if(selectedSalesperson&&String(selectedSalesperson.id)===id) return;
  const person=DB.get('salespeople').find(p=>String(p.id)===id&&!p.inactive);
  selectedSalesperson=person?{...person}:null;
}
function renderStaffControls() {
  const people=DB.get('salespeople');
  const select=document.getElementById('posSalesperson');
  const selectable=people.filter(p=>!p.inactive);
  if(selectedSalesperson&&!selectable.some(p=>p.id===selectedSalesperson.id)) selectable.push(selectedSalesperson);
  if(select) { select.innerHTML='<option value="">ไม่ระบุพนักงาน</option>'+selectable.map(p=>`<option value="${p.id}">${safeStaffText(p.name)}</option>`).join(''); select.value=selectedSalesperson?String(selectedSalesperson.id):''; }
  if(currentPage==='staff') renderEmployeePage();
  const list=document.getElementById('staffList');
  if(list) list.innerHTML='<table><thead><tr><th>ชื่อ</th><th>วิธีคิด</th><th>อัตรา</th><th></th></tr></thead><tbody>'+people.filter(p=>!p.inactive).map(p=>`<tr><td><input aria-label="ชื่อพนักงาน" value="${safeStaffText(p.name)}" onchange="updateSalesperson(${p.id},'name',this.value)"></td><td><select onchange="updateSalesperson(${p.id},'commissionType',this.value)"><option value="pct" ${p.commissionType==='pct'?'selected':''}>%</option><option value="thb" ${p.commissionType==='thb'?'selected':''}>บาท/ออเดอร์</option></select></td><td><input aria-label="อัตราคอมมิชชั่น" style="width:90px;" type="number" min="0" step="0.01" value="${p.rate}" onchange="updateSalesperson(${p.id},'rate',this.value)"></td><td><button class="btn btn-danger btn-sm" onclick="removeSalesperson(${p.id})">ลบพนักงาน</button></td></tr>`).join('')+'</tbody></table>';
}
function validStaffRate(type,rate) { return Number.isFinite(rate)&&rate>=0&&(type!=='pct'||rate<=100); }
function staffSaveFeedback(message, error=false) {
  const el=document.getElementById('staffSaveStatus');
  if(el) { el.textContent=message; el.style.color=error?'var(--red)':'var(--sage)'; }
  showToast(message,error?'error':'success');
}
function addSalesperson() {
  const button=document.getElementById('staffSaveButton');
  if(button) button.disabled=true;
  try {
    const name=document.getElementById('staffName').value.trim();
    const commissionType=document.getElementById('staffCommissionType').value;
    const rawRate=document.getElementById('staffCommissionRate').value.trim();
    const rate=Number(rawRate);
    if(!name) { staffSaveFeedback('กรุณากรอกชื่อพนักงาน',true); document.getElementById('staffName').focus(); return; }
    if(!['pct','thb'].includes(commissionType)||!rawRate||!validStaffRate(commissionType,rate)) {
      staffSaveFeedback('กรุณากรอกอัตราคอมมิชชั่นตั้งแต่ 0 ขึ้นไป (เปอร์เซ็นต์ไม่เกิน 100)',true); return;
    }
    const people=DB.get('salespeople',[]);
    if(!Array.isArray(people)) { staffSaveFeedback('ข้อมูลพนักงานเดิมมีรูปแบบไม่ถูกต้อง กรุณาสำรองข้อมูลก่อนตรวจสอบ',true); return; }
    const lastId=people.reduce((max,p)=>Number.isSafeInteger(Number(p.id))?Math.max(max,Number(p.id)):max,0);
    const person={id:Math.max(Date.now(),lastId+1),name,commissionType,rate:money2(rate)};
    const updated=[...people,person];
    if(!DB.set('salespeople',updated)) { staffSaveFeedback('บันทึกไม่สำเร็จ กรุณาตรวจสอบพื้นที่จัดเก็บหรือสิทธิ์ของเบราว์เซอร์',true); return; }
    const saved=DB.get('salespeople',[]);
    if(!Array.isArray(saved)||!saved.some(p=>p.id===person.id)) { staffSaveFeedback('ตรวจสอบข้อมูลหลังบันทึกไม่สำเร็จ กรุณาลองอีกครั้ง',true); return; }
    document.getElementById('staffName').value='';
    renderStaffControls();
    staffSaveFeedback('บันทึกพนักงาน “'+name+'” แล้ว — เลือกได้ในหน้าขาย');
  } catch(error) {
    console.error('Save salesperson failed',error);
    staffSaveFeedback('บันทึกพนักงานไม่สำเร็จ: '+(error.message||String(error)),true);
  } finally { if(button)button.disabled=false; }
}
function updateSalesperson(id,key,value) {
  const people=DB.get('salespeople'), p=people.find(p=>p.id===id);if(!p)return;
  const next={...p,[key]:key==='rate'?Number(value):String(value).trim()};
  if(!next.name||!validStaffRate(next.commissionType,next.rate)){showToast('ชื่อหรืออัตราไม่ถูกต้อง','error');renderStaffControls();return;}
  Object.assign(p,next);if(!DB.set('salespeople',people))return;
  if(!editingOrderId&&selectedSalesperson?.id===id)selectedSalesperson={...p};renderStaffControls();
}
function removeSalesperson(id) {
  if(!confirm('ลบพนักงานออกจากรายการขาย? ประวัติและค่าคอมมิชชั่นในออเดอร์เดิมยังคงอยู่'))return;
  const people=DB.get('salespeople');const p=people.find(p=>p.id===id);if(!p)return;p.inactive=true;
  if(!DB.set('salespeople',people))return;
  if(preferredSalespersonId===String(id))preferredSalespersonId='';
  if(!editingOrderId&&selectedSalesperson?.id===id)selectedSalesperson=null;renderStaffControls();
}
function renderStaffSummary(orders) {
  const groups=new Map();orders.forEach(o=>{const key=o.salesperson?.id??'none';if(!groups.has(key))groups.set(key,{name:o.salesperson?.name||'ไม่ระบุพนักงาน',count:0,ads:0,total:0,commission:0});const g=groups.get(key);g.count++;g.ads+=o.isAdvertisement?1:0;g.total+=orderNetSales(o);g.commission+=orderCommission(o);});
  const el=document.getElementById('staffSalesSummary');if(el)el.innerHTML=[...groups.values()].map(g=>`<tr><td>${safeStaffText(g.name)}</td><td>${g.count}</td><td>${g.ads}</td><td>฿${money2(g.total).toLocaleString()}</td><td>฿${money2(g.commission).toLocaleString()}</td></tr>`).join('')||'<tr><td colspan="5">ไม่มีข้อมูล</td></tr>';
}
function updateOrderDiscount(id,value) {
  const orders=DB.get('orders'), o=orders.find(o=>o.id===id);if(!o||o.status==='cancelled')return;
  const discount=Number(value), subtotal=Number(o.subtotal??o.items.reduce((s,i)=>s+i.total,0));
  if(!Number.isFinite(discount)||discount<0||discount>subtotal){showToast('ส่วนลดต้องอยู่ระหว่าง 0 และยอดก่อนส่วนลด','error');renderOrdersTable();return;}
  const oldTotal=o.total;o.discount=money2(discount);o.total=money2(subtotal-o.discount);o.subtotal=subtotal;
  // Preserve the original GP rate, including estimated legacy rates, on this edit.
  o.gpPct=Number(o.gpPct??DB.get('gpSettings',{} )[o.type]??0);
  o.gpAmount=money2(o.total*o.gpPct/100);o.netRevenue=money2(o.total-o.gpAmount);o.profit=money2(o.total-(o.cost||0));
  if(o.payMethod==='cash')o.change=money2(Math.max(0,(o.received||0)-o.total));else{o.received=o.total;o.change=0;}
  if(!DB.set('orders',orders)){renderOrdersTable();return;}
  if(o.customer){const customers=DB.get('customers'),c=customers.find(c=>c.id===o.customer.id);if(c){c.total=money2((c.total||0)+o.total-oldTotal);DB.set('customers',customers);}}
  if(editingOrderId===id){editingOrderId=null;editingOrderOriginal=null;clearCart();document.getElementById('editOrderBanner').style.display='none';}
  renderOrdersTable();showToast('บันทึกส่วนลดและคำนวณยอดใหม่แล้ว','success');
}

// Phase 7 — image extraction is read-only until explicit review and confirmation.
let aiDraft=null, aiImageData='', aiImageHash='', aiBusy=false, aiImageGeneration=0;
function aiMessage(text,error=false){const el=document.getElementById('aiImportStatus');el.textContent=text;el.style.color=error?'var(--red)':'var(--sage)';}
function normalizeAIName(name){return String(name||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();}
function aiCustomerCandidates(name,phone,customers=DB.get('customers')) {
  const n=normalizeAIName(name),p=String(phone||'').replace(/\D/g,'');
  const byName=customers.filter(c=>n&&normalizeAIName(c.name)===n);
  // A phone is used to narrow identical names only; never attach to a differently named person silently.
  const exactPhone=byName.filter(c=>p&&String(c.phone||'').replace(/\D/g,'')===p);
  return exactPhone.length?exactPhone:byName;
}
function loadAIConnection(){document.getElementById('aiEndpoint').value=DB.get('aiConnection',{}).endpoint||'';document.getElementById('aiAccessToken').value=sessionStorage.getItem('ld_aiAccessToken')||'';}
function saveAIConnection(){
  try {const endpoint=document.getElementById('aiEndpoint').value.trim();const url=new URL(endpoint);
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('URL ต้องเป็น HTTPS และไม่มีรหัสหรือพารามิเตอร์');
    const token=document.getElementById('aiAccessToken').value.trim();if(!token)throw Error('กรอกรหัสเชื่อมต่อ AI');
    if(!DB.set('aiConnection',{endpoint}))return;sessionStorage.setItem('ld_aiAccessToken',token);document.getElementById('aiConnectionStatus').textContent='บันทึกการเชื่อมต่อแล้ว';showToast('บันทึกการเชื่อมต่อแล้ว','success');
  }catch(e){document.getElementById('aiConnectionStatus').textContent=e.message;}
}
function openAIImport(){
  if(aiBusy){openModal('aiImportModal');return;}
  aiDraft=null;aiImageData='';aiImageHash='';aiImageGeneration++;
  document.getElementById('aiImageFile').value='';document.getElementById('aiImagePreview').style.display='none';document.getElementById('aiOrderReview').style.display='none';document.getElementById('aiOrderConfirmed').checked=false;aiMessage('เลือกภาพหนึ่งออเดอร์ แล้วกดให้ GPT อ่านภาพ');openModal('aiImportModal');
}
async function selectAIImage(file){
  if(aiBusy)return;
  const generation=++aiImageGeneration;aiDraft=null;aiImageData='';aiImageHash='';document.getElementById('aiOrderReview').style.display='none';document.getElementById('aiImagePreview').style.display='none';
  if(!file)return;
  try{if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>6*1024*1024)throw Error('ใช้ไฟล์ JPG, PNG หรือ WEBP ขนาดไม่เกิน 6 MB');
    const bytes=await file.arrayBuffer();const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('อ่านไฟล์ภาพไม่ได้'));reader.readAsDataURL(file);});
    if(generation!==aiImageGeneration)return;aiImageHash=hash;aiImageData=data;const preview=document.getElementById('aiImagePreview');preview.src=data;preview.style.display='block';aiMessage('ภาพพร้อมอ่าน');
  }catch(e){if(generation===aiImageGeneration)aiMessage(e.message,true);}
}
async function readAIImage(){
  if(aiBusy)return;
  try{if(!aiImageData)throw Error('เลือกภาพและรอโหลดให้เสร็จก่อน');const endpoint=DB.get('aiConnection',{}).endpoint,token=sessionStorage.getItem('ld_aiAccessToken');if(!endpoint||!token)throw Error('ไปตั้งค่าระบบเพื่อบันทึก URL และรหัสเชื่อมต่อ AI ก่อน');
    if(DB.get('orders').some(o=>o.importHash===aiImageHash))throw Error('ภาพนี้ถูกบันทึกเป็นออเดอร์แล้ว');
    aiBusy=true;document.getElementById('aiReadButton').disabled=true;document.getElementById('aiImageFile').disabled=true;document.getElementById('aiOrderReview').style.display='none';aiMessage('GPT กำลังอ่านภาพ…');
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-pos-import-token':token},body:JSON.stringify({image:aiImageData}),signal:AbortSignal.timeout(100000)});
    const data=await response.json();if(!response.ok)throw Error(data.error||'อ่านภาพไม่สำเร็จ');
    if(!data.order||!Array.isArray(data.order.items)||!data.order.items.length)throw Error('ไม่พบรายการสินค้า');
    aiDraft=data.order;renderAIReview();
  }catch(e){aiMessage(e.message||'เชื่อมต่อไม่ได้ กรุณาตรวจ URL และการติดตั้งฟังก์ชัน',true);}
  finally{aiBusy=false;document.getElementById('aiReadButton').disabled=false;document.getElementById('aiImageFile').disabled=false;}
}
function matchAICustomer(){
  const name=document.getElementById('aiCustomerName').value,phone=document.getElementById('aiCustomerPhone').value;
  const matches=aiCustomerCandidates(name,phone),select=document.getElementById('aiCustomerMatch');
  select.innerHTML=matches.length?(matches.length>1?'<option value="">ชื่อซ้ำ กรุณาเลือกลูกค้า</option>':'')+matches.map(c=>`<option value="${c.id}">${safeStaffText(c.name)} · ${safeStaffText(c.phone||'ไม่ระบุโทร')} · #${c.id}</option>`).join(''):'<option value="new">สร้างลูกค้าใหม่ตามชื่อที่กรอก</option>';
  document.getElementById('aiCustomerHint').textContent=matches.length===1?'พบลูกค้าเดิม ใช้ข้อมูลเดิมโดยไม่เปลี่ยนชื่อหรือเบอร์':matches.length>1?'พบชื่อซ้ำ ต้องเลือกคนที่ถูกต้องก่อนบันทึก':'ยังไม่พบชื่อเดียวกัน จะสร้างลูกค้าใหม่เมื่อยืนยัน';
}
function renderAIReview(){
  const d=aiDraft;const fields={aiCustomerName:d.customerName||'',aiCustomerPhone:d.customerPhone||'',aiOrderRef:d.reference||'',aiOrderChannel:d.channel||'',aiOrderDate:d.date||'',aiOrderTime:(d.time||'').slice(0,5),aiOrderDiscount:d.discount??'',aiOrderNotes:d.notes||'',aiOrderPay:''};
  Object.entries(fields).forEach(([id,value])=>document.getElementById(id).value=value);
  document.getElementById('aiOrderConfirmed').checked=false;document.getElementById('aiOrderAd').checked=false;
  document.getElementById('aiOrderStaff').innerHTML='<option value="">ไม่ระบุพนักงาน</option>'+DB.get('salespeople').filter(p=>!p.inactive).map(p=>`<option value="${p.id}">${safeStaffText(p.name)}</option>`).join('');
  const menus=DB.get('menus');d.items=d.items.map(i=>{const matches=menus.filter(m=>normalizeAIName(m.name)===normalizeAIName(i.name));return {...i,menuId:matches.length===1?String(matches[0].id):'',unitPrice:i.unitPrice??(i.lineTotal!=null&&i.quantity>0?money2(i.lineTotal/i.quantity):null)};});
  matchAICustomer();renderAIItems();setAIGpDefault();document.getElementById('aiOrderReview').style.display='block';
  aiMessage('อ่านแล้ว กรุณาตรวจข้อมูลก่อนบันทึก\n'+(d.warnings||[]).join('\n')+'\nช่องที่ภาพไม่ระบุจะเว้นว่าง ต้องยืนยันวันที่ เวลา ช่องทางและส่วนลดเอง');
}
function renderAIItems(){const menus=DB.get('menus');document.getElementById('aiReviewItems').innerHTML=aiDraft.items.map((i,n)=>`<tr><td>${safeStaffText(i.name)}</td><td><select class="form-control" onchange="changeAIMenu(${n},this.value)"><option value="">เลือกเมนู</option>${menus.map(m=>`<option value="${m.id}" ${String(m.id)===i.menuId?'selected':''}>${safeStaffText(m.name)}</option>`).join('')}</select></td><td><input style="width:70px;" type="number" min="1" step="1" value="${i.quantity}" onchange="updateAIItem(${n},'quantity',this.value)"></td><td><input style="width:90px;" type="number" min="0" step="0.01" value="${i.unitPrice??''}" onchange="updateAIItem(${n},'unitPrice',this.value)"></td><td><input value="${safeStaffText(i.notes||'')}" onchange="updateAIItem(${n},'notes',this.value)"></td><td><button class="btn btn-danger btn-sm" type="button" onclick="removeAIItem(${n})">ลบ</button></td></tr>`).join('');updateAIReviewTotals();}
function changeAIMenu(n,id){aiDraft.items[n].menuId=id;const m=DB.get('menus').find(m=>String(m.id)===id);if(m&&aiDraft.items[n].unitPrice==null){const ch=document.getElementById('aiOrderChannel').value;aiDraft.items[n].unitPrice=m[ch==='grab'?'p2':ch==='lineman'?'p3':'p1']??m.p1;renderAIItems();}document.getElementById('aiOrderConfirmed').checked=false;updateAIReviewTotals();}
function updateAIItem(n,key,value){aiDraft.items[n][key]=key==='notes'?value:value===''?null:Number(value);document.getElementById('aiOrderConfirmed').checked=false;updateAIReviewTotals();}
function removeAIItem(n){aiDraft.items.splice(n,1);document.getElementById('aiOrderConfirmed').checked=false;renderAIItems();}
function addAIReviewItem(){aiDraft.items.push({name:'รายการเพิ่มเติม',menuId:'',quantity:1,unitPrice:null,notes:''});document.getElementById('aiOrderConfirmed').checked=false;renderAIItems();}
function setAIGpDefault(){const ch=document.getElementById('aiOrderChannel').value;document.getElementById('aiOrderGp').value=ch?(DB.get('gpSettings',{instore:0,grab:32.1,lineman:32.1})[ch]??0):'';updateAIReviewTotals();}
function updateAIReviewTotals(){if(!aiDraft)return;const subtotal=money2(aiDraft.items.reduce((s,i)=>s+(Number(i.quantity)||0)*(Number(i.unitPrice)||0),0));const discount=Number(document.getElementById('aiOrderDiscount').value)||0,total=money2(subtotal-discount),gp=money2(total*(Number(document.getElementById('aiOrderGp').value)||0)/100);document.getElementById('aiReviewTotals').textContent=`รวมสินค้า ฿${subtotal} · ส่วนลด ฿${discount} · ยอดขาย ฿${total}\nGP ฿${gp} · ร้านได้รับ ฿${money2(total-gp)}`+(aiDraft.total!=null?`\nยอดรวมที่อ่านจากภาพ ฿${aiDraft.total}${Math.abs(aiDraft.total-total)>0.01?' — ไม่ตรงกัน กรุณาตรวจและแก้ไขก่อนยืนยัน':''}`:'\nภาพไม่ระบุยอดรวม กรุณาตรวจยอดที่คำนวณ');}
function aiReviewValues(){return Object.fromEntries(['aiCustomerName','aiCustomerPhone','aiCustomerMatch','aiOrderRef','aiOrderChannel','aiOrderDate','aiOrderTime','aiOrderGp','aiOrderStaff','aiOrderPay','aiOrderDiscount','aiOrderNotes'].map(id=>[id,document.getElementById(id).value]));}
function buildAIOrder(d,v,hash,orders,customers,menus,people,seq){
  const name=v.aiCustomerName.trim();if(!name)throw Error('กรอกชื่อลูกค้าก่อนบันทึก');
  if(!['instore','grab','lineman'].includes(v.aiOrderChannel))throw Error('เลือกช่องทางขาย');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v.aiOrderDate)||Number.isNaN(Date.parse(v.aiOrderDate))||new Date(v.aiOrderDate).toISOString().slice(0,10)!==v.aiOrderDate||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.aiOrderTime))throw Error('ระบุวันที่และเวลาออเดอร์ให้ถูกต้อง');
  const discount=Number(v.aiOrderDiscount),gpPct=Number(v.aiOrderGp);if(v.aiOrderDiscount===''||v.aiOrderGp===''||!Number.isFinite(discount)||discount<0||!Number.isFinite(gpPct)||gpPct<0||gpPct>100)throw Error('ระบุส่วนลดและ GP ให้ถูกต้อง (ไม่มีส่วนลดให้กรอก 0)');
  if(!['platform','qr','cash'].includes(v.aiOrderPay))throw Error('เลือกวิธีรับชำระ');
  const ref=v.aiOrderRef.trim();if(orders.some(o=>(hash&&o.importHash===hash)||(ref&&o.type===v.aiOrderChannel&&normalizeAIName(o.refNo)===normalizeAIName(ref))))throw Error('ภาพหรือเลขอ้างอิงนี้มีออเดอร์อยู่แล้ว');
  if(!d.items.length)throw Error('ต้องมีสินค้าอย่างน้อยหนึ่งรายการ');
  const items=d.items.map(i=>{const m=menus.find(m=>String(m.id)===i.menuId);if(!m)throw Error('เลือกเมนูใน POS ให้ครบ');if(!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>1000||i.unitPrice==null||!Number.isFinite(i.unitPrice)||i.unitPrice<0)throw Error('จำนวนและราคาสินค้าไม่ถูกต้อง');return {id:m.id,name:m.name,icon:m.icon||'🥤',qty:i.quantity,price:money2(i.unitPrice),total:money2(i.unitPrice*i.quantity),cost:Number(m.cost)||0,addons:[],note:i.notes||'',customPrice:money2(i.unitPrice),itemDiscount:0,itemDiscountType:'thb'};});
  const subtotal=money2(items.reduce((s,i)=>s+i.total,0));if(discount>subtotal)throw Error('ส่วนลดเกินยอดสินค้า');const total=money2(subtotal-discount),gpAmount=money2(total*gpPct/100),cost=money2(items.reduce((s,i)=>s+i.cost*i.qty,0));
  const matches=aiCustomerCandidates(name,v.aiCustomerPhone,customers);let customer;
  if(matches.length){customer=matches.find(c=>String(c.id)===v.aiCustomerMatch);if(!customer)throw Error('ข้อมูลลูกค้าเปลี่ยนหรือมีชื่อซ้ำ กรุณาเลือกลูกค้าใหม่');customer={...customer};}
  else{if(v.aiCustomerMatch!=='new')throw Error('ตรวจข้อมูลลูกค้าใหม่อีกครั้ง');customer={id:Math.max(0,...customers.map(c=>Number(c.id)||0))+1,name,phone:v.aiCustomerPhone.trim(),type:DB.get('customerTypes')[0]?.id??1,total:0,lastOrder:null};}
  customer.total=money2((Number(customer.total)||0)+total);customer.lastOrder=!customer.lastOrder||v.aiOrderDate>customer.lastOrder?v.aiOrderDate:customer.lastOrder;
  const staff=v.aiOrderStaff?people.find(p=>String(p.id)===v.aiOrderStaff&&!p.inactive):null;if(v.aiOrderStaff&&!staff)throw Error('พนักงานถูกลบแล้ว กรุณาเลือกใหม่');
  const id=Math.max(Number(seq)||1000001,...orders.map(o=>(Number(o.id)||0)+1));
  return {customer,order:{id,orderNo:String(id).padStart(7,'0'),date:v.aiOrderDate,time:v.aiOrderTime+':00',type:v.aiOrderChannel,refNo:ref,customer:{id:customer.id,name:customer.name},items,subtotal,discount:money2(discount),total,cost,profit:money2(total-cost),gpPct,gpAmount,netRevenue:money2(total-gpAmount),salesperson:staff?{...staff}:null,isAdvertisement:!!v.advertisement,payMethod:v.aiOrderPay,received:total,change:0,status:'completed',promoIds:[],importHash:hash,importSource:'openai-image',importNotes:v.aiOrderNotes||''}};
}
// Commit local records together; send sync only after all local writes succeed.
function commitAIImport(records){const old=new Map(Object.keys(records).map(k=>[k,localStorage.getItem('ld_'+k)]));try{for(const [k,value] of Object.entries(records))localStorage.setItem('ld_'+k,JSON.stringify(value));}catch(e){for(const [k,value] of old){try{if(value===null)localStorage.removeItem('ld_'+k);else localStorage.setItem('ld_'+k,value);}catch{}}throw Error('บันทึกไม่สำเร็จ กรุณาตรวจพื้นที่จัดเก็บและสำรองข้อมูล');}for(const [k,value] of Object.entries(records)){if(typeof SyncEngine!=='undefined'){try{SyncEngine.onSet(k,value);}catch(e){console.error('AI import sync queued error',e);}}}}
async function saveAIReviewedOrder(){if(aiBusy)return;const button=document.getElementById('aiSaveOrderButton');try{if(!aiDraft||!document.getElementById('aiOrderConfirmed').checked)throw Error('ตรวจข้อมูลและติ๊กยืนยันขายสำเร็จก่อนบันทึก');aiBusy=true;button.disabled=true;
  const perform=()=>{const orders=DB.get('orders'),customers=DB.get('customers'),v=aiReviewValues();v.advertisement=document.getElementById('aiOrderAd').checked;const {order,customer}=buildAIOrder(aiDraft,v,aiImageHash,orders,customers,DB.get('menus'),DB.get('salespeople'),DB.get('orderSeq',1000001));const updated=customers.filter(c=>c.id!==customer.id);updated.push(customer);commitAIImport({customers:updated,orders:[...orders,order],orderSeq:order.id+1});return order;};
  const order=navigator.locks?await navigator.locks.request('longdo-ai-import',perform):perform();
  aiDraft=null;aiImageData='';aiImageHash='';closeModal('aiImportModal');showPage('orders');showToast('บันทึกออเดอร์ #'+order.orderNo+' และยอดลูกค้าแล้ว','success');
}catch(e){aiMessage(e.message,true);if(/ลูกค้า/.test(e.message))matchAICustomer();}finally{aiBusy=false;button.disabled=false;}}

// Phase 8: advertising is a revenue deduction, not an operating expense.
function adChannelLabel(ch){return {instore:'หน้าร้าน',grab:'Grab',lineman:'LINE MAN'}[ch]||ch;}
function orderAfterGp(o,gp=getGpSettingsCached()){
  const fee=Number(o.gpAmount??(o.gpPct!=null?money2(o.total*o.gpPct/100):getOrderGpAmount(o,gp)));
  return money2(Number(o.total)-fee);
}
function buildAdAllocation(orders,ads,gp){
  const allocations=new Map(),groups=new Map();
  ads.forEach(a=>{const key=a.date+'|'+a.channel;groups.set(key,(groups.get(key)||0)+Math.round(Number(a.amount)*100));});
  const unallocated=[];
  for(const [key,cents] of groups){
    const [date,channel]=key.split('|');
    const eligible=orders.filter(o=>o.date===date&&(o.type||'instore')===channel&&o.status!=='cancelled'&&o.isAdvertisement).map(o=>({id:o.id,base:Math.max(0,Math.round(orderAfterGp(o,gp)*100))})).filter(o=>o.base>0).sort((a,b)=>Number(a.id)-Number(b.id));
    const baseTotal=eligible.reduce((s,o)=>s+o.base,0);
    if(!baseTotal){unallocated.push({date,channel,amount:cents/100});continue;}
    const parts=eligible.map(o=>{const exact=cents*o.base/baseTotal;return {...o,cents:Math.floor(exact),remainder:exact-Math.floor(exact)};});
    let leftover=cents-parts.reduce((s,o)=>s+o.cents,0);const ranked=parts.slice().sort((a,b)=>b.remainder-a.remainder||Number(a.id)-Number(b.id));
    for(let n=0;n<leftover;n++)ranked[n%ranked.length].cents++;
    parts.forEach(o=>allocations.set(o.id,o.cents/100));
  }
  return {allocations,unallocated};
}
let adAllocationCache={signature:null,result:null};
function getAdAllocation(){const signature=LD_VER;if(signature!==adAllocationCache.signature){adAllocationCache={signature,result:buildAdAllocation(DB.get('orders'),DB.get('adExpenses'),DB.get('gpSettings',{instore:0,grab:32.1,lineman:32.1}))};}return adAllocationCache.result;}
function getOrderAdCost(o){return getAdAllocation().allocations.get(o.id)||0;}
function orderNetSales(o){return money2(orderAfterGp(o)-getOrderAdCost(o));}
function getPeriodAds(period,key){return DB.get('adExpenses').filter(a=>dateMatchesPeriod(a.date,period,key));}
let editingAdId=null;
function openAdExpense(id=null){const a=id==null?null:DB.get('adExpenses').find(a=>a.id===id);editingAdId=a?.id??null;document.getElementById('adDate').value=a?.date||today();document.getElementById('adChannel').value=a?.channel||'grab';document.getElementById('adKind').value=a?.kind||'advertisement';document.getElementById('adName').value=a?.name||'';document.getElementById('adAmount').value=a?.amount??'';document.getElementById('adNote').value=a?.note||'';document.getElementById('adSaveStatus').textContent='';openModal('adExpenseModal');}
function saveAdExpense(){
  try{const kind=document.getElementById('adKind').value,date=document.getElementById('adDate').value,channel=document.getElementById('adChannel').value,name=document.getElementById('adName').value.trim(),raw=document.getElementById('adAmount').value,amount=Number(raw),note=document.getElementById('adNote').value.trim();
    if(!['advertisement','campaign'].includes(kind)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||!['instore','grab','lineman'].includes(channel)||!name||raw===''||!Number.isFinite(amount)||money2(amount)<=0)throw Error('กรอกวันที่ ช่องทาง ชื่อรายการ และจำนวนเงินมากกว่า 0 ให้ครบ');
    const rows=DB.get('adExpenses'),id=editingAdId??Math.max(Date.now(),...rows.map(a=>Number(a.id)+1));const entry={id,date,channel,kind,name,amount:money2(amount),note};
    if(editingAdId!=null&&!rows.some(a=>a.id===editingAdId))throw Error('รายการนี้ถูกลบแล้ว กรุณาเปิดใหม่');
    const next=editingAdId==null?[...rows,entry]:rows.map(a=>a.id===id?entry:a);if(!DB.set('adExpenses',next))return;
    closeModal('adExpenseModal');renderExpTable();showToast('บันทึกค่าโฆษณา + แคมเปญและคำนวณค่าคอมมิชชั่นใหม่แล้ว','success');
  }catch(e){document.getElementById('adSaveStatus').textContent=e.message;}
}
function deleteAdExpense(id){if(!confirm('ลบค่าโฆษณา + แคมเปญรายการนี้? ยอดขายสุทธิและคอมมิชชั่นจะคำนวณใหม่'))return;if(DB.set('adExpenses',DB.get('adExpenses').filter(a=>a.id!==id)))renderExpTable();}
function renderAdExpenses(period,key){
  const ads=key?getPeriodAds(period,key):DB.get('adExpenses');const total=money2(ads.reduce((s,a)=>s+a.amount,0));
  const missing=getAdAllocation().unallocated.filter(a=>!key||dateMatchesPeriod(a.date,period,key));
  document.getElementById('adPeriodTotal').textContent=`ค่าโฆษณา + แคมเปญรวม ฿${total.toLocaleString()} — แยกจากรายจ่ายทั่วไป`;
  document.getElementById('adAllocationNote').textContent=missing.length?'ยังไม่มีออเดอร์โฆษณาที่มียอดหลัง GP เป็นบวกสำหรับ: '+missing.map(a=>`${a.date} ${adChannelLabel(a.channel)} ฿${a.amount}`).join(', ')+' ค่าโฆษณา + แคมเปญยังคงหักจากยอดสุทธิรวม แต่ยังไม่แบ่งให้พนักงาน':'';
  document.getElementById('adExpenseTable').innerHTML=ads.slice().sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id).map(a=>`<tr><td>${a.date}</td><td>${a.kind==='campaign'?'แคมเปญ':'โฆษณา'}</td><td>${safeStaffText(a.name)}</td><td>${adChannelLabel(a.channel)}</td><td>฿${a.amount.toLocaleString()}</td><td>${safeStaffText(a.note||'—')}</td><td><button class="btn btn-ghost btn-sm" onclick="openAdExpense(${a.id})">แก้ไข</button> <button class="btn btn-danger btn-sm" onclick="deleteAdExpense(${a.id})">ลบ</button></td></tr>`).join('')||'<tr><td colspan="7">ไม่มีค่าโฆษณา + แคมเปญหรือแคมเปญ</td></tr>';
}

// Employee reporting and printable commission slips. Financial totals remain derived.
function employeePeriodBounds(period,key){
  if(period==='custom') return String(key).split('|');
  if(period==='day') return [key,key];
  if(period==='month'){const [y,m]=key.split('-').map(Number);return [key+'-01',key+'-'+String(new Date(y,m,0).getDate()).padStart(2,'0')];}
  return [key+'-01-01',key+'-12-31'];
}
function employeeReportData(period,key,selected='all'){
  const people=new Map(DB.get('salespeople').map(p=>[String(p.id),p]));
  const groups=new Map();
  people.forEach((p,id)=>{if(!p.inactive||selected===id)groups.set(id,{id,name:p.name,inactive:!!p.inactive,count:0,sales:0,gp:0,ads:0,net:0,commission:0,extra:0});});
  const orders=getFilteredOrders(period,key).filter(o=>o.salesperson&& (selected==='all'||String(o.salesperson.id)===selected));
  orders.forEach(o=>{const id=String(o.salesperson.id);if(!groups.has(id))groups.set(id,{id,name:people.get(id)?.name||o.salesperson.name,inactive:!!people.get(id)?.inactive,count:0,sales:0,gp:0,ads:0,net:0,commission:0,extra:0});const g=groups.get(id);g.count++;g.sales+=Number(o.total);g.gp+=money2(Number(o.total)-orderAfterGp(o));g.ads+=getOrderAdCost(o);g.net+=orderNetSales(o);g.commission+=orderCommission(o);});
  const extras=periodCommissionExtras(period,key).filter(x=>selected==='all'||String(x.staffId)===selected);
  extras.forEach(x=>{const id=String(x.staffId);if(!groups.has(id))groups.set(id,{id,name:people.get(id)?.name||x.staffName,inactive:!!people.get(id)?.inactive,count:0,sales:0,gp:0,ads:0,net:0,commission:0,extra:0});groups.get(id).extra+=Number(x.amount);});
  const rows=[...groups.values()].filter(g=>selected==='all'||g.id===selected).map(g=>{['sales','gp','ads','net','commission','extra'].forEach(k=>g[k]=money2(g[k]));g.total=money2(g.commission+g.extra);return g;});
  const totals=rows.reduce((s,g)=>{['count','sales','gp','ads','net','commission','extra','total'].forEach(k=>s[k]+=g[k]);return s;},{count:0,sales:0,gp:0,ads:0,net:0,commission:0,extra:0,total:0});
  ['sales','gp','ads','net','commission','extra','total'].forEach(k=>totals[k]=money2(totals[k]));return {rows,orders,extras,totals,bounds:employeePeriodBounds(period,key)};
}
function switchStaffPeriod(period,button){reportPeriod.staff=period;document.getElementById('page-staff').querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));button.classList.add('active');renderEmployeePage();}
let employeeVisibleRows=[],employeeSlipDraft=null;
function renderEmployeePage(){
  const period=reportPeriod.staff||'day',key=syncPeriodPickers('employee',period,false),select=document.getElementById('employeeFilter');
  const selected=select.value||'all',people=new Map(DB.get('salespeople').map(p=>[String(p.id),p]));
  DB.get('orders').forEach(o=>{if(o.salesperson&&!people.has(String(o.salesperson.id)))people.set(String(o.salesperson.id),{...o.salesperson,inactive:true});});
  select.innerHTML='<option value="all">พนักงานทั้งหมด</option>'+[...people.values()].map(p=>`<option value="${safeStaffText(String(p.id))}">${safeStaffText(p.name)}${p.inactive?' (ประวัติ)':''}</option>`).join('');select.value=people.has(selected)?selected:'all';
  const data=employeeReportData(period,key,select.value);employeeVisibleRows=data.rows;
  document.getElementById('employeePeriodLabel').textContent=`ช่วงวันที่คำนวณ: ${data.bounds[0]} ถึง ${data.bounds[1]}`;
  document.getElementById('employeeStats').innerHTML=[['ออเดอร์',data.totals.count],['ยอดขายหลังส่วนลด',data.totals.sales],['ยอดขายสุทธิ',data.totals.net],['ค่าคอมมิชชั่นรวม (รวม Extra ฿'+data.totals.extra.toLocaleString()+')',data.totals.total]].map(([label,value],i)=>`<div class="stat-card"><div class="stat-label">${label}</div><div class="stat-value">${i?'฿':''}${value.toLocaleString()}</div></div>`).join('');
  document.getElementById('employeeSummary').innerHTML=data.rows.map((g,i)=>`<tr><td>${safeStaffText(g.name)}${g.inactive?' (ประวัติ)':''}</td><td>${g.count}</td>${['sales','gp','ads','net','commission','extra'].map(k=>`<td>฿${g[k].toLocaleString()}</td>`).join('')}<td><b>฿${g.total.toLocaleString()}</b></td><td><button class="btn btn-ghost btn-sm" onclick="openEmployeeSlip(${i})">สลิปจ่ายเงิน</button></td></tr>`).join('')||'<tr><td colspan="10">ไม่มีพนักงานในช่วงที่เลือก</td></tr>';
  renderCommissionExtraList(data.extras);renderExtraStaffSelect();
  document.getElementById('employeeOrders').innerHTML=data.orders.slice().sort((a,b)=>b.date.localeCompare(a.date)||Number(b.id)-Number(a.id)).map(o=>`<tr><td>#${safeStaffText(String(o.orderNo||o.id))}</td><td>${safeStaffText(o.date)}</td><td>${safeStaffText(o.salesperson.name)}</td><td>${adChannelLabel(o.type||'instore')}</td><td>฿${money2(o.total).toLocaleString()}</td><td>฿${orderNetSales(o).toLocaleString()}</td><td>฿${orderCommission(o).toLocaleString()}</td></tr>`).join('')||'<tr><td colspan="7">ไม่มีออเดอร์</td></tr>';
  const unmatched=getAdAllocation().unallocated.filter(a=>dateMatchesPeriod(a.date,period,key)).reduce((s,a)=>s+a.amount,0);
  document.getElementById('employeeAllocationNote').textContent='ยอดในหน้านี้รวมเฉพาะออเดอร์ที่ระบุพนักงาน ออเดอร์ยกเลิกไม่รวม'+(unmatched>0?` • ค่าโฆษณา + แคมเปญ ฿${money2(unmatched).toLocaleString()} ยังไม่มีออเดอร์สำหรับแบ่ง จึงยังไม่หักฐานคอมมิชชั่น`: '');
}
function openEmployeeSlip(index){
  const g=employeeVisibleRows[index];if(!g)return;
  const period=reportPeriod.staff||'day',key=syncPeriodPickers('employee',period,false),data=employeeReportData(period,key,g.id),row=data.rows.find(r=>r.id===g.id);if(!row)return;
  employeeSlipDraft={...row,extras:data.extras.filter(x=>String(x.staffId)===String(row.id)).map(x=>({date:x.date,amount:Number(x.amount),note:x.note||''})),bounds:data.bounds.slice(),orders:data.orders.map(o=>({number:o.orderNo||o.id,date:o.date,itemCount:(o.items||[]).reduce((sum,i)=>sum+(Number(i.qty)||0),0),net:orderNetSales(o),commission:orderCommission(o),rate:Number(o.salesperson.rate)||0,commissionType:o.salesperson.commissionType}))};
  document.getElementById('employeeSlipSummary').textContent=`${row.name} • ${data.bounds[0]} ถึง ${data.bounds[1]} • ${row.count} ออเดอร์ • ค่าคอมมิชชั่น ฿${row.commission.toLocaleString()} + Extra ฿${row.extra.toLocaleString()} = ฿${row.total.toLocaleString()}`;
  const payerSelect=document.getElementById('employeeSlipPayer'),previousPayer=payerSelect.value;
  const payerNames=[...new Set(DB.get('salespeople').filter(p=>!p.inactive).map(p=>p.name))];
  payerSelect.innerHTML='<option value="">เลือกผู้จ่าย</option>'+payerNames.map(name=>`<option value="${safeStaffText(name)}">${safeStaffText(name)}</option>`).join('');
  payerSelect.value=payerNames.includes(previousPayer)?previousPayer:'';
  document.getElementById('employeeSlipDate').value=today();document.getElementById('employeeSlipNote').value='';openModal('employeeSlipModal');
}
function employeeSlipHtml(d,form,shop){
  const dailyCounts=new Map();(d.orders||[]).forEach(o=>{if(!dailyCounts.has(o.date))dailyCounts.set(o.date,{count:0,items:0,net:0,commission:0});const g=dailyCounts.get(o.date);g.count++;g.items+=Number(o.itemCount)||0;g.net+=Number(o.net)||0;g.commission+=Number(o.commission)||0;});
  const dailyRows=[...dailyCounts].sort(([a],[b])=>a.localeCompare(b));
  const esc=v=>safeStaffText(String(v??''));const baht=n=>'฿'+money2(n).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2});
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>สลิปค่าคอมมิชชั่น ${esc(d.name)}</title><style>body{font-family:Tahoma,Arial,sans-serif;color:#222;margin:32px;line-height:1.6}main{max-width:800px;margin:auto}h1{font-size:23px}table{width:100%;border-collapse:collapse;margin:18px 0}td,th{padding:9px;border-bottom:1px solid #ddd;text-align:left}th{background:#f4f4f4}tr{break-inside:avoid}.amount{font-size:22px;font-weight:bold;background:#f4f4f4;padding:16px}.signatures{display:flex;justify-content:space-between;margin-top:60px;gap:30px}.toolbar{text-align:right}@page{size:A4;margin:15mm}@media print{body{margin:0}.toolbar{display:none}thead{display:table-header-group}}</style></head><body><main><div class="toolbar"><button onclick="window.print()">พิมพ์ / บันทึก PDF</button></div><h1>สลิปจ่ายค่าคอมมิชชั่นพนักงาน</h1><h2>${esc(shop.name||'Long Do Cafe & Bakery')}</h2><p>${esc(shop.address||'')} ${esc(shop.phone||'')}</p><p>พนักงาน: <b>${esc(d.name)}</b><br>ช่วงวันที่นำมาคำนวณ: <b>${esc(d.bounds[0])} ถึง ${esc(d.bounds[1])}</b><br>วันที่จ่าย: ${esc(form.date)}<br>วิธีจ่าย: ${esc(form.method)}<br>ผู้จ่าย: ${esc(form.payer||'________________')}</p><p>จำนวนวันที่ขาย: ${dailyRows.length} วัน</p><table><thead><tr><th>วันที่ขาย</th><th>จำนวนออเดอร์</th><th>จำนวนรายการ (รวมจำนวนสินค้า)</th><th>ยอดขายสุทธิ</th><th>ค่าคอมมิชชั่น</th></tr></thead><tbody>${dailyRows.map(([date,g])=>`<tr><td>${esc(date)}</td><td>${g.count}</td><td>${g.items}</td><td>${baht(g.net)}</td><td>${baht(g.commission)}</td></tr>`).join('')||'<tr><td colspan="5">ไม่มีออเดอร์ในช่วงที่เลือก</td></tr>'}</tbody><tfoot><tr style="font-weight:bold;background:#f4f4f4;"><td>รวมทั้งหมด</td><td>${d.count}</td><td>${dailyRows.reduce((sum,[date,g])=>sum+g.items,0)}</td><td>${baht(d.net)}</td><td>${baht(d.commission)}</td></tr></tfoot></table>${(d.extras||[]).length?`<table><thead><tr><th>วันที่</th><th>Extra ค่าคอมมิชชั่นพิเศษ — หมายเหตุ</th><th>จำนวนเงิน</th></tr></thead><tbody>${d.extras.map(x=>`<tr><td>${esc(x.date)}</td><td>${esc(x.note||'—')}</td><td>${baht(x.amount)}</td></tr>`).join('')}</tbody><tfoot><tr style="font-weight:bold;background:#f4f4f4;"><td colspan="2">รวม Extra</td><td>${baht(d.extra)}</td></tr></tfoot></table>`:''}<p>ค่าคอมมิชชั่นจากออเดอร์: ${baht(d.commission)}${(d.extras||[]).length?` + Extra: ${baht(d.extra)}`:''}</p><div class="amount">ยอดจ่ายค่าคอมมิชชั่น: ${baht(d.total??d.commission)}</div><p>เปอร์เซ็นต์คำนวณจากยอดสุทธิของแต่ละออเดอร์ (ฐานไม่ต่ำกว่า 0) แบบบาทต่อออเดอร์ใช้อัตราคงที่ โดยใช้อัตราที่บันทึกไว้ขณะขาย</p><p>หมายเหตุ: ${esc(form.note||'—')}</p></main></body></html>`;
}
function printEmployeeSlip(){
  if(!employeeSlipDraft)return;const form={date:document.getElementById('employeeSlipDate').value,method:document.getElementById('employeeSlipMethod').value,payer:document.getElementById('employeeSlipPayer').value.trim(),note:document.getElementById('employeeSlipNote').value.trim()};
  if(!/^\d{4}-\d{2}-\d{2}$/.test(form.date)||Number.isNaN(Date.parse(form.date))||new Date(form.date).toISOString().slice(0,10)!==form.date){showToast('ระบุวันที่จ่ายให้ถูกต้อง','error');return;}
  if(!DB.get('salespeople').some(p=>!p.inactive&&p.name===form.payer)){showToast('กรุณาเลือกชื่อผู้จ่าย','error');return;}
  form.signedAt=new Date().toLocaleString('th-TH',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  const w=window.open('','_blank');if(!w){showToast('กรุณาอนุญาตป๊อปอัปเพื่อเปิดสลิป','error');return;}w.document.open();w.document.write(employeeSlipHtml(employeeSlipDraft,form,DB.get('shopInfo',{})));w.document.close();
}


// ── Extra ค่าคอมมิชชั่นพิเศษ ──
let editingExtraId=null;
function renderExtraStaffSelect(){
  const sel=document.getElementById('extraStaff');if(!sel)return;const prev=sel.value;
  const people=DB.get('salespeople').filter(p=>!p.inactive);
  sel.innerHTML='<option value="">เลือกพนักงาน</option>'+people.map(p=>`<option value="${safeStaffText(String(p.id))}">${safeStaffText(p.name)}</option>`).join('');
  if(prev&&people.some(p=>String(p.id)===prev))sel.value=prev;
  const d=document.getElementById('extraDate');if(d&&!d.value)d.value=today();
}
function extraFeedback(msg,error=false){const el=document.getElementById('extraStatus');if(el){el.textContent=msg;el.style.color=error?'var(--red)':'var(--green, #2e7d32)';}}
function saveCommissionExtra(){
  const date=document.getElementById('extraDate').value,staffId=document.getElementById('extraStaff').value,note=document.getElementById('extraNote').value.trim();
  const amount=Number(document.getElementById('extraAmount').value);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){extraFeedback('ระบุวันที่ให้ถูกต้อง',true);return;}
  const person=DB.get('salespeople').find(p=>String(p.id)===staffId);
  const old=editingExtraId!=null?getCommissionExtras().find(x=>x.id===editingExtraId):null;
  const who=person?{id:person.id,name:person.name}:(old&&String(old.staffId)===staffId?{id:old.staffId,name:old.staffName}:null);
  if(!who){extraFeedback('กรุณาเลือกพนักงาน',true);return;}
  if(!Number.isFinite(amount)||amount<=0){extraFeedback('กรุณากรอกจำนวนเงิน Extra มากกว่า 0',true);return;}
  if(!note){extraFeedback('กรุณาระบุหมายเหตุ (เหตุผลที่ให้ Extra)',true);document.getElementById('extraNote').focus();return;}
  const rows=DB.get('commissionExtras',[]);const list=Array.isArray(rows)?rows:[];
  const id=editingExtraId??Math.max(Date.now(),...list.map(x=>Number(x.id)+1||0));
  const entry={id,date,staffId:who.id,staffName:who.name,amount:money2(amount),note};
  const next=editingExtraId==null?[...list,entry]:list.map(x=>x.id===id?entry:x);
  if(!DB.set('commissionExtras',next)){extraFeedback('บันทึกไม่สำเร็จ กรุณาตรวจสอบพื้นที่จัดเก็บ',true);return;}
  const name=who.name;cancelCommissionExtraEdit(true);renderEmployeePage();
  extraFeedback('บันทึก Extra ให้ “'+name+'” ฿'+money2(amount).toLocaleString()+' แล้ว');showToast('บันทึก Extra คอมมิชชั่นพิเศษแล้ว','success');
}
function editCommissionExtra(id){
  const x=getCommissionExtras().find(x=>x.id===id);if(!x)return;editingExtraId=id;renderExtraStaffSelect();
  const sel=document.getElementById('extraStaff');if(![...sel.options].some(o=>o.value===String(x.staffId)))sel.insertAdjacentHTML('beforeend',`<option value="${safeStaffText(String(x.staffId))}">${safeStaffText(x.staffName)} (ประวัติ)</option>`);
  sel.value=String(x.staffId);document.getElementById('extraDate').value=x.date;document.getElementById('extraAmount').value=x.amount;document.getElementById('extraNote').value=x.note||'';
  document.getElementById('extraSaveBtn').textContent='💾 บันทึกการแก้ไข';document.getElementById('extraCancelBtn').style.display='';extraFeedback('กำลังแก้ไขรายการ Extra');
  document.getElementById('extraNote').scrollIntoView({block:'center',behavior:'smooth'});
}
function cancelCommissionExtraEdit(keepStatus){
  editingExtraId=null;document.getElementById('extraAmount').value='';document.getElementById('extraNote').value='';document.getElementById('extraDate').value=today();
  document.getElementById('extraSaveBtn').textContent='💾 บันทึก Extra';document.getElementById('extraCancelBtn').style.display='none';if(!keepStatus)extraFeedback('');
}
function deleteCommissionExtra(id){
  if(!confirm('ลบรายการ Extra คอมมิชชั่นพิเศษนี้? ยอดค่าคอมมิชชั่นจะคำนวณใหม่'))return;
  if(!DB.set('commissionExtras',DB.get('commissionExtras',[]).filter(x=>x.id!==id)))return;
  if(editingExtraId===id)cancelCommissionExtraEdit();renderEmployeePage();showToast('ลบ Extra แล้ว','success');
}
function renderCommissionExtraList(extras){
  const el=document.getElementById('extraList');if(!el)return;
  const rows=(extras||[]).slice().sort((a,b)=>b.date.localeCompare(a.date)||Number(b.id)-Number(a.id));
  el.innerHTML=rows.map(x=>`<tr><td>${safeStaffText(x.date)}</td><td>${safeStaffText(x.staffName)}</td><td>฿${money2(x.amount).toLocaleString()}</td><td style="white-space:pre-wrap;">${safeStaffText(x.note||'—')}</td><td><button class="btn btn-ghost btn-sm" onclick="editCommissionExtra(${x.id})">แก้ไข</button> <button class="btn btn-danger btn-sm" onclick="deleteCommissionExtra(${x.id})">ลบ</button></td></tr>`).join('')||'<tr><td colspan="5" style="text-align:center;color:var(--muted);">ไม่มี Extra ในช่วงที่เลือก</td></tr>';
}

// Manual LINE group sales summary — no AI calls.
function buildLineSalesSummary(period,key){
 const orders=getFilteredOrders(period,key),gp=DB.get('gpSettings',{instore:0,grab:32.1,lineman:32.1}),menus=new Map(DB.get('menus').map(m=>[m.id,m])),ads=getPeriodAds(period,key),bounds=employeePeriodBounds(period,key);
 const sales=money2(orders.reduce((s,o)=>s+o.total,0)),fee=money2(orders.reduce((s,o)=>s+getOrderGpAmount(o,gp),0)),adCost=money2(ads.reduce((s,a)=>s+a.amount,0)),net=money2(sales-fee-adCost),expenses=money2(getAllExpenses().filter(e=>dateMatchesPeriod(e.date,period,key)).reduce((s,e)=>s+e.amount,0));
 const cost=money2(orders.reduce((s,o)=>s+(o.items||[]).reduce((n,i)=>n+(menus.has(i.id)?(menus.get(i.id).cost||0):(i.cost||0))*i.qty,0),0));
 const staff=new Map();orders.forEach(o=>{if(!o.salesperson)return;const id=String(o.salesperson.id);if(!staff.has(id))staff.set(id,{name:o.salesperson.name,count:0,commission:0});const p=staff.get(id);p.count++;p.commission+=orderCommission(o);});
 const extrasInPeriod=periodCommissionExtras(period,key);extrasInPeriod.forEach(x=>{const id=String(x.staffId);if(!staff.has(id))staff.set(id,{name:x.staffName,count:0,commission:0});staff.get(id).commission+=Number(x.amount);});
 const firstDates=new Map();DB.get('orders').filter(o=>o.status!=='cancelled'&&o.customer?.id!=null).forEach(o=>{const id=String(o.customer.id);if(!firstDates.has(id)||o.date<firstDates.get(id))firstDates.set(id,o.date);});
 const customerIds=new Set(orders.filter(o=>o.customer?.id!=null).map(o=>String(o.customer.id)));let newCustomers=0,oldCustomers=0;customerIds.forEach(id=>{if(dateMatchesPeriod(firstDates.get(id),period,key))newCustomers++;else oldCustomers++;});
 const products=new Map();orders.forEach(o=>(o.items||[]).forEach(i=>{const id=i.id!=null?'id:'+i.id:'name:'+i.name;if(!products.has(id))products.set(id,{name:i.name||'สินค้าไม่ระบุชื่อ',quantity:0});products.get(id).quantity+=Number(i.qty)||0;}));
 return {customers:{new:newCustomers,old:oldCustomers,unknownOrders:orders.filter(o=>o.customer?.id==null).length},shop:DB.get('shopInfo',{}).name||'Long Do Cafe & Bakery',start:bounds[0],end:bounds[1],count:orders.length,items:orders.reduce((s,o)=>s+(o.items||[]).reduce((n,i)=>n+(Number(i.qty)||0),0),0),sales,discount:money2(orders.reduce((s,o)=>s+(o.discount||0),0)),gp:fee,ads:adCost,net,cost,expenses,commission:money2(orders.reduce((s,o)=>s+orderCommission(o),0)+extrasInPeriod.reduce((s,x)=>s+Number(x.amount),0)),profit:money2(net-cost-expenses),channels:['instore','grab','lineman'].map(ch=>{const rows=orders.filter(o=>(o.type||'instore')===ch);return {count:rows.length,net:money2(rows.reduce((s,o)=>s+orderAfterGp(o),0)-ads.filter(a=>a.channel===ch).reduce((s,a)=>s+a.amount,0))};}),staff:[...staff.values()].map(p=>({...p,commission:money2(p.commission)})).filter(p=>p.commission>0)};
}
function loadLineConnection(){document.getElementById('lineEndpoint').value=DB.get('lineConnection',{}).endpoint||'';document.getElementById('lineAccessToken').value=sessionStorage.getItem('ld_lineReportToken')||'';}
function saveLineConnection(){try{const endpoint=document.getElementById('lineEndpoint').value.trim(),url=new URL(endpoint),token=document.getElementById('lineAccessToken').value.trim();if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('URL ต้องเป็น HTTPS และไม่มีรหัสหรือพารามิเตอร์');if(!token)throw Error('กรอกรหัสเชื่อมต่อ LINE_REPORT_TOKEN');if(!DB.set('lineConnection',{endpoint}))return;sessionStorage.setItem('ld_lineReportToken',token);document.getElementById('lineConnectionStatus').textContent='บันทึกแล้ว — กรอกรหัสใหม่เมื่อปิดแท็บ';}catch(e){document.getElementById('lineConnectionStatus').textContent=e.message;}}
let lineReportDraft=null,lineReportBusy=false;
async function lineReportRequest(body){const endpoint=DB.get('lineConnection',{}).endpoint,token=sessionStorage.getItem('ld_lineReportToken');if(!endpoint||!token)throw Error('กรุณาตั้งค่าการเชื่อมต่อ LINE ในหน้าตั้งค่าระบบก่อน');const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-pos-line-token':token},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});let data;try{data=await r.json();}catch{throw Error('เซิร์ฟเวอร์ส่งข้อมูลไม่ถูกต้อง ตรวจ URL ฟังก์ชัน LINE');}if(!r.ok)throw Error(data.error||'เชื่อมต่อ LINE ไม่สำเร็จ');return data;}
async function openLineSalesSummary(){
 if(lineReportBusy){openModal('lineReportModal');return;}
 lineReportDraft=null;document.getElementById('lineReportText').textContent='';document.getElementById('lineReportGroup').textContent='';document.getElementById('lineReportSend').disabled=true;document.getElementById('lineReportStatus').textContent='กำลังสร้างสรุปและตรวจกลุ่มปลายทาง…';openModal('lineReportModal');lineReportBusy=true;
 try{const period=reportPeriod.sales||'day',key=syncSalesPickers(period),summary=buildLineSalesSummary(period,key),result=await lineReportRequest({action:'preview',summary});lineReportDraft={summary,groupId:result.groupId,retryKey:crypto.randomUUID()};document.getElementById('lineReportText').textContent=result.text;document.getElementById('lineReportGroup').textContent='กลุ่มปลายทาง: '+result.groupName;document.getElementById('lineReportStatus').textContent='ตรวจข้อความแล้วกดส่งเข้ากลุ่ม ใช้ข้อมูล POS ขณะสร้างสรุป';document.getElementById('lineReportSend').disabled=false;}catch(e){document.getElementById('lineReportStatus').textContent=e.message;}finally{lineReportBusy=false;}
}
async function sendLineSalesSummary(){
 if(lineReportBusy||!lineReportDraft)return;lineReportBusy=true;document.getElementById('lineReportSend').disabled=true;document.getElementById('lineReportStatus').textContent='กำลังส่งเข้า LINE…';
 try{const result=await lineReportRequest({action:'send',...lineReportDraft});if(!result.accepted)throw Error('ยังไม่ได้รับการยืนยันจาก LINE');lineReportDraft=null;document.getElementById('lineReportStatus').textContent='LINE รับคำขอส่งสรุปแล้ว';showToast('LINE รับคำขอส่งแล้ว','success');}catch(e){document.getElementById('lineReportStatus').textContent=e.message+' — กดส่งอีกครั้งได้ ระบบใช้รหัสเดิมป้องกันข้อความซ้ำ';document.getElementById('lineReportSend').disabled=false;}finally{lineReportBusy=false;}
}

function orderSalespersonDropdown(o){
 const people=DB.get('salespeople').filter(p=>!p.inactive),current=o.salesperson;
 const options='<option value="">ไม่ระบุพนักงาน</option>'+people.map(p=>`<option value="${safeStaffText(String(p.id))}" ${String(current?.id)===String(p.id)?'selected':''}>${safeStaffText(String(current?.id)===String(p.id)?current.name:p.name)}</option>`).join('')+(current&&!people.some(p=>String(p.id)===String(current.id))?`<option value="${safeStaffText(String(current.id))}" selected>${safeStaffText(current.name)} (ประวัติ)</option>`:'');
 return `<select class="form-control" aria-label="พนักงานออเดอร์ ${safeStaffText(String(o.orderNo||o.id))}" style="min-width:150px;" ${o.status==='cancelled'?'disabled':''} onchange="updateOrderSalesperson(${o.id},this.value)">${options}</select>`;
}
function updateOrderSalesperson(id,staffId){
 const orders=DB.get('orders'),order=orders.find(o=>o.id===id);if(!order||order.status==='cancelled'){renderOrdersTable();return;}
 if(String(order.salesperson?.id??'')===String(staffId))return;
 const person=staffId===''?null:DB.get('salespeople').find(p=>String(p.id)===String(staffId)&&!p.inactive);
 if(staffId!==''&&!person){showToast('พนักงานนี้ไม่อยู่ในรายการที่ใช้งาน กรุณาเลือกใหม่','error');renderOrdersTable();return;}
 order.salesperson=person?{id:person.id,name:person.name,commissionType:person.commissionType,rate:person.rate}:null;
 if(!DB.set('orders',orders)){renderOrdersTable();return;}
 if(editingOrderId===id){selectedSalesperson=order.salesperson?{...order.salesperson}:null;renderStaffControls();}
 renderOrdersTable();showToast('บันทึกพนักงานและคำนวณค่าคอมมิชชั่นใหม่แล้ว','success');
}


// ── ☁️ ปุ่มอัปเดตข้อมูลขึ้น Supabase (ตรวจเทียบ → ยืนยัน → ส่งขึ้น) ──
let _cloudReport = null;
const CLOUD_LABELS = {customers:'ลูกค้า',categories:'หมวดหมู่',customerTypes:'ประเภทลูกค้า',addonGroups:'กลุ่มท็อปปิ้ง',ingredients:'วัตถุดิบ',promotions:'โปรโมชั่น',menus:'เมนู',orders:'ออเดอร์',expenses:'รายจ่าย',
  shopInfo:'ข้อมูลร้าน',gpSettings:'ค่า GP',printerSettings:'เครื่องพิมพ์',expenseCategories:'หมวดรายจ่าย',salespeople:'พนักงาน',commissionExtras:'Extra คอมมิชชั่น',adExpenses:'ค่าโฆษณา',orderSeq:'เลขออเดอร์ล่าสุด'};
function _cloudEsc(t){return String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
async function cloudSyncCompare(){
  const box=document.getElementById('cloudSyncResult'), btn=document.getElementById('btnCloudCompare');
  if(typeof SyncEngine==='undefined'||!SyncEngine.isReady()){box.innerHTML='<span style="color:var(--red)">ยังไม่ได้เชื่อมต่อ Supabase (ออฟไลน์ หรือโหลดไลบรารีไม่สำเร็จ) — รีโหลดหน้าแล้วลองใหม่</span>';return;}
  btn.disabled=true; box.textContent='กำลังตรวจเทียบกับคลาวด์…';
  try{
    const r=await SyncEngine.compare(); _cloudReport=r;
    const missN=r.tables.reduce((n,t)=>n+t.missing.length,0)+r.settings.filter(s=>s.status==='missing').length;
    const diffN=r.tables.reduce((n,t)=>n+t.diff.length,0)+r.settings.filter(s=>s.status==='diff').length;
    let h='';
    if(r.errors.length) h+='<div style="color:var(--red);margin-bottom:8px;">⚠️ อ่านบางตารางไม่สำเร็จ: '+r.errors.map(e=>_cloudEsc(e.name)+' ('+_cloudEsc(e.message)+')').join(', ')+'</div>';
    if(r.queued) h+='<div style="color:var(--muted);margin-bottom:8px;">มีงานค้างในคิวส่งขึ้นคลาวด์ '+r.queued+' รายการ</div>';
    const lines=[];
    r.tables.forEach(t=>{ if(t.missing.length||t.diff.length) lines.push('• '+(CLOUD_LABELS[t.key]||t.key)+': ไม่มีบนคลาวด์ <b>'+t.missing.length+'</b> · ต่างจากคลาวด์ <b>'+t.diff.length+'</b> (ในเครื่อง '+t.localCount+' / คลาวด์ '+t.remoteCount+')'); });
    r.settings.forEach(s=>lines.push('• ตั้งค่า '+(CLOUD_LABELS[s.key]||s.key)+': '+(s.status==='missing'?'ยังไม่มีบนคลาวด์':'ต่างจากคลาวด์')));
    if(!missN&&!diffN){
      h+='<div style="color:var(--green,#27ae60)">✅ ข้อมูลในเครื่องตรงกับคลาวด์ครบ ไม่มีอะไรต้องอัปเดต</div>';
      box.innerHTML=h; return;
    }
    h+='<div style="margin-bottom:10px;line-height:1.7;">'+lines.join('<br>')+'</div>';
    h+='<div style="font-size:0.75rem;color:var(--muted);margin-bottom:8px;">“ไม่มีบนคลาวด์” = ตกหล่น จะเพิ่มขึ้นไปให้ · “ต่างจากคลาวด์” = มีทั้งสองที่แต่ค่าไม่เท่ากัน ถ้าเลือกอัปเดตจะใช้ค่าในเครื่องนี้เขียนทับ (ควรทำเมื่อเครื่องนี้คือเครื่องที่ข้อมูลถูกต้อง)</div>';
    h+='<div style="display:flex;gap:8px;flex-wrap:wrap;">';
    if(missN) h+='<button class="btn btn-primary" onclick="cloudSyncApply(false)">⬆️ เพิ่มเฉพาะที่ตกหล่น ('+missN+')</button>';
    if(diffN) h+='<button class="btn btn-ghost" onclick="cloudSyncApply(true)">⬆️ เพิ่มที่ตกหล่น + เขียนทับที่ต่าง ('+(missN+diffN)+')</button>';
    h+='</div>';
    box.innerHTML=h;
  }catch(e){
    box.innerHTML='<span style="color:var(--red)">ตรวจเทียบไม่สำเร็จ: '+_cloudEsc(e.message||e)+'</span>';
  }finally{btn.disabled=false;}
}
async function cloudSyncApply(includeDiff){
  if(!_cloudReport) return;
  const box=document.getElementById('cloudSyncResult');
  if(includeDiff&&!confirm('ใช้ข้อมูลในเครื่องนี้เขียนทับรายการที่ต่างจากคลาวด์ ใช่ไหม?\n(ถ้าเครื่องอื่นแก้ข้อมูลล่าสุดไว้ ค่านั้นอาจถูกทับ)'))return;
  box.textContent='กำลังอัปเดตขึ้นคลาวด์…';
  try{
    const res=await SyncEngine.apply(_cloudReport,includeDiff); _cloudReport=null;
    if(res.errors.length){
      box.innerHTML='<div style="color:var(--red)">⚠️ ส่งสำเร็จ '+res.pushed+' รายการ แต่บางส่วนล้มเหลว:<br>'+res.errors.map(e=>'• '+_cloudEsc(e.name)+': '+_cloudEsc(e.message)).join('<br>')+'<br><span style="color:var(--muted)">ถ้าข้อความบอกว่าไม่พบ column/ตาราง ให้รันไฟล์ supabase-schema-phase*.sql ที่ยังไม่ได้รันใน SQL Editor แล้วลองใหม่</span></div>';
      showToast('อัปเดตขึ้นคลาวด์ไม่สมบูรณ์','error');
    }else{
      box.innerHTML='<div style="color:var(--green,#27ae60)">✅ อัปเดตขึ้น Supabase สำเร็จ '+res.pushed+' รายการ ('+new Date().toLocaleTimeString('th-TH')+')</div>';
      showToast('อัปเดตข้อมูลขึ้นคลาวด์สำเร็จ '+res.pushed+' รายการ','success');
    }
  }catch(e){
    box.innerHTML='<span style="color:var(--red)">อัปเดตไม่สำเร็จ: '+_cloudEsc(e.message||e)+'</span>';
  }
}


// ── ⬇️ ปุ่มดึงข้อมูลล่าสุดจาก Supabase ──
let _cloudPullBusy=false;
async function cloudPull(fromSettings){
  if(_cloudPullBusy) return;
  const box=document.getElementById('cloudPullResult');
  if(typeof SyncEngine==='undefined'||!SyncEngine.isReady()){const m='ยังไม่ได้เชื่อมต่อ Supabase (ออฟไลน์ หรือโหลดไลบรารีไม่สำเร็จ) — รีโหลดหน้าแล้วลองใหม่';showToast(m,'error');if(box)box.textContent=m;return;}
  _cloudPullBusy=true;
  document.querySelectorAll('.btn-cloud-pull').forEach(b=>b.disabled=true);
  showToast('กำลังดึงข้อมูลล่าสุดจาก Supabase…');
  try{
    const r=await SyncEngine.pullAll();
    const ordersT=r.tables.find(t=>t.key==='orders');
    const changedN=r.tables.reduce((n,t)=>n+t.changed,0);
    let msg=r.errors.length?('ดึงไม่ครบ: '+r.errors.map(e=>e.name+' ('+e.message+')').join(', ')):('✅ ดึงข้อมูลล่าสุดแล้ว — มีรายการใหม่/เปลี่ยน '+changedN+' รายการ'+(ordersT?(' (ออเดอร์บนคลาวด์ '+ordersT.remoteCount+')'):''));
    if(r.localOnly) msg+=' · มี '+r.localOnly+' รายการที่อยู่เฉพาะในเครื่องนี้ ยังไม่ขึ้นคลาวด์ (ไปที่ ตั้งค่าระบบ > อัปเดตข้อมูลขึ้น Supabase)';
    if(box) box.textContent=msg;
    showToast(r.errors.length?('ดึงข้อมูลไม่ครบ: '+r.errors.map(e=>e.name+' — '+e.message).join(' | ')):'ดึงข้อมูลล่าสุดสำเร็จ',r.errors.length?'error':'success');
  }catch(e){
    if(box) box.textContent='ดึงข้อมูลไม่สำเร็จ: '+(e.message||e);
    showToast('ดึงข้อมูลไม่สำเร็จ: '+(e.message||e),'error');
  }finally{
    _cloudPullBusy=false;
    document.querySelectorAll('.btn-cloud-pull').forEach(b=>b.disabled=false);
  }
}


// ── 📄 ส่งออกข้อมูลการขายเป็น CSV (ข้อมูลดิบ สำหรับวิเคราะห์ต่อ) ──
// ตัดออเดอร์ที่ยกเลิกออก ใช้ช่วงวันที่เดียวกับหน้ารายงานยอดขาย
// สร้าง 2 ไฟล์: ออเดอร์ (1 แถว/ออเดอร์) และ รายการสินค้า (1 แถว/สินค้า) เชื่อมกันด้วย order_id
function csvCell(v){
  if(v===null||v===undefined) return '';
  if(typeof v==='number') return Number.isFinite(v)?String(v):'';
  if(typeof v==='boolean') return v?'1':'0';
  let t=String(v).replace(/\r?\n/g,' ');
  if(/^[=+\-@\t]/.test(t)) t="'"+t; // กัน Excel ตีความเป็นสูตร
  return /[",]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t;
}
function csvBuild(headers,rows){return '﻿'+[headers.join(',')].concat(rows.map(r=>r.map(csvCell).join(','))).join('\r\n');}
function csvDownload(name,text){
  const url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function exportSalesCsv(){
  try{
    const period=reportPeriod.sales||'day',key=syncSalesPickers(period),bounds=employeePeriodBounds(period,key);
    const orders=getFilteredOrders(period,key).slice().sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||''))||a.id-b.id);
    if(!orders.length){showToast('ไม่มีออเดอร์ในช่วงที่เลือก','error');return;}
    const gp=DB.get('gpSettings',{instore:0,grab:32.1,lineman:32.1});
    const types=new Map(DB.get('customerTypes').map(t=>[String(t.id),t.name]));
    const customers=new Map(DB.get('customers').map(c=>[String(c.id),c]));
    const cats=new Map(DB.get('categories').map(c=>[String(c.id),c.name]));
    const menus=new Map(DB.get('menus').map(m=>[String(m.id),m]));
    const promos=new Map(DB.get('promotions').map(p=>[String(p.id),p.name]));
    const chName=t=>t==='grab'?'Grab':t==='lineman'?'LINE MAN':'หน้าร้าน';
    const oHead=['order_id','order_no','date','time','channel','platform_ref_no','customer_id','customer_name','customer_type','salesperson','is_advertisement','item_qty_total','subtotal_before_discount','discount','total_after_discount','gp_amount','ad_cost_allocated','net_after_gp_and_ads','commission','cost','profit_recorded','pay_method','promotions'];
    const iHead=['order_id','order_no','date','time','channel','item_id','item_name','category','qty','unit_price','line_total','unit_cost','line_cost','item_discount','item_discount_type','addons','note'];
    const oRows=[],iRows=[];
    orders.forEach(o=>{
      const ch=chName(o.type||'instore'),gpAmt=money2(Number(o.gpAmount??(o.gpPct!=null?money2(o.total*o.gpPct/100):getOrderGpAmount(o,gp)))||0),ad=money2(getOrderAdCost(o));
      const cust=o.customer?customers.get(String(o.customer.id)):null;
      const qty=(o.items||[]).reduce((n,i)=>n+(Number(i.qty)||0),0);
      oRows.push([o.id,o.orderNo,o.date,o.time||'',ch,o.refNo||'',o.customer?.id??'',o.customer?.name||'',cust?(types.get(String(cust.type))||''):'',o.salesperson?.name||'',!!o.isAdvertisement,qty,money2(o.subtotal),money2(o.discount||0),money2(o.total),gpAmt,ad,money2(Number(o.total)-gpAmt-ad),orderCommission(o),money2(o.cost||0),money2(o.profit||0),o.payMethod||'',(o.promoIds||[]).map(id=>promos.get(String(id))||id).join(' | ')]);
      (o.items||[]).forEach(i=>{
        const m=menus.get(String(i.id)),q=Number(i.qty)||0,uc=Number(m?m.cost:i.cost)||0;
        iRows.push([o.id,o.orderNo,o.date,o.time||'',ch,i.id??'',i.name||'',m?(cats.get(String(m.cat))||''):'',q,Number(i.price)||0,Number(i.total)||0,uc,money2(uc*q),Number(i.itemDiscount)||0,i.itemDiscountType||'',(i.addons||[]).map(a=>a.name+(a.price?'(+'+a.price+')':'')).join(' | '),i.note||'']);
      });
    });
    const tag=bounds[0]===bounds[1]?bounds[0]:bounds[0]+'_to_'+bounds[1];
    csvDownload(`longdo-sales-orders-${tag}.csv`,csvBuild(oHead,oRows));
    setTimeout(()=>csvDownload(`longdo-sales-items-${tag}.csv`,csvBuild(iHead,iRows)),400);
    showToast(`ส่งออก ${oRows.length} ออเดอร์ / ${iRows.length} รายการสินค้า (ไม่รวมที่ยกเลิก)`,'success');
  }catch(e){console.error(e);showToast('ส่งออก CSV ไม่สำเร็จ: '+(e.message||e),'error');}
}


// ── 🩺 สุขภาพการซิงค์ + เตือนพื้นที่เก็บข้อมูลเต็ม ──
function _agoText(ts){if(!ts)return 'ยังไม่เคย';const s=Math.max(0,Math.round((Date.now()-ts)/1000));if(s<60)return s+' วินาทีที่แล้ว';if(s<3600)return Math.round(s/60)+' นาทีที่แล้ว';if(s<86400)return Math.round(s/3600)+' ชั่วโมงที่แล้ว';return Math.round(s/86400)+' วันที่แล้ว';}
function _kb(chars){return (chars*2/1024).toLocaleString(undefined,{maximumFractionDigits:0})+' KB';}
function renderSyncHealth(){
  const box=document.getElementById('syncHealthBox'); if(!box) return;
  if(typeof SyncEngine==='undefined'){box.textContent='ไม่พบโมดูลซิงค์';return;}
  const h=SyncEngine.getHealth(),st=h.storage;
  const rtMap={connected:['🟢','เชื่อมต่ออยู่'],connecting:['🟡','กำลังเชื่อมต่อ…'],reconnecting:['🔴','หลุด — กำลังต่อใหม่'],off:['⚪','ไม่ได้ใช้งาน']};
  const rt=h.ready?(rtMap[h.rtState]||rtMap.off):['⚪','ยังไม่ได้เชื่อมต่อ Supabase'];
  const barColor=st.pct>=85?'var(--red)':st.pct>=70?'#f5a623':'#2ecc71';
  const row=(k,v)=>`<div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;border-bottom:1px solid var(--border,#eee);"><span style="color:var(--muted)">${k}</span><span style="text-align:right;font-weight:600;">${v}</span></div>`;
  let html=row('อินเทอร์เน็ต',h.online?'🟢 ออนไลน์':'🔴 ออฟไลน์')
    +row('Realtime',rt[0]+' '+rt[1])
    +row('ซิงค์สำเร็จล่าสุด',_agoText(h.lastOkAt))
    +row('ดึงข้อมูลจากคลาวด์ล่าสุด',_agoText(h.lastPullAt))
    +row('รายการรอส่งขึ้นคลาวด์',h.queue?('<span style="color:#e67e22">'+h.queue+' งาน</span>'):'0');
  if(h.lastError) html+='<div style="color:var(--red);margin:8px 0;">⚠️ '+_cloudEsc(h.lastError)+'</div>';
  html+='<div style="margin-top:12px;"><div style="display:flex;justify-content:space-between;"><span style="color:var(--muted)">พื้นที่เก็บข้อมูลในเครื่อง (ประมาณ)</span><b>'+st.pct+'% · '+_kb(st.usedChars)+'</b></div>'
    +'<div style="height:8px;background:#eee;border-radius:4px;overflow:hidden;margin:6px 0;"><div style="height:100%;width:'+Math.min(100,st.pct)+'%;background:'+barColor+';"></div></div>'
    +'<div style="font-size:0.75rem;color:var(--muted);">ใหญ่สุด: '+st.top.map(t=>_cloudEsc(t.key.replace(/^ld_/,''))+' '+_kb(t.chars)).join(' · ')+'</div>'
    +(st.pct>=70?'<div style="font-size:0.8rem;color:#e67e22;margin-top:6px;">⚠️ พื้นที่ใกล้เต็ม — กด “ส่งออกข้อมูล” สำรองไว้ และแจ้งผู้ดูแลระบบให้จัดการก่อนเต็ม</div>':'')+'</div>';
  html+='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">'
    +'<button class="btn btn-ghost btn-sm" onclick="renderSyncHealth()">🔄 รีเฟรชสถานะ</button>'
    +'<button class="btn btn-ghost btn-sm" onclick="SyncEngine.reconnect();setTimeout(renderSyncHealth,1500)">🔌 ต่อ Realtime ใหม่</button>'
    +(h.queue?'<button class="btn btn-ghost btn-sm" onclick="SyncEngine.retryQueue();setTimeout(renderSyncHealth,1500)">⬆️ ลองส่งงานค้างใหม่</button>':'')
    +'</div>';
  box.innerHTML=html;
}
setInterval(()=>{if(typeof currentPage!=='undefined'&&currentPage==='settings'&&document.visibilityState==='visible')renderSyncHealth();},5000);
// เตือนครั้งเดียวต่อรอบการเปิดแอป เมื่อพื้นที่เก็บข้อมูลในเครื่องใช้เกิน 70%
setTimeout(()=>{try{if(typeof SyncEngine==='undefined')return;const st=SyncEngine.getHealth().storage;if(st.pct>=70)showToast('⚠️ พื้นที่เก็บข้อมูลในเครื่องใช้ไปแล้ว '+st.pct+'% — ดูรายละเอียดที่ ตั้งค่าระบบ > สุขภาพการซิงค์','error');}catch{}},8000);


// ── ⏰ รายงานยอดขายตามช่วงเวลา (ช่วงไหนขายดี) — กรองตามวัน จ-อา ได้ ──
const HOURS_DOW_NAMES=['อา','จ','อ','พ','พฤ','ศ','ส']; // ดัชนี = Date.getDay()
const HOURS_DOW_ORDER=[1,2,3,4,5,6,0];                  // แสดงเรียง จ → อา
let hoursSelectedDow=new Set([0,1,2,3,4,5,6]);
function hoursParseTime(t){
  const m=String(t||'').match(/(\d{1,2})[:.](\d{2})/); if(!m) return null;
  let h=+m[1],mi=+m[2]; const s=String(t);
  if(/pm|p\.m\./i.test(s)&&h<12) h+=12; else if(/am|a\.m\./i.test(s)&&h===12) h=0;
  return (h>23||mi>59)?null:h*60+mi;
}
function hoursDow(dateStr){const p=String(dateStr||'').split('-');if(p.length<3)return null;const d=new Date(+p[0],+p[1]-1,+p[2]);return isNaN(d)?null:d.getDay();}
function hoursToggleDow(d){if(hoursSelectedDow.has(d)){if(hoursSelectedDow.size>1)hoursSelectedDow.delete(d);}else hoursSelectedDow.add(d);renderHoursReport();}
function hoursPresetDow(list){hoursSelectedDow=new Set(list);renderHoursReport();}
let hoursMetric='sales';            // 'sales' | 'orders'
let hoursExcludedTypes=new Set();   // ประเภทลูกค้าที่ปิดไว้ (ว่าง = เลือกทุกประเภท)
function hoursSetMetric(m){hoursMetric=m;renderHoursReport();}
function hoursToggleType(k,allKeys){if(hoursExcludedTypes.has(k))hoursExcludedTypes.delete(k);else if(allKeys.filter(x=>!hoursExcludedTypes.has(x)).length>1)hoursExcludedTypes.add(k);renderHoursReport();}
function hoursAllTypes(){hoursExcludedTypes=new Set();renderHoursReport();}
function hoursPad(n){return String(n).padStart(2,'0');}
function hoursLabel(startMin,size){const e=startMin+size;return hoursPad(Math.floor(startMin/60))+':'+hoursPad(startMin%60)+'–'+hoursPad(Math.floor((e%1440)/60))+':'+hoursPad(e%60);}
function resetHoursPickerToNow(){resetPeriodPickerToNow('hours',reportPeriod.hours||'month',renderHoursReport);}
function renderHoursReport(){
  const root=document.getElementById('hoursReportBody'); if(!root) return;
  const period=reportPeriod.hours||'month',key=syncPeriodPickers('hours',period,true);
  const size=+(document.getElementById('hoursBucketSize')?.value||60);
  const gp=DB.get('gpSettings',{instore:0,grab:32.1,lineman:32.1});
  const byOrders=hoursMetric==='orders';
  // ── ประเภทลูกค้า ──
  const typeList=DB.get('customerTypes').map(t=>({key:String(t.id),name:t.name}));
  typeList.push({key:'none',name:'ไม่ระบุลูกค้า'});
  const typeKeys=typeList.map(t=>t.key), typeName=new Map(typeList.map(t=>[t.key,t.name]));
  const custType=new Map(DB.get('customers').map(c=>[String(c.id),c.type!=null?String(c.type):'none']));
  const orderType=o=>{if(!o.customer||o.customer.id==null)return 'none';const t=custType.get(String(o.customer.id));return (t&&typeName.has(t))?t:'none';};
  // ── ปุ่มเลือก ──
  document.getElementById('hoursDowChips').innerHTML=HOURS_DOW_ORDER.map(d=>`<button type="button" class="btn btn-sm ${hoursSelectedDow.has(d)?'btn-primary':'btn-ghost'}" style="min-width:44px;" onclick="hoursToggleDow(${d})">${HOURS_DOW_NAMES[d]}</button>`).join('');
  const keysJson=JSON.stringify(typeKeys).replace(/"/g,'&quot;');
  document.getElementById('hoursTypeChips').innerHTML=typeList.map(t=>`<button type="button" class="btn btn-sm ${hoursExcludedTypes.has(t.key)?'btn-ghost':'btn-primary'}" onclick="hoursToggleType('${t.key}',${keysJson})">${_cloudEsc(t.name)}</button>`).join('')+'<button type="button" class="btn btn-ghost btn-sm" onclick="hoursAllTypes()">ทุกประเภท</button>';
  document.getElementById('hoursMetricBtns').innerHTML=`<button type="button" class="btn btn-sm ${byOrders?'btn-ghost':'btn-primary'}" onclick="hoursSetMetric('sales')">💰 ยอดขาย</button><button type="button" class="btn btn-sm ${byOrders?'btn-primary':'btn-ghost'}" onclick="hoursSetMetric('orders')">🧾 จำนวนออเดอร์</button>`;

  const orders=getFilteredOrders(period,key);
  const nBuckets=Math.ceil(1440/size);
  const mk=()=>({orders:0,items:0,sales:0,net:0,days:new Set()});
  const buckets=Array.from({length:nBuckets},mk), noTime=mk();
  const dow=Array.from({length:7},()=>({orders:0,sales:0,days:new Set(),hours:Array.from({length:nBuckets},()=>0)}));
  const types=new Map(); // key → {orders,sales,hours[]}
  const metricOf=(o)=>byOrders?1:o.total;
  const activeDays=new Set(); let totalOrders=0,totalSales=0,totalNet=0;
  orders.forEach(o=>{
    const d=hoursDow(o.date); if(d===null||!hoursSelectedDow.has(d)) return;
    const tk=orderType(o); if(hoursExcludedTypes.has(tk)) return;
    const mins=hoursParseTime(o.time), bi=mins===null?-1:Math.min(nBuckets-1,Math.floor(mins/size)), b=bi<0?noTime:buckets[bi];
    const items=(o.items||[]).reduce((n,i)=>n+(Number(i.qty)||0),0), net=orderAfterGp(o,gp);
    b.orders++; b.items+=items; b.sales+=o.total; b.net+=net; b.days.add(o.date);
    dow[d].orders++; dow[d].sales+=o.total; dow[d].days.add(o.date);
    if(bi>=0) dow[d].hours[bi]+=metricOf(o);
    if(!types.has(tk)) types.set(tk,{orders:0,sales:0,hours:Array.from({length:nBuckets},()=>0)});
    const ty=types.get(tk); ty.orders++; ty.sales+=o.total; if(bi>=0) ty.hours[bi]+=metricOf(o);
    activeDays.add(o.date); totalOrders++; totalSales+=o.total; totalNet+=net;
  });
  if(!totalOrders){root.innerHTML='<div class="card" style="padding:24px;text-align:center;color:var(--muted);">ไม่มีออเดอร์ในช่วง/เงื่อนไขที่เลือก</div>';return;}
  const val=b=>byOrders?b.orders:b.sales;
  let first=buckets.findIndex(b=>b.orders), last=buckets.length-1-[...buckets].reverse().findIndex(b=>b.orders);
  if(first<0){first=0;last=-1;}
  const shown=[]; for(let i=first;i<=last;i++) shown.push(i);
  const maxV=Math.max(...shown.map(i=>val(buckets[i])),1);
  const ranked=shown.filter(i=>buckets[i].orders).sort((x,y)=>val(buckets[y])-val(buckets[x]));
  const topSet=new Set(ranked.slice(0,3));
  const bestMain=ranked[0], bestOther=[...shown].sort((x,y)=>(byOrders?buckets[y].sales-buckets[x].sales:buckets[y].orders-buckets[x].orders))[0];
  const fmt=n=>'฿'+Math.round(n).toLocaleString();
  const fmtV=n=>byOrders?Math.round(n).toLocaleString()+' ออเดอร์':fmt(n);
  const label=i=>hoursLabel(i*size,size);
  const totalV=byOrders?totalOrders:totalSales;
  const stat=(t,v,s)=>`<div class="stat-card"><div style="color:var(--muted);font-size:0.8rem;">${t}</div><div style="font-size:1.4rem;font-weight:700;">${v}</div><div style="font-size:0.75rem;color:var(--muted);">${s}</div></div>`;
  let h='<div class="grid-4" style="margin-bottom:16px;">'
   +stat('ออเดอร์ที่เลือก',totalOrders.toLocaleString(),activeDays.size+' วันที่มีขาย')
   +stat('ยอดขายรวม',fmt(totalSales),'หลังหัก GP '+fmt(totalNet))
   +stat('🔥 ช่วงขายดีสุด ('+(byOrders?'จำนวนออเดอร์':'ยอดเงิน')+')',bestMain!==undefined?label(bestMain):'—',bestMain!==undefined?fmtV(val(buckets[bestMain]))+' · '+Math.round(val(buckets[bestMain])/totalV*100)+'%':'')
   +stat('ช่วงสูงสุดตาม'+(byOrders?'ยอดเงิน':'จำนวนออเดอร์'),bestOther!==undefined?label(bestOther):'—',bestOther!==undefined?(byOrders?fmt(buckets[bestOther].sales):buckets[bestOther].orders+' ออเดอร์'):'')
   +'</div>';
  const minW=Math.max(320,shown.length*34);
  h+='<div class="card" style="margin-bottom:16px;"><div class="card-header"><div class="card-title">กราฟ'+(byOrders?'จำนวนออเดอร์':'ยอดขาย')+'ตามช่วงเวลา</div><div style="font-size:0.75rem;color:var(--muted);">แท่งสีเข้ม = 3 ช่วงสูงสุด</div></div>'
   +'<div style="overflow-x:auto;"><div style="display:flex;align-items:flex-end;gap:4px;height:160px;min-width:'+minW+'px;padding:0 4px;">'
   +shown.map(i=>{const b=buckets[i],v=val(b),ht=Math.max(v?3:0,Math.round(v/maxV*140));return `<div title="${label(i)} · ${b.orders} ออเดอร์ · ${fmt(b.sales)}" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;min-width:26px;"><div style="font-size:0.6rem;color:var(--muted);">${v?Math.round(v).toLocaleString():''}</div><div style="width:100%;height:${ht}px;background:${topSet.has(i)?'var(--caramel,#b5651d)':'#d9c7b0'};border-radius:4px 4px 0 0;"></div></div>`;}).join('')
   +'</div><div style="display:flex;gap:4px;min-width:'+minW+'px;padding:0 4px;">'
   +shown.map(i=>`<div style="flex:1;min-width:26px;text-align:center;font-size:0.6rem;color:var(--muted);">${hoursPad(Math.floor(i*size/60))}${size<60?':'+hoursPad((i*size)%60):''}</div>`).join('')
   +'</div></div></div>';
  h+='<div class="card" style="margin-bottom:16px;"><div class="card-header"><div class="card-title">ตารางสรุปตามช่วงเวลา</div></div><div class="table-wrap"><table><thead><tr><th>ช่วงเวลา</th><th>ออเดอร์</th><th>สินค้า (ชิ้น)</th><th>ยอดขาย</th><th>หลังหัก GP</th><th>เฉลี่ย/ออเดอร์</th><th>เฉลี่ย/วัน</th><th>สัดส่วน'+(byOrders?' (ออเดอร์)':' (ยอด)')+'</th></tr></thead><tbody>'
   +shown.map(i=>{const b=buckets[i],rank=ranked.indexOf(i);const medal=rank===0?'🥇 ':rank===1?'🥈 ':rank===2?'🥉 ':'';
     return `<tr${topSet.has(i)?' style="background:rgba(181,101,29,0.08);"':''}><td style="font-weight:600;">${medal}${label(i)}</td><td${byOrders?' style="font-weight:600;"':''}>${b.orders}</td><td>${b.items}</td><td${byOrders?'':' style="font-weight:600;"'}>${fmt(b.sales)}</td><td>${fmt(b.net)}</td><td>${b.orders?fmt(b.sales/b.orders):'—'}</td><td>${b.days.size?(byOrders?(Math.round(b.orders/b.days.size*10)/10)+' ออเดอร์':fmt(b.sales/b.days.size)):'—'}</td><td>${Math.round(val(b)/totalV*1000)/10}%</td></tr>`;}).join('')
   +(noTime.orders?`<tr><td style="color:var(--muted);">ไม่ระบุเวลา</td><td>${noTime.orders}</td><td>${noTime.items}</td><td>${fmt(noTime.sales)}</td><td>${fmt(noTime.net)}</td><td>${fmt(noTime.sales/noTime.orders)}</td><td>—</td><td>${Math.round(val(noTime)/totalV*1000)/10}%</td></tr>`:'')
   +`<tr style="font-weight:700;"><td>รวม</td><td>${totalOrders}</td><td>${buckets.concat([noTime]).reduce((n,b)=>n+b.items,0)}</td><td>${fmt(totalSales)}</td><td>${fmt(totalNet)}</td><td>${fmt(totalSales/totalOrders)}</td><td>—</td><td>100%</td></tr>`
   +'</tbody></table></div><div style="font-size:0.75rem;color:var(--muted);margin-top:8px;">“เฉลี่ย/วัน” = ค่าของช่วงนั้น ÷ จำนวนวันที่ช่วงนั้นมีออเดอร์ · ไม่รวมออเดอร์ที่ยกเลิก</div></div>';
  // ── แยกตามประเภทลูกค้า ──
  const typeRows=typeList.filter(t=>types.has(t.key));
  if(typeRows.length){
    h+='<div class="card" style="margin-bottom:16px;"><div class="card-header"><div class="card-title">แยกตามประเภทลูกค้า</div></div><div class="table-wrap"><table><thead><tr><th>ประเภทลูกค้า</th><th>ออเดอร์</th><th>ยอดขาย</th><th>เฉลี่ย/ออเดอร์</th><th>สัดส่วน</th><th>ช่วงขายดีสุด ('+(byOrders?'ออเดอร์':'ยอดเงิน')+')</th></tr></thead><tbody>'
     +typeRows.map(t=>{const ty=types.get(t.key),best=[...shown].sort((x,y)=>ty.hours[y]-ty.hours[x])[0],tv=byOrders?ty.orders:ty.sales;return `<tr><td style="font-weight:600;">${_cloudEsc(t.name)}</td><td>${ty.orders}</td><td>${fmt(ty.sales)}</td><td>${fmt(ty.sales/ty.orders)}</td><td>${Math.round(tv/totalV*1000)/10}%</td><td>${ty.hours[best]?label(best)+' ('+(byOrders?ty.hours[best]+' ออเดอร์':fmt(ty.hours[best]))+')':'—'}</td></tr>`;}).join('')
     +'</tbody></table></div>';
    if(typeRows.length>1){
      const maxT=Math.max(...typeRows.flatMap(t=>shown.map(i=>types.get(t.key).hours[i])),1);
      h+='<div style="margin-top:16px;font-weight:600;font-size:0.9rem;">แผนที่ความร้อน: ประเภทลูกค้า × ช่วงเวลา ('+(byOrders?'จำนวนออเดอร์':'ยอดขาย')+')</div>'+hoursHeat(typeRows.map(t=>({name:t.name,hours:types.get(t.key).hours})),shown,size,maxT,byOrders,label,fmt)+'</div>';
    } else h+='</div>';
  }
  // ── แยกตามวัน + heatmap ──
  const dowRows=HOURS_DOW_ORDER.filter(d=>hoursSelectedDow.has(d)&&dow[d].orders);
  if(dowRows.length){
    const maxCell=Math.max(...dowRows.flatMap(d=>shown.map(i=>dow[d].hours[i])),1);
    h+='<div class="card"><div class="card-header"><div class="card-title">แยกตามวันในสัปดาห์</div></div><div class="table-wrap"><table><thead><tr><th>วัน</th><th>จำนวนวันที่ขาย</th><th>ออเดอร์</th><th>ยอดขาย</th><th>เฉลี่ย/วัน</th><th>ช่วงขายดีสุด</th></tr></thead><tbody>'
     +dowRows.map(d=>{const best=[...shown].sort((x,y)=>dow[d].hours[y]-dow[d].hours[x])[0];return `<tr><td style="font-weight:600;">${HOURS_DOW_NAMES[d]}</td><td>${dow[d].days.size}</td><td>${dow[d].orders}</td><td>${fmt(dow[d].sales)}</td><td>${byOrders?(Math.round(dow[d].orders/dow[d].days.size*10)/10)+' ออเดอร์':fmt(dow[d].sales/dow[d].days.size)}</td><td>${dow[d].hours[best]?label(best):'—'}</td></tr>`;}).join('')
     +'</tbody></table></div>'
     +'<div style="margin-top:16px;font-weight:600;font-size:0.9rem;">แผนที่ความร้อน: วัน × ช่วงเวลา ('+(byOrders?'จำนวนออเดอร์':'ยอดขาย')+')</div>'
     +hoursHeat(dowRows.map(d=>({name:HOURS_DOW_NAMES[d],hours:dow[d].hours})),shown,size,maxCell,byOrders,label,fmt)+'</div>';
  }
  root.innerHTML=h;
}
function hoursHeat(rows,shown,size,maxV,byOrders,label,fmt){
  return '<div style="overflow-x:auto;margin-top:8px;"><table style="border-collapse:separate;border-spacing:2px;font-size:0.7rem;"><thead><tr><th></th>'
   +shown.map(i=>`<th style="font-weight:500;color:var(--muted);">${hoursPad(Math.floor(i*size/60))}${size<60?':'+hoursPad((i*size)%60):''}</th>`).join('')+'</tr></thead><tbody>'
   +rows.map(r=>`<tr><td style="font-weight:600;padding-right:6px;white-space:nowrap;">${_cloudEsc(r.name)}</td>`+shown.map(i=>{const v=r.hours[i],a=v?(0.12+0.88*v/maxV):0;return `<td title="${_cloudEsc(r.name)} ${label(i)} · ${byOrders?v+' ออเดอร์':fmt(v)}" style="min-width:30px;height:28px;text-align:center;border-radius:4px;background:${v?`rgba(181,101,29,${a.toFixed(2)})`:'#f3efe9'};color:${a>0.55?'#fff':'inherit'};">${v?(byOrders?v:Math.round(v/100)/10+'k'):''}</td>`;}).join('')+'</tr>').join('')
   +'</tbody></table></div><div style="font-size:0.7rem;color:var(--muted);margin-top:6px;">'+(byOrders?'ตัวเลขคือจำนวนออเดอร์':'ตัวเลขเป็นพันบาท (k)')+' · สีเข้ม = สูง</div>';
}
