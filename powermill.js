(function(root){
  'use strict';
  function decode(bytes,encoding='auto'){
    if(encoding!=='auto')return {text:new TextDecoder(encoding==='cp950'?'big5':encoding,{fatal:true}).decode(bytes),encoding};
    try{return {text:new TextDecoder('utf-8',{fatal:true}).decode(bytes),encoding:'UTF-8'};}catch{return {text:new TextDecoder('big5',{fatal:true}).decode(bytes),encoding:'Big5 / CP950'};}
  }
  function tools(source){
    const found=new Map();let number=null;
    const get=n=>{if(!found.has(n))found.set(n,{number:n,type:'custom',diameter:null,length:null,fluteLength:null,tipRadius:null,tipAngle:null,angleDefinition:'unknown',flutes:null,holderDiameter:null,holderLength:null,hNumber:n,dNumber:null,label:`PowerMill T${n}`,source:'PowerMill 註解；待確認實測刀長與補正'});return found.get(n);};
    for(const match of source.matchAll(/\(([^)]*)\)/g)){
      const c=match[1].trim();const table=c.match(/^(\d+)\s*\|[^|]*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)/);
      if(table){Object.assign(get(+table[1]),{diameter:+table[2],tipRadius:+table[3],reportedLength:+table[4]});continue;}
      const no=c.match(/TOOL NO\.\s*:\s*(\d+)/i);if(no){number=+no[1];get(number);}
      if(number===null)continue;const t=get(number),kind=c.match(/TOOL TYPE\s*:\s*(\S+)/i),dims=c.match(/TOOL DIA\s*:\s*([\d.]+)\s+LENGTH\s+([\d.]+)/i);
      if(kind)t.type=({ENDMILL:'endmill',BALLNOSED:'ball',TIPRADIUSED:'bull',DRILL:'drill',CHAMFER:'chamfer',FACEMILL:'face',CENTREDRILL:'centerdrill'})[kind[1].toUpperCase()]||'custom';
      if(dims){t.diameter=+dims[1];t.reportedLength=+dims[2];t.source+=`；註解 LENGTH ${dims[2]}（有效刀長待確認）`;}
    }
    // Explicit user supplied T6 metadata; 45° definition is intentionally unresolved.
    if(found.has(6))Object.assign(found.get(6),{type:'drill',diameter:6,tipAngle:45,angleDefinition:'unknown',flutes:2,hNumber:6,source:'T6 使用者指定；角度定義待確認'});
    return {tools:[...found.values()],hOffsets:{},dOffsets:{}};
  }
  const api={decode,tools};root.CNCPowerMill=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
