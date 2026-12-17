// ===== RQ/RP : ใบขอทำงาน (DRQ) และรายงานประจำวัน (DRP) =====
const RQ = (() => {
  const DISC = { BP:'Bored Pile', FT:'Footing / Column', SV:'Survey' };
  const ST = { none:'ยังไม่ทำ', draft:'กำลังกรอก', submitted:'รอตรวจ', returned:'ส่งกลับแก้', approved:'ตรวจแล้ว', sent:'ส่ง CSCKN แล้ว' };
  const PEOPLE = [['eng','วิศวกร','D20',5],['sup','ซุปเปอร์ไวเซอร์ / โฟร์แมน','D21',2],['srv','ช่างสำรวจ','D22',3],['tech','ช่างเทคนิค','F20',2],['safe','พนักงานความปลอดภัย','F21',5],['drv','คนขับเครื่องจักร','F22',3],['lab','คนงาน','I20',15],['oth','อื่นๆ','I21',0]];
  const EQUIP = [['exc','รถขุด','D23',2],['crane','รถเครน','D24',1],['comp','รถบดอัด','D25',1],['grad','รถเกรดเดอร์','F23',1],['doz','รถแทรกเตอร์','F24',1],['water','รถบรรทุกน้ำ','F25',1],['ten','รถบรรทุกสิบล้อ','I23',1],['low','รถบรรทุกหางปลา','I24',0],['flat','รถบรรทุกหางเรียบ','I25',1],['mini','รถแบคโฮเล็ก','N23',0],['sheep','รถบดล้อหนาม','N24',0]];
  const DAYS = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  const uid = () => Date.now().toString(36)+Math.random().toString(36).slice(2, 7);
  const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const addD = (s, n) => { const [y,m,d] = s.split('-').map(Number); return iso(new Date(y, m-1, d+n)); };
  const dow = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d).getDay(); };
  const dayTh = s => `${DAYS[dow(s)]} ${RQX.thShort(s)}`;
  const toast = (m, c) => typeof showToast === 'function' ? showToast(m, c||'green') : console.log(m);

  // ---------- กติกาวันส่ง ----------
  // ส่ง RQ ล่วงหน้า 2 วัน / วันศุกร์ส่งของ อา. จ. อ. / เสาร์-อาทิตย์ไม่มีรอบส่ง
  const rqTargets = d => dow(d) === 5 ? [2,3,4].map(n => addD(d, n)) : [0,6].includes(dow(d)) ? [] : [addD(d, 2)];
  const rqDue = work => ({ 1:addD(work, -3), 2:addD(work, -4) }[dow(work)] || addD(work, -2));

  // ---------- ฐานข้อมูลในเครื่อง ----------
  let db; const docs = new Map();
  const open = () => new Promise((ok, no) => { const r = indexedDB.open('rqrp_p03', 1);
    r.onupgradeneeded = () => ['docs','photos','plans','kv'].forEach(s => r.result.createObjectStore(s)); r.onsuccess = () => ok(db = r.result); r.onerror = () => no(r.error); });
  const tx = (s, mode, f) => new Promise((ok, no) => { const t = db.transaction(s, mode), q = f(t.objectStore(s)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); });
  const get = (s, k) => tx(s, 'readonly', o => o.get(k)), put = (s, k, v) => tx(s, 'readwrite', o => o.put(v, k));
  let cfg = { user:'', key:'', settings:{ sup:{ BP:[{}, {}], FT:[{}, {}], SV:[{}, {}] }, signer:'', signerPos:'วิศวกรสำนักงาน' }, since:'' };
  const saveCfg = () => put('kv', 'cfg', cfg);

  let from = 'home', office = false, pin = '', cur = null, view = 'home', busy = false, lastSync = null, syncErr = '';
  const online = () => !!RQRP_GAS_URL;

  // ---------- งาน / ตำแหน่ง ----------
  const work = (disc, id) => RQRP_WORKS[disc].find(w => w.id === id) || { name:id };
  const axisList = () => { try { return MASTER_PILES_ORDERED.filter(g => !/Static/.test(g.axis)); } catch (e) { return Object.keys(RQRP_STA).map(axis => ({ axis, piles:[1,2,3,4].map(n => ({ id:`${axis}-B${n}`, dia:1.5 })) })); } };
  const axisObj = a => axisList().find(g => g.axis === a);
  const sta = a => RQRP_STA[a] ?? RQRP_STA[a.replace(/-LT$/, '-L').replace(/-RT$/, '-R')] ?? null;
  const dia = a => (axisObj(a)?.piles[0]?.dia || 1.5).toFixed(2);
  const workName = (doc, i) => { const w = work(doc.disc, i.work); return ((doc.type === 'RP' && w.rpName) || w.name).replace('{P}', i.part||'').replace('{D}', dia(i.axis)); };
  const shortName = (doc, i) => { const n = { drill:'Working Pile', pour:'Pouring Concrete', bore:'Bored Pile', seismic:'Seismic Test', dynamic:'Dynamic Test', sonic:'Sonic logging test', casing:'Check Casing' }[i.work]; return n || workName(doc, i).replace('Joint Survey Checking : ', '')+(doc.disc === 'SV' && i.part ? ' '+i.part : ''); };
  const qtyText = i => { if (i.work === 'drill') { const t = (+i.soil||0)+(+i.rock||0); return t ? t.toFixed(2)+' m.' : ''; } return i.qty ? `${i.qty} ${i.unit||'ea.'}` : ''; };
  const sum = o => Object.values(o||{}).reduce((a, v) => a+(+v||0), 0);
  const weatherAt = (doc, h) => (doc.rain||[]).find(r => h >= r.from && h < r.to)?.k || '';

  // ---------- เอกสาร ----------
  const docId = (type, d, disc) => `${type}-${d}-${disc}`;
  const live = d => d.items.filter(i => !i.del);
  function make(type, workDate, disc) {
    const base = { id:docId(type, workDate, disc), type, disc, workDate, docDate:type === 'RQ' ? rqDue(workDate) : addD(workDate, 1), status:'draft', none:false, docNo:'', items:[], photos:[], log:[], rev:0, t:0, by:cfg.user };
    if (type === 'RP') {
      const prev = [...docs.values()].filter(x => x.type === 'RP' && x.disc === disc && x.workDate < workDate).sort((a,b) => a.workDate < b.workDate ? 1 : -1)[0];
      base.people = prev ? { ...prev.people } : Object.fromEntries(PEOPLE.map(p => [p[0], p[3]]));
      base.equip = prev ? { ...prev.equip } : Object.fromEntries(EQUIP.map(p => [p[0], p[3]]));
      base.rain = []; base.note = ''; base.rqNo = ''; pullRQ(base);
    }
    return base;
  }
  // ดึงรายการจาก RQ ของวันเดียวกันมาเป็นโครงรายงาน
  function pullRQ(rp) {
    const rq = docs.get(docId('RQ', rp.workDate, rp.disc)); if (!rq) return 0;
    let n = 0; if (rq.docNo) rp.rqNo = rq.docNo; if (rq.none && !live(rp).length) rp.none = true;
    live(rq).forEach(i => {
      const w = work(rp.disc, i.work);
      const mk = (wid, piles, sfx) => { const id = `${i.id}-${sfx}`; if (rp.items.some(x => x.id === id)) return;
        const u = work(rp.disc, wid); rp.items.push({ id, work:wid, axis:i.axis, part:i.part, piles, done:null, qty:wid === 'drill' ? '' : (piles?.length || 1), unit:u.unit||'ea.', soil:'', rock:'', remark:'', t:Date.now() }); n++; };
      if (w.rp) i.piles.forEach(p => w.rp.forEach(r => mk(r, [p], r+p))); else mk(i.work, i.piles, 'r');
    });
    return n;
  }
  const getDoc = (type, d, disc) => docs.get(docId(type, d, disc));
  const locked = d => ['approved','sent'].includes(d.status) || (d.status === 'submitted' && !office);
  async function store(d, note) {
    d.t = Date.now(); d.dirty = true; if (note) d.log.push({ t:d.t, by:office ? 'สำนักงาน' : cfg.user, m:note });
    docs.set(d.id, d); await put('docs', d.id, d); syncSoon();
  }
  let saveT; const touch = () => { const d = cur; clearTimeout(saveT); saveT = setTimeout(() => { if (d) store(d); }, 500); };
  const flush = async () => { clearTimeout(saveT); if (cur && !locked(cur) && (cur.t || live(cur).length || cur.none)) await store(cur); };

  // ---------- ตรวจความครบถ้วน ----------
  function check(d) {
    const err = [], warn = []; if (d.none) return { err, warn };
    const its = live(d); if (!its.length) err.push('ยังไม่มีรายการงาน ถ้าวันนั้นไม่ทำงานให้กด “ไม่มีการปฏิบัติงาน”');
    if (d.type === 'RP') {
      its.forEach(i => { const n = `${shortName(d, i)} ${i.axis}${i.piles?.length ? ' '+i.piles.join('/') : ''}`;
        if (i.done == null) err.push(`${n}: ยังไม่ได้เลือกว่าทำหรือไม่ได้ทำ`);
        if (!i.done) return;
        if (!qtyText(i)) err.push(`${n}: ยังไม่ใส่ปริมาณงาน`);
        const ph = d.photos.filter(p => !p.del && p.item === i.id);
        if (!ph.length) err.push(`${n}: ยังไม่มีรูป`); else if (ph.length % 6) warn.push(`${n}: มี ${ph.length} รูป (หนึ่งหน้าลงได้ 6 รูป)`);
        if (ph.some(p => p.h > p.w)) warn.push(`${n}: มีรูปแนวตั้ง ฟอร์มกำหนดให้ถ่ายแนวนอน`);
        if (ph.some(p => p.taken && p.taken !== d.workDate)) warn.push(`${n}: มีรูปที่ถ่ายคนละวันกับวันทำงาน`);
      });
      const rq = getDoc('RQ', d.workDate, d.disc); if (rq && rq.status === 'draft') warn.push('RQ ของวันนี้ยังไม่ได้ส่งตรวจ');
    }
    const miss = RQX.planPages(d).missing; if (miss.length) warn.push(`ไม่มีแบบแปลนของ ${miss.join(', ')} ต้องแนบหน้า PLAN เอง`);
    if (d.type === 'RQ' && iso(new Date()) > rqDue(d.workDate)) warn.push(`เลยกำหนดส่ง RQ แล้ว (กำหนด ${dayTh(rqDue(d.workDate))})`);
    return { err, warn };
  }

  // ---------- ซิงก์กับ Google ----------
  async function api(action, p = {}) {
    const r = await fetch(RQRP_GAS_URL, { method:'POST', body:JSON.stringify({ action, key:cfg.key, pin, ...p }) });
    const j = await r.json(); if (!j.ok) { const e = new Error(j.error||'ผิดพลาด'); e.data = j; throw e; } return j;
  }
  const b64 = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); });
  const unb64 = (s, t) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new Blob([u], { type:t }); };
  function merge(mine, srv) {        // สองคนแก้ใบเดียวกัน: รวมรายการและรูป ไม่ทับกัน
    const j = (a, b) => { const m = new Map(b.map(x => [x.id, x])); a.forEach(x => { const o = m.get(x.id); if (!o || (x.t||0) >= (o.t||0)) m.set(x.id, { ...x, up:x.up||o?.up }); else if (x.up) o.up = true; }); return [...m.values()]; };
    const newer = mine.t >= srv.t ? mine : srv, rank = { draft:0, returned:1, submitted:2, approved:3, sent:4 };
    const status = mine.statusT === srv.statusT ? newer.status : (mine.statusT||0) > (srv.statusT||0) ? mine.status : srv.status;
    return { ...newer, status, statusT:Math.max(mine.statusT||0, srv.statusT||0), items:j(mine.items, srv.items), photos:j(mine.photos, srv.photos), log:[...srv.log, ...mine.log.filter(l => !srv.log.some(s => s.t === l.t))].sort((a,b) => a.t-b.t), rev:srv.rev };
  }
  let since = addD(iso(new Date()), -45);
  let syT; const syncSoon = () => { if (online()) { clearTimeout(syT); syT = setTimeout(sync, 1500); } };
  async function sync(manual) {
    if (!online() || busy) return; if (!cfg.key) { syncErr = 'ยังไม่ได้ใส่รหัสทีมงาน'; return render(); }
    busy = true; syncErr = '';
    try {
      const r = await api('list', { since });
      if (r.settings) { cfg.settings = r.settings; await saveCfg(); }
      for (const s of r.docs) {
        const m = docs.get(s.id); if (m && m.rev === s.rev) continue;
        const n = m && m.dirty ? { ...merge(m, s), dirty:true } : { ...s, dirty:false };
        docs.set(s.id, n); await put('docs', n.id, n); if (cur?.id === n.id) { Object.assign(cur, n); docs.set(n.id, cur); }
      }
      for (const d of [...docs.values()]) {
        for (const p of d.photos.filter(p => !p.up && !p.del)) { const b = await get('photos', p.id); if (!b) continue; const i = d.items.find(x => x.id === p.item);
          await api('photo', { id:p.id, docId:d.id, set:RQX.names(d).set, dir:RQX.names(d).dir, sub:i ? (['seismic','sonic','dynamic'].includes(i.work) ? shortName(d, i)+' ' : '')+i.axis+(i.piles?.length ? '-'+i.piles.join('-') : '') : 'other', type:d.type, date:d.workDate, data:await b64(b) }); p.up = true; d.dirty = true; }
        for (let k = 0; d.dirty && k < 3; k++) { const t = d.t;
          try { const s = await api('save', { doc:{ ...d, dirty:undefined } }); d.rev = s.rev; if (d.t === t) d.dirty = false; }
          catch (e) { if (e.data?.error === 'conflict') Object.assign(d, merge(d, e.data.doc), { dirty:true }); else if (e.data?.error === 'locked') { Object.assign(d, e.data.doc, { dirty:false }); toast('ใบนี้สำนักงานตรวจแล้ว ใช้ฉบับบนระบบ', 'red'); } else throw e; } }
        await put('docs', d.id, d);
      }
      lastSync = new Date(); if (manual) toast('ซิงก์เรียบร้อย');
    } catch (e) { syncErr = navigator.onLine ? (({ key:'รหัสทีมงานไม่ถูกต้อง', pin:'รหัสสำนักงานไม่ถูกต้อง' })[e.message] || 'ซิงก์ไม่สำเร็จ: '+e.message) : 'ออฟไลน์ ข้อมูลเก็บในเครื่องแล้ว จะส่งขึ้นเมื่อมีสัญญาณ'; if (manual) toast(syncErr, 'red'); }
    busy = false; const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName||'') && root()?.contains(document.activeElement) || $('rq-add'); if (['home','cal'].includes(view) && !typing) render(); else { const s = $('rq-sync'); if (s) s.textContent = syncText(); }
  }
  const syncText = () => !online() ? 'โหมดทดลอง: ข้อมูลอยู่ในเครื่องนี้เครื่องเดียว' : syncErr || (lastSync ? 'ซิงก์ล่าสุด '+lastSync.toTimeString().slice(0, 5)+' น.' : 'กำลังเชื่อมต่อ…');
  async function photoBlob(id) { let b = await get('photos', id); if (!b && online()) { const r = await api('getPhoto', { id }); b = unb64(r.data, 'image/jpeg'); await put('photos', id, b); } return b; }
  async function planBlob(s) { let b = await get('plans', s); if (!b && online()) try { const r = await api('getPlan', { name:s }); b = unb64(r.data, 'image/jpeg'); await put('plans', s, b); } catch (e) {} return b; }
  const ctx = () => ({ settings:cfg.settings, photo:photoBlob, plan:planBlob });

  // ---------- หน้าจอ ----------
  const root = () => $('view-rqrp');
  function render() { if (!root()) return; const sc = root().closest('main')||document.scrollingElement, y = sc.scrollTop; root().innerHTML = view === 'home' ? home() : view === 'cal' ? calendar() : view === 'doc' ? editor() : settings(); if (view === 'doc') thumbs(); sc.scrollTop = y; }
  const toTop = () => { (root().closest('main')||document.scrollingElement).scrollTop = 0; };
  const badge = d => `<span class="rq-st ${d ? d.status : ''}">${ST[d ? d.status : 'none']}</span>`;
  const slots = (type, date) => `<div class="rq-slots">${Object.keys(DISC).map(k => { const d = getDoc(type, date, k); return `<button class="rq-slot" onclick="RQ.go('${type}','${date}','${k}')"><b>${DISC[k]}</b>${badge(d)}${d && !d.none && live(d).length ? `<div class="rq-muted">${live(d).length} รายการ</div>` : d?.none ? '<div class="rq-muted">ไม่มีงาน</div>' : ''}</button>`; }).join('')}</div>`;
  const ready = (type, date) => Object.keys(DISC).every(k => ['submitted','approved','sent'].includes(getDoc(type, date, k)?.status));
  function home() {
    const now = new Date(), td = iso(now), y = addD(td, -1), T = rqTargets(td), mins = RQRP_RP_HOUR*60-(now.getHours()*60+now.getMinutes());
    const rpDone = ready('RP', y), left = rpDone ? 'ส่งตรวจครบแล้ว' : mins > 0 ? `เหลือ ${Math.floor(mins/60)} ชม. ${mins%60} นาที` : 'เลยเวลาแล้ว';
    const wait = [...docs.values()].filter(d => d.status === 'submitted').sort((a,b) => a.workDate < b.workDate ? -1 : 1);
    const back = [...docs.values()].filter(d => d.status === 'returned');
    const late = []; for (let d = addD(td, -7); d < addD(td, 5); d = addD(d, 1)) { if (cfg.since && d <= cfg.since) continue;
      if (d > td && rqDue(d) < td && !ready('RQ', d)) late.push(['RQ', d]); if (d < y && !ready('RP', d)) late.push(['RP', d]); }
    return `<div class="rq-row rq-sp"><h2>RQ / RP</h2><div class="rq-row"><button class="rq-btn rq-sm" onclick="RQ.toggleOffice()">${office ? 'ออกจากโหมดสำนักงาน' : 'โหมดสำนักงาน'}</button>${office ? '<button class="rq-btn rq-sm" onclick="RQ.view(\'set\')">ตั้งค่า</button>' : ''}</div></div>
    <div class="rq-row rq-sp"><span class="rq-muted ${syncErr ? 'rq-late' : ''}" id="rq-sync">${esc(syncText())}</span>${online() ? '<button class="rq-link" onclick="RQ.sync(1)">ซิงก์เดี๋ยวนี้</button>' : ''}</div>${nav('home')}
    <div class="rq-grid2"><div><label class="f" for="rq-user">ชื่อวิศวกร</label><input type="text" id="rq-user" value="${esc(cfg.user)}" placeholder="ชื่อผู้กรอก" onchange="RQ.setUser(this.value)"></div>${online() ? `<div><label class="f" for="rq-key">รหัสทีมงาน</label><input type="password" id="rq-key" value="${esc(cfg.key)}" autocomplete="off" onchange="RQ.setKey(this.value)"></div>` : ''}</div>
    ${back.map(d => `<div class="rq-note err"><b>ต้องแก้: ${d.type} ${DISC[d.disc]} ${dayTh(d.workDate)}</b><div>${esc(d.comment||'')}</div><button class="rq-link" onclick="RQ.go('${d.type}','${d.workDate}','${d.disc}')">เปิดแก้ไข</button></div>`).join('')}
    ${office ? `<h3>รอตรวจ (${wait.length})</h3>${wait.map(d => `<button class="rq-card rq-chip" style="width:100%" onclick="RQ.go('${d.type}','${d.workDate}','${d.disc}')"><b>${d.type} ${DISC[d.disc]}</b> ${dayTh(d.workDate)}<div class="rq-muted">${d.none ? 'ไม่มีการปฏิบัติงาน' : live(d).length+' รายการ'} จาก ${esc(d.by||'-')}</div></button>`).join('') || '<p class="rq-muted">ไม่มีเอกสารรอตรวจ</p>'}` : ''}
    <h3>รายงาน (RP) ต้องส่งก่อน ${RQRP_RP_HOUR}.00 น.</h3><div class="rq-due"><header><b>งานวัน${dayTh(y)}</b><span class="${!rpDone && mins < 60 ? 'rq-late' : 'rq-muted'}">${left}</span></header>${slots('RP', y)}${office ? setBtn('RP', y) : ''}</div>
    <h3>ใบขอทำงาน (RQ) ต้องส่งวันนี้</h3>${T.map(d => `<div class="rq-due"><header><b>งานวัน${dayTh(d)}</b></header>${slots('RQ', d)}${office ? setBtn('RQ', d) : ''}</div>`).join('') || '<p class="rq-muted">วันเสาร์และอาทิตย์ไม่มีรอบส่ง RQ (งานของ อา. จ. อ. ส่งตั้งแต่วันศุกร์)</p>'}
    ${late.length ? `<h3 class="rq-late">ค้างส่ง</h3>${late.map(([t, d]) => `<div class="rq-due"><header><b>${t} งานวัน${dayTh(d)}</b></header>${slots(t, d)}</div>`).join('')}` : ''}
    <h3>เปิดวันอื่น</h3><div class="rq-card"><div class="rq-grid2"><div><label class="f" for="rq-ot">ประเภท</label><select id="rq-ot" onchange="RQ.other()"><option value="RQ">RQ ใบขอทำงาน</option><option value="RP">RP รายงาน</option></select></div><div><label class="f" for="rq-od">วันที่ทำงาน</label><input type="date" id="rq-od" onchange="RQ.other()"></div></div><div id="rq-oo" style="margin-top:10px"></div></div>`;
  }
  const nav = v => `<div class="rq-sw rq-nav">${[['home','งานที่ต้องส่ง'],['cal','ปฏิทิน']].map(([k, t]) => `<button class="${v === k ? 'on' : ''}" ${v === k ? 'aria-current="page"' : ''} onclick="RQ.view('${k}')">${t}</button>`).join('')}</div>`;

  // ---------- ปฏิทิน ----------
  let calM = '', calD = '';
  const sentOut = d => ['submitted','approved','sent'].includes(d?.status);
  const sentDay = d => { const l = d.log.filter(x => x.m === 'ส่งตรวจ').pop(); return l ? iso(new Date(l.t)) : d.docDate; };   // วันที่กดส่งจริง
  const ofDay = (type, date) => Object.keys(DISC).map(k => getDoc(type, date, k)).filter(Boolean);
  function calendar() {
    const td = iso(new Date()); calD = calD || td; calM = calM || calD.slice(0, 7);
    const [y, m] = calM.split('-').map(Number), first = `${calM}-01`, n = new Date(y, m, 0).getDate();
    let cells = '<i></i>'.repeat(dow(first));
    for (let i = 0; i < n; i++) {
      const d = addD(first, i), rq = ofDay('RQ', d), out = rq.filter(sentOut), cnt = out.reduce((a, x) => a+(x.none ? 0 : live(x).length), 0), rp = ofDay('RP', d).filter(sentOut).length;
      const q = cnt ? `<em>RQ ${cnt}</em>` : out.length ? '<em class="z">ไม่มีงาน</em>' : rq.some(x => live(x).length || x.none) ? '<em class="z">ร่าง</em>' : '';
      const p = rp ? `<em class="${rp >= Math.max(1, out.length) ? 'g' : 'w'}">RP ${rp}/${Math.max(out.length, rp)}</em>` : out.length && d < td ? '<em class="w">ขาด RP</em>' : '';
      cells += `<button class="${d === calD ? 'on' : ''} ${d === td ? 'td' : ''}" aria-label="${dayTh(d)} ${cnt ? 'RQ '+cnt+' รายการ' : ''}" onclick="RQ.calDay('${d}')"><b>${i+1}</b>${q}${p}</button>`;
    }
    const MN = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
    return `<div class="rq-row rq-sp"><h2>RQ / RP</h2><span class="rq-muted" id="rq-sync">${esc(syncText())}</span></div>${nav('cal')}
    <div class="rq-row rq-sp" style="margin-top:12px"><button class="rq-btn rq-sm" aria-label="เดือนก่อน" onclick="RQ.calMove(-1)">‹</button><b style="font-size:18px">${MN[m-1]} ${y+543}</b><button class="rq-btn rq-sm" aria-label="เดือนถัดไป" onclick="RQ.calMove(1)">›</button></div>
    <div class="rq-cal">${['อา','จ','อ','พ','พฤ','ศ','ส'].map(x => `<span>${x}</span>`).join('')}${cells}</div>
    <div class="rq-row rq-sp"><span class="rq-muted">RQ = จำนวนรายการที่ขอ, RP = ใบรายงานที่ส่งแล้ว</span>${calD === td ? '' : '<button class="rq-link" onclick="RQ.calDay()">ไปวันนี้</button>'}</div>${dayPanel(calD, td)}`;
  }
  function dayPanel(date, td) {
    const rq = ofDay('RQ', date).filter(d => d.none || live(d).length), total = rq.reduce((a, d) => a+(d.none ? 0 : live(d).length), 0);
    const card = d => { const rp = getDoc('RP', date, d.disc);
      const res = i => { if (!rp || !sentOut(rp)) return ''; const l = live(rp).filter(x => x.id.startsWith(i.id+'-')); if (!l.length) return ''; const ok = l.filter(x => x.done).length; return ok === l.length ? '<span class="rq-st approved">ทำแล้ว</span>' : ok ? '<span class="rq-st draft">ทำบางส่วน</span>' : '<span class="rq-st returned">ไม่ได้ทำ</span>'; };
      return `<div class="rq-card"><div class="rq-row rq-sp"><b style="font-size:17px">${DISC[d.disc]}</b>${badge(d)}</div>${d.none ? '<div class="rq-muted">ไม่มีการปฏิบัติงาน</div>' : `<ul class="rq-day">${live(d).map(i => `<li><div><b>${esc(i.axis)}${i.piles?.length ? ' '+esc(i.piles.join('/')) : ''}</b> ${esc(workName(d, i).replace('Joint Survey Checking : ', ''))}${d.disc === 'SV' && i.part ? ' ('+esc(i.part)+')' : ''}<div class="rq-muted">${esc(i.time)}</div></div>${res(i)}</li>`).join('')}</ul>`}
      <div class="rq-row"><button class="rq-btn rq-sm" onclick="RQ.go('RQ','${date}','${d.disc}')">เปิด RQ</button>${date <= td ? `<button class="rq-btn rq-sm" onclick="RQ.go('RP','${date}','${d.disc}')">${rp ? 'เปิด RP' : 'ทำ RP'}</button>` : ''}<span class="rq-muted">ผู้กรอก ${esc(d.by||'-')}</span></div></div>`; };
    const out = [...docs.values()].filter(d => d.type === 'RQ' && sentOut(d) && sentDay(d) === date).sort((a, b) => a.workDate < b.workDate ? -1 : a.workDate > b.workDate ? 1 : 0);
    const no = Object.keys(DISC).filter(k => !rq.some(d => d.disc === k));
    return `<h3>งานที่ขอไว้ของวัน${dayTh(date)} (${total} รายการ)</h3>${rq.map(card).join('') || '<p class="rq-muted">ยังไม่มี RQ ของวันนี้</p>'}${rq.length && no.length ? `<p class="rq-muted">ยังไม่มี RQ: ${no.map(k => DISC[k]).join(', ')}</p>` : ''}
    <h3>RQ ที่ส่งออกไปในวัน${dayTh(date)} (${out.length} ใบ)</h3>${out.map(d => `<button class="rq-card rq-chip" style="width:100%" onclick="RQ.go('RQ','${d.workDate}','${d.disc}')"><b>${DISC[d.disc]}</b> ของงานวัน${dayTh(d.workDate)}<div class="rq-muted">${d.none ? 'ไม่มีการปฏิบัติงาน' : live(d).map(i => esc(shortName(d, i)+' '+i.axis+(i.piles?.length ? ' '+i.piles.join('/') : ''))).join(', ')}</div></button>`).join('') || '<p class="rq-muted">ไม่ได้ส่ง RQ ในวันนี้</p>'}`;
  }
  const setBtn = (t, d) => `<div style="padding:8px 12px;border-top:1px solid #e3e9f4"><button class="rq-btn rq-sm" onclick="RQ.zipDay('${t}','${d}')">ดาวน์โหลดชุดทั้งวัน (.zip)</button></div>`;
  function other() { const t = $('rq-ot').value, d = $('rq-od').value; $('rq-oo').innerHTML = d ? slots(t, d)+(office ? setBtn(t, d) : '') : ''; }

  const ro = () => locked(cur);
  function itemCard(i) {
    const d = cur, rp = d.type === 'RP', dis = ro() ? 'disabled' : '', L = `${i.axis}${i.piles?.length ? ' '+i.piles.join('/') : ''}`;
    const ph = rp ? d.photos.filter(p => !p.del && p.item === i.id) : [];
    const q = f => `oninput="RQ.item('${i.id}','${f}',this.value)"`;
    return `<div class="rq-card"><div class="rq-item"><div><div class="ax">${esc(L)}</div><div>${esc(workName(d, i))}${d.disc === 'SV' && i.part ? ' ('+i.part+')' : ''}</div><div class="rq-muted">${RQX.staText(sta(i.axis))}${!rp ? ' · '+esc(i.time) : ''}</div></div>${ro() ? '' : `<button class="rq-btn rq-sm rq-bad" onclick="RQ.del('${i.id}')" aria-label="ลบ ${esc(L)}">ลบ</button>`}</div>
    ${rp ? `<div class="rq-sw" style="margin-top:8px"><button ${dis} class="${i.done ? 'on' : ''}" onclick="RQ.item('${i.id}','done',true,1)">ทำแล้ว</button><button ${dis} class="no ${i.done === false ? 'on' : ''}" onclick="RQ.item('${i.id}','done',false,1)">ไม่ได้ทำ</button></div>
    ${i.done ? `<div class="rq-grid2">${i.work === 'drill' ? `<div><label class="f">ความลึกดิน In Soil (ม.)</label><input ${dis} type="number" inputmode="decimal" step="0.01" value="${esc(i.soil)}" ${q('soil')}></div><div><label class="f">ความลึกหิน In Rock (ม.)</label><input ${dis} type="number" inputmode="decimal" step="0.01" value="${esc(i.rock)}" ${q('rock')}></div>` : `<div><label class="f">ปริมาณงาน (${esc(i.unit||'ea.')})</label><input ${dis} type="number" inputmode="decimal" value="${esc(i.qty)}" ${q('qty')}></div>`}<div><label class="f">หมายเหตุ</label><input ${dis} type="text" value="${esc(i.remark)}" ${q('remark')}></div></div>
    ${i.work === 'drill' ? `<div class="rq-muted" id="rq-t-${i.id}">ปริมาณงานรวม ${qtyText(i)||'-'}</div>` : ''}
    <div class="rq-photos">${ph.map(p => `<div class="rq-ph"><img alt="" data-ph="${p.id}">${ro() ? '' : `<button aria-label="ลบรูป" onclick="RQ.delPhoto('${p.id}')">×</button>`}${p.h > p.w ? '<span class="w">แนวตั้ง</span>' : p.taken && p.taken !== d.workDate ? `<span class="w">ถ่าย ${RQX.thShort(p.taken)}</span>` : ''}</div>`).join('')}</div>
    <div class="rq-row rq-sp" style="margin-top:8px"><span class="rq-muted">${ph.length} รูป</span>${ro() ? '' : `<label class="rq-btn rq-sm" style="cursor:pointer">เพิ่มรูป<input type="file" accept="image/*" multiple style="position:absolute;width:1px;height:1px;opacity:0" onchange="RQ.addPhotos('${i.id}',this)"></label>`}</div>` : ''}` : ''}</div>`;
  }
  function editor() {
    const d = cur, rp = d.type === 'RP', its = live(d), c = check(d), dis = ro() ? 'disabled' : '', done = ['approved','sent'].includes(d.status);
    const num = (list, o, k) => `<div class="rq-grid3">${list.map(([id, t]) => `<div><label class="f">${t}</label><input ${dis} type="number" inputmode="numeric" min="0" value="${o[id]||''}" oninput="RQ.num('${k}','${id}',this.value)"></div>`).join('')}</div>`;
    return `<button class="rq-link" onclick="RQ.back()">‹ กลับหน้ารวม</button>
    <div class="rq-row rq-sp"><h2>${d.type} ${DISC[d.disc]}</h2>${badge(d)}</div><div class="rq-muted">งานวัน${dayTh(d.workDate)} · ลงวันที่ ${RQX.thShort(d.docDate)}</div><div class="rq-muted" id="rq-sync">${esc(syncText())}</div>
    ${d.status === 'returned' ? `<div class="rq-note err"><b>สำนักงานส่งกลับให้แก้</b><div>${esc(d.comment)}</div></div>` : ''}
    ${done ? '' : `<div class="rq-row" style="margin:12px 0"><button class="rq-chip ${d.none ? 'on' : ''}" ${dis} onclick="RQ.none()">ไม่มีการปฏิบัติงาน</button>${!d.none && !ro() ? (rp ? `<button class="rq-btn rq-sm" onclick="RQ.repull()">ดึงจาก RQ อีกครั้ง</button>` : `<button class="rq-btn rq-sm" onclick="RQ.copyPrev()">คัดลอกจาก RQ ก่อนหน้า</button>`) : ''}</div>`}
    ${d.none ? '<div class="rq-card">ใบนี้จะออกว่า “ไม่มีการปฏิบัติงาน”</div>' : `<h3>รายการงาน (${its.length})</h3>${its.map(itemCard).join('')}${ro() ? '' : `<button class="rq-btn" style="width:100%" onclick="RQ.openAdd()">เพิ่มรายการงาน${rp ? 'นอก RQ' : ''}</button>`}`}
    ${rp ? `<h3>คน เครื่องจักร และอากาศ</h3><details class="rq-card"><summary>บุคลากร รวม ${sum(d.people)} คน</summary>${num(PEOPLE, d.people, 'people')}</details><details class="rq-card"><summary>เครื่องจักร รวม ${sum(d.equip)} คัน</summary>${num(EQUIP, d.equip, 'equip')}</details>
    <div class="rq-card"><b>สภาพอากาศ</b><div class="rq-muted">${(d.rain||[]).length ? '' : 'แจ่มใสทั้งวัน'}</div>${(d.rain||[]).map((r, n) => `<div class="rq-row rq-sp"><span>${r.k === 'heavy' ? 'ฝนตกหนัก' : 'ฝนตกเล็กน้อย'} ${r.from}.00 - ${r.to}.00 น.</span>${ro() ? '' : `<button class="rq-link" onclick="RQ.rainDel(${n})">ลบ</button>`}</div>`).join('')}
    ${ro() ? '' : `<div class="rq-grid3" style="margin-top:8px"><select id="rq-rk" aria-label="ชนิดฝน"><option value="light">เล็กน้อย</option><option value="heavy">หนัก</option></select><select id="rq-r1" aria-label="ตั้งแต่">${hrs(0, 23, 13)}</select><select id="rq-r2" aria-label="ถึง">${hrs(1, 24, 14)}</select></div><button class="rq-btn rq-sm" style="margin-top:8px" onclick="RQ.rainAdd()">เพิ่มช่วงฝนตก</button>`}</div>
    <label class="f" for="rq-nt">บันทึกเพิ่มเติม / ปัญหาอุปสรรคและการแก้ไข</label><textarea id="rq-nt" rows="3" ${dis} oninput="RQ.field('note',this.value)">${esc(d.note)}</textarea>` : ''}
    <div id="rq-chk">${checkBox(c)}</div>
    ${office ? `<h3>สำนักงาน</h3><div class="rq-card"><div class="rq-grid2"><div><label class="f" for="rq-no">เลขที่เอกสาร</label><input type="text" id="rq-no" value="${esc(d.docNo)}" ${done && d.status === 'sent' ? 'disabled' : ''} oninput="RQ.field('docNo',this.value)"></div>${rp ? `<div><label class="f" for="rq-rn">อ้างถึง RQ เลขที่</label><input type="text" id="rq-rn" value="${esc(d.rqNo)}" oninput="RQ.field('rqNo',this.value)"></div>` : ''}</div>
      ${d.status === 'submitted' ? `<label class="f" for="rq-cm">สิ่งที่ต้องแก้ (กรณีส่งกลับ)</label><textarea id="rq-cm" rows="2"></textarea><div class="rq-row" style="margin-top:8px"><button class="rq-btn rq-bad" onclick="RQ.ret()">ส่งกลับให้แก้</button></div>` : ''}
      ${done ? `<div class="rq-row" style="margin-top:12px"><button class="rq-btn rq-pri" onclick="RQ.excel()">ดาวน์โหลด Excel</button><button class="rq-btn" onclick="RQ.pdf('plan')">PDF เฉพาะ PLAN</button>${online() ? '<button class="rq-btn" onclick="RQ.toDrive()">เก็บ Excel ลง Drive</button>' : ''}</div><div class="rq-row" style="margin-top:8px">${d.status === 'approved' ? '<button class="rq-btn rq-ok" onclick="RQ.sent()">บันทึกว่าส่ง CSCKN แล้ว</button>' : ''}<button class="rq-btn rq-bad" onclick="RQ.reopen()">เปิดให้แก้อีกครั้ง</button></div>` : ''}</div>` : ''}
    ${d.log.length ? `<details style="margin-top:14px"><summary>ประวัติ</summary>${d.log.map(l => `<div class="rq-muted">${new Date(l.t).toLocaleString('th-TH', { dateStyle:'short', timeStyle:'short' })} ${esc(l.by)}: ${esc(l.m)}</div>`).join('')}</details>` : ''}
    <div class="rq-bar"><button class="rq-btn" onclick="RQ.pdf()">${done ? 'PDF ทั้งชุด' : 'ดูตัวอย่าง'}</button>${office && d.status === 'submitted' ? '<button class="rq-btn rq-ok" onclick="RQ.approve()">ตรวจผ่าน</button>' : ['draft','returned'].includes(d.status) ? '<button class="rq-btn rq-pri" onclick="RQ.submit()">ส่งให้สำนักงานตรวจ</button>' : ''}</div>`;
  }
  const hrs = (a, b, s) => Array.from({ length:b-a+1 }, (_, i) => `<option ${a+i === s ? 'selected' : ''} value="${a+i}">${a+i}.00 น.</option>`).join('');
  const checkBox = c => (c.err.length ? `<div class="rq-note err"><b>ต้องทำก่อนส่ง</b><ul>${c.err.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '')+(c.warn.length ? `<div class="rq-note"><b>ตรวจดูอีกครั้ง</b><ul>${c.warn.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '');
  const reCheck = () => { const e = $('rq-chk'); if (e) e.innerHTML = checkBox(check(cur)); };
  async function thumbs() { for (const im of root().querySelectorAll('img[data-ph]')) { try { const b = await photoBlob(im.dataset.ph); if (b) { im.src = URL.createObjectURL(b); im.onload = () => URL.revokeObjectURL(im.src); } } catch (e) { im.alt = 'โหลดรูปไม่ได้'; } } }

  // ---------- เพิ่มรายการ ----------
  let add = null;
  function openAdd() { add = { work:'', part:'', axis:'', piles:[], t1:'08.00', t2:'17.00' }; drawAdd(); }
  function drawAdd() {
    let s = $('rq-add'); if (!s) { s = document.createElement('div'); s.id = 'rq-add'; s.className = 'rq-sheet'; root().appendChild(s); }
    const d = cur, rp = d.type === 'RP', W = RQRP_WORKS[d.disc].filter(w => rp ? !w.rp : !w.rpOnly), w = W.find(x => x.id === add.work), ax = axisObj(add.axis);
    const label = x => (x.th && d.disc !== 'BP' ? `${x.th}<small>${esc(x.name.replace('Joint Survey Checking : ', '').replace(' {P}', ''))}</small>` : esc((rp && x.rpName || x.name).replace(/ Dia\. \{D\} m\./, '')));
    s.innerHTML = `<div role="dialog" aria-label="เพิ่มรายการงาน"><div class="rq-row rq-sp"><h2>เพิ่มรายการงาน</h2><button class="rq-link" onclick="RQ.closeAdd()">ปิด</button></div>
    <h3>งาน</h3><div class="rq-works">${W.map(x => `<button class="rq-chip ${add.work === x.id ? 'on' : ''}" onclick="RQ.addSet('work','${x.id}')">${label(x)}</button>`).join('')}</div>
    ${w?.parts && !w.noPart && w.parts.length > 1 ? `<h3>ชิ้นส่วน</h3><div class="rq-chips">${w.parts.map(p => `<button class="rq-chip ${add.part === p ? 'on' : ''}" onclick="RQ.addSet('part','${p}')">${p}</button>`).join('')}</div>` : ''}
    <h3>ตอม่อ</h3><div class="rq-row" style="flex-wrap:nowrap"><input type="text" id="rq-ax" list="rq-axl" placeholder="พิมพ์เลข เช่น 158" value="${esc(add.axis)}" autocomplete="off" onchange="RQ.addAxis(this.value)"><datalist id="rq-axl">${axisList().map(g => `<option value="${g.axis}">`).join('')}</datalist></div><div class="rq-muted">${ax ? RQX.staText(sta(ax.axis)) : add.axis ? 'ไม่พบตอม่อนี้' : ''}</div>
    ${w?.pile && ax ? `<h3>เข็ม</h3><div class="rq-chips">${ax.piles.map(p => p.id.slice(ax.axis.length+1)).map(b => `<button class="rq-chip ${add.piles.includes(b) ? 'on' : ''}" onclick="RQ.addPile('${b}')">${b}</button>`).join('')}</div>` : ''}
    ${rp ? '' : `<div class="rq-grid2"><div><label class="f">เริ่ม</label><input type="text" value="${add.t1}" onchange="RQ.addSet('t1',this.value)"></div><div><label class="f">ถึง</label><input type="text" value="${add.t2}" onchange="RQ.addSet('t2',this.value)"></div></div>`}
    <button class="rq-btn rq-pri" style="width:100%;margin-top:18px" ${w && ax && (!w.pile || add.piles.length) && (!w.parts || add.part) ? '' : 'disabled'} onclick="RQ.addOk()">เพิ่มรายการ</button></div>`;
  }
  function addSet(k, v) { add[k] = v; if (k === 'work') { const w = work(cur.disc, v); add.part = w.parts && (w.noPart || w.parts.length === 1) ? w.parts[0] : w.parts?.includes(add.part) ? add.part : ''; } drawAdd(); }
  function addAxis(v) { v = v.trim().toUpperCase(); if (/^\d+$/.test(v)) v = 'P03-'+v; add.axis = v; add.piles = []; drawAdd(); }
  const addPile = b => { add.piles = add.piles.includes(b) ? add.piles.filter(x => x !== b) : [...add.piles, b].sort(); drawAdd(); };
  function addOk() {
    const w = work(cur.disc, add.work), i = { id:uid(), work:add.work, axis:add.axis, part:add.part, piles:w.pile ? add.piles : [], t:Date.now() };
    if (live(cur).some(x => x.work === i.work && x.axis === i.axis && x.part === i.part && x.piles.join() === i.piles.join())) return toast('มีรายการนี้แล้ว', 'red');
    if (cur.type === 'RQ') i.time = `${add.t1} - ${add.t2} น.`; else Object.assign(i, { done:true, qty:i.work === 'drill' ? '' : i.piles.length||1, unit:w.unit||'ea.', soil:'', rock:'', remark:'' });
    cur.items.push(i); cur.none = false; closeAdd(); store(cur); render();
  }
  const closeAdd = () => { $('rq-add')?.remove(); add = null; };

  // ---------- รูปถ่าย ----------
  async function exifDate(f) {       // อ่านวันที่ถ่ายจริงจาก EXIF เท่านั้น ไม่เดาจากวันที่ไฟล์
    const v = new DataView(await f.slice(0, 131072).arrayBuffer()); if (v.byteLength < 12 || v.getUint16(0) !== 0xFFD8) return '';
    let o = 2; while (o+10 < v.byteLength) { const m = v.getUint16(o), l = v.getUint16(o+2);
      if (m === 0xFFE1 && v.getUint32(o+4) === 0x45786966) { try { const t = o+10, le = v.getUint16(t) === 0x4949, g2 = p => v.getUint16(p, le), g4 = p => v.getUint32(p, le);
          const scan = (d, tag) => { const n = g2(d); for (let i = 0; i < n; i++) { const e = d+2+i*12; if (g2(e) === tag) return e; } return 0; };
          const i0 = t+g4(t+4), x = scan(i0, 0x8769), e = x && scan(t+g4(x+8), 0x9003) || scan(i0, 0x0132); if (!e) return '';
          let s = ''; const p = t+g4(e+8); for (let i = 0; i < 10; i++) s += String.fromCharCode(v.getUint8(p+i)); return /^\d{4}:\d\d:\d\d$/.test(s) ? s.replace(/:/g, '-') : ''; } catch (e) { return ''; } }
      if ((m & 0xFF00) !== 0xFF00) break; o += 2+l; } return '';
  }
  async function addPhotos(itemId, inp) {
    const d = cur, fs = [...inp.files]; inp.value = ''; let bad = 0;
    for (const f of fs) try {
      const taken = await exifDate(f), im = await createImageBitmap(f, { imageOrientation:'from-image' }), s = Math.min(1, 1600/Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width*s); c.height = Math.round(im.height*s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)), id = uid(); await put('photos', id, b);
      d.photos.push({ id, item:itemId, w:c.width, h:c.height, taken, t:Date.now() });
    } catch (e) { bad++; }
    await store(d); render(); if (bad) toast(`เปิดรูปไม่ได้ ${bad} ไฟล์`, 'red');
  }

  // ---------- คำสั่ง ----------
  const api2 = {
    DISC, PEOPLE, EQUIP, workName, shortName, sta, qtyText, sum, weatherAt, rqTargets, rqDue, check, docs, sync, other, openAdd, closeAdd, addSet, addAxis, addPile, addOk, addPhotos,
    async show() { if (!db) { await open(); const c = await get('kv', 'cfg'); if (c) cfg = c; if (!cfg.since) { cfg.since = addD(iso(new Date()), -1); await saveCfg(); } (await tx('docs', 'readonly', o => o.getAll())).forEach(d => docs.set(d.id, d)); sync(); setInterval(() => document.visibilityState === 'visible' && sync(), 60000); window.addEventListener('online', () => sync()); } render(); $('tab-rqrp')?.scrollIntoView({ inline:'center', block:'nearest' }); },
    setUser(v) { cfg.user = v.trim(); saveCfg(); }, setKey(v) { cfg.key = v.trim(); saveCfg(); sync(1); },
    async go(type, date, disc) { if (!cfg.user && !office) { toast('ใส่ชื่อวิศวกรก่อน', 'red'); $('rq-user')?.focus(); return; } cur = getDoc(type, date, disc) || make(type, date, disc); if (view !== 'doc') from = view; view = 'doc'; render(); toTop(); },
    async back() { await flush(); cur = null; view = from; render(); toTop(); },
    view(v) { view = v; render(); toTop(); },
    calDay(d) { calD = d || iso(new Date()); calM = calD.slice(0, 7); render(); },
    calMove(n) { const [y, m] = calM.split('-').map(Number), d = new Date(y, m-1+n, 1); calM = iso(d).slice(0, 7); const a = calM+'-01', t = iso(new Date()); calD = t.slice(0, 7) === calM ? t : a; if (a < since) { since = a; sync(); } render(); },
    item(id, f, v, re) { const i = cur.items.find(x => x.id === id); i[f] = v; i.t = Date.now(); touch(); if (re) render(); else { const t = $('rq-t-'+id); if (t) t.textContent = 'ปริมาณงานรวม '+(qtyText(i)||'-'); reCheck(); } },
    del(id) { const i = cur.items.find(x => x.id === id); i.del = true; i.t = Date.now(); store(cur); render(); },
    delPhoto(id) { const p = cur.photos.find(x => x.id === id); p.del = true; p.t = Date.now(); store(cur); render(); },
    none() { cur.none = !cur.none; store(cur); render(); },
    num(k, id, v) { cur[k][id] = +v||0; touch(); }, field(f, v) { cur[f] = v; touch(); },
    rainAdd() { const a = +$('rq-r1').value, b = +$('rq-r2').value; if (b <= a) return toast('เวลาสิ้นสุดต้องหลังเวลาเริ่ม', 'red'); cur.rain.push({ k:$('rq-rk').value, from:a, to:b }); store(cur); render(); },
    rainDel(n) { cur.rain.splice(n, 1); store(cur); render(); },
    repull() { const n = pullRQ(cur); store(cur); render(); toast(n ? `เพิ่ม ${n} รายการจาก RQ` : 'ไม่มีรายการใหม่จาก RQ', n ? 'green' : 'blue'); },
    copyPrev() { const p = [...docs.values()].filter(x => x.type === 'RQ' && x.disc === cur.disc && x.workDate < cur.workDate && live(x).length).sort((a,b) => a.workDate < b.workDate ? 1 : -1)[0]; if (!p) return toast('ไม่มี RQ ก่อนหน้า', 'red'); live(p).forEach(i => cur.items.push({ ...i, id:uid(), t:Date.now() })); store(cur); render(); },
    async submit() { const c = check(cur); if (c.err.length) { $('rq-chk').scrollIntoView({ behavior:'smooth', block:'center' }); return toast('ยังกรอกไม่ครบ', 'red'); } cur.by = cfg.user||cur.by; stat('submitted', 'ส่งตรวจ'); },
    approve() { const c = check(cur); if (c.err.length) { $('rq-chk').scrollIntoView({ block:'center' }); return toast('ยังกรอกไม่ครบ', 'red'); } stat('approved', 'ตรวจผ่าน'); },
    ret() { const m = $('rq-cm').value.trim(); if (!m) { $('rq-cm').focus(); return toast('เขียนสิ่งที่ต้องแก้ก่อน', 'red'); } cur.comment = m; stat('returned', 'ส่งกลับ: '+m); },
    sent() { stat('sent', 'ส่ง CSCKN แล้ว'); }, reopen() { cur.comment = 'สำนักงานเปิดให้แก้อีกครั้ง'; stat('returned', 'เปิดให้แก้อีกครั้ง'); },
    async excel() { try { toast('กำลังสร้าง Excel…', 'blue'); await needPlans([cur]); dl(await RQX.xlsx(cur, ctx()), RQX.names(cur).base+'.xlsx'); } catch (e) { toast(e.message, 'red'); } },
    async pdf(only) { const w = window.open('', '_blank'); if (!w) return toast('เบราว์เซอร์กันหน้าต่างใหม่ไว้ ให้อนุญาตก่อน', 'red');
      w.document.write('<p style="font:16px sans-serif">กำลังจัดหน้า…</p>');
      try { await flush(); await needPlans([cur]); const h = await RQX.html(cur, ctx(), only); w.document.open(); w.document.write(h); w.document.close(); const ok = ['approved','sent'].includes(cur.status); w.document.title = only === 'plan' ? RQX.names(cur).plan : RQX.names(cur).base; await Promise.all([...w.document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))); await w.document.fonts.ready; if (ok) w.print(); } catch (e) { w.close(); toast(e.message, 'red'); } },
    async zipDay(t, date) { const list = Object.keys(DISC).map(k => getDoc(t, date, k)).filter(d => d && ['approved','sent'].includes(d.status)); if (!list.length) return toast('ยังไม่มีใบที่ตรวจผ่านของวันนี้', 'red');
      try { toast('กำลังรวมไฟล์…', 'blue'); await needPlans(list); const z = new JSZip(); for (const d of list) { const n = RQX.names(d), f = z.folder(n.set).folder(n.dir); f.file(n.base+'.xlsx', await RQX.xlsx(d, ctx())); const c = {}; for (const p of d.photos.filter(p => !p.del)) { const i = live(d).find(x => x.id === p.item); if (!i || i.done === false) continue; const s = (['seismic','sonic','dynamic'].includes(i.work) ? shortName(d, i)+' ' : '')+i.axis+(i.piles?.length ? '-'+i.piles.join('-') : ''); c[s] = (c[s]||0)+1; f.file(`Pictures/${s}/${String(c[s]).padStart(2, '0')}.jpg`, await photoBlob(p.id)); } }
        dl(await z.generateAsync({ type:'blob' }), RQX.names(list[0]).set+'.zip'); if (list.length < 3) toast(`รวมเฉพาะ ${list.length} จาก 3 ใบที่ตรวจผ่าน`, 'blue'); } catch (e) { toast(e.message, 'red'); } },
    async toDrive() { try { toast('กำลังส่งขึ้น Drive…', 'blue'); await needPlans([cur]); const n = RQX.names(cur); await api('file', { name:n.base+'.xlsx', set:n.set, dir:n.dir, type:cur.type, date:cur.workDate, data:await b64(await RQX.xlsx(cur, ctx())) }); toast('เก็บลง Drive แล้ว'); } catch (e) { toast('ส่งขึ้น Drive ไม่ได้: '+e.message, 'red'); } },
    async toggleOffice() { if (office) { office = false; pin = ''; return render(); } if (!online()) { office = true; return render(); } askPin(); },
    async pinOk() { pin = $('rq-pin').value; try { await api('pin'); office = true; $('rq-add').remove(); render(); } catch (e) { pin = ''; toast(e.message === 'pin' ? 'รหัสสำนักงานไม่ถูกต้อง' : e.message === 'key' ? 'รหัสทีมงานไม่ถูกต้อง แก้ช่องรหัสทีมงานก่อน' : 'ตรวจรหัสไม่ได้: '+e.message, 'red'); } },
    setSup(k, n, f, v) { (cfg.settings.sup[k][n] ||= {})[f] = v.trim(); }, setS(f, v) { cfg.settings[f] = v.trim(); },
    async saveSet() { await saveCfg(); try { if (online()) await api('settings', { settings:cfg.settings }); toast('บันทึกแล้ว'); } catch (e) { toast('บันทึกขึ้นระบบไม่ได้: '+e.message, 'red'); } },
    async plans(inp) { let n = 0, stop = ''; const bad = [], all = inp.files.length; for (const f of inp.files) { if (stop) break; toast(`กำลังนำเข้า ${n+1} จาก ${all} แผ่น อย่าเพิ่งปิดหน้านี้`, 'blue'); const m = /^((?:BP|FT|CL)\d\d)\.jpe?g$/i.exec(f.name), k = m && m[1].toUpperCase(); if (!k || !RQRP_PLANS[k]) { bad.push(f.name); continue; } await put('plans', k, f); if (online()) try { await api('putPlan', { name:k, data:await b64(f) }); } catch (e) { stop = e.message === 'bad name' ? 'สคริปต์ Google ยังเป็นรุ่นเก่า ให้อัปเดต rqrp_gas.gs แล้ว Deploy ใหม่' : 'ขึ้น Drive ไม่ได้: '+e.message; break; } n++; } await planState(); render(); if (stop) return toast(stop, 'red'); toast(`นำเข้า ${n} แผ่น${bad.length ? ' ไม่รู้จัก: '+bad.join(', ') : ''}`, bad.length ? 'red' : 'green'); },
  };
  function stat(s, m) { cur.status = s; cur.statusT = Date.now(); store(cur, m); render(); toast(m); toTop(); }
  const dl = (b, n) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = n; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  async function needPlans(list) { const s = new Set(list.flatMap(d => RQX.planPages(d).pages.map(p => p.sheet))), miss = []; for (const k of s) if (!await planBlob(k)) miss.push(k); if (miss.length) toast(`ยังไม่มีไฟล์แบบแปลน ${miss.join(', ')} หน้า PLAN จะขาด (นำเข้าที่ตั้งค่า)`, 'red'); }
  function askPin() { const s = document.createElement('div'); s.id = 'rq-add'; s.className = 'rq-sheet'; s.innerHTML = `<form onsubmit="event.preventDefault();RQ.pinOk()" style="display:contents"><div role="dialog" aria-label="รหัสสำนักงาน"><h2>โหมดสำนักงาน</h2><label class="f" for="rq-pin">รหัสสำนักงาน</label><input type="password" id="rq-pin" autocomplete="off"><div class="rq-row" style="margin-top:14px"><button class="rq-btn rq-pri">เข้าใช้งาน</button><button type="button" class="rq-btn" onclick="RQ.closeAdd()">ยกเลิก</button></div></div></form>`; root().appendChild(s); $('rq-pin').focus(); }
  let have = []; const planState = async () => { have = await tx('plans', 'readonly', o => o.getAllKeys()); };
  function settings() {
    const S = cfg.settings, f = (k, n, id, ph, t) => `<input type="${t||'text'}" aria-label="${ph}" placeholder="${ph}" value="${esc(S.sup[k]?.[n]?.[id]||'')}" onchange="RQ.setSup('${k}',${n},'${id}',this.value)">`;
    planState().then(() => { const e = $('rq-pl'); if (e) e.textContent = [['BP','เข็มเจาะ RS-SDW-0106.02'],['FT','ฐานราก RS-SDW-0195.02'],['CL','เสา RS-SDW-0254.00']].map(([k, t]) => { const A = Object.keys(RQRP_PLANS).filter(s => s.startsWith(k)), no = A.filter(s => !have.includes(s)); return `${t}: มีในเครื่องนี้ ${A.length-no.length}/${A.length} แผ่น${no.length && no.length < A.length ? ' ขาด '+no.join(', ') : ''}`; }).join('\n'); });
    return `<button class="rq-link" onclick="RQ.view('home')">‹ กลับหน้ารวม</button><h2>ตั้งค่า</h2>
    <h3>ผู้ลงชื่อในฟอร์ม</h3><div class="rq-grid2"><input type="text" aria-label="ชื่อผู้ลงนาม" placeholder="ชื่อ-สกุล" value="${esc(S.signer)}" onchange="RQ.setS('signer',this.value)"><input type="text" aria-label="ตำแหน่ง" placeholder="ตำแหน่ง" value="${esc(S.signerPos)}" onchange="RQ.setS('signerPos',this.value)"></div>
    <h3>ผู้ควบคุมงานผู้รับจ้าง (พิมพ์ใน RQ)</h3>${Object.keys(DISC).map(k => `<div class="rq-card"><b>${DISC[k]}</b>${[0,1].map(n => `<div class="rq-grid3" style="margin-top:8px">${f(k,n,'name','ชื่อ-สกุล')}${f(k,n,'pos','ตำแหน่ง')}${f(k,n,'tel','เบอร์โทร','tel')}</div>`).join('')}</div>`).join('')}
    <button class="rq-btn rq-pri" onclick="RQ.saveSet()">บันทึกการตั้งค่า</button>
    <h3>แบบแปลนสำหรับหน้า PLAN</h3><div class="rq-card"><div id="rq-pl" style="white-space:pre-line"></div><label class="rq-btn rq-sm" style="margin-top:8px;cursor:pointer">เลือกไฟล์แบบแปลน<input type="file" accept="image/jpeg" multiple style="position:absolute;width:1px;height:1px;opacity:0" onchange="RQ.plans(this)"></label><div class="rq-muted">เลือกทั้ง 39 ไฟล์พร้อมกันได้ (BP01-11, FT01-11, CL01-17)</div></div>`;
  }
  return api2;
})();
