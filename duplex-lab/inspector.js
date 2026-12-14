'use strict';

// Both waveforms, the tool lane and pointer hit testing use the same sample range.
const audioWindow = {
  start:0, end:1,
  get size() {return this.end-this.start;},
  fraction(n) {return (n-this.start)/this.size;},
  at(x) {return this.start+this.size*x;},
};

function callTitle(m) {
  const names={calculator:'计算器',datetime_calc:'日期计算',unit_convert:'单位换算',weather:'天气查询','knowledge.search':'知识检索',
    'docs.search':'文档检索','docs.read':'原文读取','stock.item':'可领库存',
    search_products:'商品比价','meeting.room':'会议室','calendar.freebusy':'日程查询',DeepSeek:'委托 DeepSeek'};
  const where=m.name==='stock.item' && m.request.arguments?.location;
  return where ? where+'库存' : names[m.name] || m.name;
}

// Each request stays paired with its own receipt. Simultaneous starts share a
// navigation entry, never a synthetic aggregate receipt or timestamp.
function mountMessageTrack(items, total, rate, jump, turns = [], redraw=()=>{}) {
  audioWindow.start=0;
  audioWindow.end=total;
  const track = document.getElementById('message-track');
  const panel = document.getElementById('message-detail');
  function el(tag, cls, value) {
    const node = document.createElement(tag);
    node.className = cls;
    if (value != null) node.textContent = value;
    return node;
  }
  function button(cls, text, fn) {
    const node = el('button',cls,text);
    node.type='button';
    node.onclick=fn;
    return node;
  }
  const seconds = n => (n/rate).toFixed(2)+' s';
  const pct = n => 100*audioWindow.fraction(n)+'%';
  const duration = m => seconds(m.received_sample-m.sent_sample);
  const number = n => String(n+1).padStart(2,'0');
  const cursor=el('div','wire-cursor'), marks=el('div','wire-marks');
  track.replaceChildren(marks,cursor);
  panel.replaceChildren();
  panel.hidden=!items.length;
  track.classList.toggle('no-calls',!items.length);
  if (!items.length) {
    track.append(el('span','wire-idle','本轮没有工具调用或委托'));
    return n => {cursor.style.left=pct(n);};
  }

  function summary(m, send) {
    if (m.format==='text') {
      if (!send) return m.receipt;
      const lines=m.request.split('\n');
      return lines.filter(line=>line.startsWith('用户说')).join(' ') || lines[0];
    }
    const a=m.request.arguments||{}, d=m.receipt.data??m.receipt;
    if (!send && m.receipt.error) return m.receipt.error.message||'调用失败';
    if (d && typeof d==='object') {
      if (m.name==='stock.item' && d.quantity!=null)
        return send ? a.item : '库存 '+d.quantity+' '+d.unit;
      if (m.name==='stock.item' && d.available!=null)
        return send ? [a.location,a.sku].join(' · ') : '可领 '+d.available+' '+d.unit;
      if (m.name==='weather' && d.condition)
        return send ? a.city+' · '+a.day : d.condition+'，'+d.low_c+' 至 '+d.high_c+' 度';
      if (m.name==='calculator' && d.value!=null)
        return send ? a.expression : '计算结果为 '+d.value;
      if (a.query && d.ids) return send ? a.query : '找到 '+d.ids.length+' 条记录 · '+d.ids.join('、');
      if (d.passages) return send ? a.query||a.ids?.join('、') : '共 '+Object.keys(d.passages).length+' 段 · '+Object.values(d.passages)[0];
      if (d.products) return send ? a.sku : d.products.map(p=>p.store+' '+p.price+' 元').join(' · ');
      if (d.busy && a.people) return send ? a.people.join('、')+' · '+a.date :
        Object.entries(d.busy).map(([name,v])=>name+' '+v.map(([s,e])=>s+'–'+e+' 时').join('、')+'忙').join('，');
      if (d.rooms) return send ? a.count+' 人 · '+a.date : Object.entries(d.rooms).map(([room,x])=>room+'可坐 '+x.capacity+' 人').join('，');
    }
    return JSON.stringify(send ? a : d??m.receipt);
  }

  const batches=[];
  items.forEach((m,i)=>{
    let group=batches[batches.length-1];
    if (!group || m.sent_sample!==group.start) {
      group={start:m.sent_sample,ids:[]};
      batches.push(group);
    }
    group.ids.push(i);
  });
  const head=el('div','wire-head'), overview=el('div','wire-overview');
  const delegated=items.every(m=>m.kind==='delegate');
  const title=delegated?'DeepSeek 委托':items.every(m=>m.kind==='tool')?'工具调用':'工具与委托';
  const count=items.length+(delegated?' 次委托':batches.length===1 && items.length>1?' 项并行':' 次调用');
  head.append(el('h2','',title),el('span','wire-count',count));
  const main=el('div','wire-main'), flow=el('div','wire-flow'), details=el('div','wire-details');
  flow.setAttribute('role','group');
  flow.setAttribute('aria-label','按发起时间分组的请求');
  if (batches.length>1) main.append(flow);
  main.append(details);
  panel.append(head,main);

  const axis=el('div','wire-axis');
  track.append(axis);
  const focus=el('div','wire-link selected');
  track.append(focus);
  let selected=0, expanded='', last=0, currentGroup=0;
  let zoomed=false;
  const zoom=button('wire-zoom','放大调用区间',()=>{
    zoomed=!zoomed;
    const m=items[selected];
    const margin=Math.max(rate*.65,(m.received_sample-m.sent_sample)*.3);
    audioWindow.start=zoomed?Math.max(0,m.sent_sample-margin):0;
    audioWindow.end=zoomed?Math.min(total,m.received_sample+margin):total;
    rangeChanged();
    jump(zoomed?m.sent_sample:last);
  });
  head.append(zoom);
  function rangeChanged() {
    zoom.setAttribute('aria-pressed',String(zoomed));
    zoom.textContent=zoomed?'显示完整对话':'放大调用区间';
    axis.replaceChildren();
    for(const fraction of [0,.25,.5,.75,1]) {
      const tick=el('span','',(audioWindow.at(fraction)/rate).toFixed(zoomed?2:1)+'s');
      tick.style.left=100*fraction+'%';
      axis.append(tick);
    }
    marks.replaceChildren();
    for(const m of items) {
      const start=Math.max(audioWindow.start,m.sent_sample);
      const end=Math.min(audioWindow.end,m.received_sample);
      if(start>=end) continue;
      const mark=el('span','wire-interval '+m.kind);
      mark.style.left=pct(start);
      mark.style.width=100*(end-start)/audioWindow.size+'%';
      marks.append(mark);
    }
    select(selected,expanded);
    redraw();
  }
  const buttons=[];
  function go(i,side='') {
    const m=items[i];
    const sample=side==='return' ? m.received_sample : m.sent_sample;
    jump(sample);
    select(i,side);
  }
  for (const [idx,g] of batches.entries()) {
    const first=g.ids[0], m=items[first], parallel=g.ids.length>1;
    const label=parallel ? g.ids.length+' 项并行查询' : callTitle(m);
    const step=button('wire-step','',()=>go(first));
    const content=el('span','wire-batch');
    content.append(el('b','',label),el('time','',seconds(g.start)+' 发起'));
    step.append(el('span','wire-index',number(idx)),content,el('span','wire-chevron','›'));
    step.title=g.ids.map(i=>callTitle(items[i])).join('、');
    flow.append(step);
    buttons.push(step);
  }

  function paint(sample) {
    const m=items[selected];
    const phase=sample<m.sent_sample ? 'before' : sample<m.received_sample ? 'waiting' : 'done';
    const message=phase==='before' ? '待发送' : phase==='waiting' ? '等待回执' :
      m.status==='discarded' ? '已丢弃' : m.status==='error' ? '失败' : '已返回';
    if (overview.textContent!==message) overview.textContent=message;
    overview.dataset.phase=phase;
    overview.dataset.status=m.status;
    focus.dataset.phase=phase;
    for(const [idx,g] of batches.entries()){
      const step=buttons[idx];
      const pending=g.ids.some(i=>items[i].sent_sample<=sample && sample<items[i].received_sample);
      step.classList.toggle('in-progress',pending);
    }
  }
  function select(i,side='') {
    selected=i;
    expanded=side;
    const m=items[i], g=batches.find(b=>b.ids.includes(i));
    const discarded=m.status==='discarded';
    const name=callTitle(m);
    if(zoomed && (m.sent_sample<audioWindow.start || m.received_sample>audioWindow.end)) {
      zoomed=false;
      audioWindow.start=0;
      audioWindow.end=total;
      rangeChanged();
      return;
    }
    for(const [idx,step] of buttons.entries())
      step.setAttribute('aria-pressed',String(batches[idx]===g));
    focus.replaceChildren();
    focus.dataset.callId=m.call_id;
    focus.dataset.status=m.status;
    focus.style.setProperty('--start',pct(m.sent_sample));
    focus.style.setProperty('--end',pct(m.received_sample));
    const span=button('wire-span','',()=>go(i));
    span.title=name+' · '+duration(m);
    span.setAttribute('aria-label',span.title);
    const badge=el('span','wire-caption',name+' · '+duration(m));
    badge.style.left='clamp(66px,'+pct((m.sent_sample+m.received_sample)/2)+',calc(100% - 66px))';
    focus.append(span,badge);
    for(const direction of ['send','return']){
      const outgoing=direction==='send';
      const n=outgoing ? m.sent_sample : m.received_sample;
      const arrow=button('wire-arrow '+direction,'',()=>go(i,direction));
      arrow.title=(outgoing?'助手发送给':'助手收到来自')+name+' · '+seconds(n);
      arrow.setAttribute('aria-label',arrow.title);
      arrow.dataset.sample=n;
      if (outgoing ? audioWindow.fraction(n)>.18 : audioWindow.fraction(n)<.82)
        arrow.append(el('span','wire-direction',outgoing?'发送':'回执'));
      arrow.append(el('i','wire-stem'));
      focus.append(arrow);
    }

    details.replaceChildren();
    const titleRow=el('div','wire-title');
    const kind=m.kind==='delegate'?'自然语言':'JSON';
    titleRow.append(el('strong','',name),el('span','wire-format',kind),
      el('span','wire-duration','音频等待 '+duration(m)),overview);
    if (m.actual_elapsed_ms!=null)
      titleRow.append(el('span','wire-format','实测 '+Number(m.actual_elapsed_ms.toPrecision(4))+' ms'));
    if (g.ids.length>1) {
      const list=el('div','wire-siblings');
      list.setAttribute('role','group');
      list.setAttribute('aria-label','同时发起的请求');
      for(const j of g.ids) {
        const tab=button('wire-tab',callTitle(items[j]),()=>go(j));
        tab.setAttribute('aria-pressed',String(i===j));
        list.append(tab);
      }
      details.append(list);
    }
    details.append(titleRow);
    const pair=el('div','wire-payloads');
    details.append(pair);
    let opened;
    for(const direction of ['send','return']){
      const send=direction==='send';
      const time=send?m.sent_sample:m.received_sample;
      const content=send?m.request:m.receipt;
      const heading=send?'↓ 发送':'↑ 回执';
      const row=button('wire-preview '+direction,'',()=>{
        if(expanded===direction) select(i);
        else go(i,direction);
      });
      row.setAttribute('aria-expanded',String(side===direction));
      row.setAttribute('aria-label',heading+' · '+name+' · '+seconds(time)+'，定位并展开消息');
      const caption=el('span','wire-line');
      caption.append(el('b','',heading),el('time','',seconds(time)),
        el('span','wire-more',side===direction?'收起 −':kind==='JSON'?'查看 JSON ＋':'展开全文 ＋'));
      row.append(caption,el('span','wire-snippet',summary(m,send)));
      pair.append(row);
      if(side===direction){
        opened=el('div','wire-data');
        opened.append(el('b','',(send?'助手 → '+name:name+' → 助手')+'　'+m.call_id),
          el('pre',m.format,m.format==='json'?JSON.stringify(content,null,2):content));
      }
    }
    if(opened) details.append(opened);
    if(discarded) details.append(el('p','wire-discard','回执已丢弃，未用于助手回答。'));
    const during=turns.filter(t=>t.speech_samples[0]<m.received_sample && t.speech_samples[1]>m.sent_sample);
    if (during.length) {
      const notes=el('div','wire-during');
      notes.append(el('span','wire-while','等待期间'));
      for(const t of during) {
        const at=Math.max(t.speech_samples[0],m.sent_sample);
        const role=t.role==='assistant'?'助手':'用户';
        const line=button('wire-note',role+'　'+t.heard_text,()=>jump(at));
        line.title=seconds(at)+' · '+t.heard_text;
        notes.append(line);
      }
      details.append(notes);
    }
    paint(last);
  }
  rangeChanged();
  return sample => {
    last=sample;
    if (zoomed && (sample<audioWindow.start || sample>audioWindow.end)) {
      zoomed=false;
      audioWindow.start=0;
      audioWindow.end=total;
      rangeChanged();
    }
    cursor.style.left=pct(sample);
    let latest=0;
    for(const [idx,g] of batches.entries()) if(g.start<=sample) latest=idx;
    if(latest!==currentGroup && !expanded && !batches[latest].ids.includes(selected))
      select(batches[latest].ids[0]);
    currentGroup=latest;
    paint(sample);
  };
}

