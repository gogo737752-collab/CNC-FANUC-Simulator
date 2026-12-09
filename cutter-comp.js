(function (root) {
  'use strict';
  const EPS=1e-7, TAU=2*Math.PI;
  const pt=(x,y,z=0)=>({x,y,z});
  const add=(a,b)=>pt(a.x+b.x,a.y+b.y,a.z);
  const sub=(a,b)=>pt(a.x-b.x,a.y-b.y,a.z);
  const mul=(a,k)=>pt(a.x*k,a.y*k,a.z);
  const dot=(a,b)=>a.x*b.x+a.y*b.y;
  const cross=(a,b)=>a.x*b.y-a.y*b.x;
  const norm=a=>Math.hypot(a.x,a.y);
  const unit=a=>{const n=norm(a);if(n<EPS)throw new Error('零長度輪廓無法補正');return mul(a,1/n);};
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const angle=(c,p)=>Math.atan2(p.y-c.y,p.x-c.x);
  const sweep=(from,to,clockwise)=>clockwise?(from-to+TAU)%TAU:(to-from+TAU)%TAU;
  function intersectOffsetLines(a1,a2,b1,b2){
    const dx1=a2.x-a1.x,dy1=a2.y-a1.y,dx2=b2.x-b1.x,dy2=b2.y-b1.y;
    const length1=Math.hypot(dx1,dy1),length2=Math.hypot(dx2,dy2);
    if(length1<EPS||length2<EPS)throw new Error('零長度偏移線無法求交點');
    const scale=length1*length2;
    const denom=dx1*dy2-dy1*dx2;
    // Returning b1 for parallel lines would create a discontinuous tool path.
    if(Math.abs(denom)<=1e-7*scale)return null;
    const t=((b1.x-a1.x)*dy2-(b1.y-a1.y)*dx2)/denom;
    const point=pt(a1.x+t*dx1,a1.y+t*dy1,a1.z||0);
    if(!Number.isFinite(point.x)||!Number.isFinite(point.y))throw new Error('偏移線交點超過數值範圍');
    return point;
  }
  function lineLine(a,b,c,d){const point=intersectOffsetLines(a,b,c,d);return point?[point]:[];}
  function lineCircle(a,b,center,radius){
    const d=sub(b,a),f=sub(a,center),A=dot(d,d);
    if(A<EPS)return [];
    const B=2*dot(f,d),C=dot(f,f)-radius*radius,det=B*B-4*A*C;
    if(det<-EPS)return [];
    const root=Math.sqrt(Math.max(0,det));
    return [(-B-root)/(2*A),(-B+root)/(2*A)].map(t=>add(a,mul(d,t))).filter((p,i,list)=>i===0||distance(p,list[0])>EPS);
  }
  function circleCircle(c1,r1,c2,r2){
    const d=distance(c1,c2);
    if(d<EPS||d>r1+r2+EPS||d<Math.abs(r1-r2)-EPS)return [];
    const a=(r1*r1-r2*r2+d*d)/(2*d),h=Math.sqrt(Math.max(0,r1*r1-a*a));
    const base=add(c1,mul(sub(c2,c1),a/d));
    const off=pt(-(c2.y-c1.y)*h/d,(c2.x-c1.x)*h/d);
    return h<EPS?[base]:[add(base,off),sub(base,off)];
  }
  function primitive(move){
    const side=move.compMode===41?1:-1,shift=side*move.compRadius;
    if(move.arc){
      const {center,radius,clockwise}=move.arc;
      const newRadius=radius-(clockwise?-1:1)*shift;
      if(newRadius<=EPS)throw new Error('補正半徑使圓弧翻轉或消失，可能過切');
      const project=p=>add(center,mul(sub(p,center),newRadius/radius));
      return {kind:'arc',start:project(move.start),end:project(move.end),center,radius:newRadius,clockwise,raw:move,full:distance(move.start,move.end)<EPS};
    }
    const direction=unit(sub(move.end,move.start));
    const offset=pt(-direction.y*shift,direction.x*shift);
    return {kind:'line',start:add(move.start,offset),end:add(move.end,offset),direction,raw:move};
  }
  function tangent(shape,atEnd){
    if(shape.kind==='line')return shape.direction;
    const p=atEnd?shape.raw.end:shape.raw.start;
    const r=unit(sub(p,shape.center));
    return shape.clockwise?pt(r.y,-r.x):pt(-r.y,r.x);
  }
  function onShape(shape,p){
    if(shape.kind==='line'){
      const d=sub(shape.end,shape.start),len2=dot(d,d);
      if(len2<EPS)return distance(shape.start,p)<1e-5;
      const t=dot(sub(p,shape.start),d)/len2;
      return t>=-1e-5&&t<=1+1e-5;
    }
    if(shape.full)return true;
    const begin=angle(shape.center,shape.start),end=angle(shape.center,shape.end),a=angle(shape.center,p);
    return sweep(begin,a,shape.clockwise)<=sweep(begin,end,shape.clockwise)+1e-5;
  }
  function intersections(a,b){
    if(a.kind==='line'&&b.kind==='line')return lineLine(a.start,a.end,b.start,b.end);
    if(a.kind==='line')return lineCircle(a.start,a.end,b.center,b.radius);
    if(b.kind==='line')return lineCircle(b.start,b.end,a.center,a.radius);
    return circleCircle(a.center,a.radius,b.center,b.radius);
  }
  function sampleArc(center,start,end,clockwise,full=false){
    const r=distance(center,start),a0=angle(center,start),a1=angle(center,end);
    const delta=full?TAU:sweep(a0,a1,clockwise),count=Math.max(2,Math.ceil(delta*r/0.2));
    if(count>50000)throw new Error('補正圓弧超過取樣上限');
    const result=[pt(start.x,start.y,start.z)];
    for(let i=1;i<count;i++){const a=a0+(clockwise?-1:1)*delta*i/count;result.push(pt(center.x+r*Math.cos(a),center.y+r*Math.sin(a),start.z));}
    result.push(pt(end.x,end.y,end.z));return result;
  }
  function join(a,b){
    const previous=tangent(a,true),next=tangent(b,false),turn=cross(previous,next);
    if(Math.abs(turn)<1e-7){
      if(dot(previous,next)<0)throw new Error('補正路徑在 U 型回轉處無唯一交點');
      if(distance(a.end,b.start)>1e-4)throw new Error('相切輪廓補正後不連續');
      const middle=pt((a.end.x+b.start.x)/2,(a.end.y+b.start.y)/2,a.end.z);
      a.end=middle;b.start=middle;return null;
    }
    const side=a.raw.compMode===41?1:-1;
    const inside=turn*side*a.raw.compRadius>0;
    if(inside){
      const vertex=a.raw.end;
      const valid=intersections(a,b).filter(p=>onShape(a,p)&&onShape(b,p));
      valid.sort((p,q)=>distance(p,vertex)-distance(q,vertex));
      if(!valid.length)throw new Error('內角補正交點不存在或落在輪廓外，可能干涉／過切');
      a.end=pt(valid[0].x,valid[0].y,vertex.z);
      b.start=pt(valid[0].x,valid[0].y,vertex.z);
      return null;
    }
    const vertex=a.raw.end,r=Math.abs(a.raw.compRadius);
    if(a.kind==='line'&&b.kind==='line'){
      const point=intersectOffsetLines(a.start,a.end,b.start,b.end);
      if(!point)throw new Error('外角偏移線近平行，無法形成可靠交點');
      if(distance(point,vertex)>20*r)throw new Error('外角交點距離過長，尖角補正可能干涉');
      if(dot(sub(point,a.end),a.direction)<-EPS||dot(sub(b.start,point),b.direction)<-EPS)
        throw new Error('外角交點落在錯誤延伸方向，補正路徑無解');
      a.end=pt(point.x,point.y,vertex.z);
      b.start=pt(point.x,point.y,vertex.z);
      return null;
    }
    if(Math.abs(distance(a.end,vertex)-r)>1e-4||Math.abs(distance(b.start,vertex)-r)>1e-4)throw new Error('外角補正連接半徑不一致');
    return sampleArc(vertex,a.end,b.start,turn<0);
  }
  function sample(shape){return shape.kind==='line'?[shape.start,shape.end]:sampleArc(shape.center,shape.start,shape.end,shape.clockwise,shape.full&&distance(shape.start,shape.end)<EPS);}
  function compensateGroup(group){
    if(group.length<3)throw new Error('補正需要進刀、至少一段輪廓及 G40 退刀');
    const shapes=group.map(primitive),bridges=new Array(shapes.length).fill(null);
    for(let i=0;i<shapes.length-1;i++)bridges[i+1]=join(shapes[i],shapes[i+1]);
    const result=[];
    for(let i=0;i<group.length;i++){
      const shape=shapes[i],base=group[i],curve=sample(shape),points=[];
      if(i===0)points.push(base.start);
      if(bridges[i])points.push(...bridges[i].slice(0,-1));
      points.push(...curve);
      if(i===group.length-1)points.push(base.end);
      result.push({...base,start:points[0],end:points.at(-1),points,programmedPoints:base.points,compensated:true});
    }
    return result;
  }
  function compensateMoves(raw){
    const moves=raw.map(m=>({...m,programmedPoints:m.points,compensated:false}));
    let start=-1;
    for(let i=0;i<moves.length;i++){
      const phase=moves[i].compPhase;
      if(phase==='start')start=i;
      if(phase==='cancel'){
        if(start<0)return {error:{line:moves[i].line,text:'G40 前沒有有效 G41/G42 進刀'},moves:moves.slice(0,i)};
        try{const group=compensateGroup(moves.slice(start,i+1));moves.splice(start,i-start+1,...group);}
        catch(e){return {error:{line:moves[i].line,text:e.message},moves:moves.slice(0,start)};}
        start=-1;
      }
    }
    if(start>=0)return {error:{line:moves[start].line,text:'G41/G42 未以 G40 取消'},moves:moves.slice(0,start)};
    return {moves};
  }
  const api={lineLine,lineCircle,circleCircle,intersectOffsetLines,primitive,join,sampleArc,compensateGroup,compensateMoves};
  root.CNCCutterComp=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
