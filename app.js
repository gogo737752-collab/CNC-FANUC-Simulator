(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const example = `%
O0001 (原創教學示範，非試題解答)
G21 G17 G90 G40 G49 G54
T01 M06
S1800 M03
G00 Z5.
G00 X-30. Y-15.
G01 Z-2. F120.
G01 X30. Y-15. F220.
G01 X30. Y15.
G01 X-30. Y15.
G01 X-30. Y-15.
G00 Z5.
G00 X0. Y0.
G81 X0. Y0. Z-6. R2. F100.
G80
G00 Z15.
M05
M30
%`;
  const inputs = ['stock-x','stock-y','stock-z','origin-x','origin-y','tool-d','g83-clearance','machine-origin-x','machine-origin-y','machine-origin-z','reference-x','reference-y','reference-z','start-x','start-y','start-z'];
  const program = $('program'), pathCanvas = $('path-canvas'), depthCanvas = $('depth-canvas');
  let result = null, current = 0, timer = null, pausedAt = null, activeLine = null;
  let viewState={zoom:1,panX:0,panY:0};
  const pointers=new Map();
  const seenStops = new Set();
  let sourceLines=[],lastEditorLine=null,lastBlockWindow=-1;
  const format = n => Number(n || 0).toFixed(3);
  const setup = () => ({stockX:$('stock-x').value,stockY:$('stock-y').value,stockZ:$('stock-z').value,originX:$('origin-x').value,originY:$('origin-y').value,toolD:$('tool-d').value,g83Clearance:$('g83-clearance').value,
    machineOriginX:$('machine-origin-x').value,machineOriginY:$('machine-origin-y').value,machineOriginZ:$('machine-origin-z').value,
    referenceX:$('reference-x').value,referenceY:$('reference-y').value,referenceZ:$('reference-z').value,
    startX:$('start-x').value,startY:$('start-y').value,startZ:$('start-z').value,coordinateOnly:$('coordinate-only').checked,catalog:readCatalog()});
  function input(value,field,type='number'){
    const el=document.createElement('input');el.type=type;el.value=value??'';el.dataset.field=field;
    if(type==='number'){el.step='any';el.inputMode='decimal';}return el;
  }
  function cell(row,control){const td=document.createElement('td');td.append(control);row.append(td);return control;}
  function addToolRow(tool={}){
    const row=document.createElement('tr');
    const number=cell(row,input(tool.number??'','number'));number.className='tool-number';
    const select=document.createElement('select');select.dataset.field='type';select.className='tool-type';
    for(const [key,label] of Object.entries(CNCToolLibrary.TYPES)){const option=document.createElement('option');option.value=key;option.textContent=label;select.append(option);}select.value=tool.type||'endmill';cell(row,select);
    cell(row,input(tool.diameter??'','diameter'));
    const angle=cell(row,input(tool.tipAngle===undefined?(select.value==='drill'?118:''):(tool.tipAngle??''),'tipAngle'));angle.className='tool-angle';angle.placeholder='待確認';angle.min='0';angle.max='180';angle.title='鑽尖夾角，須大於 0 且小於 180°';angle.disabled=!['drill','centerdrill','chamfer','custom'].includes(select.value);
    select.addEventListener('change',()=>{angle.disabled=select.value!=='drill';angle.value=['drill','centerdrill','chamfer','custom'].includes(select.value)?angle.value:'';});
    for(const field of ['length','fluteLength','hNumber','dNumber'])cell(row,input(tool[field]??'',field));
    for(const field of ['tipRadius','flutes','holderDiameter','holderLength']){const el=cell(row,input(tool[field]??'',field));el.placeholder='待確認';el.setAttribute('aria-label',field);}
    const definition=document.createElement('select');definition.dataset.field='angleDefinition';for(const [key,label] of Object.entries({included:'尖角夾角',half:'半角',unknown:'待確認'})){const op=document.createElement('option');op.value=key;op.textContent=label;definition.append(op);}definition.value=tool.angleDefinition||'included';cell(row,definition);
    for(const el of row.querySelectorAll('input[type=number]'))el.placeholder='待確認';
    const name=cell(row,input(tool.label??'','label','text'));name.className='tool-name';name.title=tool.source||'';if(tool.source){const source=input(tool.source,'source','hidden');row.append(source);}if(tool.reportedLength!=null)row.append(input(tool.reportedLength,'reportedLength','hidden'));
    const button=document.createElement('button');button.type='button';button.className='row-delete';button.textContent='刪除';button.setAttribute('aria-label',`刪除刀具 T${tool.number||''}`);cell(row,button);
    $('tool-table').append(row);$('tool-count').textContent=`${$('tool-table').rows.length} 把`;return row;
  }
  function addOffsetRow(kind,number='',value=''){
    const row=document.createElement('tr');cell(row,input(number,'number')).className='offset-number';cell(row,input(value,'value'));
    const button=document.createElement('button');button.type='button';button.className='row-delete';button.textContent='刪除';button.setAttribute('aria-label',`刪除 ${kind==='h'?'H':'D'}${number}`);cell(row,button);
    $(kind+'-table').append(row);return row;
  }
  function readCatalog(){
    const tools=Array.from($('tool-table').rows,row=>Object.fromEntries(Array.from(row.querySelectorAll('[data-field]'),el=>[el.dataset.field,el.value])));
    const table=kind=>Object.fromEntries(Array.from($(kind+'-table').rows,row=>[row.querySelector('[data-field="number"]').value,row.querySelector('[data-field="value"]').value]));
    return {tools,hOffsets:table('h'),dOffsets:table('d')};
  }
  function persistCatalog(){
    invalidate();
    try{CNCToolLibrary.save(localStorage,readCatalog());$('library-status').textContent='刀具與 H/D 表已儲存';$('library-status').style.color='';}
    catch(e){$('library-status').textContent=e.message;$('library-status').style.color='var(--red)';}
  }
  function loadCatalog(){
    let catalog;
    try{catalog=CNCToolLibrary.load(localStorage);}catch(e){catalog=CNCToolLibrary.demo();$('library-status').textContent='儲存資料無效：'+e.message;}
    for(const tool of catalog.tools)addToolRow(tool);
    for(const [number,value] of Object.entries(catalog.hOffsets))addOffsetRow('h',number,value);
    for(const [number,value] of Object.entries(catalog.dOffsets))addOffsetRow('d',number,value);
    $('tool-count').textContent=`${catalog.tools.length} 把`;
  }
  function save() {
    try { localStorage.setItem('cnc-mill-b-v1', JSON.stringify({program:program.value,coordinateOnly:$('coordinate-only').checked, settings:Object.fromEntries(inputs.map(id=>[id,$(id).value]))})); $('save-state').textContent='已儲存在此瀏覽器'; }
    catch { $('save-state').textContent='無法使用瀏覽器儲存'; }
  }
  function load() {
    try { const data=JSON.parse(localStorage.getItem('cnc-mill-b-v1')||'null'); if(data){program.value=data.program||example;$('coordinate-only').checked=!!data.coordinateOnly;for(const id of inputs)if(data.settings?.[id]!==undefined)$(id).value=data.settings[id];}else program.value=example; }
    catch { program.value=example; }
    updateGutter();
  }
  function updateGutter() {
    sourceLines=program.value.split('\n');const count=sourceLines.length;
    $('gutter').replaceChildren(...Array.from({length:count},(_,i)=>{const line=document.createElement('span');line.textContent=i+1;return line;}));
    $('line-count').textContent=count+' 行';
  }
  function syncEditor(line){
    activeLine=line||null;
    const bar=$('active-line');
    if(lastEditorLine)$('gutter').children[lastEditorLine-1]?.classList.remove('active');
    if(activeLine)$('gutter').children[activeLine-1]?.classList.add('active');lastEditorLine=activeLine;
    if(!activeLine){bar.hidden=true;return;}
    const top=12+(activeLine-1)*22;
    if(top<program.scrollTop+22)program.scrollTop=Math.max(0,top-44);
    else if(top+22>program.scrollTop+program.clientHeight-22)program.scrollTop=top+44-program.clientHeight;
    $('gutter').scrollTop=program.scrollTop;
    bar.style.top=`${top-program.scrollTop}px`;bar.hidden=false;
  }
  function placeHighlight(){
    $('gutter').scrollTop=program.scrollTop;
    if(activeLine)$('active-line').style.top=`${12+(activeLine-1)*22-program.scrollTop}px`;
  }
  function stop() { if(timer){clearInterval(timer);timer=null;} $('play').textContent='▶ 播放'; }
  function controls(enabled) {
    for(const id of ['play','step','reset','prev','next','progress'])$(id).disabled=!enabled;
  }
  function invalidate() {
    stop();result=null;current=0;pausedAt=null;seenStops.clear();controls(false);syncEditor(null);
    $('canvas-empty').textContent='程式或設定已修改，請重新解析';$('canvas-empty').hidden=false;
    $('progress').max=0;$('progress').value=0;$('progress-label').textContent='0 / 0';
    $('result-count').textContent='待重新解析';$('block-list').replaceChildren();
    $('diagnostics').replaceChildren();
    const note=document.createElement('span');note.className='message warn';note.textContent='內容已修改，先按「解析程式」再播放';$('diagnostics').append(note);
    for(const id of ['pos-x','pos-y','pos-z'])$(id).textContent='—';$('pos-mode').textContent='待解析';
    $('tool-state').textContent='刀具 T—';$('comp-state').textContent='G40 · H— · D—';$('machine-state').textContent='主軸機械座標 —';$('tip-state').textContent='刀尖工件座標 —';
    $('current-command').textContent='目前執行：待重新解析';$('current-command').classList.remove('paused');
    for(const canvas of [pathCanvas,depthCanvas]){const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);}
  }
  function analyze() {
    try{CNCToolLibrary.save(localStorage,readCatalog());$('library-status').textContent='刀具與 H/D 表已儲存';$('library-status').style.color='';}
    catch(e){$('library-status').textContent=e.message;$('library-status').style.color='var(--red)';}
    stop();pausedAt=null;seenStops.clear();result=CNCSimulator.simulate(program.value,setup()); current=result.aborted?0:result.moves.length;
    $('canvas-empty').textContent=result.aborted?'解析中止；僅保留錯誤前的刀路':'尚未產生刀路';
    $('canvas-empty').hidden=!!result.stock&&result.moves.length>0;
    controls(!result.aborted&&result.moves.length>0);
    $('progress').max=result.moves.length; $('progress').value=current;
    $('result-count').textContent=`${result.aborted?'已中止 · ':''}${result.moves.length} 段刀路 · ${result.messages.length} 則提示`;
    renderMessages(); renderBlocks(); render(); save();
  }
  function renderMessages() {
    const host=$('diagnostics'); host.replaceChildren();
    const model=CNCDiagnostics.group(result.messages),overview=document.createElement('div');
    overview.className='diagnostic-overview';overview.setAttribute('role','status');overview.setAttribute('aria-live','polite');
    for(const level of ['error','warn','info']){const badge=document.createElement('span');badge.className='diagnostic-total '+level;badge.textContent=`${CNCDiagnostics.LEVELS[level]} ${model.totals[level]}`;overview.append(badge);}
    const total=document.createElement('span');total.className='subtle';total.textContent=`共 ${model.total} 則 · ${model.groups.length} 類`;overview.append(total);host.append(overview);
    if(!model.total){const note=document.createElement('span');note.className='message info';note.textContent='未發現支援範圍內的診斷提示';host.append(note);return;}
    for(const group of model.groups){
      const details=document.createElement('details');details.className='diagnostic-group '+group.level;
      const summary=document.createElement('summary'),label=document.createElement('span'),title=document.createElement('span'),count=document.createElement('strong');
      label.className='diagnostic-level';label.textContent=CNCDiagnostics.LEVELS[group.level];title.className='diagnostic-title';title.textContent=group.title;count.className='diagnostic-count';count.textContent=`${group.count} 則`;
      summary.append(label,title,count);details.append(summary);
      const entries=document.createElement('div');entries.className='diagnostic-entries';
      const more=document.createElement('button');more.type='button';more.className='button quiet diagnostic-more';
      let shown=0;
      const appendPage=()=>{
        const end=Math.min(shown+100,group.entries.length),fragment=document.createDocumentFragment();
        for(;shown<end;shown++){
          const m=group.entries[shown].message,row=document.createElement('div'),line=document.createElement('span'),text=document.createElement('span');
          row.className='diagnostic-entry';row.dataset.diagnosticIndex=group.entries[shown].index;
          line.className='diagnostic-line';line.textContent=m.line>0?`原始第 ${m.line} 行`:'程式／設定';text.textContent=m.text;row.append(line,text);
          if(m.line>0&&sourceLines[m.line-1]!==undefined){const code=document.createElement('code');code.textContent=sourceLines[m.line-1];row.append(code);}
          fragment.append(row);
        }
        entries.append(fragment);more.hidden=shown>=group.count;more.textContent=`再顯示 ${Math.min(100,group.count-shown)} 則（已顯示 ${shown} / ${group.count}）`;
      };
      more.addEventListener('click',appendPage);
      details.addEventListener('toggle',()=>{if(details.open&&shown===0)appendPage();});
      details.append(entries,more);host.append(details);
    }
  }
  function renderBlocks() {
    const host=$('block-list');host.replaceChildren();
    const center=result.moves[Math.max(0,current-1)]?.lineNumber||1;let start=result.blocks.findIndex(b=>b.line>=center);start=Math.max(0,start-60);lastBlockWindow=start;
    for(const b of result.blocks.slice(start,start+150)){const row=document.createElement('div');row.className='block-row';row.dataset.end=b.endMove;
      const line=document.createElement('span');line.className='line-no';line.textContent='N'+b.line;
      const command=document.createElement('span');command.className='command';command.textContent=b.code;
      const kind=document.createElement('span');kind.className='kind'+(['直線','圓弧','鑽孔'].includes(b.kind)?' cut':'');kind.textContent=b.kind;
      const coords=document.createElement('span');coords.className='coords';coords.textContent=`X${format(b.position.x)} Y${format(b.position.y)} Z${format(b.position.z)}`;
      row.append(line,command,kind,coords);row.addEventListener('click',()=>navigate(b.endMove,b.line));host.append(row);}
  }
  function canvasContext(canvas) {
    const dpr=window.devicePixelRatio||1,rect=canvas.getBoundingClientRect();
    const w=Math.max(1,Math.round(rect.width)),h=Math.max(1,Math.round(rect.height));
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);return {ctx,w,h};
  }
  function drawPath() {
    const {ctx,w,h}=canvasContext(pathCanvas);if(!result||!result.stock)return;
    const s=result.stock,view=$('path-view').value;
    const x0=s.ox-s.x/2,x1=s.ox+s.x/2,y0=s.oy-s.y/2,y1=s.oy+s.y/2;
    const corners=[];for(const x of [x0,x1])for(const y of [y0,y1])for(const z of [-s.z,0])corners.push({x,y,z});
    const project=p=>CNCViewGeometry.project(view,p);
    const points=corners.concat(result.moves.flatMap(m=>m.points.concat(m.programmedPoints||[])));
    let u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity;for(const p of points){const q=project(p);u0=Math.min(u0,q.u);u1=Math.max(u1,q.u);v0=Math.min(v0,q.v);v1=Math.max(v1,q.v);}
    const fit=Math.min((w-52)/Math.max(1,u1-u0),(h-50)/Math.max(1,v1-v0));
    const scale=fit*viewState.zoom,cu=(u0+u1)/2,cv=(v0+v1)/2;
    const P=p=>{const q=project(p);return {x:w/2+viewState.panX+(q.u-cu)*scale,y:h/2+viewState.panY-(q.v-cv)*scale};};
    const X=x=>P({x,y:0,z:0}).x,Y=y=>P({x:0,y,z:0}).y;
    const trace=vertices=>{ctx.beginPath();vertices.forEach((p,j)=>{const q=P(p);j?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y);});};
    ctx.save();
    if(view==='xy'){
      const topLeft=P({x:x0,y:y1,z:0});
      ctx.fillStyle=($('show-cut-preview').checked&&!result.coordinateOnly)?'#426c70':'rgba(67,112,122,.13)';ctx.fillRect(topLeft.x,topLeft.y,s.x*scale,s.y*scale);
      if($('show-cut-preview').checked){
        ctx.save();ctx.beginPath();ctx.rect(topLeft.x,topLeft.y,s.x*scale,s.y*scale);ctx.clip();ctx.globalCompositeOperation='destination-out';ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#000';ctx.fillStyle='#000';
        for(const section of CNCCutFootprint.sections(result.moves,current)){
          const a=P(section.start),b=P(section.end),r=section.radius*scale;
          ctx.lineWidth=2*r;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
          if(Math.hypot(a.x-b.x,a.y-b.y)<1e-9){ctx.beginPath();ctx.arc(a.x,a.y,r,0,Math.PI*2);ctx.fill();}
        }
        ctx.restore();
      }
      ctx.strokeStyle='#4d7885';ctx.lineWidth=1.5;ctx.strokeRect(topLeft.x,topLeft.y,s.x*scale,s.y*scale);
      ctx.strokeStyle='rgba(146,189,193,.25)';ctx.lineWidth=1;ctx.setLineDash([3,5]);ctx.beginPath();ctx.moveTo(X(0),0);ctx.lineTo(X(0),h);ctx.moveTo(0,Y(0));ctx.lineTo(w,Y(0));ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#9cbac1';ctx.font='10px Consolas,monospace';ctx.fillText(`${s.x} × ${s.y} mm`,topLeft.x+7,topLeft.y+14);
    }else{
      const faces=view==='iso'?
        [[{x:x0,y:y0,z:-s.z},{x:x1,y:y0,z:-s.z},{x:x1,y:y0,z:0},{x:x0,y:y0,z:0}],
         [{x:x1,y:y0,z:-s.z},{x:x1,y:y1,z:-s.z},{x:x1,y:y1,z:0},{x:x1,y:y0,z:0}],
         [{x:x0,y:y0,z:0},{x:x1,y:y0,z:0},{x:x1,y:y1,z:0},{x:x0,y:y1,z:0}]]:
        view==='xz'?[[{x:x0,y:y0,z:-s.z},{x:x1,y:y0,z:-s.z},{x:x1,y:y0,z:0},{x:x0,y:y0,z:0}]]:
        [[{x:x0,y:y0,z:-s.z},{x:x0,y:y1,z:-s.z},{x:x0,y:y1,z:0},{x:x0,y:y0,z:0}]];
      for(const face of faces){trace(face);ctx.closePath();ctx.fillStyle='rgba(67,112,122,.13)';ctx.fill();ctx.strokeStyle='#4d7885';ctx.lineWidth=1.5;ctx.stroke();}
      ctx.fillStyle='#9cbac1';ctx.font='10px Consolas,monospace';const label=P({x:x0,y:y0,z:0});ctx.fillText(`${s.x} × ${s.y} × ${s.z} mm`,label.x+6,label.y-7);
    }
    if($('show-original').checked)result.moves.forEach((m,i)=>{trace(m.programmedPoints||m.points);ctx.strokeStyle='#a8bfd0';ctx.lineWidth=1.5;ctx.globalAlpha=i<current?.55:.18;ctx.setLineDash([3,5]);ctx.stroke();});
    if($('show-compensated').checked)result.moves.forEach((m,i)=>{
      if(view==='xy'&&!result.coordinateOnly&&$('show-sweep').checked){
        ctx.strokeStyle=m.type==='rapid'?'rgba(244,184,107,.12)':'rgba(81,212,211,.15)';ctx.fillStyle=ctx.strokeStyle;ctx.globalAlpha=i<current?1:.3;ctx.setLineDash([]);
        if(m.type==='cut'&&['ball','drill'].includes(m.toolType)){
          for(const section of CNCCutFootprint.sections([m])){const a=P(section.start),b=P(section.end);ctx.lineWidth=Math.max(1,2*section.radius*scale);ctx.lineCap='round';ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();if(Math.hypot(a.x-b.x,a.y-b.y)<1e-9){ctx.beginPath();ctx.arc(a.x,a.y,section.radius*scale,0,Math.PI*2);ctx.fill();}}
        }else{trace(m.points);ctx.lineWidth=Math.max(1,m.toolDiameter*scale);ctx.stroke();}
      }
      trace(m.points);ctx.strokeStyle=m.type==='rapid'?'#f4b86b':'#51d4d3';ctx.lineWidth=i<current?2.4:1;ctx.globalAlpha=i<current?1:.25;ctx.setLineDash(m.type==='rapid'?[5,5]:[]);ctx.stroke();
    });
    ctx.globalAlpha=1;ctx.setLineDash([]);
    const move=current?result.moves[current-1]:null,p=move?.end||result.moves[0]?.start||{x:+$('start-x').value||0,y:+$('start-y').value||0,z:+$('start-z').value||0},q=P(p);
    const radius=view==='xy'&&!result.coordinateOnly?Math.max(5,(move?.toolDiameter||+$('tool-d').value||0)/2*scale):5;ctx.beginPath();ctx.arc(q.x,q.y,radius,0,Math.PI*2);ctx.fillStyle='rgba(81,212,211,.2)';ctx.fill();ctx.strokeStyle='#d8ffff';ctx.lineWidth=2;ctx.stroke();ctx.beginPath();ctx.arc(q.x,q.y,2.5,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.restore();
  }
  function drawDepth() {
    const {ctx,w,h}=canvasContext(depthCanvas);if(!result||!result.stock)return;
    const s=result.stock,px=40,scaleX=(w-px-15)/s.x;
    const depths=result.moves.flatMap(m=>[m.start.z,m.end.z,m.tipStart?.z,m.tipEnd?.z].filter(Number.isFinite));
    const minZ=depths.reduce((a,b)=>Math.min(a,b),-s.z)-2,maxZ=depths.reduce((a,b)=>Math.max(a,b),5)+2,scaleZ=(h-20)/(maxZ-minZ);
    const X=x=>px+(x-(s.ox-s.x/2))*scaleX,Y=z=>h-10-(z-minZ)*scaleZ;
    ctx.fillStyle='rgba(67,112,122,.18)';ctx.fillRect(px,Y(0),s.x*scaleX,s.z*scaleZ);ctx.strokeStyle='#4d7885';ctx.strokeRect(px,Y(0),s.x*scaleX,s.z*scaleZ);
    ctx.font='10px Consolas,monospace';ctx.fillStyle='#9cbac1';ctx.fillText('Z 0',5,Y(0)+3);ctx.fillText('Z -'+s.z,5,Y(-s.z)+3);
    result.moves.forEach((m,i)=>{if($('show-original').checked){ctx.strokeStyle='#a8bfd0';ctx.globalAlpha=i<current?.4:.12;ctx.lineWidth=1;ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(X(m.programmedStart.x),Y(m.programmedStart.z));ctx.lineTo(X(m.programmedEnd.x),Y(m.programmedEnd.z));ctx.stroke();}
      if($('show-compensated').checked){ctx.strokeStyle=m.type==='rapid'?'#f4b86b':'#51d4d3';ctx.globalAlpha=i<current?1:.22;ctx.lineWidth=i<current?2:1;ctx.setLineDash(m.type==='rapid'?[4,4]:[]);ctx.beginPath();ctx.moveTo(X(m.start.x),Y(m.tipStart?.z??m.start.z));ctx.lineTo(X(m.end.x),Y(m.tipEnd?.z??m.end.z));ctx.stroke();}});ctx.setLineDash([]);ctx.globalAlpha=1;
    const move=current?result.moves[current-1]:null,p=move?.end||result.moves[0]?.start||{x:0,z:0};ctx.fillStyle='#eaffff';ctx.beginPath();ctx.arc(X(p.x),Y(move?.tipEnd?.z??p.z),4,0,Math.PI*2);ctx.fill();
  }
  function render(lineOverride=null) {
    if(!result)return;current=Math.max(0,Math.min(current,result.moves.length));$('progress').value=current;$('progress-label').textContent=`${current} / ${result.moves.length}`;
    const move=current?result.moves[current-1]:null,p=move?move.end:{x:0,y:0,z:0};
    $('pos-x').textContent=format(p.x);$('pos-y').textContent=format(p.y);$('pos-z').textContent=format(p.z);$('pos-mode').textContent=move?(move.type==='rapid'?'G00 快速':'切削進給'):'起點';
    $('tool-state').textContent='刀具 '+(move?.toolNumber?`T${move.toolNumber}`:'T—');
    const compActive=move?.compMode&&move?.compPhase!=='cancel';
    $('comp-state').textContent=`${compActive?`G${move.compMode}`:'G40'} · ${move?.hNumber?`H${move.hNumber}`:'H—'} · ${compActive&&move?.dNumber?`D${move.dNumber}`:'D—'}`;
    $('machine-state').textContent=result.coordinateOnly?'程式座標預覽：機械與刀尖座標待確認':move?.machineEnd?`主軸機械 X${format(move.machineEnd.x)} Y${format(move.machineEnd.y)} Z${format(move.machineEnd.z)}`:'主軸機械座標 —';
    $('tip-state').textContent=move?.tipEnd?`刀尖工件 X${format(move.tipEnd.x)} Y${format(move.tipEnd.y)} Z${format(move.tipEnd.z)}`:'刀尖工件座標 —';
    const line=lineOverride||pausedAt?.line||move?.lineNumber||null;
    const source=line?sourceLines[line-1]||'':'';
    const label=$('current-command');
    label.textContent=pausedAt?`選擇性停止 · 第 ${line} 行｜${source}；按播放繼續`:line?`目前執行：第 ${line} 行｜${source}`:'目前執行：起點';
    label.classList.toggle('paused',!!pausedAt);syncEditor(line);
    const centerBlock=result.blocks.findIndex(b=>b.line>=line);if(centerBlock<lastBlockWindow||centerBlock>lastBlockWindow+120)renderBlocks();
    for(const row of $('block-list').children)row.classList.toggle('active',move&&+row.dataset.end===current&&current>0);
    drawPath();drawDepth();
  }
  $('simulate').addEventListener('click',analyze);
  function optionalStopHere(){
    if(!$('optional-stop').checked||!result)return false;
    const marker=result.blocks.find(b=>b.optionalStop&&b.endMove===current&&!seenStops.has(b.line));
    if(!marker)return false;
    seenStops.add(marker.line);pausedAt={line:marker.line,index:current};stop();$('play').textContent='▶ 繼續';render(marker.line);return true;
  }
  function navigate(index,line=null){
    if(!result||result.aborted)return;
    stop();pausedAt=null;current=Math.max(0,Math.min(index,result.moves.length));
    for(const b of result.blocks)if(b.optionalStop&&b.endMove>=current)seenStops.delete(b.line);
    render(line);
  }
  $('play').addEventListener('click',()=>{
    if(!result||result.aborted)return;
    if(timer){stop();return;}
    if(current>=result.moves.length){current=0;seenStops.clear();}
    pausedAt=null;render();
    if(optionalStopHere())return;
    timer=setInterval(()=>{
      if(current>=result.moves.length){stop();return;}
      current++;render();if(optionalStopHere())return;
      if(current>=result.moves.length)stop();
    },330);$('play').textContent='Ⅱ 暫停';
  });
  $('step').addEventListener('click',()=>navigate(current+1));
  $('next').addEventListener('click',()=>navigate(current+1));
  $('prev').addEventListener('click',()=>navigate(current-1));
  $('reset').addEventListener('click',()=>{seenStops.clear();navigate(0);});
  $('progress').addEventListener('input',e=>navigate(+e.target.value));
  $('optional-stop').addEventListener('change',()=>{if(!$('optional-stop').checked&&pausedAt){pausedAt=null;$('play').textContent='▶ 播放';render();}});
  $('example').addEventListener('click',()=>{program.value=example;updateGutter();analyze();});
  $('download').addEventListener('click',()=>{const blob=new Blob([program.value],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='cnc-program.nc';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  $('file').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const decoded=CNCPowerMill.decode(await file.arrayBuffer(),$('file-encoding').value);program.value=decoded.text;updateGutter();const imported=CNCPowerMill.tools(decoded.text);if(imported.tools.length){for(const t of imported.tools)imported.hOffsets[t.hNumber]=null;fillCatalog(imported);$('coordinate-only').checked=true;}$('import-status').textContent=file.name+' · '+decoded.encoding+' · 原始加工指令未修改';analyze();}catch(err){$('import-status').textContent='匯入失敗：'+err.message;}e.target.value='';});
  function fillCatalog(catalog){for(const id of ['tool-table','h-table','d-table'])$(id).replaceChildren();for(const t of catalog.tools)addToolRow(t);for(const [n,v] of Object.entries(catalog.hOffsets||{}))addOffsetRow('h',n,v);for(const [n,v] of Object.entries(catalog.dOffsets||{}))addOffsetRow('d',n,v);}
  $('coordinate-only').addEventListener('change',analyze);
  $('export-tools').addEventListener('click',()=>{try{const clean=CNCToolLibrary.normalizeCatalog(readCatalog()),a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(clean,null,2)],{type:'application/json'}));a.href=url;a.download='cnc-tools.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){$('library-status').textContent=e.message;}});
  $('import-tools').addEventListener('change',async e=>{try{const file=e.target.files[0];if(!file)return;fillCatalog(CNCToolLibrary.normalizeCatalog(JSON.parse(await file.text())));persistCatalog();}catch(err){$('library-status').textContent=err.message;}e.target.value='';});
  program.addEventListener('input',()=>{updateGutter();invalidate();save();});program.addEventListener('scroll',placeHighlight);
  for(const id of inputs){$(id).addEventListener('input',()=>{invalidate();save();});$(id).addEventListener('change',analyze);}
  for(const id of ['show-original','show-compensated','show-sweep','show-cut-preview'])$(id).addEventListener('change',()=>render());
  function updateView(){
    const view=$('path-view').value;
    viewState={zoom:1,panX:0,panY:0};
    $('zoom-label').textContent='100%';
    $('axis-u').textContent=view==='yz'?'Y+':view==='iso'?'X+ / Y−':'X+';
    $('axis-v').textContent=view==='xy'?'Y+':'Z+';
    pathCanvas.setAttribute('aria-label',`${$('path-view').selectedOptions[0].textContent}刀具路徑圖`);
    for(const id of ['show-sweep','show-cut-preview']){$(id).disabled=view!=='xy';$(id).closest('label').title=view==='xy'?'':'僅支援 XY 俯視';}
    render();
  }
  function applyZoom(factor,anchor){
    const r=pathCanvas.getBoundingClientRect();
    viewState=CNCViewGeometry.zoomAt(viewState,factor,anchor||{x:r.width/2,y:r.height/2},r.width,r.height);
    $('zoom-label').textContent=`${Math.round(viewState.zoom*100)}%`;
    render();
  }
  $('path-view').addEventListener('change',updateView);
  $('zoom-in').addEventListener('click',()=>applyZoom(1.25));
  $('zoom-out').addEventListener('click',()=>applyZoom(1/1.25));
  $('zoom-fit').addEventListener('click',()=>{viewState={zoom:1,panX:0,panY:0};$('zoom-label').textContent='100%';render();});
  pathCanvas.addEventListener('wheel',e=>{e.preventDefault();const r=pathCanvas.getBoundingClientRect();applyZoom(e.deltaY<0?1.12:1/1.12,{x:e.clientX-r.left,y:e.clientY-r.top});},{passive:false});
  pathCanvas.addEventListener('pointerdown',e=>{pathCanvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});pathCanvas.classList.add('dragging');});
  pathCanvas.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    const old=pointers.get(e.pointerId),before=Array.from(pointers.values());
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===1){viewState.panX+=e.clientX-old.x;viewState.panY+=e.clientY-old.y;render();return;}
    if(pointers.size===2){const after=Array.from(pointers.values()),oldDistance=Math.hypot(before[0].x-before[1].x,before[0].y-before[1].y),newDistance=Math.hypot(after[0].x-after[1].x,after[0].y-after[1].y),r=pathCanvas.getBoundingClientRect();
      if(oldDistance>1)applyZoom(newDistance/oldDistance,{x:(before[0].x+before[1].x)/2-r.left,y:(before[0].y+before[1].y)/2-r.top});
      viewState.panX+=(after[0].x+after[1].x-before[0].x-before[1].x)/2;viewState.panY+=(after[0].y+after[1].y-before[0].y-before[1].y)/2;render();}
  });
  function endPointer(e){pointers.delete(e.pointerId);if(!pointers.size)pathCanvas.classList.remove('dragging');}
  pathCanvas.addEventListener('pointerup',endPointer);pathCanvas.addEventListener('pointercancel',endPointer);
  for(const id of ['tool-table','h-table','d-table']){
    $(id).addEventListener('input',invalidate);
    $(id).addEventListener('change',persistCatalog);
    $(id).addEventListener('click',e=>{if(!e.target.classList.contains('row-delete'))return;e.target.closest('tr').remove();$('tool-count').textContent=`${$('tool-table').rows.length} 把`;persistCatalog();});
  }
  $('add-presets').addEventListener('click',()=>{
    try{
      const before=readCatalog(),usedTools=new Set(before.tools.map(t=>+t.number));
      const usedH=new Set(Object.keys(before.hOffsets).map(Number)),usedD=new Set(Object.keys(before.dOffsets).map(Number));
      const {catalog,added}=CNCToolLibrary.addPresets(before);
      for(const tool of catalog.tools)if(!usedTools.has(tool.number))addToolRow(tool);
      for(const [number,value] of Object.entries(catalog.hOffsets))if(!usedH.has(+number))addOffsetRow('h',number,value);
      for(const [number,value] of Object.entries(catalog.dOffsets))if(!usedD.has(+number))addOffsetRow('d',number,value);
      if(added){persistCatalog();$('library-status').textContent=`已加入 ${added} 把教學刀具與補正範例`;$('library-status').style.color='';}
      else{$('library-status').textContent='教學刀組已在刀具庫中';$('library-status').style.color='';}
    }catch(e){$('library-status').textContent=e.message;$('library-status').style.color='var(--red)';}
  });
  $('add-tool').addEventListener('click',()=>{
    const used=Array.from($('tool-table').rows,row=>+row.querySelector('[data-field="number"]').value);
    let next=1;while(used.includes(next))next++;
    addToolRow({number:next,type:'endmill',diameter:'',length:'',fluteLength:'',label:'新刀具'});persistCatalog();
  });
  for(const kind of ['h','d'])$(kind==='h'?'add-h':'add-d').addEventListener('click',()=>{
    const used=Array.from($(kind+'-table').rows,row=>+row.querySelector('[data-field="number"]').value);
    let next=1;while(used.includes(next))next++;
    addOffsetRow(kind,next,'');persistCatalog();
  });
  window.addEventListener('resize',()=>render());
  loadCatalog();load();analyze();
})();