'use strict';

function routeLabel(kind) {
  return kind==='delegate'?'后台委托':'直接工具';
}

function delayLabel(latency) {
  const ranges=latency.latency_buckets.length?latency.latency_buckets:[latency];
  const text=ranges.map(b=>b.min_ms+'–'+b.max_ms+' ms'+(b.name?'（'+b.name+'，权重 '+b.weight+'）':'')).join(' / ');
  const extra=latency.per_item_ms?' · '+latency.items_parameter+' 每增加一项加 '+latency.per_item_ms+' ms，上限不变':'';
  return text+extra;
}

function cardDetails(label, value) {
  const details=node('details');
  details.append(node('summary','',label),node('pre','',typeof value==='string'?value:JSON.stringify(value,null,2)));
  return details;
}

function capabilityEntry(entry, active, delegated=false) {
  const el=node('article','cap-entry'+(active?' active':''));
  el.dataset.name=entry.name;
  const header=node('header');
  if(!delegated) header.append(node('span','cap-type',entry.category==='compute'?'确定性计算 · compute':'只读查询 · lookup'));
  header.append(node('code','',entry.name));
  if(active || !entry.enabled) header.append(node('b','cap-used',active?'本例命中':'已停用'));
  el.append(header);
  function line(label,value) {
    const p=node('p');
    p.append(node('b','',label+'　'),value);
    el.append(p);
  }
  if(delegated) {
    line('委托范围',entry.when_to_delegate);
    line('约束',entry.guidance);
  } else {
    el.append(node('p','cap-description',entry.description));
    line('触发',entry.when_to_use);
    line('边界',entry.boundaries);
  }
  line('音频时延',delayLabel(entry.latency));
  if(delegated) el.append(cardDetails('固定系统提示 · system_prompt',entry.system_prompt));
  else el.append(cardDetails('参数 JSON Schema',entry.parameters_schema),cardDetails('返回 JSON Schema',entry.returns_schema));
  return el;
}

