(function (root) {
  'use strict';
  const KEY = 'cnc-mill-b-tools-v12';
  const TYPES = Object.freeze({endmill:'平底立銑刀',ball:'球刀',bull:'圓鼻刀',face:'面銑刀',centerdrill:'中心鑽',custom:'自訂刀具',drill:'鑽頭',chamfer:'倒角刀'});
  const LEGACY_DEMO = {number:1,type:'endmill',diameter:6,length:0,fluteLength:16,hNumber:null,dNumber:null,label:'示範虛擬刀'};
  // These are editable teaching examples, not measured tools or official exam values.
  const PRESET_TOOLS = Object.freeze([
    {type:'endmill',diameter:3,length:50,fluteLength:10,label:'教學預設 Ø3 平底立銑刀'},
    {type:'endmill',diameter:8,length:55,fluteLength:20,label:'教學預設 Ø8 平底立銑刀'},
    {type:'endmill',diameter:10,length:60,fluteLength:24,label:'教學預設 Ø10 平底立銑刀'},
    {type:'endmill',diameter:12,length:65,fluteLength:28,label:'教學預設 Ø12 平底立銑刀'},
    {type:'drill',diameter:3,length:55,fluteLength:18,tipAngle:118,label:'教學預設 Ø3 鑽頭'},
    {type:'drill',diameter:6,length:60,fluteLength:24,tipAngle:118,label:'教學預設 Ø6 鑽頭'},
    {type:'drill',diameter:8,length:65,fluteLength:30,tipAngle:118,label:'教學預設 Ø8 鑽頭'},
    {type:'chamfer',diameter:10,length:60,fluteLength:8,label:'教學預設 Ø10 倒角刀'},
    {type:'ball',diameter:6,length:55,fluteLength:18,label:'教學預設 Ø6 球刀'},
    {type:'ball',diameter:10,length:60,fluteLength:22,label:'教學預設 Ø10 球刀'}
  ]);
  function finite(value, label, min, allowZero=false) {
    if (value === '' || value === null || value === undefined || !Number.isFinite(Number(value))) throw new TypeError(`${label} 必須是有限數值`);
    const n=Number(value);
    if (n < min || (!allowZero && n === min)) throw new TypeError(`${label} 超出允許範圍`);
    return n;
  }
  function index(value,label,optional=false){
    if(optional&&(value===null||value===undefined||value===''))return null;
    const n=finite(value,label,0);
    if(!Number.isInteger(n)||n>999)throw new TypeError(`${label} 須為 1 至 999 的整數`);
    return n;
  }
  function normalizeCatalog(input) {
    if(!input||typeof input!=='object'||!Array.isArray(input.tools))throw new TypeError('刀具庫資料格式錯誤');
    const tools=[],seen=new Set();
    for(const raw of input.tools){
      const number=index(raw.number,'刀號');
      if(seen.has(number))throw new TypeError(`刀號 T${number} 重複`);
      seen.add(number);
      if(!Object.hasOwn(TYPES,raw.type))throw new TypeError(`T${number} 刀具類型不支援`);
      const optional=(v,label,min=0)=>v===''||v===null||v===undefined?null:finite(v,label,min,true);
      const diameter=raw.diameter==null||raw.diameter===''?null:finite(raw.diameter,`T${number} 刀徑`,0);
      const length=raw.length==null||raw.length===''?null:finite(raw.length,`T${number} 實際刀長`,0,true);
      const fluteLength=raw.fluteLength==null||raw.fluteLength===''?null:finite(raw.fluteLength,`T${number} 有效刃長`,0);
      const tipAngle=['drill','centerdrill','chamfer','custom'].includes(raw.type)?(raw.tipAngle===null||raw.tipAngle===''?null:finite(raw.tipAngle===undefined?118:raw.tipAngle,`T${number} 鑽尖角度`,0)):null;
      if(tipAngle!==null&&tipAngle>=180)throw new TypeError(`T${number} 鑽尖角度須大於 0 且小於 180°`);
      if(diameter>1000||length>10000||fluteLength>10000)throw new TypeError(`T${number} 刀具尺寸超過模擬範圍`);
      if(fluteLength!==null&&length!==null&&fluteLength>length&&length>0)throw new TypeError(`T${number} 有效刃長不可大於實際刀長`);
      const angleDefinition=raw.angleDefinition||'included';
      if(angleDefinition==='half'&&tipAngle>=90)throw new TypeError('半角須小於 90°');
      if(!['included','half','unknown'].includes(angleDefinition))throw new TypeError('角度定義無效');
      const extra={tipRadius:optional(raw.tipRadius,'刀尖半徑'),flutes:optional(raw.flutes,'刃數'),holderDiameter:optional(raw.holderDiameter,'刀柄直徑'),holderLength:optional(raw.holderLength,'刀柄長度'),angleDefinition,source:String(raw.source||''),reportedLength:optional(raw.reportedLength,'註解長度')};
      if(extra.tipRadius!==null&&diameter!==null&&extra.tipRadius>diameter/2)throw new TypeError('刀尖半徑大於刀徑半徑');
      if(extra.flutes!==null&&(!Number.isInteger(extra.flutes)||extra.flutes<1))throw new TypeError('刃數須為整數');
      tools.push({...extra,number,type:raw.type,diameter,length,fluteLength,tipAngle,hNumber:index(raw.hNumber,`T${number} H 號`,true),dNumber:index(raw.dNumber,`T${number} D 號`,true),label:String(raw.label||'').slice(0,60)});
    }
    const offsets={};
    for(const kind of ['hOffsets','dOffsets']){
      const table=input[kind]||{};
      if(typeof table!=='object'||Array.isArray(table))throw new TypeError(`${kind} 格式錯誤`);
      offsets[kind]={};
      for(const [key,value] of Object.entries(table)){
        const number=index(key,kind+' 編號');
        offsets[kind][number]=value===null||value===''?null:finite(value,`${kind}${number}`,kind==='dOffsets'?-1000:-10000,true);
        if(kind==='dOffsets'&&Math.abs(offsets[kind][number])>1000)throw new TypeError('D 補正絕對值不可超過 1000 mm');
        if(kind==='hOffsets'&&Math.abs(offsets[kind][number])>10000)throw new TypeError('H 補正絕對值不可超過 10000 mm');
      }
    }
    return {tools:tools.sort((a,b)=>a.number-b.number),...offsets};
  }
  function addPresets(input) {
    const catalog=normalizeCatalog(input),usedTools=new Set(catalog.tools.map(t=>t.number));
    const usedH=new Set([...Object.keys(catalog.hOffsets).map(Number),...catalog.tools.map(t=>t.hNumber).filter(Boolean)]);
    const usedD=new Set([...Object.keys(catalog.dOffsets).map(Number),...catalog.tools.map(t=>t.dNumber).filter(Boolean)]);
    const nextFree=(used,preferred)=>{for(let k=0;k<999;k++){const n=(preferred-1+k)%999+1;if(!used.has(n)){used.add(n);return n;}}throw new TypeError('刀號或補正號已用盡');};
    let added=0;
    for(const preset of PRESET_TOOLS){
      if(catalog.tools.some(t=>t.label===preset.label||t.type===preset.type&&t.diameter===preset.diameter))continue;
      const number=nextFree(usedTools,2),hNumber=nextFree(usedH,number);
      const dNumber=['endmill','ball'].includes(preset.type)?nextFree(usedD,number):null;
      catalog.tools.push({...preset,number,hNumber,dNumber});
      // H and D are table values, separate from physical length and diameter.
      catalog.hOffsets[hNumber]=preset.length;
      if(dNumber!==null)catalog.dOffsets[dNumber]=preset.diameter/2;
      added++;
    }
    return {catalog:normalizeCatalog(catalog),added};
  }
  const demo=()=>addPresets({tools:[{...LEGACY_DEMO}],hOffsets:{},dOffsets:{}}).catalog;
  function footprintRadius(tool,depth){
    if(!tool||tool.angleDefinition==='unknown'&&['drill','centerdrill'].includes(tool.type)||!(depth>0)||!(tool.diameter>0)||tool.type==='chamfer')return 0;
    const radius=tool.diameter/2;
    if(tool.type==='ball')return depth>=radius?radius:Math.sqrt(Math.max(0,2*radius*depth-depth*depth));
    if(['drill','centerdrill'].includes(tool.type))return Math.min(radius,depth*Math.tan((tool.tipAngle??118)*Math.PI/(tool.angleDefinition==='half'?180:360)));
    return radius;
  }
  function isLegacyDemo(catalog){
    if(catalog.tools.length!==1||Object.keys(catalog.hOffsets).length||Object.keys(catalog.dOffsets).length)return false;
    const tool=catalog.tools[0];return Object.keys(LEGACY_DEMO).every(key=>tool[key]===LEGACY_DEMO[key]);
  }
  function isPreviousTeachingSet(catalog){
    return catalog.tools.length===9&&catalog.tools.some(t=>t.label===LEGACY_DEMO.label)&&PRESET_TOOLS.slice(0,8).every(p=>catalog.tools.some(t=>t.label===p.label));
  }
  function load(storage) {
    const raw=storage.getItem(KEY);
    if(raw===null)return demo();
    const catalog=normalizeCatalog(JSON.parse(raw));
    return isLegacyDemo(catalog)||isPreviousTeachingSet(catalog)?addPresets(catalog).catalog:catalog;
  }
  function save(storage,catalog) {
    const clean=normalizeCatalog(catalog);
    storage.setItem(KEY,JSON.stringify(clean));
    return clean;
  }
  const api={KEY,TYPES,PRESET_TOOLS,demo,addPresets,footprintRadius,normalizeCatalog,load,save,getTool:(catalog,number)=>catalog.tools.find(t=>t.number===number)||null};
  root.CNCToolLibrary=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
