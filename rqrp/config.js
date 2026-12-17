// ===== ตั้งค่าโมดูล RQ/RP =====
// 1) วางลิงก์ Web App ที่ได้จากการ Deploy ไฟล์ rqrp_gas.gs ระหว่างเครื่องหมาย ' '
//    ถ้าเว้นว่างไว้ ระบบจะทำงานแบบทดลอง เก็บข้อมูลในเครื่องนั้นเครื่องเดียว
const RQRP_GAS_URL = 'https://script.google.com/macros/s/AKfycbz7H6XMXvDyAaaUFrKzpxk0v7pQwzrceLSzRHZMEXPFNoR3bpM-k8e2UyXG9mJnSZmQ/exec';

// 2) หัวข้องาน แก้คำได้ที่นี่ที่เดียว ฟอร์มและรายงานจะเปลี่ยนตาม
//    {P} = ชิ้นส่วน (Pile Cap / Column / Pier Head)  {D} = ขนาดเข็ม
const RQRP_WORKS = {
  BP: [
    { id:'bore',    name:'งานเสาเข็มเจาะ พร้อมเทคอนกรีตเสาเข็มจริง Dia. {D} m.', pile:true,
      rp:['drill','pour'] },
    { id:'seismic', name:'SEISMIC TEST งานเสาเข็มเจาะ Dia. {D} m.', pile:true,
      rpName:'Seismic งานเจาะเสาเข็มจริง  Dia. {D} m.', unit:'ต้น' },
    { id:'dynamic', name:'DYNAMIC TEST งานเสาเข็มเจาะ Dia. {D} m.', pile:true,
      rpName:'Dynamic Test งานเจาะเสาเข็มจริง  Dia. {D} m.', unit:'ต้น' },
    { id:'sonic',   name:'SONIC LOGGING TEST งานเสาเข็มเจาะ Dia. {D} m.', pile:true,
      rpName:'Sonic logging Test งานเจาะเสาเข็มจริง  Dia. {D} m.', unit:'ต้น' },
    // ใช้เฉพาะในรายงาน (แตกมาจากงานเสาเข็มเจาะ)
    { id:'drill', rpOnly:true, name:'Working Pile งานเจาะเสาเข็มจริง  Dia. {D} m.', pile:true, depth:true, unit:'m.' },
    { id:'pour',  rpOnly:true, name:'Pouring Concrete งานเจาะเสาเข็ม Dia. {D} m.', pile:true, unit:'ต้น' },
  ],
  FT: [
    { id:'exc',   name:'Footing Excavation', th:'ขุดเปิดฐานราก', parts:['Pile Cap'], noPart:true },
    { id:'cut',   name:'Pile Cut Off', th:'ตัดหัวเสาเข็ม', parts:['Pile Cap'], noPart:true },
    { id:'rebar', name:'Installed Rebar {P}', th:'ผูกเหล็ก', parts:['Pile Cap','Column','Pier Head'] },
    { id:'insp',  name:'Inspection Rebar {P} Before Installed Formwork', th:'ตรวจเหล็กก่อนปิดแบบ', parts:['Pile Cap','Column','Pier Head'] },
    { id:'start', name:'Installed Starter bar Column', th:'ผูกเหล็ก Starter bar เสา', parts:['Column'], noPart:true },
    { id:'final', name:'Final inspection rebar & Formwork {P}', th:'ตรวจเหล็กและแบบก่อนเท', parts:['Pile Cap','Column','Pier Head'] },
    { id:'conc',  name:'Pouring Concrete {P}', th:'เทคอนกรีต', parts:['Pile Cap','Column','Pier Head'] },
  ],
  SV: [
    { id:'casing', name:'Joint Survey Checking : Coordinates Location & Elevation of Top Casing', th:'ตำแหน่งและระดับปากปลอก', pile:true },
    { id:'align',  name:'Joint Survey Checking : Alignment & Elevation of FormWork', th:'แนวและระดับแบบหล่อ', parts:['Pile Cap','Column','Pier Head'] },
    { id:'dev',    name:'Joint Survey Checking : Pile Deviation & Cut-Off Level', th:'ระยะเยื้องศูนย์และระดับตัดหัวเข็ม', pile:true },
    { id:'after',  name:'Joint Survey Checking : After Concrete Pouring As Built', th:'As-built หลังเทคอนกรีต', parts:['Pile Cap','Column','Pier Head'] },
    { id:'asb',    name:'Joint Survey Checking : Asbuilt Check After Pouring', th:'ตรวจ As-built หลังเท', parts:['Pile Cap','Column','Pier Head'] },
    { id:'pot',    name:'Joint Survey Checking : Inspection Alignment and Elevation Pot Bearing', th:'แนวและระดับ Pot Bearing', parts:['Pier Head'] },
  ],
};

// 3) หัวข้อ BOQ ที่พิมพ์บนสุดของตารางรายงาน
const RQRP_BOQ = {
  BP: [['', 'Bill No.4 RAILWAY STRUCTURES'], ['', 'Item: 4.202-02  : Bored Pile']],
  FT: [['', 'RAILWAY STRUCTURES'], ['4.2', 'Elevated Structure Railway Bridge'], ['4.201-003', 'Elevated Structure']],
  SV: [],
};
const RQRP_ZONE = 'Z3';
const RQRP_RP_HOUR = 10;   // รายงานต้องส่งก่อนกี่โมง
