const test=require('node:test');
const assert=require('node:assert/strict');
const library=require('../tool-library');
const simulator=require('../simulator');

const storage=()=>{const values=new Map();return {getItem:key=>values.has(key)?values.get(key):null,setItem:(key,value)=>values.set(key,value)};};

test('new users get eleven editable teaching tools with separate H and D values',()=>{
  const catalog=library.demo();
  assert.equal(catalog.tools.length,11);
  assert.equal(new Set(catalog.tools.map(t=>t.number)).size,11);
  assert.deepEqual(new Set(catalog.tools.map(t=>t.type)),new Set(['endmill','ball','drill','chamfer']));
  for(const tool of catalog.tools.slice(1)){
    assert.equal(catalog.hOffsets[tool.hNumber],tool.length);
    if(['endmill','ball'].includes(tool.type))assert.equal(catalog.dOffsets[tool.dNumber],tool.diameter/2);
    else assert.equal(tool.dNumber,null);
    if(tool.type==='drill')assert.equal(tool.tipAngle,118);
  }
  assert.equal(catalog.tools[0].length,0);
  assert.equal(catalog.tools[0].label,'示範虛擬刀');
});

test('legacy single demo tool expands without changing customized stored catalogs',()=>{
  const old=storage();
  library.save(old,{tools:[{number:1,type:'endmill',diameter:6,length:0,fluteLength:16,hNumber:null,dNumber:null,label:'示範虛擬刀'}],hOffsets:{},dOffsets:{}});
  assert.equal(library.load(old).tools.length,11);
  const custom=storage();
  library.save(custom,{tools:[{number:1,type:'endmill',diameter:7,length:0,fluteLength:16,hNumber:null,dNumber:null,label:'我的刀'}],hOffsets:{},dOffsets:{}});
  assert.equal(library.load(custom).tools.length,1);
});

test('adding teaching tools preserves custom T/H/D numbers and is repeatable',()=>{
  const custom={tools:[{number:1,type:'endmill',diameter:6,length:50,fluteLength:16,hNumber:1,dNumber:1,label:'自己的刀'},
    {number:2,type:'drill',diameter:3,length:61,fluteLength:18,hNumber:2,dNumber:null,label:'自訂 Ø3 鑽頭'}],hOffsets:{1:49.8,2:60.8},dOffsets:{1:2.9}};
  const first=library.addPresets(custom);
  assert.equal(first.added,9);
  assert.equal(first.catalog.tools.length,11);
  assert.equal(first.catalog.hOffsets[1],49.8);
  assert.equal(first.catalog.dOffsets[1],2.9);
  assert.equal(first.catalog.tools.find(t=>t.number===2).label,'自訂 Ø3 鑽頭');
  const second=library.addPresets(first.catalog);
  assert.equal(second.added,0);
  assert.deepEqual(second.catalog,first.catalog);
});

test('the previous nine-tool teaching set gains ball cutters without changing offsets',()=>{
  const old=storage(),catalog=library.demo();
  catalog.tools=catalog.tools.filter(t=>t.type!=='ball');
  for(const tool of library.demo().tools.filter(t=>t.type==='ball')){delete catalog.hOffsets[tool.hNumber];delete catalog.dOffsets[tool.dNumber];}
  catalog.hOffsets[2]=48.7;
  library.save(old,catalog);
  const updated=library.load(old);
  assert.equal(updated.tools.length,11);
  assert.equal(updated.hOffsets[2],48.7);
  assert.equal(updated.tools.filter(t=>t.type==='ball').length,2);
});

test('drill angles are validated, persisted and affect cone radius',()=>{
  const catalog=library.demo(),drill=catalog.tools.find(t=>t.type==='drill');
  drill.tipAngle=90;
  const memory=storage();library.save(memory,catalog);
  assert.equal(library.load(memory).tools.find(t=>t.number===drill.number).tipAngle,90);
  assert.throws(()=>library.normalizeCatalog({...catalog,tools:[{...drill,tipAngle:0}]}),/鑽尖角度/);
  assert.throws(()=>library.normalizeCatalog({...catalog,tools:[{...drill,tipAngle:180}]}),/鑽尖角度/);
  assert.ok(Math.abs(library.footprintRadius(drill,1)-1)<1e-9);
  assert.ok(library.footprintRadius({...drill,tipAngle:118},1)>1);
  assert.equal(library.footprintRadius(drill,10),drill.diameter/2);
});

test('ball cutter contact grows with depth and uses its D radius for G41',()=>{
  const catalog=library.demo(),ball=catalog.tools.find(t=>t.type==='ball'&&t.diameter===6);
  assert.ok(Math.abs(library.footprintRadius(ball,1)-Math.sqrt(5))<1e-9);
  assert.equal(library.footprintRadius(ball,3),3);
  const result=simulator.simulate(`G21 G17 G90\nT${ball.number} M06\nS1000 M03\nF100\nG41 G01 D${ball.dNumber} X0\nG01 X20\nG40 G01 X30\nM30`,{catalog,stockX:200,stockY:200,stockZ:20,startX:-10,startZ:60});
  assert.equal(result.aborted,false,JSON.stringify(result.messages));
  const corrected=result.moves.find(m=>m.command==='G01 X20');
  assert.ok(Math.abs(corrected.end.y-3)<1e-6);
});

test('a new preset can be selected by T and used with its H table entry',()=>{
  const catalog=library.demo();
  const tool=catalog.tools.find(t=>t.type==='endmill'&&t.diameter===3);
  const result=simulator.simulate(`G21 G17 G90\nT${tool.number} M06\nS1000 M03\nG43 H${tool.hNumber}\nG00 Z5\nG01 Z-2 F100\nM30`,{catalog});
  assert.equal(result.aborted,false,JSON.stringify(result.messages));
  const cut=result.moves.find(m=>m.type==='cut');
  assert.equal(cut.toolNumber,tool.number);
  assert.equal(cut.toolDiameter,3);
  assert.equal(cut.hNumber,tool.hNumber);
  assert.equal(cut.tipEnd.z,-2);
});
