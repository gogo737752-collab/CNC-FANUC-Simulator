(function (root) {
  'use strict';
  const EPS = 1e-8;
  const ToolLibrary = root.CNCToolLibrary || (typeof require !== 'undefined' ? require('./tool-library.js') : null);
  const CutterComp = root.CNCCutterComp || (typeof require !== 'undefined' ? require('./cutter-comp.js') : null);
  const same = (a, b) => Math.abs(a - b) < EPS;
  const round = n => Math.round(n * 1e6) / 1e6;
  const copy = p => ({x: p.x, y: p.y, z: p.z});
  const DEFAULTS = Object.freeze({stockX: 100, stockY: 60, stockZ: 20, originX: 0, originY: 0, toolD: 6, g83Clearance: 1, machineOriginX: 0, machineOriginY: 0, machineOriginZ: 0, referenceX: 0, referenceY: 0, referenceZ: 50, startX: 0, startY: 0, startZ: 0});
  const ADDRESSES = new Set('NOGMXYZIJKRPQFSTHD'.split(''));

  function parseWords(line) {
    let depth = 0, code = '';
    for (const c of line.toUpperCase()) {
      if (c === '(') { depth++; if (depth > 1) return {error: '不支援巢狀註解'}; continue; }
      if (c === ')') { depth--; if (depth < 0) return {error: '註解括號未成對'}; continue; }
      if (depth === 0) code += c;
    }
    if (depth) return {error: '註解括號未成對'};
    const parts = code.split(';');
    if (parts.length > 2 || (parts[1] && parts[1].trim())) return {error: '分號後有未處理內容'};
    code = parts[0].trim();
    if (!code || code === '%' || code.startsWith('/')) return {words: [], code: ''};
    const words = [], pattern = /([A-Z])\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))/g;
    let match;
    while ((match = pattern.exec(code))) words.push({letter: match[1], value: Number(match[2])});
    const residue = code.replace(pattern, '').replace(/\s/g, '');
    return {words, code, residue};
  }

  function arcPoints(start, end, params, clockwise) {
    const hasIJ = params.I !== undefined || params.J !== undefined;
    if (hasIJ && params.R !== undefined) throw new Error('圓弧不可同時使用 I/J 與 R');
    let cx, cy;
    if (hasIJ) {
      cx = start.x + (params.I || 0); cy = start.y + (params.J || 0);
      const r1 = Math.hypot(start.x - cx, start.y - cy);
      const r2 = Math.hypot(end.x - cx, end.y - cy);
      if (r1 < EPS) throw new Error('圓弧半徑不可為 0');
      if (Math.abs(r1 - r2) > 0.01) throw new Error('圓弧起終點半徑不一致');
    } else if (params.R !== undefined) {
      const dx = end.x - start.x, dy = end.y - start.y, chord = Math.hypot(dx, dy);
      const radius = Math.abs(params.R);
      if (chord < EPS) throw new Error('R 格式整圓無法判定圓心，請用 I/J');
      if (radius < EPS || radius + EPS < chord / 2) throw new Error('圓弧 R 小於弦長的一半');
      const mx = (start.x + end.x) / 2, my = (start.y + end.y) / 2;
      const h = Math.sqrt(Math.max(0, radius * radius - chord * chord / 4));
      const centers = [1, -1].map(sign => ({x: mx - sign * dy * h / chord, y: my + sign * dx * h / chord}));
      const sweep = c => {
        const a = Math.atan2(start.y - c.y, start.x - c.x);
        const b = Math.atan2(end.y - c.y, end.x - c.x);
        return clockwise ? (a - b + 2 * Math.PI) % (2 * Math.PI) : (b - a + 2 * Math.PI) % (2 * Math.PI);
      };
      const selected = centers.find(c => params.R >= 0 ? sweep(c) <= Math.PI + EPS : sweep(c) >= Math.PI - EPS);
      if (!selected) throw new Error('無法由 R 判定圓弧圓心');
      cx = selected.x; cy = selected.y;
    } else throw new Error('G02/G03 需要 I/J 或 R');
    const radius = Math.hypot(start.x - cx, start.y - cy);
    const a0 = Math.atan2(start.y - cy, start.x - cx), a1 = Math.atan2(end.y - cy, end.x - cx);
    const full = same(start.x, end.x) && same(start.y, end.y);
    const sweep = full ? 2 * Math.PI : clockwise ? (a0 - a1 + 2 * Math.PI) % (2 * Math.PI) : (a1 - a0 + 2 * Math.PI) % (2 * Math.PI);
    const count = Math.max(16, Math.ceil(sweep * radius / 0.2));
    if (count > 50000) throw new Error('圓弧過大，超過模擬取樣上限');
    const points = [copy(start)];
    for (let i = 1; i < count; i++) {
      const angle = a0 + (clockwise ? -1 : 1) * sweep * i / count;
      points.push({x: round(cx + radius * Math.cos(angle)), y: round(cy + radius * Math.sin(angle)), z: round(start.z+(end.z-start.z)*i/count)});
    }
    points.push(copy(end));
    points.geometry={center:{x:cx,y:cy,z:start.z},radius,clockwise,sweep};
    return points;
  }

  function pointToSegment2(p, a, b) {
    const vx = b.x - a.x, vy = b.y - a.y, length2 = vx * vx + vy * vy;
    const t = length2 ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / length2)) : 0;
    return (p.x - a.x - t * vx) ** 2 + (p.y - a.y - t * vy) ** 2;
  }
  function pointRect2(p, rect) {
    const dx = Math.max(rect.x0 - p.x, 0, p.x - rect.x1);
    const dy = Math.max(rect.y0 - p.y, 0, p.y - rect.y1);
    return dx * dx + dy * dy;
  }
  function segmentIntersectsRect(a, b, rect) {
    let lo = 0, hi = 1;
    for (const [p, q] of [
      [-(b.x - a.x), a.x - rect.x0], [b.x - a.x, rect.x1 - a.x],
      [-(b.y - a.y), a.y - rect.y0], [b.y - a.y, rect.y1 - a.y]
    ]) {
      if (Math.abs(p) < EPS) { if (q < 0) return false; }
      else { const t = q / p; if (p < 0) lo = Math.max(lo, t); else hi = Math.min(hi, t); if (lo > hi) return false; }
    }
    return true;
  }
  function segmentRect2(a, b, rect) {
    if (segmentIntersectsRect(a, b, rect)) return 0;
    const corners = [{x:rect.x0,y:rect.y0},{x:rect.x0,y:rect.y1},{x:rect.x1,y:rect.y0},{x:rect.x1,y:rect.y1}];
    return Math.min(pointRect2(a, rect), pointRect2(b, rect), ...corners.map(p => pointToSegment2(p, a, b)));
  }
  function zClippedSegment(a, b, low, high) {
    let lo = 0, hi = 1;
    if (same(a.z, b.z)) { if (a.z < low - EPS || a.z > high + EPS) return null; }
    else {
      const t0 = (low - a.z) / (b.z - a.z), t1 = (high - a.z) / (b.z - a.z);
      lo = Math.max(0, Math.min(t0, t1)); hi = Math.min(1, Math.max(t0, t1));
      if (lo > hi + EPS) return null;
    }
    const at = t => ({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
    return [at(lo), at(hi)];
  }
  function sweptStock(move, stock, radius, low, high) {
    const rect = {x0:stock.ox-stock.x/2,x1:stock.ox+stock.x/2,y0:stock.oy-stock.y/2,y1:stock.oy+stock.y/2};
    for (let i = 1; i < move.points.length; i++) {
      const section = zClippedSegment(move.points[i-1], move.points[i], low, high);
      if (section && segmentRect2(section[0], section[1], rect) <= radius * radius + EPS) return true;
    }
    return false;
  }

  function validateSetup(setup) {
    const config = {};
    for (const [key, fallback] of Object.entries(DEFAULTS)) {
      if (setup[key] === null || (typeof setup[key] === 'string' && !setup[key].trim())) return {error:`${key} 不可空白`};
      config[key] = setup[key] === undefined ? fallback : Number(setup[key]);
      if (!Number.isFinite(config[key])) return {error:`${key} 必須是有限數值`};
    }
    for (const key of ['stockX','stockY','stockZ','toolD']) if (config[key] <= 0) return {error:`${key} 必須大於 0`};
    if (config.stockX > 10000 || config.stockY > 10000 || config.stockZ > 10000 || config.toolD > 1000) return {error:'毛胚或刀徑超過模擬器允許範圍'};
    for(const key of ['originX','originY','machineOriginX','machineOriginY','machineOriginZ','referenceX','referenceY','referenceZ','startX','startY','startZ'])if(Math.abs(config[key])>1000000)return {error:`${key} 超過座標模擬範圍`};
    if (config.g83Clearance < 0 || config.g83Clearance > 100) return {error:'G83 d 退避量須介於 0 至 100 mm'};
    return {config};
  }

  function simulate(source, setup = {}) {
    const messages = [], moves = [], blocks = [];
    const checked = validateSetup(setup);
    const empty = {moves, blocks, messages, stock:null, finalPosition:{x:0,y:0,z:0}, lineCount:0, aborted:false};
    if (checked.error) { messages.push({level:'error',line:0,text:checked.error}); return {...empty,aborted:true}; }
    const c = checked.config;
    let catalog;
    try {
      const supplied=setup.catalog===undefined?ToolLibrary.demo():setup.catalog;
      if(setup.catalog===undefined)supplied.tools[0].diameter=c.toolD;
      catalog=ToolLibrary.normalizeCatalog(supplied);
    }
    catch(e){messages.push({level:'error',line:0,text:e.message});return {...empty,aborted:true};}
    const stock = {x:c.stockX,y:c.stockY,z:c.stockZ,ox:c.originX,oy:c.originY};
    if (typeof source !== 'string' || !source.trim()) { messages.push({level:'error',line:0,text:'程式不可空白'}); return {...empty,stock,aborted:true}; }
    const origin={x:c.machineOriginX,y:c.machineOriginY,z:c.machineOriginZ};
    const start={x:c.startX,y:c.startY,z:c.startZ};
    const reference={x:c.referenceX,y:c.referenceY,z:c.referenceZ};
    const state = {pos:copy(start),machinePos:{x:round(origin.x+start.x),y:round(origin.y+start.y),z:round(origin.z+start.z)},plane:17,highSpeed:null,absolute:true,unit:1,motion:0,cycle:null,retract:98,feed:0,spindle:false,pendingTool:null,activeTool:null,hNumber:null,hOffset:0,comp:null,stopped:false};
    const lines = source.replace(/\r\n?/g,'\n').split('\n');
    let aborted = false;
    const message = (level,line,text) => messages.push({level,line,text});
    const activeTool=()=>ToolLibrary.getTool(catalog,state.activeTool);
    const tipAt=(machine,tool)=>tool&&Number.isFinite(tool.length)&&!setup.coordinateOnly?{x:round(machine.x-origin.x),y:round(machine.y-origin.y),z:round(machine.z-origin.z-tool.length)}:null;
    const tipMachineAt=(machine,tool)=>tool&&Number.isFinite(tool.length)&&!setup.coordinateOnly?{x:machine.x,y:machine.y,z:round(machine.z-tool.length)}:null;
    function addMove(line,command,type,target,points,cycleInternal=false,compPhase=null) {
      const start=copy(state.pos), end={x:round(target.x),y:round(target.y),z:round(target.z)};
      const machineStart=copy(state.machinePos);
      const machineEnd={x:round(origin.x+end.x),y:round(origin.y+end.y),z:round(origin.z+end.z+state.hOffset)};
      if (!points && same(start.x,end.x) && same(start.y,end.y) && same(start.z,end.z) && same(machineStart.z,machineEnd.z)) return;
      const tool=activeTool();
      const move={line,lineNumber:line,sourceLine:lines[line-1],command,type,start,end,points:points||[start,end],programmedStart:start,programmedEnd:end,
        arc:points?.geometry||null,cycleInternal,compPhase,compMode:state.comp?.mode||null,compRadius:state.comp?.radius||0,
        toolNumber:state.activeTool,toolDiameter:tool?.diameter||c.toolD,toolType:tool?.type||null,toolTipAngle:tool?.tipAngle??null,toolAngleDefinition:tool?.angleDefinition||'unknown',
        hNumber:state.hNumber,hOffset:state.hOffset,dNumber:state.comp?.dNumber||null,
        machineStart,machineEnd,tipStart:tipAt(machineStart,tool),tipEnd:tipAt(machineEnd,tool),
        tipMachineStart:tipMachineAt(machineStart,tool),tipMachineEnd:tipMachineAt(machineEnd,tool)};
      moves.push(move); state.pos=end; state.machinePos=machineEnd;
    }
    function drill(line,command,p,cycle) {
      const x=p.X===undefined?state.pos.x:state.absolute?p.X*state.unit:state.pos.x+p.X*state.unit;
      const y=p.Y===undefined?state.pos.y:state.absolute?p.Y*state.unit:state.pos.y+p.Y*state.unit;
      addMove(line,command,'rapid',{...state.pos,x,y});
      addMove(line,command,'rapid',{...state.pos,z:cycle.r});
      if (cycle.code===81) addMove(line,command,'cut',{...state.pos,z:cycle.z});
      else {
        const pecks=Math.ceil((cycle.r-cycle.z)/cycle.q);
        let previous=cycle.r;
        for(let n=0;n<pecks;n++){
          const depth=Math.max(cycle.z,cycle.r-(n+1)*cycle.q);
          if(n) addMove(line,command,'rapid',{...state.pos,z:Math.min(cycle.r,previous+c.g83Clearance)},null,true);
          addMove(line,command,'cut',{...state.pos,z:depth});
          previous=depth;
          if(n<pecks-1) addMove(line,command,'rapid',{...state.pos,z:cycle.r},null,true);
        }
      }
      addMove(line,command,'rapid',{...state.pos,z:state.retract===98?cycle.initialZ:cycle.r},null,true);
    }
    for(let i=0;i<lines.length;i++){
      if(state.stopped) break;
      const line=i+1, parsed=parseWords(lines[i]);
      if(!parsed.code && !parsed.error) continue;
      const block={line,code:lines[i].trim(),startMove:moves.length,endMove:moves.length,kind:'設定',position:copy(state.pos)};
      blocks.push(block);
      const errors=[];
      if(parsed.error) errors.push(parsed.error);
      if(parsed.residue) errors.push(`無法辨識字元：${parsed.residue.slice(0,24)}`);
      const p={},gs=[],ms=[];
      for(const word of parsed.words||[]){
        if(!ADDRESSES.has(word.letter)) errors.push(`未支援的位址 ${word.letter}`);
        if(word.letter==='G') gs.push(word.value);
        else if(word.letter==='M') ms.push(word.value);
        else if(p[word.letter]!==undefined) errors.push(`重複的 ${word.letter} 位址`);
        else p[word.letter]=word.value;
      }
      if(gs.filter(g=>[0,1,2,3,81,83].includes(g)).length>1) errors.push('同一單節有衝突的運動或固定循環指令');
      if(gs.includes(28)&&gs.some(g=>[1,2,3,81,83].includes(g)))errors.push('G28 僅可搭配 G00／G80 指定軸向');
      if(gs.filter(g=>[17,18,19].includes(g)).length>1)errors.push('圓弧平面指令衝突');
      if(gs.includes(80)&&gs.some(g=>[81,83].includes(g)))errors.push('G80 與循環啟動不可同單節');
      if(gs.includes(90)&&gs.includes(91)) errors.push('G90 與 G91 不可同時指定');
      if(gs.includes(20)&&gs.includes(21)) errors.push('G20 與 G21 不可同時指定');
      if(gs.includes(98)&&gs.includes(99)) errors.push('G98 與 G99 不可同時指定');
      if(gs.filter(g=>[40,41,42].includes(g)).length>1) errors.push('G40/G41/G42 不可同時指定');
      if(gs.includes(43)&&gs.includes(49)) errors.push('G43 與 G49 不可同時指定');
      for(const g of gs){
        if(![0,1,2,3,5,5.1,17,18,19,20,21,28,40,41,42,43,49,53,54,80,81,83,90,91,94,98,99].includes(g)) errors.push(`G${g} 未支援；已停止產生後續刀路`);
      }
      const highSpeed=gs.includes(5)||gs.includes(5.1);
      if(highSpeed){
        if(gs.some(g=>![5,5.1].includes(g))||['X','Y','Z','I','J','K','F','T','H','D'].some(k=>p[k]!==undefined)||ms.length)errors.push('G05 控制單節不可混合運動');
        if(gs.includes(5)&&![0,10000].includes(p.P)||gs.includes(5.1)&&![0,1].includes(p.Q))errors.push('此 G05/G05.1 形式未支援');
        block.highSpeed={code:gs[0],p:p.P??null,q:p.Q??null,r:p.R??null};
        message('warn',line,'G05 僅記錄控制狀態；未模擬高速控制效果');
      }
      if(gs.some(g=>[81,83].includes(g))&&(gs.some(g=>[18,19].includes(g))||state.plane!==17&&!gs.includes(17)))errors.push('固定循環僅支援 G17');
      if(p.K!==undefined&&![2,3].includes(gs.find(g=>[0,1,2,3].includes(g))??state.motion))errors.push('K 僅可用於圓弧');
      if(p.P!==undefined&&!highSpeed)errors.push('P 位址在此指令未支援');
      if(gs.includes(53)&&((gs.includes(91)||!state.absolute&&!gs.includes(90))||state.comp||state.cycle&&!gs.includes(80)||![0,1].includes(gs.find(g=>[0,1,2,3].includes(g))??state.motion)||gs.some(g=>[28,41,42,43,49].includes(g))))errors.push('G53 僅支援 G90 G00/G01，須先取消循環及刀徑補正');
      if(p.K!==undefined&&state.plane===17&&!gs.some(g=>[18,19].includes(g))&&p.K!==0)errors.push('G17 不接受非零 K');
      for(const m of ms){
        if([8,9].includes(m)) message('warn',line,`M${m} 冷卻液狀態未模擬`);
        else if(![1,2,3,4,5,6,30].includes(m)) errors.push(`M${m} 未支援；已停止產生後續刀路`);
      }
      if(p.N!==undefined && (!Number.isInteger(p.N)||p.N<0)) errors.push('N 行號須為非負整數');
      if(p.O!==undefined && (!Number.isInteger(p.O)||p.O<0)) errors.push('O 程式號須為非負整數');
      if(p.T!==undefined && (!Number.isInteger(p.T)||p.T<=0)) errors.push('T 刀具號須為正整數');
      if(p.S!==undefined && p.S<0) errors.push('S 主軸轉速不可為負數');
      if(p.F!==undefined && p.F<=0) errors.push('F 進給須大於 0');
      if(p.Q!==undefined && !highSpeed && p.Q<=0) errors.push('Q 啄鑽量須大於 0');
      if(p.H!==undefined&&(!Number.isInteger(p.H)||p.H<0||p.H>999))errors.push('H 號須為 0 至 999 的整數');
      if(p.D!==undefined&&(!Number.isInteger(p.D)||p.D<0||p.D>999))errors.push('D 號須為 0 至 999 的整數');
      if(p.H!==undefined&&!gs.includes(43)&&!gs.includes(49)&&state.hNumber===null)errors.push('H 只能用於 G43/G49 或既有刀長補正模式');
      if(p.D!==undefined&&!gs.some(g=>[41,42].includes(g))&&!state.comp)errors.push('D 需要 G41/G42 補正模式');
      if(gs.includes(43)||p.H!==undefined&&state.hNumber!==null){
        const h=p.H===undefined?state.hNumber:p.H;
        if(h===null)errors.push('G43 需要 H 補正號');
        if(h!==0&&h!==null&&!Number.isFinite(catalog.hOffsets[h])){if(setup.coordinateOnly)message('warn',line,`H${h} 待確認；僅預覽程式座標，機械與刀尖座標不可驗證`);else errors.push(`H${h} 補正值未設定；未支援繼續模擬`);}
        if(state.activeTool===null)errors.push('G43 前須以 T / M06 設定刀具');
        if(state.comp)errors.push('刀徑補正期間切換 G43/H 未支援，請先 G40');
      }
      if(gs.some(g=>[41,42].includes(g))){
        if(state.plane!==17||gs.some(g=>[18,19].includes(g)))errors.push("G41/G42 僅支援 G17");
        const d=p.D;
        if(state.comp)errors.push('刀徑補正期間切換 G41/G42 未支援，請先 G40');
        if(d===undefined||d===0)errors.push('G41/G42 進刀需要非零 D 號');
        else if(!Number.isFinite(catalog.dOffsets[d]))errors.push(`D${d} 補正值未設定；未支援繼續模擬`);
        else if(Math.abs(catalog.dOffsets[d])<EPS)errors.push(`D${d} 補正值為 0，請以 G40 取消補正`);
        const tool=activeTool();
        if(state.plane!==17&&state.comp)errors.push('刀補期間不可切換平面');
        if(!tool)errors.push('G41/G42 前須設定有效立銑刀');
        else if(!['endmill','ball'].includes(tool.type))errors.push('鑽頭與倒角刀的 G41/G42 幾何未支援');
      }
      if(p.D!==undefined&&state.comp&&!gs.includes(40))errors.push('補正模式中變更 D 值未支援，請先 G40');
      if(gs.includes(40)&&state.comp&&p.D!==undefined)errors.push('G40 取消時不可同時變更 D 值');
      if(state.comp&&(gs.some(g=>[81,83,43,49].includes(g))||ms.includes(6)||ms.includes(2)||ms.includes(30)))errors.push('刀徑補正期間不可換刀、啟動循環或結束程式；請先 G40');
      if(gs.includes(28)){
        if(!['X','Y','Z'].some(axis=>p[axis]!==undefined))errors.push('G28 須指定至少一個 X/Y/Z 軸');
        if(state.comp||gs.some(g=>[40,41,42,43].includes(g)))errors.push('G28 與刀徑補正或 G43 同單節組合未支援，請分開指定');
        if(state.cycle&&!gs.includes(80))errors.push('G28 前請先以 G80 取消固定循環');
        if(p.I!==undefined||p.J!==undefined||p.R!==undefined||p.Q!==undefined||p.D!==undefined||p.H!==undefined)errors.push('G28 不接受 I/J/R/Q/D/H 位址');
      }
      const nextMotion=gs.find(g=>[0,1,2,3].includes(g))??state.motion;
      const hasPlaneWord=p.X!==undefined||p.Y!==undefined;
      if(gs.some(g=>[41,42].includes(g))||gs.includes(40)&&state.comp){
        if(![0,1].includes(nextMotion)||!hasPlaneWord)errors.push('G41/G42 進刀與 G40 退刀須以 G00/G01 的 XY 直線移動指定');
        if(p.Z!==undefined)errors.push('進退刀同單節 Z 移動未支援，請分開指定');
      }
      if(state.comp&&!gs.includes(40)&&p.Z!==undefined)errors.push('刀徑補正期間 Z 移動未支援，請先 G40');
      if(gs.includes(49)&&p.H!==undefined&&p.H!==0)errors.push('G49 取消時僅接受 H0');
      if(ms.includes(6)){
        const candidate=p.T===undefined?state.pendingTool:p.T;
        if(candidate===null)errors.push('M06 前需要 T 刀號');
        else if(!ToolLibrary.getTool(catalog,candidate))errors.push(`T${candidate} 未在刀具庫設定`);
      }
      if(!highSpeed&&(p.I!==undefined||p.J!==undefined||p.K!==undefined||p.R!==undefined)){
        const arc=gs.some(g=>[2,3].includes(g))||([2,3].includes(state.motion)&&!gs.some(g=>[0,1,80,81,83].includes(g)));
        const drilling=gs.some(g=>[81,83].includes(g))||state.cycle;
        if((p.I!==undefined||p.J!==undefined)&&!arc) errors.push('I/J 只可用於 G02/G03 圓弧');
        if(p.R!==undefined&&!arc&&!drilling) errors.push('R 需要圓弧或固定循環');
      }
      if(p.Q!==undefined && !highSpeed && !gs.includes(83) && state.cycle?.code!==83) errors.push('Q 只可用於 G83');
      if(errors.length){errors.forEach(text=>message('error',line,text));aborted=true;block.kind='錯誤';break;}
      if(highSpeed){state.highSpeed=block.highSpeed;block.kind='高速控制（僅記錄）';continue;}
      if(gs.some(g=>[17,18,19].includes(g)))state.plane=gs.find(g=>[17,18,19].includes(g));

      if(gs.includes(90))state.absolute=true; if(gs.includes(91))state.absolute=false;
      if(gs.includes(20))state.unit=25.4; if(gs.includes(21))state.unit=1;
      if(gs.includes(98))state.retract=98; if(gs.includes(99))state.retract=99;
      if(p.F!==undefined)state.feed=p.F*state.unit;
      if(p.F!==undefined&&state.feed>10000)message('warn',line,'F 超過 10000 mm/min；此值僅為教學提醒，請核對實際機台');
      if(p.T!==undefined)state.pendingTool=p.T;
      if(ms.includes(6)){
        state.activeTool=state.pendingTool;
        if(['bull','face','centerdrill','custom','chamfer'].includes(activeTool()?.type))message('warn',line,'此刀具僅記錄尺寸及軸路徑，形狀去料與刀柄碰撞未模擬');
      }
      if(gs.includes(49)||p.H===0){state.hNumber=null;state.hOffset=0;}
      else if(gs.includes(43)||p.H!==undefined){
        state.hNumber=p.H===undefined?state.hNumber:p.H;
        state.hOffset=catalog.hOffsets[state.hNumber]??0;
        const tool=activeTool();
        if(tool?.hNumber!==null&&tool?.hNumber!==state.hNumber)message('warn',line,`H${state.hNumber} 與 T${tool.number} 登記 H${tool.hNumber} 不同`);
      }
      if(gs.includes(41)||gs.includes(42)){
        state.comp={mode:gs.includes(41)?41:42,dNumber:p.D,radius:catalog.dOffsets[p.D]};
        const tool=activeTool();
        if(tool?.dNumber!==null&&tool?.dNumber!==p.D)message('warn',line,`D${p.D} 與 T${tool.number} 登記 D${tool.dNumber} 不同`);
        if(tool&&tool.diameter/2>Math.abs(state.comp.radius)+0.001)message('warn',line,'實際刀具半徑大於 D 補正值，可能過切');
      }
      if(ms.includes(3)||ms.includes(4)){
        state.spindle=true;
        if(p.S===undefined)message('warn',line,'主軸啟動但本單節未指定 S，請確認既有轉速');
        if(p.S===0)message('warn',line,'主軸以 S0 啟動，請確認轉速');
      }
      if(ms.includes(5))state.spindle=false;
      if(ms.includes(2)||ms.includes(30))state.stopped=true;
      if(gs.includes(80)){state.cycle=null;state.motion=null;block.kind='取消循環';}
      const motion=gs.find(g=>[0,1,2,3].includes(g));
      if(motion!==undefined){state.motion=motion;state.cycle=null;}
      const newCycle=gs.find(g=>[81,83].includes(g));
      if(newCycle!==undefined){
        const initialZ=state.pos.z;
        const r=p.R===undefined?undefined:state.absolute?p.R*state.unit:initialZ+p.R*state.unit;
        const z=p.Z===undefined?undefined:state.absolute?p.Z*state.unit:r+p.Z*state.unit;
        state.cycle={code:newCycle,initialZ,r,z,q:p.Q===undefined?undefined:p.Q*state.unit};state.motion=newCycle;
      }else if(state.cycle){
        if(p.R!==undefined)state.cycle.r=state.absolute?p.R*state.unit:state.cycle.initialZ+p.R*state.unit;
        if(p.Z!==undefined)state.cycle.z=state.absolute?p.Z*state.unit:state.cycle.r+p.Z*state.unit;
        if(p.Q!==undefined)state.cycle.q=p.Q*state.unit;
      }
      const cycle=state.cycle;
      const doDrill=!gs.includes(28)&&!gs.includes(53)&&cycle && (newCycle!==undefined||p.X!==undefined||p.Y!==undefined||p.Z!==undefined||p.R!==undefined);
      const hasXYZ=['X','Y','Z'].some(k=>p[k]!==undefined);
      const doArc=state.motion===2||state.motion===3;
      const doLinear=!gs.includes(28)&&hasXYZ && state.motion!==null && state.motion<=1;
      if(!gs.includes(28)&&(doDrill||doLinear||doArc&&(hasXYZ||p.I!==undefined||p.J!==undefined||p.K!==undefined||p.R!==undefined))){
        const cutting=doDrill||state.motion!==0;
        const motionErrors=[];
        if(cutting&&state.feed<=0)motionErrors.push('切削前必須設定正數 F 進給');
        if(doDrill){
          if(cycle.r===undefined||cycle.z===undefined)motionErrors.push(`G${cycle.code} 需要 R 與 Z`);
          else if(cycle.z>=cycle.r-EPS)motionErrors.push('固定循環 Z 深度必須低於 R 平面');
          if(cycle.code===83&&!(cycle.q>0))motionErrors.push('G83 需要正數 Q 啄鑽量');
          if(cycle.code===83&&cycle.q>0&&Math.ceil((cycle.r-cycle.z)/cycle.q)>1000)motionErrors.push('G83 啄鑽次數超過 1000 次上限');
        }
        let target,arc;
        if(!doDrill){
          target={};
          for(const [axis,letter] of [['x','X'],['y','Y'],['z','Z']])target[axis]=p[letter]===undefined?state.pos[axis]:state.absolute?p[letter]*state.unit:state.pos[axis]+p[letter]*state.unit;
          if(gs.includes(53)){if(p.Z!==undefined)state.hOffset=0;for(const [axis,letter] of [['x','X'],['y','Y'],['z','Z']])target[axis]=p[letter]===undefined?state.pos[axis]:p[letter]*state.unit-origin[axis]-(axis==='z'?state.hOffset:0);}
          if(doArc)try{
            const axes=state.plane===18?['z','x','y']:state.plane===19?['y','z','x']:['x','y','z'];
            const letters=state.plane===18?['K','I']:state.plane===19?['J','K']:['I','J'];
            const map=v=>({x:v[axes[0]],y:v[axes[1]],z:v[axes[2]]});
            const raw=arcPoints(map(state.pos),map(target),{I:p[letters[0]]===undefined?undefined:p[letters[0]]*state.unit,J:p[letters[1]]===undefined?undefined:p[letters[1]]*state.unit,R:p.R===undefined?undefined:p.R*state.unit},state.motion===2);
            arc=raw.map(v=>({[axes[0]]:v.x,[axes[1]]:v.y,[axes[2]]:v.z}));if(state.plane===17)arc.geometry=raw.geometry;
          }catch(e){motionErrors.push(e.message);}
          if((gs.includes(41)||gs.includes(42)||gs.includes(40)&&state.comp)&&same(target.x,state.pos.x)&&same(target.y,state.pos.y))motionErrors.push('刀徑補正進退刀需要非零 XY 移動');
          if(state.comp&&!same(target.z,state.pos.z))motionErrors.push('刀徑補正期間 Z 移動未支援');
        }
        if(motionErrors.length){motionErrors.forEach(text=>message('error',line,text));aborted=true;block.kind='錯誤';break;}
        if(cutting){
          const tool=activeTool();if(tool&&(!Number.isFinite(tool.diameter)||!Number.isFinite(tool.length))&&!setup.coordinateOnly){message("error",line,"刀具尺寸待確認；請補齊或選擇程式座標預覽");aborted=true;break;}
          if(!state.spindle)message('warn',line,'切削時主軸未啟動');
          if(state.activeTool===null)message('warn',line,'切削時尚未以 T / M06 設定刀具');
        }
        if(doDrill){drill(line,block.code,p,cycle);block.kind='鑽孔';}
        else{
          const phase=gs.includes(41)||gs.includes(42)?'start':gs.includes(40)&&state.comp?'cancel':state.comp?'active':null;
          addMove(line,block.code,state.motion===0?'rapid':'cut',target,arc,false,phase);
          block.kind=state.motion===0?'快速':state.motion===1?'直線':'圓弧';
        }
      }else if(motion!==undefined)block.kind='模式';
      if(gs.includes(28)){
        const axes=['X','Y','Z'].filter(axis=>p[axis]!==undefined);
        const intermediate=copy(state.pos);
        for(const axis of axes){const key=axis.toLowerCase();intermediate[key]=state.absolute?p[axis]*state.unit:state.pos[key]+p[axis]*state.unit;}
        addMove(line,block.code,'rapid',intermediate,null,false,null);
        const destination=copy(state.pos);
        // FANUC cancels the length vector at the reference position, while
        // retaining the modal G43 code. The effective offset is tracked separately.
        if(state.hOffset!==0){state.hOffset=0;message('warn',line,'G28 於參考點取消刀長補正向量；G43 模態仍保留，請核對實機參數');}
        for(const axis of axes){const key=axis.toLowerCase();destination[key]=reference[key]-origin[key];}
        destination.z=axes.includes('Z')?reference.z-origin.z:state.machinePos.z-origin.z;
        addMove(line,block.code,'rapid',destination,null,false,null);
        block.kind='G28 回參考點';
      }
      if(ms.includes(1)){block.optionalStop=true;if(block.kind==='設定')block.kind='M01 選擇性停止';}
      if((gs.includes(43)||gs.includes(49)||p.H!==undefined)&&block.startMove===moves.length){
        addMove(line,block.code,'rapid',state.pos);
        block.kind='刀長補正';
      }
      if(gs.includes(40))state.comp=null;
      block.endMove=moves.length;block.position=copy(state.pos);
      block.machinePosition=copy(state.machinePos);block.tipPosition=tipAt(state.machinePos,activeTool());
      block.toolNumber=state.activeTool;block.hNumber=state.hNumber;block.dNumber=state.comp?.dNumber||null;
    }
    // Even after a later parse error, completed compensation groups need real geometry.
    // Drop an unfinished group so raw programmed contours are never shown as tool centers.
    const compensated=CutterComp.compensateMoves(moves);
    const finalMoves=compensated.moves;
    if(compensated.error){
      if(!aborted)message('error',compensated.error.line,compensated.error.text);
      aborted=true;
    }
    for(const move of finalMoves){
      move.machineStart={...move.machineStart,x:round(origin.x+move.start.x),y:round(origin.y+move.start.y)};
      move.machineEnd={...move.machineEnd,x:round(origin.x+move.end.x),y:round(origin.y+move.end.y)};
      if(move.tipStart)move.tipStart={...move.tipStart,x:round(move.start.x),y:round(move.start.y)};
      if(move.tipEnd)move.tipEnd={...move.tipEnd,x:round(move.end.x),y:round(move.end.y)};
      if(move.tipMachineStart)move.tipMachineStart={...move.tipMachineStart,x:move.machineStart.x,y:move.machineStart.y};
      if(move.tipMachineEnd)move.tipMachineEnd={...move.tipMachineEnd,x:move.machineEnd.x,y:move.machineEnd.y};
      const p=move.points;
      const tipPoints=p.map((v,i)=>({x:v.x,y:v.y,z:move.tipStart?move.tipStart.z+(move.tipEnd.z-move.tipStart.z)*i/Math.max(1,p.length-1):v.z}));
      const tipMove={...move,points:tipPoints,start:tipPoints[0],end:tipPoints.at(-1)};
      const lateral=!same(tipMove.start.x,tipMove.end.x)||!same(tipMove.start.y,tipMove.end.y);
      const descending=tipMove.end.z<tipMove.start.z-EPS;
      if(!setup.coordinateOnly&&move.type==='rapid'&&!move.cycleInternal&&(lateral||descending)&&sweptStock(tipMove,stock,move.toolDiameter/2,-stock.z,0))message('warn',move.line,'G00 的刀具掃掠範圍穿越毛胚');
      if(!setup.coordinateOnly&&sweptStock(tipMove,stock,move.toolDiameter/2,-Infinity,-stock.z-EPS))message('warn',move.line,'刀具掃掠範圍低於毛胚底面');
      const tool=ToolLibrary.getTool(catalog,move.toolNumber);
      if(move.type==='cut'&&['drill','centerdrill'].includes(tool?.type)&&lateral)message('warn',move.line,'鑽頭側向切削，請確認刀具及加工方式');
      if(!setup.coordinateOnly&&move.type==='cut'&&tool&&tipMove.end.z<-tool.fluteLength-EPS)message('warn',move.line,`T${tool.number} 切削深度超過有效刃長`);
    }
    const last=finalMoves.at(-1);
    const finalPosition=aborted?(last?copy(last.programmedEnd):copy(start)):copy(state.pos);
    return {moves:finalMoves,blocks,messages,stock,catalog,finalPosition,
      finalToolCenter:last?copy(last.end):copy(aborted?start:state.pos),finalMachinePosition:last?copy(last.machineEnd):copy(aborted?{x:origin.x+start.x,y:origin.y+start.y,z:origin.z+start.z}:state.machinePos),
      highSpeed:state.highSpeed,coordinateOnly:!!setup.coordinateOnly,finalTipPosition:last?.tipEnd||tipAt(state.machinePos,activeTool()),
      finalTipMachinePosition:last?.tipMachineEnd||tipMachineAt(state.machinePos,activeTool()),lineCount:lines.length,aborted};
  }
  root.CNCSimulator={simulate,parseWords,arcPoints,validateSetup,sweptStock,DEFAULTS};
  if(typeof module!=='undefined'&&module.exports)module.exports=root.CNCSimulator;
})(typeof window!=='undefined'?window:globalThis);
