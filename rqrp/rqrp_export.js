// ===== RQ/RP : สร้าง Excel ฟอร์มเดิม และหน้าพิมพ์ PDF =====
const RQX = (() => {
  const BASE = 'rqrp/';
  const xe = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
  const TH_M = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  const thShort = d => { const [y,m,dd] = d.split('-').map(Number); return `${dd} ${TH_M[m-1]} ${String(y+543).slice(2)}`; };
  const fileDate = d => { const [y,m,dd] = d.split('-').map(Number); return `${String(dd).padStart(2,'0')}.${String(m).padStart(2,'0')}.${String(y+543).slice(2)}`; };
  const staText = v => v == null ? '' : `STA. ${Math.floor(v/1000)}+${(v%1000).toFixed(3).padStart(7,'0')}`;
  // serial วันที่ของ Excel  (ฟอร์ม RQ เดิมใส่ปี พ.ศ. ตรง ๆ / ฟอร์ม RP ใส่ปี ค.ศ.)
  const serial = (d, be) => { const [y,m,dd] = d.split('-').map(Number); return Math.round((Date.UTC(y+(be?543:0),m-1,dd) - Date.UTC(1899,11,30))/864e5); };

  function setCell(xml, ref, v) {
    const re = new RegExp(`<c r="${ref}"((?: s="\\d+")?)[^>]*?(?:/>|>[\\s\\S]*?</c>)`);
    if (!re.test(xml)) throw new Error('ไม่พบช่อง '+ref+' ในฟอร์ม');
    return xml.replace(re, (_, s) => {
      if (v === '' || v == null) return `<c r="${ref}"${s}/>`;
      if (typeof v === 'number') return `<c r="${ref}"${s}><v>${v}</v></c>`;
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
    });
  }

  // ---------- แถวในตารางฟอร์ม (ใช้ร่วมกันทั้ง Excel และ PDF) ----------
  // คืนค่า [{no, text, d, axis, pile, sta, time, qty, remark, head}]
  function formRows(doc) {
    const rq = doc.type === 'RQ', out = [];
    const its = doc.items.filter(i => !i.del && (rq || i.done !== false));
    if (!rq) RQRP_BOQ[doc.disc].forEach(([no, text]) => out.push({ no, text, head:true }));
    if (doc.none || !its.length) { out.push({ no:1, text:'ไม่มีการปฏิบัติงาน', sta:'-', time:'-', qty:'-' }); return out; }
    if (doc.disc === 'SV') {
      const g = new Map();
      its.forEach(i => { const k = RQ.workName(doc, i); if (!g.has(k)) g.set(k, []); g.get(k).push(i); });
      let n = 0;
      g.forEach((list, k) => {
        out.push({ no:++n, text:k, head:true });
        list.forEach(i => out.push({ text:`: ${i.part ? i.part+' ' : ''}${i.axis}${i.piles?.length ? ' '+i.piles.join('/') : ''}`,
          sta:RQ.sta(i.axis), time:i.time, qty:RQ.qtyText(i), remark:i.remark }));
      });
      return out;
    }
    its.forEach((i, n) => {
      const bp = doc.disc === 'BP';
      let d = '';
      if (!rq && i.work === 'drill') d = [i.soil ? `In Soil ${(+i.soil).toFixed(2)} m.` : '', i.rock ? `In Rock ${(+i.rock).toFixed(2)} m.` : ''].filter(Boolean).join(' ');
      out.push({ no: rq || bp ? n+1 : '', text:(!rq && !bp ? ': ' : '')+RQ.workName(doc, i), d, axis:i.axis,
        pile:i.piles?.length ? (rq ? '' : '#')+i.piles.join('/') : '', sta:RQ.sta(i.axis), time:i.time, qty:RQ.qtyText(i), remark:i.remark });
    });
    return out;
  }

  // ---------- แปลน ----------
  const base = a => a.replace(/-(LT|RT|L|R)$/, ''), side = a => /-(LT|L)$/.test(a) ? 0 : /-(RT|R)$/.test(a) ? 1 : null;
  // งานไหนใช้แบบชุดไหน: BP = 0106 เข็ม, FT = 0195 ฐานราก, CL = 0254 เสา
  function planKind(doc, i) {
    if (doc.disc === 'BP' || (doc.disc === 'SV' && ['casing','dev'].includes(i.work))) return 'BP';
    return i.part === 'Pile Cap' ? 'FT' : 'CL';
  }
  const sheetFor = (doc, i) => { const k = planKind(doc, i), a = base(i.axis); return Object.keys(RQRP_PLANS).find(s => s.startsWith(k) && RQRP_PLANS[s].a.includes(a)) || null; };
  const ORD = { BP:0, FT:1, CL:2 };
  function planPages(doc) {           // -> [{sheet, axes:Map(ตอม่อ -> [รายการ])}], missing:[axis]
    const m = new Map(), missing = new Set();
    if (!doc.none) doc.items.filter(i => !i.del && (doc.type === 'RQ' || i.done !== false)).forEach(i => {
      const s = sheetFor(doc, i); if (!s) { missing.add(i.axis); return; }
      if (!m.has(s)) m.set(s, new Map());
      const ax = m.get(s), k = base(i.axis); if (!ax.has(k)) ax.set(k, []);
      ax.get(k).push(i);
    });
    const key = s => ORD[s.slice(0, 2)]*100+ +s.slice(2);
    return { pages:[...m].sort((a,b) => key(a[0])-key(b[0])).map(([sheet, axes]) => ({ sheet, axes })), missing:[...missing] };
  }
  const recs = () => { try { return records; } catch (e) { return []; } };
  const shapes = { GREEN:'92D050', YEL:'FFFF00', BLUE:'5B9BD5', SKY:'BDD7EE' };
  // ตำแหน่งเข็มรอบศูนย์ฐาน (พิกเซล) เรียง B1, B2, ...
  function pileOff(n, a) {
    if (/^P03-16[234]$/.test(a)) return [[8.5,-4.7],[-.2,9.7],[-8.5,4.7],[.2,-9.7],[0,0]];       // VP3 เอียง 30 องศา
    if (n === 6) return [[6,-10],[6,0],[6,10],[-6,10],[-6,0],[-6,-10]];
    if (n === 2) return [[5,0],[-5,0]];
    return [[6,-6],[6,6],[-6,6],[-6,-6]];
  }
  // รูปทรงบนแปลน หน่วยเป็นพิกเซลของภาพ 1587x1122
  function planShapes(doc, pg) {
    const P = RQRP_PLANS[pg.sheet], K = pg.sheet.slice(0, 2), out = [], rp = doc.type === 'RP';
    if (rp) {
      const R = recs().filter(r => !r.date || r.date <= doc.workDate);
      P.a.forEach((a, k) => {
        const [,, x, ...ys] = P.p[k], today = pg.axes.get(a) || [];
        ys.forEach((y, s) => {
          const two = ys.length === 2, mine = i => !two || side(i.axis) == null || side(i.axis) === s;
          const names = two ? (s ? [a+'-RT', a+'-R'] : [a+'-LT', a+'-L']) : [a];
          if (K === 'BP') {
            const n = a.startsWith('ST') ? 2 : /^P03-(59|60|61|70|71|72)$/.test(a) ? 6 : /^P03-16[234]$/.test(a) ? 5 : 4, r = two ? 3.8 : n === 4 ? 5 : 4, f = two && n === 4 ? .72 : 1;
            pileOff(n, a).forEach(([ox, oy], j) => {
              const b = 'B'+(j+1), busy = today.some(i => mine(i) && (i.piles||[]).includes(b)), done = R.some(q => q.category === 'Bored Pile' && names.some(m => q.pile_id === `${m}-${b}`));
              if (busy || done) out.push({ t:'ellipse', x:x+ox*f-r, y:y+oy*f-r, w:r*2, h:r*2, fill:busy ? shapes.YEL : shapes.GREEN });
            });
            return;
          }
          const hit = q => { const l = String(q.location||'').trim(); if (!l) return false; if (names.includes(l)) return true; if (two && side(l) != null && side(l) !== s) return false;
            return base(l) === a || l.includes(a+'-') || (/^P03-/.test(a) && !/^ST/.test(l) && (l.match(/\d+/g)||[]).includes(a.slice(4))); };
          const busy = today.some(mine); let fill = '';
          if (K === 'FT') fill = R.some(q => String(q.item_id||'').startsWith('ft-') && hit(q)) ? shapes.GREEN : '';
          else { const st = R.filter(q => q.item_id === 'col-col' && hit(q)).map(q => ['kicker','shaft'].includes(q.pile_id) ? 'part' : 'head'); fill = st.includes('head') ? shapes.BLUE : st.length ? shapes.SKY : ''; }
          if (busy) fill = shapes.YEL;
          const h = two ? 8 : 10; if (fill) out.push({ t:'rect', x:x-h, y:y-h, w:h*2, h:h*2, fill, a:60 });
        });
      });
    }
    let lane = 0; const bottom = Math.min(...P.t.map(t => t[4]+Math.min(0, t[6])))-18;
    P.a.forEach((a, k) => {
      const its = pg.axes.get(a); if (!its) return;
      const [bx, by, x, ...ys] = P.p[k], l = Math.min(bx, x)-27, r = Math.max(bx, x)+27, y2 = Math.max(...ys)+24;
      out.push({ t:'box', x:l, y:by-17, w:r-l, h:y2-by+17 });
      P.t.forEach(([a0, n, tx, tw, ty, th, sl]) => { const j = k-P.a.indexOf(a0); if (j >= 0 && j < n) out.push({ t:'box', x:tx+tw*j, y:ty+sl*(j+.5)/n, w:tw, h:th }); });
      if (rp) {
        const lines = [...new Set(its.map(i => `${shortLabel(doc, i)} ${i.axis}${i.piles?.length ? ' #'+i.piles.join('/') : ''}`))];
        const w = Math.max(...lines.map(s => s.length))*6.6+10, h = lines.length*15+4, rows = Math.max(1, Math.floor((bottom-y2-4)/34));
        out.push({ t:'text', x:Math.max(64, Math.min(1510-w, (l+r-w)/2)), y:y2+3+(lane++%Math.min(4, rows))*34, w, h, lines });
      }
    });
    return out;
  }
  const shortLabel = (doc, i) => RQ.shortName(doc, i).replace(' Before Installed Formwork', '');

  // ---------- Excel ----------
  const imgCache = {};
  async function bin(url) { const r = await fetch(url); if (!r.ok) throw new Error('โหลดไฟล์ไม่ได้: '+url); return r.arrayBuffer(); }
  const PR = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const relx = list => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.join('')}</Relationships>`;

  async function xlsx(doc, ctx) {     // ctx: {settings, photo(id)->Blob, plan(sheet)->Blob}
    const key = `${doc.type}_${doc.disc}`, meta = RQRP_TPL[key], rq = doc.type === 'RQ';
    const tz = await JSZip.loadAsync(await bin(`${BASE}tpl/${key}.zip`));
    const rd = p => tz.file(p).async('string');
    const z = new JSZip(), sheets = [], ct = [];
    for (const p of Object.keys(tz.files)) if (/xl\/(styles|theme|media|charts)/.test(p) && !tz.files[p].dir) z.file(p, await tz.file(p).async('uint8array'));
    const formX = await rd('xl/worksheets/form.xml'), formD = await rd('xl/drawings/form.xml'), formR = await rd('xl/drawings/_rels/form.xml.rels');
    let dn = 0;
    const add = (name, xml, dxml, rels, last) => {
      dn++; sheets.push({ name, last, n:dn });
      z.file(`xl/worksheets/sheet${dn}.xml`, xml);
      z.file(`xl/worksheets/_rels/sheet${dn}.xml.rels`, relx([`<Relationship Id="rId1" Type="${PR}drawing" Target="../drawings/drawing${dn}.xml"/>`]));
      z.file(`xl/drawings/drawing${dn}.xml`, dxml); z.file(`xl/drawings/_rels/drawing${dn}.xml.rels`, rels);
    };
    // --- หน้าฟอร์ม
    const rows = formRows(doc), cap = meta.rows[1]-meta.rows[0]+1, pages = Math.max(1, Math.ceil(rows.length/cap));
    const S = ctx.settings, sup = (S.sup?.[doc.disc] || []).filter(p => p.name);
    let chartN = Object.keys(z.files).filter(p => /charts\/chart/.test(p)).length;
    for (let pg = 0; pg < pages; pg++) {
      let x = formX; const set = (r, v) => { x = setCell(x, r, v); };
      if (rq) {
        set('C7', doc.docNo||''); set('G7', serial(doc.docDate, true)); set('L7', serial(doc.workDate, true));
        const r0 = { BP:32, FT:34, SV:35 }[doc.disc]; set('K'+r0, S.signer ? `( ${S.signer} )` : ''); set('K'+(r0+1), S.signerPos||'');
      } else {
        set('C7', doc.docNo||''); set('E7', serial(doc.docDate)); set('K7', doc.rqNo||''); set('L8', serial(doc.workDate));
        const r0 = doc.disc === 'SV' ? 44 : 47; set('K'+r0, S.signer ? `( ${S.signer} )` : ''); set('K'+(r0+1), S.signerPos||'');
        RQ.PEOPLE.forEach(([id,,cell]) => set(cell, +doc.people[id]||'')); RQ.EQUIP.forEach(([id,,cell]) => set(cell, +doc.equip[id]||''));
        set('N22', RQ.sum(doc.people)); set('N25', RQ.sum(doc.equip));
        if (doc.note) set((doc.disc === 'SV' ? 'C41' : 'C44'), doc.note);
      }
      rows.slice(pg*cap, (pg+1)*cap).forEach((w, j) => {
        const r = meta.rows[0]+j; set('B'+r, w.no ?? ''); set('C'+r, w.text);
        if (w.axis) { if (rq) { set('F'+r, w.axis); set('G'+r, w.pile); } else { if (w.d) set('D'+r, w.d); set('E'+r, w.axis); set('F'+r, w.pile); } }
        if (!w.head) { set((rq?'I':'H')+r, w.sta ?? ''); set((rq?'J':'I')+r, (rq?w.time:w.qty) ?? ''); if (!rq) set('L'+r, w.remark||''); }
      });
      if (rq) sup.slice(0, 2).forEach((p, j) => { const r = meta.rows[0]+j*4; set('L'+r, p.name); set('L'+(r+1), p.pos||'วิศวกร'); if (p.tel) set('L'+(r+2), 'Tel.'+p.tel); });
      let rels = formR;
      if (!rq) for (const [i, half] of [[1, 12], [2, 0]]) {     // วงนอก 12-24 น. / วงใน 0-12 น.
        let c = await rd(`xl/charts/chart${i}.xml`);
        const pts = Array.from({ length:12 }, (_, h) => { const f = { light:'FFFF00', heavy:'E46C0A' }[RQ.weatherAt(doc, h+half)];
          return f ? `<c:dPt><c:idx val="${h}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${f}"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln></c:spPr></c:dPt>` : ''; }).join('');
        c = c.replace('</c:spPr><c:val>', '</c:spPr>'+pts+'<c:val>');
        const nm = pg ? `chart${++chartN}.xml` : `chart${i}.xml`; z.file('xl/charts/'+nm, c); if (pg) rels = rels.replace(`chart${i}.xml`, nm);
      }
      add((rq?'DRQ':'DRP')+(pages > 1 ? ` (${pg+1})` : ''), x, formD, rels, meta.print.form);
    }
    const hdrCells = x => { x = setCell(x, 'C5', doc.docNo||''); return setCell(x, 'L5', serial(doc.workDate, rq)); };
    const clone = (d, extra) => d.replace('</xdr:wsDr>', extra+'</xdr:wsDr>');
    const nextImg = (blob, rels) => { const n = `p${++nextImg.n}.jpg`; z.file('xl/media/'+n, blob); const id = 'rId9'+nextImg.n; rels.push(`<Relationship Id="${id}" Type="${PR}image" Target="../media/${n}"/>`); return id; };
    nextImg.n = 0;
    const relList = s => s.match(/<Relationship [^>]*\/>/g) || [];
    // --- หน้ารูป : 6 รูปต่อหน้า แยกตามรายการงาน
    if (!rq) {
      const px = await rd('xl/worksheets/photo.xml'), pd = await rd('xl/drawings/photo.xml'), pr = await rd('xl/drawings/_rels/photo.xml.rels');
      let n = 0;
      for (const { cap: caption, photos } of photoPages(doc)) {
        let x = hdrCells(px), rels = relList(pr), ex = '';
        for (let j = 0; j < photos.length; j++) {
          const b = await ctx.photo(photos[j].id); if (!b) throw new Error('ไม่พบรูปในเครื่องนี้ ให้กดซิงก์แล้วลองใหม่');
          const id = nextImg(await fit43(b), rels);
          ex += `<xdr:twoCellAnchor>${meta.anchors.photo[j]}<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${100+j}" name="Photo ${j+1}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="4289911" cy="3218160"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor>`;
          x = setCell(x, ['A19','H19','A32','H32','A46','H46'][j], caption);
        }
        for (let j = photos.length; j < 6; j++) x = setCell(x, ['A19','H19','A32','H32','A46','H46'][j], '');
        add(`RP รูป ${++n}`, x, clone(pd, ex), relx(rels), meta.print.photo);
      }
    }
    // --- หน้าแปลน : 2 แผ่นต่อหน้า
    const pl = planPages(doc).pages, lx = await rd('xl/worksheets/plan.xml'), ld = await rd('xl/drawings/plan.xml'), lr = await rd('xl/drawings/_rels/plan.xml.rels');
    for (let i = 0, n = 0; i < pl.length; i += 2) {
      let ex = '', rels = relList(lr), got = 0, sid = 200;
      for (let j = 0; j < 2 && pl[i+j]; j++) {
        const b = await ctx.plan(pl[i+j].sheet); if (!b) continue; got++;
        const id = nextImg(b, rels), K = 1000;
        const sp = planShapes(doc, pl[i+j]).map(s => {
          const geom = { ellipse:'ellipse', trap:'trapezoid' }[s.t] || 'rect';
          const fill = s.fill ? `<a:solidFill><a:srgbClr val="${s.fill}">${s.a ? `<a:alpha val="${s.a}000"/>` : ''}</a:srgbClr></a:solidFill>` : '<a:noFill/>';
          const ln = s.t === 'box' ? '<a:ln w="19050"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:ln>' : '<a:ln><a:noFill/></a:ln>';
          const body = s.t === 'text' ? `<xdr:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"/><a:lstStyle/>${s.lines.map(l => `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="900"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>${xe(l)}</a:t></a:r></a:p>`).join('')}</xdr:txBody>` : '';
          return `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${++sid}" name="Mark ${sid}"/><xdr:cNvSpPr${s.t === 'text' ? ' txBox="1"' : ''}/></xdr:nvSpPr><xdr:spPr><a:xfrm${s.t === 'trap' ? ' flipV="1"' : ''}><a:off x="${Math.round(s.x*K)}" y="${Math.round(s.y*K)}"/><a:ext cx="${Math.round(s.w*K)}" cy="${Math.round(s.h*K)}"/></a:xfrm><a:prstGeom prst="${geom}"><a:avLst/></a:prstGeom>${fill}${ln}</xdr:spPr>${body}</xdr:sp>`;
        }).join('');
        const an = meta.anchors.plan[j], W = 1587*K, H = 1122*K;
        ex += `<xdr:twoCellAnchor>${an}<xdr:grpSp><xdr:nvGrpSpPr><xdr:cNvPr id="${++sid}" name="Plan ${pl[i+j].sheet}"/><xdr:cNvGrpSpPr/></xdr:nvGrpSpPr><xdr:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="11108185" cy="7853000"/><a:chOff x="0" y="0"/><a:chExt cx="${W}" cy="${H}"/></a:xfrm></xdr:grpSpPr><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${++sid}" name="Drawing ${pl[i+j].sheet}"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${W}" cy="${H}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>${sp}</xdr:grpSp><xdr:clientData/></xdr:twoCellAnchor>`;
      }
      if (got) add(`PLAN ${doc.type}${++n > 1 ? ` (${n})` : ''}`, hdrCells(lx), clone(ld, ex), relx(rels), meta.print.plan);
    }
    // --- โครงไฟล์
    const q = s => `'${s.replace(/'/g, "''")}'`;
    z.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${sheets.map(s => `<Override PartName="/xl/worksheets/sheet${s.n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/drawings/drawing${s.n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`).join('')}${Object.keys(z.files).filter(p => /charts\/chart/.test(p)).map(p => `<Override PartName="/${p}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join('')}</Types>`);
    z.file('_rels/.rels', relx([`<Relationship Id="rId1" Type="${PR}officeDocument" Target="xl/workbook.xml"/>`]));
    z.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map(s => `<sheet name="${xe(s.name)}" sheetId="${s.n}" r:id="rId${s.n}"/>`).join('')}</sheets><definedNames>${sheets.map((s, i) => `<definedName name="_xlnm.Print_Area" localSheetId="${i}">${xe(q(s.name))}!$A$1:$O$${s.last}</definedName>`).join('')}</definedNames></workbook>`);
    z.file('xl/_rels/workbook.xml.rels', relx([...sheets.map(s => `<Relationship Id="rId${s.n}" Type="${PR}worksheet" Target="worksheets/sheet${s.n}.xml"/>`), `<Relationship Id="rIdS" Type="${PR}styles" Target="styles.xml"/>`, `<Relationship Id="rIdT" Type="${PR}theme" Target="theme/theme1.xml"/>`]));
    return z.generateAsync({ type:'blob', compression:'DEFLATE', mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  function photoPages(doc) {
    const out = [];
    if (doc.none) return out;
    doc.items.filter(i => !i.del && i.done !== false).forEach(i => {
      const ph = (doc.photos||[]).filter(p => !p.del && p.item === i.id);
      const caption = `${RQ.workName(doc, i)} ${i.part && doc.disc === 'SV' ? ': '+i.part+' ' : ''}${i.axis}${i.piles?.length ? ' #'+i.piles.join('/') : ''}`;
      for (let k = 0; k < ph.length; k += 6) out.push({ cap:caption, photos:ph.slice(k, k+6) });
    });
    return out;
  }
  async function fit43(blob) {       // วางรูปบนพื้นขาว 4:3 ไม่ให้ภาพยืด
    const im = await createImageBitmap(blob), W = 1200, H = 900;
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const s = Math.min(W/im.width, H/im.height), w = im.width*s, h = im.height*s; g.drawImage(im, (W-w)/2, (H-h)/2, w, h);
    return new Promise(r => c.toBlob(r, 'image/jpeg', .82));
  }

  // ฝังโลโก้และฟอนต์ไว้ในหน้าพิมพ์ ไม่ต้องรอโหลดตอนสั่งพิมพ์
  let AS; async function assets() {
    if (AS) return AS; const o = {};
    await Promise.all(['img/a.jpg','img/b.png','img/c.jpg',...['thai','latin'].flatMap(l => [400,700].map(w => `font/sarabun-${l}-${w}-normal.woff2`))].map(async p => {
      const b = new Blob([await bin(BASE+p)], { type:{ jpg:'image/jpeg', png:'image/png', woff2:'font/woff2' }[p.split('.').pop()] });
      o[p] = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); }));
    return AS = o;
  }
  // ---------- หน้าพิมพ์ (บันทึกเป็น PDF จากหน้าต่างพิมพ์) ----------
  async function html(doc, ctx, only) {
    const rq = doc.type === 'RQ', S = ctx.settings, e = xe, urls = [];
    const u = b => { const x = URL.createObjectURL(b); urls.push(x); return x; };
    const A = await assets(), abs = p => A[p];
    const head = `<div class="h1">การรถไฟแห่งประเทศไทย</div><div class="h2"><img class="srt" src="${abs('img/a.jpg')}">โครงการก่อสร้างรถไฟทางคู่ ช่วงขอนแก่น - หนองคาย</div>
      <div class="org"><span><img src="${abs('img/c.jpg')}">ผู้ควบคุมงาน : ผู้ให้บริการควบคุมงานก่อสร้าง CSCKN</span><span><img src="${abs('img/b.png')}">ผู้รับจ้าง : กิจการร่วมค้า ช.ทวี-เอเอส ก่อสร้าง</span></div>`;
    const draft = ['approved','sent'].includes(doc.status) ? '' : '<div class="draft">ฉบับร่าง ยังไม่ตรวจ</div>';
    const box = on => `<i class="cb">${on ? '✓' : ''}</i>`;
    const groups = [['General Requirement : GN','Buildings : BU','Signalling and Telecommunication Works'+(rq?'':' : SW')],['Earthwork : EA','Drainage Systems : DR','Overpass and Underpass : OU'],['Roadworks : RD','Utilities : UT','Provisional Works : PS'],['Railway Structures : RS','Trackwork : TW','']];
    const grp = `<table class="grp"><tr><td rowspan="4" class="c b" style="width:18%">กลุ่มงาน</td>${groups.map((g, i) => (i ? '<tr>' : '')+g.map(t => `<td>${t ? box(/RS$/.test(t))+' '+t : ''}</td>`).join('')+'</tr>').join('')}</table>`;
    const recv = '<table class="recv"><tr><td rowspan="3" class="v">Received</td><td>วันที่รับ :</td></tr><tr><td>เวลา :</td></tr><tr><td>เลขที่ :</td></tr></table>';
    let out = '';
    if (only !== 'plan') {
      const meta = RQRP_TPL[`${doc.type}_${doc.disc}`], cap = meta.rows[1]-meta.rows[0]+1, rows = formRows(doc), sup = (S.sup?.[doc.disc]||[]).filter(p => p.name).slice(0, 2);
      const supL = []; sup.forEach(p => supL.push(`<b>${e(p.name)}</b>`, e(p.pos||'วิศวกร'), p.tel ? 'Tel.'+e(p.tel) : '', ''));
      for (let pg = 0; pg < Math.max(1, Math.ceil(rows.length/cap)); pg++) {
        const rs = rows.slice(pg*cap, (pg+1)*cap); while (rs.length < cap) rs.push({});
        const sta = w => typeof w.sta === 'number' ? staText(w.sta) : (w.sta||'');
        const body = rs.map((w, j) => `<tr><td class="c">${e(w.no ?? '')}</td><td><div class="wk"><span>${e(w.text||'')}</span><span>${e(w.d||'')}</span><span>${e([w.axis, w.pile].filter(Boolean).join(' '))}</span></div></td><td class="c">${e(sta(w))}</td>${rq ? `<td class="c">${e(w.time||'')}</td><td class="c">${supL[j]||''}</td>` : `<td class="c">${e(w.qty||'')}</td><td>${e(w.remark||'')}</td>`}</tr>`).join('');
        const sign = `<div class="sign"><div>ลงชื่อ <i class="ln"></i></div><div class="nm">${S.signer ? `( ${e(S.signer)} )` : ''}</div><div>ตำแหน่ง <span class="un">${e(S.signerPos||'')}</span></div></div>`;
        if (rq) out += `<section class="pg">${draft}${head}<div class="ttl">หนังสือแจ้งขอทำงานประจำวัน (Daily Request)</div>
          <div class="meta"><span>เลขที่ : <u>${e(doc.docNo||'')}</u></span><span>ลงวันที่ : <u>${thShort(doc.docDate)}</u></span><span>วันที่ขอทำงาน : <u>${thShort(doc.workDate)}</u></span></div>
          <div class="to"><span><b>เรียน :</b> ผู้ให้บริการควบคุมงานก่อสร้าง CSCKN</span>${recv}</div>${grp}
          <table class="tb"><tr><th style="width:7%">ลำดับ</th><th>รายละเอียดงาน</th><th style="width:17%">ตำแหน่ง/พื้นที่</th><th style="width:15%">เวลา</th><th style="width:20%">ผู้ควบคุมงานผู้รับจ้าง</th></tr>${body}</table>${sign}
          <div class="con"><b>ส่วนที่ปรึกษา</b> &nbsp; ${box()} อนุมัติ &nbsp; ${box()} อนุมัติตามบันทึก &nbsp; ${box()} แก้ไข-เพิ่มเติม &nbsp; ${box()} ไม่อนุมัติตามบันทึก<div>ความเห็นเพิ่มเติม</div><div class="dots"></div><div class="dots"></div><div>บันทึกสั่งการเพื่อดำเนินงาน</div><div class="two"><span>ถึง <i class="ln s"></i> ตำแหน่ง <i class="ln s"></i></span><span>ลงชื่อ <i class="ln"></i><br>ตำแหน่ง <i class="ln"></i><br>วันที่ <i class="ln"></i></span></div><div><b>สำเนา : SRT.</b> ${box()} <i class="ln s"></i></div></div><div class="rev">JVKN-DRQ-001 Rev.0 24-12-2024</div></section>`;
        else {
          const N = (l, o) => l.map(([id, t]) => `<td>${t}</td><td class="c n">${+o[id] || ''}</td>`);
          const p = N(RQ.PEOPLE, doc.people), q = N(RQ.EQUIP, doc.equip), bl = '<td></td><td class="n"></td>';
          const tr = (a, i) => `${a[i]||bl}${a[i+3]||bl}${a[i+6]||bl}`;
          out += `<section class="pg">${draft}${head}<div class="ttl">รายงานประจำวัน (Daily Report)</div>
          <div class="meta"><span>เลขที่ : <u>${e(doc.docNo||'')}</u></span><span>ลงวันที่ : <u>${thShort(doc.docDate)}</u></span><span>อ้างถึง Daily Request เลขที่ : <u>${e(doc.rqNo||'')}</u><br>วันที่ขอทำงาน : <u>${thShort(doc.workDate)}</u></span></div>
          <div class="to"><span><b>เรียน :</b> ผู้ให้บริการควบคุมงานก่อสร้าง CSCKN</span>${recv}</div>${grp}
          <table class="tb sm"><tr><th>หมวด</th>${'<th>รายการ</th><th>จำนวน</th>'.repeat(3)}<th>รวม</th></tr>
          <tr><td rowspan="3" class="c">บุคลากร</td>${tr(p,0)}<td rowspan="3" class="c">${RQ.sum(doc.people)}</td></tr><tr>${tr(p,1)}</tr><tr>${tr(p,2)}</tr>
          <tr><td rowspan="4" class="c">เครื่องมือ/<br>เครื่องจักร</td>${tr(q,0)}<td rowspan="4" class="c">${RQ.sum(doc.equip)}</td></tr><tr>${tr(q,1)}</tr><tr>${tr(q,2)}</tr><tr>${q[9]||bl}${q[10]||bl}${bl}</tr></table>
          <table class="tb"><tr><th style="width:9%">ลำดับ</th><th>รายละเอียดงานที่ดำเนินการ</th><th style="width:17%">ตำแหน่ง/พื้นที่</th><th style="width:12%">ปริมาณงาน</th><th style="width:15%">หมายเหตุ</th></tr>${body}</table>
          <div class="nt"><b>บันทึกเพิ่มเติม/ปัญหาอุปสรรคและการแก้ไข</b><div class="dots t">${e(doc.note||'')}</div></div>
          <div class="two"><span class="wx">${clock(doc)}<span><b>สภาพอากาศ</b><br><i class="sq" style="background:#fff"></i> แจ่มใส<br><i class="sq" style="background:#ff0"></i> ฝนตกเล็กน้อย<br><i class="sq" style="background:#e46c0a"></i> ฝนตกหนัก</span></span>${sign}</div>
          <div class="con"><b>บันทึกส่วนของที่ปรึกษาควบคุมงาน</b><div class="dots"></div><div class="two"><span>ลงชื่อ <i class="ln"></i><br>ตำแหน่ง <i class="ln"></i><br>วันที่ <i class="ln"></i></span><span>ลงชื่อ <i class="ln"></i><br>ตำแหน่ง <i class="ln"></i><br>วันที่ <i class="ln"></i></span></div><div><b>สำเนา : SRT.</b> ${box()} <i class="ln s"></i></div></div><div class="rev">JVKN-DRP-001 Rev.0 24-12-2024</div></section>`;
        }
      }
      if (!rq) for (const { cap: c, photos } of photoPages(doc)) {
        let cells = ''; for (let j = 0; j < 6; j++) { const b = photos[j] && await ctx.photo(photos[j].id); cells += `<figure><div>${b ? `<img src="${u(b)}">` : ''}</div><figcaption>${b ? e(c) : ''}</figcaption></figure>`; }
        out += `<section class="pg">${draft}${head}<div class="meta3"><span>เลขที่ : ${e(doc.docNo||'')}</span><b>รูปภาพการทำงานประจำวัน</b><span>วันที่ขอทำงาน ${thShort(doc.workDate)}</span></div><div class="pics">${cells}</div></section>`;
      }
    }
    const pl = planPages(doc).pages;
    for (let i = 0; i < pl.length; i += 2) {
      let in2 = '';
      for (const p of pl.slice(i, i+2)) { const b = await ctx.plan(p.sheet); if (b) in2 += planSvg(doc, p, u(b)); }
      if (in2) out += `<section class="pg">${draft}${head}<div class="meta3"><span>เลขที่ : ${e(doc.docNo||'')}</span><b>ภาพตำแหน่งทำงาน</b><span>${rq ? 'วันที่ขอทำงาน' : 'ผลงานของวันที่'} ${thShort(doc.workDate)}</span></div>${in2}</section>`;
    }
    return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${e(only === 'plan' ? names(doc).plan : names(doc).base)}</title><style>${PCSS(A)}</style></head><body>${out}</body></html>`;
  }
  function planSvg(doc, p, href) {
    const s = planShapes(doc, p).map(s => s.t === 'ellipse' ? `<ellipse cx="${s.x+s.w/2}" cy="${s.y+s.h/2}" rx="${s.w/2}" ry="${s.h/2}" fill="#${s.fill}"/>`
      : s.t === 'trap' ? `<path d="M${s.x} ${s.y}h${s.w}l-${s.w*.2} ${s.h}h-${s.w*.6}z" fill="#${s.fill}"/>`
      : s.t === 'rect' ? `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="#${s.fill}" fill-opacity="${(s.a||100)/100}"/>`
      : s.t === 'box' ? `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="none" stroke="#f00" stroke-width="3"/>`
      : s.lines.map((l, k) => `<text x="${s.x+s.w/2}" y="${s.y+12+k*15}" text-anchor="middle" font-family="Arial" font-size="13" fill="#f00" stroke="#fff" stroke-width="3" paint-order="stroke">${xe(l)}</text>`).join('')).join('');
    return `<svg class="plan" viewBox="0 0 1587 1122"><image href="${href}" width="1587" height="1122" preserveAspectRatio="none"/>${s}</svg>`;
  }
  function clock(doc) {
    const ring = (r0, r1, half) => Array.from({ length:12 }, (_, h) => {
      const a = h*Math.PI/6, b = (h+1)*Math.PI/6, P = (r, t) => `${(50+r*Math.sin(t)).toFixed(1)} ${(50-r*Math.cos(t)).toFixed(1)}`;
      const f = { light:'#ff0', heavy:'#e46c0a' }[RQ.weatherAt(doc, h+half)] || '#fff';
      return `<path d="M${P(r0,a)}L${P(r1,a)}A${r1} ${r1} 0 0 1 ${P(r1,b)}L${P(r0,b)}${r0 ? `A${r0} ${r0} 0 0 0 ${P(r0,a)}` : ''}Z" fill="${f}" stroke="#000" stroke-width=".7"/>`; }).join('');
    return `<svg viewBox="-20 -2 142 104" width="132">${ring(24,40,12)}${ring(0,24,0)}<g font-size="8" text-anchor="middle"><text x="50" y="7">12/24</text><text x="101" y="53">15/03</text><text x="50" y="99">06/18</text><text x="0" y="53">09/21</text></g></svg>`;
  }
  const PCSS = f => `@font-face{font-family:S;src:url(${f['font/sarabun-thai-400-normal.woff2']});unicode-range:U+0E01-0E5B}@font-face{font-family:S;src:url(${f['font/sarabun-latin-400-normal.woff2']});unicode-range:U+0000-00FF,U+2000-206F}@font-face{font-family:S;font-weight:700;src:url(${f['font/sarabun-thai-700-normal.woff2']});unicode-range:U+0E01-0E5B}@font-face{font-family:S;font-weight:700;src:url(${f['font/sarabun-latin-700-normal.woff2']});unicode-range:U+0000-00FF,U+2000-206F}
@page{size:A4;margin:8mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;font:11px/1.35 S,sans-serif;color:#000;background:#fff}
.pg{position:relative;width:193mm;height:279mm;border:1px solid #000;margin:0 auto;page-break-after:always;break-after:page;overflow:hidden;display:flex;flex-direction:column}.pg:last-child{page-break-after:auto;break-after:auto}
.h1,.h2{text-align:center;font-weight:700;font-size:14px}.h2{border-bottom:1px solid #000;padding-bottom:3px}.srt{position:absolute;left:6mm;top:1mm;height:11mm}
.org{display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid #000}.org span{display:flex;align-items:center;gap:6px;padding:2px 5px;font-size:10.5px}.org span+span{border-left:1px solid #000}.org img{height:8mm}
.ttl{text-align:center;font-weight:700;font-size:13px;border-bottom:1px solid #000;padding:2px}.meta{display:flex;justify-content:space-between;gap:8px;padding:5px 8px;border-bottom:1px solid #000}.meta u{display:inline-block;min-width:70px;text-align:center;text-decoration:none;border-bottom:1px dotted #000}
.to{display:flex;justify-content:space-between;padding:4px 8px}.recv{border-collapse:collapse}.recv td{border:1px solid #000;padding:0 6px;min-width:46mm;height:16px}.recv .v{min-width:0;writing-mode:vertical-rl;transform:rotate(180deg);font-weight:700;font-size:9px}
table.grp,table.tb{width:calc(100% - 12px);margin:4px 6px;border-collapse:collapse}.grp{border:1px solid #000}.grp td{padding:1px 6px}.grp .b{border-right:1px solid #000;font-weight:700}
.tb td,.tb th{border:1px solid #000;padding:1px 4px;height:20px}.tb th{background:#eee}.tb.sm td,.tb.sm th{height:16px;font-size:10px}.n{width:7%}.c{text-align:center}.wk{display:flex;gap:8px}.wk span:first-child{flex:1}.wk span:last-child{white-space:nowrap;font-weight:700}
.cb{display:inline-block;width:10px;height:10px;border:1px solid #000;font:9px/9px sans-serif;text-align:center;vertical-align:-1px}.sign{margin:8px 10mm 4px auto;width:76mm;text-align:center}.ln{display:inline-block;width:46mm;border-bottom:1px dotted #000;height:15px}.ln.s{width:28mm}.un{display:inline-block;width:46mm;border-bottom:1px dotted #000}.nm{padding-left:10mm}
.con{border-top:1px solid #000;padding:5px 8px;margin-top:auto}.dots{border-bottom:1px dotted #000;height:17px}.dots.t{height:auto;min-height:17px;white-space:pre-wrap}.nt{padding:2px 8px}.two{display:flex;justify-content:space-between;gap:8px}.wx{display:flex;align-items:center;gap:10px;padding:2px 8px}.sq{display:inline-block;width:11px;height:9px;border:1px solid #000}.rev{font-size:9px;padding:1px 6px;border-top:1px solid #000}
.meta3{display:grid;grid-template-columns:1fr 1.2fr 1fr;border-bottom:1px solid #000;text-align:center}.meta3>*{padding:3px}.meta3>*+*{border-left:1px solid #000}
.pics{flex:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(3,1fr);min-height:0}.pics figure{margin:0;border:1px solid #000;border-width:0 1px 1px 0;display:flex;flex-direction:column;min-height:0}.pics figure div{flex:1;min-height:0;padding:6px;display:flex;align-items:center;justify-content:center}.pics img{max-width:100%;max-height:100%}.pics figcaption{border-top:1px solid #000;text-align:center;font-size:9.5px;padding:2px;min-height:17px}
.plan{width:100%;display:block;margin:2px 0}.draft{position:absolute;right:6px;top:4px;color:#b42318;border:1px solid #b42318;padding:0 6px;font-weight:700;background:#fff;z-index:2}
@media screen{body{background:#cfd6e2;padding:10px}.pg{background:#fff;margin-bottom:12px}}`;

  function names(doc) {
    const d = fileDate(doc.workDate), T = doc.type, z = RQRP_ZONE, D = { BP:'BP', FT:'FT' }[doc.disc];
    const base = D ? `RS-DR${T[1]}-${z}_${D}_${d}` : `RS_SURVEY_DR${T[1]}_${z}_${d}`;
    const plan = D ? `PLAN_DR${T[1]}_${D}_${d}` : `P_SURVEY_${T}_${z}_${d}`;
    return { base, plan, set:`DR${T[1]}_${z}_${T}_${d}`, dir:`DR${T[1]}_`+{ BP:'BORED PILE', FT:'FOOTING - COLUMN', SV:'SURVEY' }[doc.disc] };
  }
  return { xlsx, html, names, formRows, planPages, photoPages, planShapes, thShort, fileDate, staText };
})();
