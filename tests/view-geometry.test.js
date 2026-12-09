const test=require('node:test');
const assert=require('node:assert/strict');
const {project,zoomAt}=require('../view-geometry');

test('XY, XZ and YZ show their named axes',()=>{
  const p={x:12,y:-7,z:3};
  assert.deepEqual(project('xy',p),{u:12,v:-7});
  assert.deepEqual(project('xz',p),{u:12,v:3});
  assert.deepEqual(project('yz',p),{u:-7,v:3});
});
test('isometric projection includes all three axes',()=>{
  const a=project('iso',{x:0,y:0,z:0});
  const x=project('iso',{x:1,y:0,z:0});
  const y=project('iso',{x:0,y:1,z:0});
  const z=project('iso',{x:0,y:0,z:1});
  assert.equal(a.u,0);assert.equal(a.v,0);
  assert.ok(x.u>0&&x.v<0&&y.u<0&&y.v<0&&z.v>0);
});
test('zoom preserves the point under the pointer and clamps limits',()=>{
  const before={zoom:1,panX:12,panY:-8},anchor={x:210,y:90},w=400,h=300;
  const worldX=(anchor.x-w/2-before.panX)/before.zoom;
  const worldY=(anchor.y-h/2-before.panY)/before.zoom;
  const after=zoomAt(before,2,anchor,w,h);
  assert.equal((anchor.x-w/2-after.panX)/after.zoom,worldX);
  assert.equal((anchor.y-h/2-after.panY)/after.zoom,worldY);
  assert.equal(zoomAt(before,100,anchor,w,h).zoom,12);
  assert.equal(zoomAt(before,.01,anchor,w,h).zoom,.25);
});
