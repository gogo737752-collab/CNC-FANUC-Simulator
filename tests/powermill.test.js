const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pm=require('../powermill'),sim=require('../simulator'),lib=require('../tool-library');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
test('UTF-8 and Big5/CP950 decoding preserve source',()=>{
  assert.equal(pm.decode(Buffer.from('(中文)\nG00 X1')).encoding,'UTF-8');
  const bytes=Uint8Array.from([0xa4,0xa4,0xa4,0xe5]);
  assert.equal(pm.decode(bytes,'big5').text,'中文');assert.equal(pm.decode(bytes,'cp950').text,'中文');assert.equal(pm.decode(bytes).text,'中文');
});
test('all eight tool types and unresolved dimensions survive JSON storage',()=>{
  const input={tools:Object.keys(lib.TYPES).map((type,i)=>({number:i+1,type,diameter:null,length:null,fluteLength:null,tipAngle:null,angleDefinition:'unknown',hNumber:i+1,dNumber:null})),hOffsets:{6:null},dOffsets:{}};
  const memory=new Map(),storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
  const saved=lib.save(storage,JSON.parse(JSON.stringify(input))),loaded=lib.load(storage);
  assert.equal(loaded.tools.length,8);assert.deepEqual(loaded,saved);assert.equal(loaded.hOffsets[6],null);assert.equal(loaded.tools[0].length,null);
});
test('G00 G80 cancels cycle and preserves subsequent modal motion',()=>{
  const r=sim.simulate('G00 G80 G21 G90\nX10\nY20');assert.equal(r.aborted,false);near(r.finalPosition.x,10);near(r.finalPosition.y,20);
});
test('G05 records P/R and never adds movement; unknown forms stop',()=>{
  const r=sim.simulate('G00 X1\nG05 P10000 R4\nX2\nG05 P0');assert.equal(r.aborted,false);assert.equal(r.moves.length,2);assert.equal(r.blocks[1].highSpeed.r,4);assert.equal(r.highSpeed.p,0);
  assert.equal(sim.simulate('G05 P123\nG00 X99').aborted,true);
});
test('G53 uses machine coordinates once and cancels effective Z length vector',()=>{
  const c=lib.demo();c.tools[0].length=50;c.hOffsets[1]=50;
  const r=sim.simulate('T1 M6\nG00 G90 Z20\nG43 H1\nG53 G00 Z0\nG00 Z10',{catalog:c,machineOriginZ:100});
  assert.equal(r.aborted,false,JSON.stringify(r.messages));const g=r.moves.find(m=>m.command.includes('G53'));near(g.machineEnd.z,0);near(g.hOffset,0);near(r.finalMachinePosition.z,110);
  assert.equal(sim.simulate('G91 G53 Z0').aborted,true);
});
test('G18 I/K, G19 J/K and G17 helical arcs have numeric endpoints',()=>{
  for(const source of ['G18 G00 X0 Z1\nG03 X1 Z0 I0 K-1 F100','G19 G00 Y1 Z0\nG03 Y0 Z1 J-1 K0 F100','G17 G00 X1 Y0\nG03 X0 Y1 Z2 I-1 J0 F100']){
    const r=sim.simulate(source);assert.equal(r.aborted,false,JSON.stringify(r.messages));const m=r.moves.at(-1);assert.ok(m.points.length>10);near(m.points.at(-1).x,m.end.x);near(m.points.at(-1).z,m.end.z);
  }
});
test('original synthetic PowerMill-style TAP parses without inventing tool lengths',()=>{
  const source=pm.decode(fs.readFileSync(path.join(__dirname,'fixtures/teaching-powermill.tap'))).text,catalog=pm.tools(source),t6=catalog.tools.find(t=>t.number===6);
  assert.equal(catalog.tools.length,2);assert.equal(t6.tipAngle,45);assert.equal(t6.flutes,2);assert.equal(t6.angleDefinition,'unknown');assert.equal(t6.length,null);assert.deepEqual(catalog.hOffsets,{});
  const r=sim.simulate(source,{catalog,coordinateOnly:true});assert.equal(r.aborted,false,JSON.stringify(r.messages.filter(m=>m.level==='error')));near(r.finalPosition.x,0);near(r.finalPosition.y,0);near(r.finalPosition.z,5);assert.equal(r.finalTipPosition,null);
  assert.ok(r.moves.length>=8);
  const lines=source.replace(/\r\n?/g,'\n').split('\n');for(const m of r.moves)assert.equal(m.sourceLine,lines[m.lineNumber-1]);
  assert.equal(sim.simulate(source,{catalog}).aborted,true);
});
test('12,000 modal lines stay finite and preserve final coordinate',()=>{
  const source='G00 G80 G90\n'+Array.from({length:12000},(_,i)=>`X${i/100}`).join('\n');const t=performance.now(),r=sim.simulate(source);
  assert.equal(r.aborted,false);near(r.finalPosition.x,119.99);assert.ok(performance.now()-t<5000);assert.ok(r.moves.every(m=>Number.isFinite(m.end.x)));
});
