(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.CNCViewGeometry=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function project(view,p){
    if(view==='xz')return {u:p.x,v:p.z};
    if(view==='yz')return {u:p.y,v:p.z};
    if(view==='iso')return {u:(p.x-p.y)*Math.sqrt(3)/2,v:p.z-(p.x+p.y)/2};
    return {u:p.x,v:p.y};
  }
  function zoomAt(state,factor,anchor,width,height){
    const zoom=Math.max(.25,Math.min(12,state.zoom*factor));
    const ratio=zoom/state.zoom;
    return {zoom,panX:anchor.x-width/2-(anchor.x-width/2-state.panX)*ratio,panY:anchor.y-height/2-(anchor.y-height/2-state.panY)*ratio};
  }
  return {project,zoomAt};
});
