(function(root){
  'use strict';
  const ToolLibrary=root.CNCToolLibrary||(typeof require==='function'?require('./tool-library.js'):null);
  // XY union of cut sweeps below the top surface. Depth is retained as data,
  // while the Canvas view intentionally collapses it to a 2D footprint.
  function sections(moves,count=moves.length){
    const result=[];
    for(const move of moves.slice(0,count)){
      if(move.type!=='cut'||move.toolNumber===null||!['endmill','ball','drill'].includes(move.toolType))continue;
      if(!(move.toolDiameter>0)||!move.tipStart||!move.tipEnd)continue;
      const radiusAt=z=>ToolLibrary.footprintRadius({type:move.toolType,diameter:move.toolDiameter,tipAngle:move.toolTipAngle,angleDefinition:move.toolAngleDefinition||'included'},-z);
      const points=move.points;
      for(let i=1;i<points.length;i++){
        const z0=move.tipStart.z+(move.tipEnd.z-move.tipStart.z)*(i-1)/(points.length-1);
        const z1=move.tipStart.z+(move.tipEnd.z-move.tipStart.z)*i/(points.length-1);
        if(z0>=0&&z1>=0)continue;
        const from=points[i-1],to=points[i],at=t=>({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t,z:z0+(z1-z0)*t});
        const t0=z0>=0?z0/(z0-z1):0,t1=z1>=0?z0/(z0-z1):1;
        const a=at(t0),b=at(t1),r0=radiusAt(a.z),r1=radiusAt(b.z);
        if(Math.hypot(a.x-b.x,a.y-b.y)<1e-9){const radius=Math.max(r0,r1);if(radius>0)result.push({start:a,end:b,radius,depth:Math.min(a.z,b.z),line:move.line});continue;}
        const steps=['ball','drill'].includes(move.toolType)?Math.min(500,Math.max(1,Math.ceil(Math.abs(r1-r0)/0.2))):1;
        for(let n=0;n<steps;n++){
          const start=at(t0+(t1-t0)*n/steps),end=at(t0+(t1-t0)*(n+1)/steps);
          const radius=Math.max(radiusAt(start.z),radiusAt(end.z));
          if(radius>0)result.push({start,end,radius,depth:Math.min(start.z,end.z),line:move.line});
        }
      }
    }
    return result;
  }
  const api={sections};root.CNCCutFootprint=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