function routeSummary(view, names, delegated) {
  const box=$('route-summary');
  box.replaceChildren();
  const head=node('div','cap-head');
  const paths=[];
  if(names.size) paths.push('直接工具 · '+[...names].join('、'));
  if(delegated) paths.push('后台委托 · '+view.capability_card.delegation.name);
  head.append(node('b','route-badge',paths.join(' + ')||'直接作答'));
  const waits=new Set();
  for(const {metadata:m} of view.record.events) {
    if(!m?.waiting_for) continue;
    if(m.tool_wait_filler) waits.add('自然垫话');
    else waits.add(({correct:'用户更正',cancel:'用户取消',chat:'等待期聊天'})[m.wait_event]||'等待期互动');
  }
  head.append(node('span','',Array.from(waits).join(' · ')||'无等待期发言'));
  const link=node('a','','查看能力卡 ↓');
  link.href='#capability';
  head.append(link);
  box.append(head);
  const calls=new Map(view.record.actions.map(a=>[a.id,a]));
  for(const [i,m] of view.messages.entries()) {
    const call=calls.get(m.call_id);
    const detail=node(i?'details':'div','cap-call');
    const timing=node(i?'summary':'span','cap-timing');
    const title=view.messages.length>1?'第 '+(i+1)+' 次 · ':'';
    const actual=m.actual_elapsed_ms==null?'':'实测 '+Number(m.actual_elapsed_ms.toPrecision(4))+' ms · ';
    timing.textContent=title+actual+'音频等待 '+Math.round((m.received_sample-m.sent_sample)*1000/sr())+' ms';
    if(m.status==='discarded') timing.append(node('b','cap-dropped',' · 回执已丢弃'));
    detail.append(timing);
    if(call?.payload.decision_summary) detail.append(node('p','',call.payload.decision_summary));
    box.append(detail);
  }
  const v=view.verification;
  if(v) {
    const grids=Object.entries(v.grids);
    const total=grids.reduce((sum,[,g])=>sum+g.violations,0);
    const text=['双 ASR '+v.asr_pairs+'/'+v.sentences+' 句',v.acoustic_status==='accepted'?'声学检查通过':'声学检查 '+v.acoustic_status,
      grids.map(([ms])=>ms).join(' / ')+' ms 分块 · '+total+' 项因果违例'];
    if(v.listening==='pending') text.push('听感待人工复核');
    box.append(node('small','cap-check',text.join('　·　')));
  }
}

