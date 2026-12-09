(function(root){
  'use strict';
  const LEVELS=Object.freeze({error:'錯誤',warn:'警告',info:'資訊'});
  // Presentation only: retain every original diagnostic, without changing parser output.
  function describe(message){
    const text=String(message.text||'');
    if(message.level!=='error'){
      if(/^M0?[89] 冷卻液狀態未模擬$/.test(text))return {level:'info',key:'coolant-unmodeled',title:'M8/M9 冷卻液狀態未模擬'};
      if(text==='G05 僅記錄控制狀態；未模擬高速控制效果')return {level:'info',key:'g05-unmodeled',title:'G05 高速控制效果未模擬'};
      if(/^H\d+ 待確認；/.test(text))return {level:'warn',key:'h-unconfirmed',title:'H 補正待確認'};
    }
    const level=message.level==='error'?'error':message.level==='warn'?'warn':'info';
    const title=text.replace(/^T\d+( 切削深度超過有效刃長)$/, '刀具$1');
    return {level,key:title,title};
  }
  function group(messages){
    const groups=new Map(),totals={error:0,warn:0,info:0};
    messages.forEach((message,index)=>{
      const descriptor=describe(message),key=descriptor.level+':'+descriptor.key;
      if(!groups.has(key))groups.set(key,{...descriptor,entries:[],count:0});
      const entry=groups.get(key);entry.entries.push({index,message});entry.count++;totals[descriptor.level]++;
    });
    const order={error:0,warn:1,info:2};
    return {groups:[...groups.values()].sort((a,b)=>order[a.level]-order[b.level]),totals,total:messages.length};
  }
  const api={LEVELS,describe,group};root.CNCDiagnostics=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
