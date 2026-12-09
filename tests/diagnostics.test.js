const test=require('node:test'),assert=require('node:assert/strict');
const diagnostics=require('../diagnostics');
test('coolant and G05 are informational while unresolved H stays a warning',()=>{
  const model=diagnostics.group([
    {level:'warn',line:1,text:'M8 冷卻液狀態未模擬'},
    {level:'warn',line:2,text:'M9 冷卻液狀態未模擬'},
    {level:'warn',line:3,text:'G05 僅記錄控制狀態；未模擬高速控制效果'},
    {level:'warn',line:4,text:'H6 待確認；僅預覽程式座標，機械與刀尖座標不可驗證'},
    {level:'warn',line:5,text:'H2 待確認；僅預覽程式座標，機械與刀尖座標不可驗證'}
  ]);
  assert.deepEqual(model.totals,{error:0,warn:2,info:3});
  assert.equal(model.groups.length,3);
  assert.deepEqual(model.groups.find(g=>g.key==='coolant-unmodeled').entries.map(e=>e.message.line),[1,2]);
  assert.equal(model.groups[0].key,'h-unconfirmed');assert.equal(model.groups[0].count,2);
});
test('errors are never downgraded and different warnings remain separate',()=>{
  const model=diagnostics.group([{level:'error',line:0,text:'H1 補正值未設定'},
    {level:'warn',line:5,text:'G00 的刀具掃掠範圍穿越毛胚'},
    {level:'warn',line:6,text:'刀具掃掠範圍低於毛胚底面'},
    {level:'error',line:7,text:'M8 冷卻液狀態未模擬'}]);
  assert.deepEqual(model.totals,{error:2,warn:2,info:0});assert.equal(model.groups.length,4);
});
test('every raw message and repeated occurrence is retained without mutation',()=>{
  const messages=Object.freeze(Array.from({length:12005},(_,i)=>Object.freeze({level:'warn',line:i%2?20:10,text:'G00 的刀具掃掠範圍穿越毛胚',extra:i})));
  const snapshot=JSON.stringify(messages),model=diagnostics.group(messages);
  assert.equal(model.total,12005);assert.equal(model.groups.length,1);assert.equal(model.groups[0].count,12005);
  model.groups[0].entries.forEach((entry,i)=>{assert.equal(entry.index,i);assert.equal(entry.message,messages[i]);});
  assert.equal(JSON.stringify(messages),snapshot);
});
test('empty and existing info messages keep correct totals',()=>{
  assert.deepEqual(diagnostics.group([]).totals,{error:0,warn:0,info:0});
  const model=diagnostics.group([{level:'info',line:0,text:'設定資訊'}]);assert.equal(model.groups[0].level,'info');assert.equal(model.total,1);
});