function buildCapability(view) {
  const card=view.capability_card;
  document.querySelector('.intro p').textContent=card?
    '选择样例试听用户与助手的对话，沿消息轨查看工具调用、后台委托和等待期互动。':
    '在同一时间轴上试听两位说话人，查看每一块音频对应的字词和训练目标。';
  for(const id of ['cap-nav','capability','route-summary']) $(id).hidden=!card;
  if(!card) return;
  const names=new Set(view.messages.filter(m=>m.kind==='tool').map(m=>m.name));
  const delegated=view.messages.some(m=>m.kind==='delegate');
  for(const id of ['capability','route-summary']) $(id).classList.toggle('is-delegate',delegated);
  routeSummary(view,names,delegated);
  $('card-caption').textContent=view.record.meta.topic+' · 本次录音使用的配置，高亮标记实际调用。查询数据来自场景快照。';
  const r=card.routing;
  const policies=[
    ['未命中或缺工具',r.fallback==='delegate'?'默认委托':'先澄清','fallback · '+r.fallback],
    ['执行路径',r.path_isolation==='single_path_per_dialogue'?'单条音频仅走一路':'允许跨轮切换','path_isolation · '+r.path_isolation],
    ['自然垫话',r.wait_threshold_ms+' ms 起','wait_threshold_ms'],
    ['等待期聊天',r.chat_threshold_ms+' ms 起','chat_threshold_ms']
  ];
  $('routing-policy').replaceChildren(...policies.map(([name,value,key])=>{
    const cell=node('div');
    cell.append(node('span','',name),node('b','',value),node('code','',key));
    return cell;
  }));
  $('tool-section').classList.toggle('active',names.size>0);
  $('delegate-section').classList.toggle('active',delegated);
  $('tool-count').textContent='直接工具 · '+card.tools.length+' 项';
  $('tool-cards').replaceChildren(...card.tools.map(t=>capabilityEntry(t,names.has(t.name))));
  $('delegation-card').replaceChildren(capabilityEntry(card.delegation,delegated,true));
}

