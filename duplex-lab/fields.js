/* Render a record or reader row as navigable, typed fields. All values are text nodes. */
const InspectorFields = (() => {
  const titles = {
    schema_version:'格式版本', id:'标识', meta:'对话概况', audio:'对话音轨', speakers:'说话人',
    source_messages:'原始台词', rounds:'对话轮次', events:'话轮事件', silence_windows:'静默窗口',
    actions:'工具与决策动作', resources:'读取配置', topic:'主题', topic_source:'主题来源',
    languages:'语言', source:'数据来源', kind:'类型', dataset:'数据集', source_id:'来源标识',
    source_url:'来源地址', license:'许可', model:'剧本模型', alignment_method:'对齐方法',
    timing_origin:'时间依据', round_count:'轮数', segment_count:'语段数', event_counts:'各类事件数',
    action_counts:'各类动作数', quality:'质量记录', status:'发布状态', acceptance_policy:'发布策略',
    acoustic_status:'声学评测', listening_status:'试听状态', uri:'音频位置', sample_rate:'采样率',
    num_samples:'每声道采样数', channels:'通道', role:'角色', voice_id:'音色标识', channel:'通道号',
    turns:'轮内发言', intent:'意图', speaker_id:'说话人标识', segment_role:'语段用途',
    language:'语言', heard_text:'实际台词', clip_samples:'音频片段范围', speech_samples:'发声范围',
    alignment:'字词对齐', chars:'原文字符范围', samples:'音轨采样范围', raw_samples:'校正前范围',
    text:'文本', requires:'依赖动作', source_message_id:'对应原台词', planned_text:'计划台词',
    tts_text:'传给合成器的文本', at_sample:'事件时点', evidence_sample:'证据可用时点',
    turn_id:'关联发言', floor_change:'是否交接发言权', from_speaker:'前一说话人',
    to_speaker:'进入的说话人', anchor:'锚点', point:'锚点类型', phrase:'触发短语',
    occurrence:'短语出现序号', resolved_sample:'锚点时点', cue_sample:'提示时点',
    overlap_start_sample:'重叠起点', silence_id:'静默窗口标识', interruption:'打断信息',
    not_before:'最早触发条件', direction:'方向', origin:'来源', earliest_sample:'最早提交时点',
    depends_on:'前置动作', payload:'动作内容', budget_tokens:'预算计数', release_mode:'静默结束方式',
    reason:'原因', request_utterance_id:'请求发言', release_utterance_id:'解除静默的发言',
    duration_ms:'持续毫秒', state_profile:'状态定义文件', state_token_overrides:'状态符号覆盖',
    reasoning_budget_tokens:'决策摘要词元预算', input:'模型输入', active_at_end:'块末发声者',
    frame_end_samples:'子帧终点', transitions:'块内提交的事件', state:'块末状态', text_unit:'对齐单位',
    chunk_index:'块编号', sample_start:'首采样', sample_end:'末端边界', assistant_target:'助手监督',
    user_reference:'用户参考转写', auxiliary_outputs:'其他监督动作', audio_uri:'音轨位置',
    tool_results:'本块收到的工具返回', words:'字词', advance:'是否前进', ordinals:'说话人内字词序号',
    symbol:'事件符号', type:'类型', commit_sample:'提交时点', dialogue_id:'对话标识',
    mode:'监督模式', frame_ms:'子帧毫秒', requested_chunk_ms:'请求块长', pause_start:'停顿开始', pause_end:'停顿结束', origin:'事件来源', pause_id:'停顿标识', duration_ms:'持续毫秒', acoustic_hesitation:'声学迟疑', sentence_start:'句首', sentence_end:'句尾', utterance_kind:'发言类型', normal:'普通发言', interrupted:'被打断',
    user_backchannel:'用户短回应', assistant_backchannel:'助手短回应'
  };
  const notes = {
    id:'这条记录的稳定标识。所有训练块均可回指这段对话。', schema_version:'决定读取器如何解释记录。',
    meta:'主题、来源、质量和统计可用来检索或抽样。', audio:'左右两路共用采样率和长度。用同一采样范围即可截取同步 PCM。',
    speakers:'speaker_id 关联具体说话人，channel 决定该人的声音写入哪条音轨。',
    source_messages:'文本改写保留原始输入。轮内发言的 source_message_id 回指这里。原创样例的此项为空。',
    rounds:'每轮包含实际发言。每段 heard_text 里的字符通过 alignment 映射到音轨。',
    events:'turn_id 指向发生事件的发言。anchor.turn_id 指向提供时机的宿主发言，短语末端可作为插话依据。',
    silence_windows:'约定助手保持静默的区间。区间会影响读取器给出的块末状态。',
    actions:'带方向、证据时间和依赖的动作。到达的工具结果进入输入，已提交的工具请求或决策摘要进入辅助监督。',
    resources:'读取器使用本条记录的状态定义与覆盖配置。预算约束作用于可选决策摘要。',
    chunk_index:'按读取顺序从零编号。切换块长会改变编号。', sample_start:'块包含的第一个采样点。',
    sample_end:'右端为开边界，下一块从这里继续。', frame_end_samples:'子帧完成时的绝对采样位置，每个位置对应 HMM 或 CTC 的一个输出槽。',
    input:'训练端读取这段 PCM 和已经到达的工具结果。离线序列用路径和范围引用音频。',
    text_unit:'本页使用字词字符串。', state:'读完这一块时的状态，受当前发声者、交接和约定静默影响。',
    active_at_end:'块末仍在发声的说话人，可同时有多人。', transitions:'读取器截止本块末端新提交的话轮事件，带发生时刻和状态符号。',
    assistant_target:'训练要预测的助手字词，按说话人分别组织。', user_reference:'用于核对用户说了什么，训练输入单独由 input 给出。',
    auxiliary_outputs:'当前块提交的工具命令或简短决策摘要。', dialogue_id:'回指完整对话的 id。',
    mode:'这次读取采用的字词监督方式。', requested_chunk_ms:'这是请求的时长。末块由剩余采样数决定。', frame_ms:'子帧时长，用于 HMM 或 CTC。'
  };
  const schemaTypes = {
    clip_samples:'采样', speech_samples:'采样', samples:'采样', raw_samples:'采样', chars:'字符'
  };
  const title = k => titles[k] || k;
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function keyLabel(key, display) {
    const n = el('span','k',display || title(key));
    if (!display && title(key) !== key) n.append(el('code','',key));
    return n;
  }
  function describe(value) {
    if (value === null) return '空值';
    if (Array.isArray(value)) return value.length + ' 项';
    if (typeof value === 'object') return Object.keys(value).length + ' 个字段';
    if (typeof value === 'boolean') return value ? '是 · true' : '否 · false';
    return String(value);
  }
  function show({root, key, value, schema, rootSchema, sr, jump, turn, source, speaker}) {
    const resolve = spec => spec?.$ref ? rootSchema.$defs[spec.$ref.split('/').pop()] : spec || {};
    const words = n => (n / sr).toFixed(3) + ' 秒';
    function jumpButton(label, fn) {
      const b = el('button','jump',label); b.type='button'; b.onclick=fn; return b;
    }
    function jumpSample(n) {return jumpButton('音轨定位 · ' + words(n), () => jump(n));}
    function noValue(spec) {
      const box=el('div','defined','本例共 0 项。');
      const props=resolve(resolve(spec).items)?.properties;
      if (props) box.append(el('div','','可记录的字段包括 ' + Object.keys(props).map(k => title(k)+' ('+k+')').join('、')));
      return box;
    }
    function contents(parent, k, v, spec) {
      spec=resolve(spec);
      if (Array.isArray(v) && !v.length) {parent.append(noValue(spec)); return;}
      if (Array.isArray(v) && schemaTypes[k] && v.length===2) {
        parent.append(el('span','v','['+v[0]+', '+v[1]+') '+schemaTypes[k]));
        if (schemaTypes[k]==='采样') parent.append(jumpSample(v[0]),el('small','', ' 至 '+words(v[1])));
        return;
      }
      if (v===null || typeof v!=='object') {
        parent.append(el('span','v',describe(v)));
        if ((k.endsWith('_sample') || ['sample_start','sample_end'].includes(k)) && Number.isFinite(v)) parent.append(jumpSample(v));
        if (k==='turn_id' && turn(v)) parent.append(jumpButton('定位发言',()=>jump(turn(v).speech_samples[0])));
        if (k==='source_message_id' && source(v)) parent.append(el('div','defined',source(v).text));
        if (['speaker_id','to_speaker','from_speaker'].includes(k) && speaker(v)) {
          const s=speaker(v); parent.append(el('div','defined',(s.role==='user'?'用户':'助手')+' · CH '+s.channel+(s.voice_id?' · '+s.voice_id:'')));
        }
        return;
      }
      if (!Object.keys(v).length) {parent.append(el('span','muted','本例无条目'));return;}
      if (v.speech_samples) parent.append(jumpSample(v.speech_samples[0]));
      else if (Number.isFinite(v.at_sample)) parent.append(jumpSample(v.at_sample));
      else if (Number.isFinite(v.resolved_sample)) parent.append(jumpSample(v.resolved_sample));
      for (const [name, child] of Object.entries(v)) {
        const arr=Array.isArray(v), childSpec=arr ? spec.items : spec.properties?.[name];
        const label=arr ? (Number(name)+1)+' · '+(child?.heard_text || child?.phrase || child?.text || child?.id || (typeof child==='object'?'条目':'值')) : null;
        if (child!==null && typeof child==='object' && Object.keys(child).length && !schemaTypes[name]) {
          const d=el('details','branch'), h=el('summary'), body=el('div','child');
          h.append(keyLabel(name,label),el('small','',describe(child))); d.append(h,body);
          d.ontoggle=()=>{if(d.open && !body.hasChildNodes()) contents(body,name,child,childSpec);};
          parent.append(d);
        } else {
          const card=el('div','kv'), val=el('div','v');
          card.append(keyLabel(name,label),val); contents(val,name,child,childSpec); parent.append(card);
        }
      }
    }
    root.replaceChildren(); contents(root,key,value,schema);
  }
  return {title, notes, show, el};
})();