'use strict';
const $ = id => document.getElementById(id);
const node = InspectorFields.el;
let updateMessages;
const embedded = $('embedded') ? JSON.parse($('embedded').textContent) : null;
const modeNotes = {
  repeat:'列出与块相交的字词。# 是同一说话人的字词序号，跨块保留。',
  mono_hmm:'每子帧显示一次位置。＋表示前进，＝表示停留；起始表示尚未推进。',
  ctc:'每子帧输出一个已完成的字词或 ∅。∅ 表示 blank，标记下方是该子帧终点相对块首的毫秒数。'
};
const eventName = k => InspectorFields.title(k);
const state = {size:160, mode:'repeat', inputMode:'dual', source:'record', field:'rounds', sample:0};
let manifest, current, record, grid, turns, roles, peakMax, token=0, loadVersion=0;
let ctx, buffer, audioReady, src, route, playStart=0, playEnd=0, clockStart=0, raf=0, lastBlock=-1;
let wordButtons=[], utteranceNodes=[], currentEvent=null;
const sr=()=>record.audio.sample_rate;
const sec=n=>(n/sr()).toFixed(3);
const blockAt=n=>Math.min(grid.length-1,Math.floor(n/Math.round(state.size*sr()/1000)));
const rowAt=i=>grid[i].row;
const typed=(t,label,fn,cls='')=>{const b=node('button',cls,label);b.type='button';b.onclick=fn;t.append(b);return b;};
function choose(group,key,value){
  for(const b of group.querySelectorAll('button')){
    const selected=b.dataset[key]===value;
    b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));
  }
}
function listenError(e){$('notice').textContent='读取或播放失败 · '+e.message;}
async function jsonFile(url){const r=await fetch(url);if(!r.ok)throw Error(url+' · HTTP '+r.status);return r.json();}
function playingSample(){return Math.min(playEnd,playStart+Math.floor((ctx.currentTime-clockStart)*sr()));}
function stop(){
  token++;
  if(src){state.sample=playingSample();src.onended=null;src.stop();src.disconnect();src=null;}
  if(route){route.disconnect();route=null;}
  cancelAnimationFrame(raf);$('play').textContent='播放';
}
function connect(){
  if(!src)return;
  src.disconnect();
  if(route){route.disconnect();route=null;}
  if($('listen').value==='dual') {src.connect(ctx.destination);return;}
  route=ctx.createChannelSplitter(2);src.connect(route);
  route.connect(ctx.destination,$('listen').value==='user'?0:1);
}
async function getBuffer(key) {
  let data;
  if(embedded) data=Uint8Array.from(atob(embedded.cases[key].wave),c=>c.charCodeAt(0)).buffer;
  else {const r=await fetch(key+'.wav');if(!r.ok)throw Error('音频 HTTP '+r.status);data=await r.arrayBuffer();}
  return ctx.decodeAudioData(data);
}
async function play(onlyBlock=false){
  const index=blockAt(state.sample), row=rowAt(index);
  stop();
  if(!onlyBlock && state.sample>=record.audio.num_samples) state.sample=0;
  const start=onlyBlock?row.sample_start:state.sample;
  const end=onlyBlock?row.sample_end:record.audio.num_samples;
  const version=token;
  ctx ||= new AudioContext();
  await ctx.resume();
  if(version!==token)return;
  if(!buffer){
    audioReady ||= getBuffer(current.key);
    const loaded=await audioReady.catch(e=>{if(version===token)audioReady=null;throw e;});
    if(version!==token)return;
    buffer=loaded;
  }
  src=ctx.createBufferSource();src.buffer=buffer;connect();
  playStart=start;playEnd=end;clockStart=ctx.currentTime;state.sample=start;
  src.onended=()=>{
    const ended=src;src=null;ended.disconnect();if(route){route.disconnect();route=null;}
    cancelAnimationFrame(raf);state.sample=onlyBlock?start:end;$('play').textContent='播放';draw();
  };
  src.start(clockStart,start/sr(),(end-start)/sr());$('play').textContent='暂停';
  function tick(){if(!src)return;state.sample=playingSample();draw();raf=requestAnimationFrame(tick);}
  tick();
}
function seek(sample){
  stop();state.sample=Math.max(0,Math.min(Math.round(sample),record.audio.num_samples));draw(true);
}
function linked(name) {
  const t=turns.find(t=>t.id===name);
  if(t)seek(t.speech_samples[0]);
}
function wave(canvas,lane,row){
  const rect=canvas.getBoundingClientRect(), ratio=window.devicePixelRatio||1;
  if(!rect.width||!rect.height)return;
  const w=Math.round(rect.width*ratio),h=Math.round(rect.height*ratio);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const g=canvas.getContext('2d'), total=audioWindow.size, peaks=current.view.peaks[lane];
  const sx=n=>audioWindow.fraction(n)*w;
  g.clearRect(0,0,w,h);g.fillStyle='#dce8fe';
  g.fillRect(sx(row.sample_start),0,Math.max(2,sx(row.sample_end)-sx(row.sample_start)),h);
  g.fillStyle=lane?'#b56a43':'#148776';
  const stride=current.view.peakStride, y=h/2, dx=stride/total*w;
  for(let j=0;j<peaks.length;j++){
    const a=peaks[j]/peakMax*y*.91;
    g.fillRect(sx(j*stride),y-a,Math.max(1,dx),Math.max(1,2*a));
  }
  g.fillStyle='#223f77';g.fillRect(Math.min(w-2,sx(state.sample)),0,2*ratio,h);
}
function fullRow(index){
  const entry=grid[index], row=entry.row;
  return {...row,input:{...row.input,channels:state.inputMode==='dual'?[0,1]:[0]},
    ...entry.labels[state.mode],dialogue_id:record.id,mode:state.mode,
    requested_chunk_ms:state.size,frame_ms:manifest.frameMs};
}
function buildDelegations(){
  const traces=$('traces');
  traces.replaceChildren();
  const actions=new Map(record.actions.map(a=>[a.id,a]));
  for(const plan of record.actions){
    if(plan.origin!=='agent_summary'||plan.metadata?.phase!=='response_plan')continue;
    const result=actions.get(plan.depends_on[0]), call=actions.get(result.depends_on[0]);
    const dispatch=actions.get(call.depends_on[0]), turn=turns.find(t=>t.id===plan.metadata.reply_turn_id);
    const box=node('details','trace'), body=node('dl');
    const elapsed=result.payload.elapsed_s.toFixed(2);
    box.append(node('summary','',turn.round+' · '+call.payload.model+' · 后台耗时 '+elapsed+' 秒　'+turn.heard_text));
    for(const [label,text,action] of [
      ['委托目的',dispatch.payload,dispatch],
      ['固定提示',call.payload.arguments.system_prompt,call],
      ['任务提示',call.payload.arguments.task_prompt,call],
      ['后台原文',result.payload.reply,result],
      ['回应依据',plan.metadata.supporting_quote,plan],
      ['回应计划',plan.payload,plan],
      ['实际口播',turn.heard_text,null]
    ]){
      const dt=node('dt');
      typed(dt,label,()=>{
        if(!action){linked(turn.id);return;}
        const block=grid.find(({row})=>[...row.input.tool_results,...row.auxiliary_outputs].some(a=>a.id===action.id));
        if(block)seek(block.row.sample_start);
      });
      body.append(dt,node('dd','',text));
    }
    box.append(body);traces.append(box);
  }
  $('delegation').hidden=!traces.childElementCount;
}
function buildScripts(){
  wordButtons=[];utteranceNodes=[];
  for(const role of ['user','assistant'])$('script-'+role).replaceChildren();
  for(const turn of turns){
    const role=roles[turn.speaker_id], box=node('article','utterance');
    box.dataset.turn=turn.id;
    typed(box,(turn.utterance_kind ? eventName(turn.utterance_kind)+' · ' : '')+turn.round+' · '+turn.id+'　'+sec(turn.speech_samples[0])+'–'+sec(turn.speech_samples[1])+' s',()=>linked(turn.id),'meta');
    const line=node('div','words'), chars=Array.from(turn.heard_text);let last=0;
    for(const unit of turn.alignment){
      line.append(document.createTextNode(chars.slice(last,unit.chars[0]).join('')));
      const b=typed(line,unit.text,()=>seek(unit.samples[0]),'wbtn');
      b.title=unit.text+' · '+sec(unit.samples[0])+'–'+sec(unit.samples[1])+' s';
      wordButtons.push([b,unit]);last=unit.chars[1];
    }
    line.append(document.createTextNode(chars.slice(last).join('')));
    box.append(line);$('script-'+role).append(box);utteranceNodes.push([box,turn]);
  }
}
function transcripts(row){
  for(const [word,u] of wordButtons)word.classList.toggle('hit',u.samples[0]<=state.sample && state.sample<u.samples[1]);
  for(const [n,t] of utteranceNodes){
    const [a,b]=t.speech_samples, inside=a<row.sample_end && row.sample_start<b;
    n.classList.toggle('inblock',inside && state.sample<record.audio.num_samples);
    if(!inside||!$('follow').checked)continue;
    const pane=n.parentElement, br=n.getBoundingClientRect(), bound=pane.getBoundingClientRect();
    if(br.top<bound.top||br.bottom>bound.bottom)pane.scrollTop+=br.top-bound.top;
  }
}
function buildEventMenu(){
  const s=$('eventChoice');s.replaceChildren(new Option('尚未发生事件',''));
  for(const e of record.events)s.add(new Option(sec(e.at_sample)+' s · '+eventName(e.kind)+' · '+e.id+(e.duration_ms?' · '+e.duration_ms+' ms':'')+(e.origin?' · '+e.origin:''),e.id));
  currentEvent=undefined;
}
function eventInfo(){
  const e=record.events.findLast(x=>x.at_sample<=state.sample);
  if(e===currentEvent)return;
  currentEvent=e;$('eventChoice').value=e?.id||'';
  const box=$('eventInfo');box.replaceChildren();
  if(!e){box.textContent='当前处于首个事件之前';return;}
  box.append(document.createTextNode(e.floor_change?'发言权交接　':'原说话人继续　'));
  const a=e.anchor;
  if(a){const t=turns.find(t=>t.id===a.turn_id);
    const loc=a.resolved_sample ?? (t && t.speech_samples[a.point==='speech_start'?0:1]);
    if(loc!=null)typed(box,'宿主 '+a.turn_id+' · '+(a.phrase|| (a.point==='speech_start'?'句首':'句尾'))+' '+sec(loc)+' s',()=>seek(loc),'linkword');
  }
  if(e.turn_id)typed(box,'定位 '+e.turn_id,()=>linked(e.turn_id),'linkword');
}
function labels(row){
  const out=$('labels');out.replaceChildren();
  for(const [key,role,label] of [['assistant_target','assistant','助手监督'],['user_reference','user','用户参考']]){
    for(const [speaker,s] of Object.entries(row[key])){
      const lane=node('div','labelrow '+role),cells=node('div','cells');
      lane.append(node('span','labelrole',label+' · '+speaker),cells);
      s.words.forEach((word,i)=>{
        const c=node('span','cell'+(word===null?' blank':''));
        c.append(node('b','',word===null?(state.mode==='ctc'?'∅':'起始'):String(word)));
        let info=state.mode==='repeat'?'#'+s.ordinals[i]:'+'+((row.frame_end_samples[i]-row.sample_start)*1000/sr()).toFixed(0)+' ms';
        if(state.mode==='mono_hmm')info=(s.advance[i]?'＋推进 ':'＝停留 ')+info;
        c.append(node('small','',info));cells.append(c);
      });
      if(!s.words.length)cells.append(node('small','muted','本块无字词'));
      out.append(lane);
    }
  }
}
function aligned(row){
  const out=$('aligned');out.replaceChildren();const cells=node('div','cells');
  for(const t of turns){
    for(const u of t.alignment){
      if(u.samples[0]>=row.sample_end||u.samples[1]<=row.sample_start)continue;
      const b=typed(cells,(roles[t.speaker_id]==='user'?'用户':'助手')+' · '+u.text,()=>seek(u.samples[0]),'wordlink '+roles[t.speaker_id]);
      b.append(node('small','',t.id+' · 字符 ['+u.chars.join(', ')+') · '+sec(u.samples[0])+'–'+sec(u.samples[1])+' s'));
    }
  }
  out.append(cells.childElementCount?cells:node('small','muted','这段音频没有相交的对齐字词。'));
}
function training(index){
  const row=fullRow(index), n=row.sample_end-row.sample_start;
  $('index').textContent='#'+index+' / '+(grid.length-1);
  $('previous').disabled=!index;$('next').disabled=index===grid.length-1;
  $('pcm').textContent=n.toLocaleString()+' 个采样 × '+row.input.channels.length+' 声道';
  $('sampleRange').textContent='['+row.sample_start+', '+row.sample_end+') · '+sec(row.sample_start)+'–'+sec(row.sample_end)+' s';
  $('tools').textContent='CH '+row.input.channels.join(' + CH ')+' · 本块收到 '+row.input.tool_results.length+' 条工具返回';
  $('state').textContent=row.state;
  $('active').textContent='块末发声者　'+(row.active_at_end.join('、')||'无人');
  $('transitions').textContent='本块事件　'+(row.transitions.map(t=>eventName(t.type)+' '+sec(t.at_sample)+' s').join('、')||'无新增');
  $('actionsNote').textContent='辅助监督　'+(row.auxiliary_outputs.map(a=>a.kind).join('、')||'本块无工具请求或决策摘要');
  $('modeHelp').textContent=modeNotes[state.mode];
  labels(row);aligned(row);
}
function fieldView(menu=false){
  const base=state.source==='record'?record:fullRow(blockAt(state.sample));
  if(!Object.hasOwn(base,state.field))state.field=Object.keys(base)[0];
  if(menu){
    const fields=$('fields');fields.replaceChildren();
    for(const key of Object.keys(base)){
      const b=typed(fields,InspectorFields.title(key),()=>{state.field=key;fieldView();});
      b.append(node('code','',key));b.dataset.field=key;
    }
  }
  choose($('fields'),'field',state.field);
  const k=state.field;
  $('fieldTitle').replaceChildren(node('h3','',InspectorFields.title(k)+' · '+k),
    node('p','',InspectorFields.notes[k]||''));
  InspectorFields.show({root:$('fieldValue'),key:k,value:base[k],schema:state.source==='record'?manifest.schema.properties[k]:null,
    rootSchema:manifest.schema,sr:sr(),turn:id=>turns.find(t=>t.id===id),speaker:id=>record.speakers.find(s=>s.id===id),
    source:id=>record.source_messages.find(m=>m.id===id),jump:seek});
}
function draw(force=false){
  if(!grid)return;
  const index=blockAt(state.sample), row=rowAt(index);
  $('clock').textContent=sec(state.sample)+' / '+sec(record.audio.num_samples)+' s';
  $('scrub').value=state.sample;
  updateMessages?.(state.sample);
  wave($('wave-user'),0,row);wave($('wave-assistant'),1,row);transcripts(row);eventInfo();
  if(lastBlock!==index||force){lastBlock=index;training(index);if(state.source==='chunk')fieldView();}
}
async function openCase(item){
  stop();const version=++loadVersion;
  $('share').disabled=true;$('share-status').textContent='';
  $('notice').textContent='正在读取 '+item.topic+'…';$('work').hidden=true;grid=null;buffer=null;audioReady=null;
  choose($('cases'),'case',item.key);
  let view;
  try {view=embedded?embedded.cases[item.key].view:await jsonFile(item.key+'.json');}
  catch(e){if(version===loadVersion)throw e;return;}
  if(version!==loadVersion)return;
  current={...item,view};record=view.record;
  roles=Object.fromEntries(record.speakers.map(s=>[s.id,s.role]));
  turns=record.rounds.flatMap(r=>r.turns.map(t=>({...t,round:r.id||'对话'})));
  const special=record.events.find(e=>e.kind.includes('backchannel')||e.kind.includes('interrupt'));
  const focus=turns.find(t=>t.id===special?.turn_id) || turns.find(t=>roles[t.speaker_id]==='assistant') || turns[0];
  state.sample=view.capability_card?0:focus?.alignment[0]?.samples[0] || 0;
  grid=view.grids[state.size];lastBlock=-1;peakMax=Math.max(.001,...view.peaks[0],...view.peaks[1]);
  $('stats').textContent=record.meta.topic+' · '+sec(record.audio.num_samples)+' 秒 · '+(sr()/1000)+' kHz · '+record.rounds.length+' 轮 · '+turns.length+' 段发言';
  $('scrub').max=record.audio.num_samples;
  $('axis').replaceChildren(...[0,.25,.5,.75,1].map(x=>node('span','',(record.audio.num_samples*x/sr()).toFixed(1)+' s')));
  $('axis').style.display=view.messages?.length?'none':'';
  $('notice').textContent='';$('work').hidden=false;
  updateMessages=mountMessageTrack(view.messages||[],record.audio.num_samples,sr(),seek,
    turns.map(t=>({...t,role:roles[t.speaker_id]})));
  buildCapability(view);buildScripts();buildDelegations();buildEventMenu();fieldView(true);draw(true);
  $('share').disabled=false;
}
function caseFromHash(){
  const hash=location.hash.slice(1).split('/')[0];
  return manifest.cases.find(i=>i.key===hash || encodeURIComponent(i.id)===hash);
}
async function shareCase(){
  const url=new URL(manifest.shareUrl||location.href);
  url.hash=encodeURIComponent(current.id);
  const status=$('share-status');
  try {
    await navigator.clipboard.writeText(url.href);
    status.textContent=url.protocol==='file:'?'已复制本机链接':'已复制链接';
  } catch {
    const input=node('input');
    input.readOnly=true;input.value=url.href;input.setAttribute('aria-label','样例链接');
    status.replaceChildren(input);input.select();
    if(document.execCommand?.('copy'))status.textContent='已复制链接';
  }
}
async function navigate(){
  const item=caseFromHash();
  if(item && (item.key!==current?.key || !grid))await openCase(item);
  else if(!current || !location.hash)await openCase(manifest.cases[0]);
  const section=location.hash.split('/').pop().replace(/^#/,'');
  if(['top','tracks','training','schema','capability'].includes(section))$(section).scrollIntoView();
}
async function init(){
  manifest=embedded?embedded.index:await jsonFile('index.json');
  for(const item of manifest.cases){
    const b=typed($('cases'),item.topic||item.id,()=>{
      if(caseFromHash()===item)openCase(item).catch(listenError);
      else location.hash=encodeURIComponent(item.id);
    },'case');
    const kind=item.routes?.length?item.routes.map(routeLabel).join(' / '):
      ['llm','staged_llm'].includes(item.kind)?'LLM 原创剧本':'文本转写剧本';
    b.dataset.case=item.key;b.append(node('span','',kind));
  }
  for(const size of manifest.sizes)$('size').add(new Option(size+' ms',size));
  state.size=manifest.sizes.includes(160)?160:manifest.sizes[0];$('size').value=state.size;
  $('size').onchange=()=>{state.size=+$('size').value;grid=current.view.grids[state.size];draw(true);};
  $('inputMode').onchange=()=>{state.inputMode=$('inputMode').value;draw(true);};
  $('listen').onchange=connect;
  $('eventChoice').onchange=e=>seek(record.events.find(x=>x.id===e.target.value)?.at_sample||0);
  $('play').onclick=()=>{if(src){stop();draw();}else play().catch(listenError);};
  $('playBlock').onclick=()=>play(true).catch(listenError);
  $('previous').onclick=()=>seek(rowAt(Math.max(0,blockAt(state.sample)-1)).sample_start);
  $('next').onclick=()=>seek(rowAt(Math.min(grid.length-1,blockAt(state.sample)+1)).sample_start);
  $('scrub').oninput=e=>seek(+e.target.value);
  for(const id of ['wave-user','wave-assistant'])$(id).onclick=e=>{
    const rect=e.target.getBoundingClientRect();seek(audioWindow.at((e.clientX-rect.left)/rect.width));
  };
  for(const b of $('modes').children)b.onclick=()=>{state.mode=b.dataset.mode;choose($('modes'),'mode',state.mode);draw(true);};
  for(const b of $('sources').children)b.onclick=()=>{
    state.source=b.dataset.source;state.field=state.source==='record'?'rounds':'input';
    choose($('sources'),'source',state.source);fieldView(true);
  };
  choose($('modes'),'mode',state.mode);choose($('sources'),'source',state.source);
  window.addEventListener('resize',()=>draw());
  $('share').onclick=shareCase;
  document.addEventListener('click',e=>{
    const link=e.target.closest('a[href^="#"]');
    if(!link || !current || !grid || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)return;
    e.preventDefault();
    const hash='#'+encodeURIComponent(current.id)+'/'+link.hash.slice(1);
    if(hash===location.hash)navigate().catch(listenError);
    else location.hash=hash;
  });
  window.addEventListener('hashchange',()=>navigate().catch(listenError));
  await navigate();
}
init().catch(listenError);
