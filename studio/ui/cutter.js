(() => {
  'use strict';
  const $ = (s, context = document) => context.querySelector(s);
  const $$ = (s, context = document) => Array.from(context.querySelectorAll(s));
  const by = id => document.getElementById(id);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const model=globalThis.CutterTimeline, kit=globalThis.CutterSounds;
  const embedded=window.parent!==window;
  if(embedded)document.documentElement.dataset.embedded='true';
  const soundKey='timbredeck.audio-cutter.v4.sound';
  let soundPrefs=kit.normalize();
  try {soundPrefs=kit.normalize(JSON.parse(localStorage.getItem(soundKey)||'{}')||{});}catch{}
  const player=kit.player(embedded?{enabled:false,volume:.22}:soundPrefs);
  const playSound=(name,options)=>{if(allowSound&&studioSound&&!state.playing)player.play(name,options);};
  for(const type of ['pointerdown','keydown']) document.addEventListener(type,e=>{if(e.isTrusted)player.unlock();},{capture:true,passive:true});
  const glyphs = {
    'pointer':'M6 3l13 10-6 1.5-2.6 5.6L6 3z',
    'redo':'m16 5 5 5-5 5m5-5H10a5 5 0 0 0 0 10',
    'magnet':'M7 3v9a5 5 0 0 0 10 0V3h-3v9a2 2 0 0 1-4 0V3zm0 4h3m4 0h3',
    'speaker':'M4 9h4l5-4v14l-5-4H4zm12 .4a4 4 0 0 1 0 5.2m2.7-8a7.8 7.8 0 0 1 0 11',
    'speaker-off':'M4 9h4l5-4v14l-5-4H4zm12 1 5 5m0-5-5 5',
    'sun':'M12 2v2m0 16v2M4.9 4.9l1.5 1.5m11.2 11.2 1.5 1.5M2 12h2m16 0h2M4.9 19.1l1.5-1.5M17.6 6.4l1.5-1.5M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    'moon':'M20.4 15.1A8.9 8.9 0 0 1 8.9 3.6 8.9 8.9 0 1 0 20.4 15.1Z',
    'simple':'M5 6h14v12H5zm0 4h14m-9 4h4',
    'draft':'M6 3h9l4 4v14H6zM15 3v5h4m-9 4h5m-5 4h5',
    'undo':'M8 5 3 10l5 5m-5-5h11a5 5 0 0 1 0 10',
    'wave':'M3 12h3l2.3-6 3.2 12 3-10 2.4 4H21',
    'chevron-right':'m9 6 6 6-6 6','chevron-down':'m6 9 6 6 6-6',
    'up-right':'M7 17 17 7M7 7h10v10',
    'motion':'M3 8h5m-5 4h7m-7 4h5m7-11 3 4-3 2 3 4-3 4',
    'link':'M10 13.9l4-3.8M8.4 16.5l-1.1 1.1a3.35 3.35 0 0 1-4.75-4.7l4-4a3.35 3.35 0 0 1 4.7 0m4.35-1.4 1.1-1.1a3.35 3.35 0 0 1 4.75 4.7l-4 4a3.35 3.35 0 0 1-4.7 0',
    'plus':'M12 5v14M5 12h14','minus':'M5 12h14',
    'layers':'m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5',
    'scissors':'M6.5 7.5a2.5 2.5 0 1 0 0.01 0ZM6.5 12a2.5 2.5 0 1 0 .01 0ZM8.5 9l10 6.5M8.3 13.2 18.5 6',
    'sliders':'M5 4v5m0 3v8m7-16v9m0 3v4m7-16v2m0 4v10M3 9h4m3 7h4m3-10h4',
    'info':'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-10v5m0-8v.1',
    'mic':'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zm-4 6v1a7 7 0 0 0 14 0v-1m-7 8v3m-4 0h8',
    'music':'M9 18V5l11-2v13M9 18a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0zm11-2a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0zM9 9l11-2',
    'upload':'M12 16V4m-5 5 5-5 5 5M5 15v5h14v-5',
    'restart':'M5 6v12m13-12-9 6 9 6z','play':'m8 5 12 7-12 7z','pause':'M9 5v14m6-14v14',
    'check':'m5 12 4 4 10-10','close':'m6 6 12 12M18 6 6 18',
    'gain':'M3 15v-2m4 4V9m5 10V5m5 13V6m4 10V8',
    'equalize':'M3 16c4 0 4-8 8-8s4 5 7 5c1.2 0 2.1-.5 3-1.5M4 20h16',
    'compress':'M7 7h10M7 17h10m-5-13v6m0 4v6M9 7l3 3 3-3m-6 10 3-3 3 3',
    'speed':'M4 15a8 8 0 1 1 16 0m-8 0 4-5m-5 5h2',
    'spark':'M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2L12 2z',
    'shape':'M3 18h18m-16-1 4-8 5 2 5-6',
    'split':'M3 8h5m8 0h5M3 16h5m8 0h5M12 4v2m0 4v4m0 4v2'
  };
  function icon(name) {
    const inner = name === 'dot' ? '<circle cx="12" cy="12" r="4.7" fill="currentColor" stroke="none"/>' :
      '<path d="' + (glyphs[name] || glyphs.info) + '"' + (name === 'play' ? ' fill="currentColor" stroke-width="1.1"' : '') + '/>';
    return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">' + inner + '</svg>';
  }
  const glyph = name => '<i aria-hidden="true" data-icon="' + name + '">' + icon(name) + '</i>';
  function setIcon(el, name) {
    if (el.dataset.icon === name && el.firstElementChild) return;
    el.dataset.icon = name;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = icon(name);
  }
  $$('[data-icon]').forEach(el => setIcon(el, el.dataset.icon));

  let clips=[], clipClipboard=null, pasteTrack='';
  const fx = [
    {id:'envelope', icon:'shape', name:'音量包絡', note:'由起點音量線性過渡至全音量，唔改原檔。', label:'起點音量', format:v => Number(v) + '%', min:0, max:100, step:1, value:100},
    {id:'normalize', icon:'gain', name:'音量正規化', note:'將片段調到指定音量目標。', label:'音量目標', format:v => v + ' LUFS', min:-30, max:-10, step:1, value:-16},
    {id:'eq', icon:'equalize', name:'等化器 EQ', note:'改變頻段比重，示範突出人聲。', label:'中頻增益', format:v => Number(v) + ' dB', min:-12, max:12, step:1, value:2},
    {id:'compress', icon:'compress', name:'壓縮器', note:'收窄較大聲同較細聲之間嘅差距。', label:'起動門檻', format:v => v + ' dB', min:-45, max:0, step:1, value:-18},
    {id:'speed', icon:'speed', name:'變速／變調', note:'分開設定語速同音高。', label:'速度', format:v => Number(v).toFixed(2) + '×', min:.5, max:2, step:.05, value:1},
    {id:'clean', icon:'spark', name:'去除雜聲', note:'示範噪音處理設定；多人／背景分軌請用上方按鈕。', label:'處理強度', format:v => Number(v) + '%', min:0, max:100, step:1, value:50}
  ];
  const state = {selected:'', tab:'edit', effect:null, at:11.8, zoom:1, playing:false, tool:'move', snap:true, serial:0,
    muted:{voice:false,back:false}, solo:{voice:false,back:false}, values:{}, job:null};
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const hoverQuery = matchMedia('(hover:hover) and (pointer:fine)');
  const narrow = matchMedia('(max-width:820px)');
  const reduces = () => document.documentElement.dataset.motion === 'less' ||
    (document.documentElement.dataset.motion !== 'full' && motionQuery.matches);
  function time(seconds) {
    const count = Math.max(0, Math.round(seconds * 100));
    const pad = n => String(n).padStart(2, '0');
    return pad(Math.floor(count / 6000)) + ':' + pad(Math.floor(count / 100) % 60) + '.' + pad(count % 100);
  }
  function waveValues(seed, count, kind) {
    const range = [];
    let rand = seed >>> 0;
    for (let j = 0; j < count; j++) {
      rand = ((rand ^ (rand << 13)) >>> 0);
      rand = ((rand ^ (rand >>> 17)) >>> 0);
      rand = ((rand ^ (rand << 5)) >>> 0);
      const n = (rand & 65535) / 65535;
      const t = j / count;
      const intro = Math.min(1, .48 + t * 7, .39 + (1-t) * 8);
      const speech = Math.pow(Math.abs(Math.sin(t * (15.8 + seed % 9) + seed) * .68 + Math.sin(t * 50 + seed * .9) * .36), .92);
      const breath = .44 + .56 * Math.abs(Math.sin(t * 9.2 + seed * .22));
      const amp = kind === 'back' ? (3.6 + 15.5 * (.30 + .7 * n) * (.40 + .6 * Math.abs(Math.sin(31 * t + .4) * Math.sin(9 * t + 2)))) :
          (1.2 + 24 * (.26 + .74 * n) * (.10 + .90 * speech) * breath);
      range.push(Math.min(24, intro * amp));
    }
    return range;
  }
  function waveform(range) {
    const count=range.length;
    const w = 4 * count;
    const x = j => 4*j + 2;
    const point = (amp, j, sign) => x(j) + ',' + (26 + sign * amp * .90).toFixed(1);
    const envelope = 'M0,26 ' + range.map((a,j) => point(a,j,-1)).join(' ') + ' L' + w + ',26 ' +
      range.map((a,j) => point(a,j,1)).reverse().join(' ') + ' Z';
    const bars = range.map((a,j) => 'M' + x(j) + ',' + (26-a).toFixed(1) + 'v' + (a*2).toFixed(1)).join('');
    return '<svg class="wave-graphic" viewBox="0 0 ' + w + ' 52" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="wave-base" d="M0 26H' + w + '" stroke="currentColor" vector-effect="non-scaling-stroke"/>' +
      '<path class="wave-fill" d="' + envelope + '" fill="currentColor"/><path class="wave-bars" d="' + bars +
      '" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" fill="none" vector-effect="non-scaling-stroke"/></svg>';
  }
  by('art-wave-one').innerHTML=waveform(waveValues(112,68,'voice'));
  by('art-wave-two').innerHTML=waveform(waveValues(30,68,'back'));
  const escapeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function clipWave(clip){
    const v=sources.get(clip.sourceId);
    v.wave??=CutterMedia.peaks(v.audio);
    const total=Math.floor(v.audio.duration*100), a=Math.floor(clip.sourceIn/total*v.wave.length), b=Math.floor(clip.sourceOut/total*v.wave.length);
    return waveform(v.wave.slice(a,Math.max(a+1,b)));
  }
  const announce = message => { by('announce').textContent = message; };
  const sources=new Map(), Media=CutterMedia;
  let sourceSerial=0, mediaTask=false, saveClean=true, allowSound=true, studioSound=true, cutterActive=true, studioVolume=.22;
  function tell(text){const n=by('cutter-notice');n.hidden=!text;n.textContent=text;announce(text);}
  function acceptSources(items){
    const all=[...sources.values(),...items];
    if(all.reduce((n,v)=>n+v.audio.length*v.audio.numberOfChannels,0)>Media.maxSamples)throw Error('專案音訊太多。請先儲存，再開新專案。');
    for(const v of items){v.id='S'+(++sourceSerial);sources.set(v.id,v);}
  }
  function durationTicks(v){return Math.min(model.MAX_END,Math.floor(v.audio.duration*100+.0001));}
  function clipFor(v,kind,at){
    const size=durationTicks(v);
    if(size<model.MIN_CLIP||at+size>model.MAX_END)throw Error('片段最少 0.12 秒；專案最大 6 分鐘。');
    return {id:'P'+(++state.serial),kind,name:v.name,sourceId:v.id,sourceName:v.name,sourceIn:0,sourceOut:size,start:at,end:at+size,fadeIn:0,fadeOut:0};
  }
  async function importFiles(files,kind){
    if(mediaTask||busy()||!files.length)return;
    mediaTask=true;reportCutter();setPlaying(false);
    try{
      const first=!clips.length;
      const next=[];
      let pos=model.lastEnd(clips.filter(c=>c.kind===kind));
      for(const f of files){tell('正在讀取 '+f.name+'…');next.push({name:f.name.slice(0,110),audio:await Media.load(f)});}
      if(next.some(v=>durationTicks(v)<model.MIN_CLIP)||pos+next.reduce((sum,v)=>sum+durationTicks(v),0)>model.MAX_END)throw Error('片段最短 0.12 秒，音軌上限 6 分鐘。');
      acceptSources(next);
      saveEdit();
      const added=next.map(v=>{const c=clipFor(v,kind,pos);pos=c.end;return c;});
      clips=clips.concat(added);state.selected=added[0].id;if(first)fitScale();renderLayout();
      tell('已匯入 '+added.length+' 段音訊。');playSound('saved');
    }catch(e){tell(e.message);}finally{mediaTask=false;reportCutter();}
  }
  function selectFile(accept,multiple,callback){
    const input=document.createElement('input');input.type='file';input.accept=accept;input.multiple=multiple;
    input.hidden=true;document.body.append(input);
    input.addEventListener('change',()=>{const files=[...input.files];input.remove();if(files.length)callback(files);},{once:true});
    input.addEventListener('cancel',()=>input.remove(),{once:true});input.click();
  }
  const audioKinds='.wav,.mp3,.mp4,.m4a,.aac,.mov,.flac,.ogg';
  async function mixOne(c,withFX=true){
    return Media.wav(await Media.mix(sources,[c],withFX?state.values:{[c.id]:{fadeIn:0,fadeOut:0}},c.start/100,c.end/100));
  }
  async function applyEffect(button){
    const c=getClip(state.selected), effect=state.effect;
    if(!c||!effect||effect==='envelope'||mediaTask||busy())return;
    mediaTask=true;reportCutter();button.disabled=true;setPlaying(false);tell('正在套用效果…');
    try{
      const field=by('fx-'+effect), pitch=by('fx-pitch')?.value??'0';
      const q=new URLSearchParams({value:field.value,pitch});
      const res=await Media.request('cutter/effect/'+effect+'?'+q,await mixOne(c,false));
      const item={name:c.name,audio:await Media.decode(await res.arrayBuffer())};
      const end=c.start+durationTicks(item);
      if(end>model.MAX_END||end-c.start<model.MIN_CLIP||clips.some(x=>x.id!==c.id&&x.kind===c.kind&&x.start<end&&x.end>c.start))throw Error('處理後片段同鄰段重疊，請先留多啲空位。');
      acceptSources([item]);saveEdit();
      clips=clips.map(x=>x.id===c.id?{...c,sourceId:item.id,sourceIn:0,sourceOut:end-c.start,end}:x);
      renderLayout();tell('效果已套用；可復原。');playSound('saved');
    }catch(e){tell(e.message);}finally{mediaTask=false;reportCutter();button.disabled=false;}
  }
  const projectMagic='TDCUT1\n';
  function saveProject(){
    if(!clips.length||mediaTask||busy())return;
    const used=[...new Set(clips.map(c=>c.sourceId))].map(id=>sources.get(id));
    const blobs=used.map(v=>Media.wav(v.audio));
    const meta=JSON.stringify({clips,values:state.values,name:by('project-title').textContent,sources:used.map((v,i)=>({id:v.id,name:v.name,size:blobs[i].size}))});
    const header=new TextEncoder().encode(meta);
    Media.download(new Blob([projectMagic+header.length+'\n',header,...blobs]),by('project-title').textContent,'tdcut');
    saveClean=true;reportCutter();tell('已送出專案下載。');playSound('saved');
  }
  async function loadProject(f){
    if(mediaTask||busy()||(!saveClean&&!confirm('開啟另一個專案？未儲存嘅剪接會被替換。')))return;
    mediaTask=true;reportCutter();setPlaying(false);
    try{
      if(f.size>90*1024*1024)throw Error('專案超過可載入大小。');
      const tag=await f.slice(0,40).text(), newline=tag.indexOf('\n',projectMagic.length);
      const size=Number(tag.slice(projectMagic.length,newline));
      if(!tag.startsWith(projectMagic)||newline<0||!Number.isInteger(size)||size<1||size>1048576)throw Error('呢個唔係有效嘅剪接專案。');
      let offset=newline+1+size;
      const meta=JSON.parse(await f.slice(newline+1,offset).text());
      const candidate=new Map();
      if(!Array.isArray(meta.sources)||meta.sources.length>128||!Array.isArray(meta.clips)||meta.clips.length>1200)throw Error('專案資料不完整。');
      for(const v of meta.sources){
        if(!/^S[1-9]\d{0,7}$/.test(v.id)||candidate.has(v.id)||!Number.isInteger(v.size)||v.size<44||offset+v.size>f.size)throw Error('專案音軌索引無效。');
        candidate.set(v.id,{id:v.id,name:String(v.name).slice(0,110),audio:await Media.decode(await f.slice(offset,offset+v.size).arrayBuffer())});
        offset+=v.size;
      }
      const ids=new Set();
      const loaded=meta.clips.map(c=>{
        const v=candidate.get(c.sourceId);
        if(!v||!/^P[1-9]\d{0,7}$/.test(c.id)||ids.has(c.id)||!['voice','back'].includes(c.kind)||
          ![c.start,c.end,c.sourceIn,c.sourceOut].every(Number.isInteger)||c.start<0||c.end>model.MAX_END||
          c.end-c.start<model.MIN_CLIP||c.sourceIn<0||c.sourceOut>durationTicks(v)||c.end-c.start!==c.sourceOut-c.sourceIn)throw Error('片段範圍無效。');
        ids.add(c.id);
        return {id:c.id,kind:c.kind,sourceId:v.id,sourceName:v.name,name:String(c.name).slice(0,110),start:c.start,end:c.end,sourceIn:c.sourceIn,sourceOut:c.sourceOut,fadeIn:clamp(Number(c.fadeIn)||0,0,2),fadeOut:clamp(Number(c.fadeOut)||0,0,2)};
      });
      if(loaded.some(c=>!model.plan(loaded,c.id,c.start,{exact:true}).ok)||[...candidate.values()].reduce((n,s)=>n+s.audio.length*s.audio.numberOfChannels,0)>Media.maxSamples)throw Error('專案有重疊或音訊過多。');
      sources.clear();clipClipboard=null;pasteTrack='';for(const [id,v] of candidate)sources.set(id,v);
      const limitKeys={fadeIn:[0,2],fadeOut:[0,2],'fx-envelope':[0,100],'fx-normalize':[-30,-10],'fx-eq':[-12,12],'fx-compress':[-45,0],'fx-speed':[.5,2],'fx-pitch':[-12,12],'fx-clean':[0,100]};
      state.values={};for(const c of loaded){const raw=meta.values?.[c.id];if(raw)state.values[c.id]=Object.fromEntries(Object.entries(limitKeys).filter(([k])=>Number.isFinite(raw[k])).map(([k,[a,b]])=>[k,clamp(raw[k],a,b)]));}
      state.serial=Math.max(0,...loaded.map(c=>Number(c.id.slice(1))));
      sourceSerial=Math.max(0,...[...sources.keys()].map(k=>Number(k.slice(1))));
      clips=loaded;past.length=0;future.length=0;state.selected=clips[0]?.id||'';
      by('project-title').textContent=String(meta.name||f.name.replace(/\.tdcut$/i,'')).slice(0,100);
      saveClean=true;reportCutter();fitScale();renderLayout();setAt(0,true);tell('專案已開啟。');playSound('saved');
    }catch(e){tell(e.message);}finally{mediaTask=false;reportCutter();}
  }
  window.addEventListener('beforeunload',e=>{if(!saveClean){e.preventDefault();e.returnValue='';}});
  window.addEventListener('message',e=>{
    if(e.source!==window.parent||e.origin!==location.origin||e.data?.channel!=='timbredeck-cutter')return;
    if(['warm','dark','minimal'].includes(e.data.theme)){document.documentElement.dataset.theme=e.data.theme;syncTheme();}
    const previous=[allowSound,studioSound,studioVolume].join(' ');
    allowSound=!e.data.quiet;studioSound=e.data.sound!==false;
    if(Number.isFinite(e.data.volume))studioVolume=clamp(e.data.volume,0,1);
    if(previous!==[allowSound,studioSound,studioVolume].join(' ')||!document.documentElement.hasAttribute('data-studio-sound')){
      player.update({enabled:allowSound&&studioSound,volume:studioVolume});
      document.documentElement.dataset.studioSound=studioSound?'on':'off';
    }
    if(e.data.reduce)document.documentElement.dataset.motion='less';
    else delete document.documentElement.dataset.motion;
    syncMotion();
    cutterActive=e.data.active!==false;
    if(!allowSound||!cutterActive)setPlaying(false);
  });
  const sendParent=(data)=>{if(window.parent!==window)window.parent.postMessage({channel:'timbredeck-cutter',...data},location.origin);};
  const reportCutter=()=>sendParent({dirty:!saveClean,working:mediaTask||busy()});
  new ResizeObserver(()=>sendParent({height:Math.ceil(by('cutter-main').getBoundingClientRect().bottom+35+scrollY)})).observe(by('cutter-main'));

  function refreshFades() {
    const clip = clips.find(item => item.id === state.selected);
    const values = state.values[state.selected] || {};
    ['in','out'].forEach(s => {
      const key = s === 'in' ? 'fadeIn' : 'fadeOut';
      const value = Number(values[key] ?? clip[key]);
      by('fade-' + s).value = value;
      by('fade-' + s + '-out').textContent = value.toFixed(2) + ' s';
    });
  }
  function selectClip(next, animate = true) {
    const clip = clips.find(item => item.id === next);
    const empty=!clip;
    by('selection-name').textContent=empty?'未有片段':clip.name;
    by('selection-meta').textContent=empty?'揀一段音訊後調整':'本機專案';
    by('selection-code').textContent=empty?'':next;
    if(empty){by('clip-start').textContent=by('clip-end').textContent='—';}
    $$('input,button[data-effect]',by('inspector')).filter(el=>el.type==='range'||el.id==='gap-before'||el.dataset.effect).forEach(el=>{el.disabled=empty;});
    timeline.dataset.empty=String(!clips.length);
    for(const id of ['export-open','split-open','draft-open','play'])by(id).disabled=!clips.length;
    for(const id of ['trim-left','trim-right','remove-clip','copy-clip'])by(id).disabled=empty;
    by('paste-clip').disabled=!clipClipboard;
    if(empty)return;
    state.selected = next;
    if(animate)pasteTrack=clip.kind;
    $$('.clip').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.id === next)));
    const selection = by('selection');
    selection.dataset.kind = clip.kind;
    by('selection-name').textContent = clip.name;
    by('selection-meta').textContent = (clip.kind === 'back' ? '02 背景軌' : '01 對白軌') + ' · 本機專案';
    by('selection-code').textContent = next;
    setIcon($('i', by('selection-icon')), clip.kind === 'back' ? 'music' : 'wave');
    by('clip-start').textContent = time(clip.start/100);
    by('clip-end').textContent = time(clip.end/100);
    refreshGap(clip);
    refreshFades();
    if (state.effect) renderEffect();
    if (animate && !reduces()) {
      selection.getAnimations().forEach(a => a.cancel());
      selection.animate([{opacity:.73,transform:'translateX(-3px)'},{opacity:1,transform:'translateX(0)'}],
          {duration:200,easing:'cubic-bezier(.22,.72,.19,1)'});
    }
    if (animate) {announce('已選擇 ' + clip.name + '。左側可調整留白。');playSound('select');}
  }
  $$('[data-slider]').forEach(input => input.addEventListener('input', () => {
    if(!state.selected)return;saveClean=false;reportCutter();
    (state.values[state.selected] ??= {})[input.dataset.slider] = input.valueAsNumber;
    by(input.id + '-out').textContent = input.valueAsNumber.toFixed(2) + ' s';
  }));
  function selectTab(tab, {focus = false, reveal = false} = {}) {
    if(state.tab!==tab) playSound('select');
    state.tab = tab;
    by('inspector-tabs').dataset.active = tab;
    $$('[data-tab]').forEach(btn => {
      const isTab = btn.dataset.tab === tab;
      btn.setAttribute('aria-selected', String(isTab));
      btn.tabIndex = isTab ? 0 : -1;
      by(btn.getAttribute('aria-controls')).hidden = !isTab;
      if (focus && isTab) btn.focus({preventScroll:true});
    });
    const panel = by('view-' + tab);
    if (!reduces()) panel.animate([{opacity:.62,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}], {duration:180,easing:'ease-out'});
    refreshDock();
    if (reveal && narrow.matches) by('inspector').scrollIntoView({block:'nearest',behavior:reduces()?'instant':'smooth'});
  }
  by('inspector-tabs').addEventListener('click', ev => {
    const tab = ev.target.closest('[data-tab]');
    if (tab) selectTab(tab.dataset.tab);
  });
  by('inspector-tabs').addEventListener('keydown', ev => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(ev.key)) return;
    ev.preventDefault();
    selectTab(ev.key === 'Home' ? 'edit' : ev.key === 'End' ? 'fx' : state.tab === 'edit' ? 'fx' : 'edit', {focus:true});
  });
  by('fx-list').innerHTML = fx.map(effect => '<button type="button" data-effect="' + effect.id + '" aria-pressed="false">' +
      glyph(effect.icon) + effect.name + '</button>').join('');
  by('fx-list').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-effect]');
    if (!btn) return;
    pickEffect(state.effect === btn.dataset.effect ? null : btn.dataset.effect);
  });
  function pickEffect(id) {
    if(state.effect!==id) playSound('select');
    state.effect = id;
    $$('#fx-list [data-effect]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.effect === id)));
    renderEffect();
  }
  function renderEffect() {
    const panel = by('fx-setting');
    const active = fx.find(effect => effect.id === state.effect);
    panel.hidden = !active;
    if (!active) return;
    const control = (key,label,min,max,step,value,format) => {
      const val = state.values[state.selected]?.[key] ?? value;
      return '<div class="slider-row"><label for="' + key + '">' + label + '</label><output for="' + key + '">' + format(val) +
        '</output><input type="range" id="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '"></div>';
    };
    panel.innerHTML = '<p>' + active.note + '</p>' + control('fx-' + active.id,active.label,active.min,active.max,active.step,active.value,active.format) +
      (active.id === 'speed' ? control('fx-pitch','音高',-12,12,1,0,v => v + ' 半音') : '')+(active.id==='envelope'?'':'<button id="fx-apply" type="button" class="button secondary fx-apply">套用效果</button>');
    by('fx-apply')?.addEventListener('click',e=>applyEffect(e.currentTarget));
    $$('input',panel).forEach(input => input.addEventListener('input', () => {
      const value = input.valueAsNumber;
      if(!state.selected)return;saveClean=false;reportCutter();
      (state.values[state.selected] ??= {})[input.id] = value;
      input.previousElementSibling.textContent = input.id === 'fx-pitch' ? value + ' 半音' : active.format(value);
    }));
  }

  const timeline=by('timeline-grid'), scroll=by('timeline-scroll'), ruler=by('ruler'), playhead=by('playhead');
  const toolHint=by('edit-hint'), toolHintText=by('edit-hint-text');
  const marker=by('edit-marker'), markerLabel=by('edit-marker-label'), gapInput=by('gap-before');
  const past=[], future=[];
  let axisEnd=0, scaleBase=1200, unit=0, gesture=null, edgeScroll=0, hintTimer=0, scrubbing=null;
  let last=0, playRaf=0;
  const timeTick=tick=>time(tick/100);
  const labelGap=tick=>(tick/100).toFixed(2)+' 秒';
  const getClip=id=>clips.find(clip=>clip.id===id);
  const laneOf=kind=>by(kind==='voice'?'lane-voice':'lane-back');
  const clipButton=id=>$$('.clip',timeline).find(button=>button.dataset.id===id);
  const world=x=>(x-timeline.getBoundingClientRect().left)/unit;
  const projectEnd=()=>model.lastEnd(clips)/100;
  const defaultHint=()=>state.tool==='cut'
    ? '切開模式：喺片段上點一下；按 V 或 Esc 返回移動。'
    : '拖動片段安排留白；同軌片段唔會重疊。';
  function hint(text=defaultHint(),tone='',hold=false){
    clearTimeout(hintTimer);
    toolHintText.textContent=text;
    toolHint.dataset.feedback=tone;
    if(hold) hintTimer=setTimeout(()=>hint(),2200);
  }
  function showMarker(at,kind,title,mode='cut'){
    if(!kind){marker.hidden=true;return;}
    const position=at*unit;
    const viewport=scroll.getBoundingClientRect();
    const sceneX=timeline.getBoundingClientRect().left+position;
    marker.style.left=position+'px';
    marker.style.top=(laneOf(kind).getBoundingClientRect().top-timeline.getBoundingClientRect().top)+'px';
    marker.style.height=laneOf(kind).offsetHeight+'px';
    marker.dataset.side=sceneX-viewport.left<112?'right':'left';
    marker.dataset.state=mode;
    markerLabel.textContent=title;
    marker.hidden=false;
  }
  function refreshGap(clip){
    const near=model.neighbors(clips,clip.id,clip.kind,clip.start,clip.end);
    by('gap-before-label').textContent=near.previous?'前段留白':'開頭留白';
    gapInput.max=((near.next?.start??model.MAX_END)-model.len(clip)-(near.previous?.end??0))/100;
    gapInput.value=(near.before/100).toFixed(2);
    gapInput.removeAttribute('aria-invalid');
    by('gap-after').textContent=near.after===null?'最後一段 · 後方可留空':'後方留白：'+labelGap(near.after);
  }
  function paintPosition(node,start,end){
    node.style.setProperty('--from',(start*unit).toFixed(3)+'px');
    node.style.setProperty('--length',((end-start)*unit).toFixed(3)+'px');
  }
  const major=()=>scaleBase<=1200?100:scaleBase<=2400?300:600;
  const rulerEnd=end=>Math.max(scaleBase,Math.ceil((end+major())/major())*major());
  function fitScale(){const n=model.lastEnd(clips);scaleBase=n<=500?600:n<=1000?1200:n<=2100?2400:Math.max(4200,Math.ceil((n+600)/600)*600);resizeTimeline(true);}
  function paintAxis(end,force=false){
    if(end===axisEnd&&!force) return;
    axisEnd=end;
    timeline.style.width=(unit*axisEnd).toFixed(3)+'px';
    timeline.style.setProperty('--minor',(100*unit).toFixed(3)+'px');
    timeline.style.setProperty('--major',(major()*unit).toFixed(3)+'px');
    ruler.setAttribute('aria-valuemax',axisEnd/100);
    const ticks=document.createDocumentFragment();
    for(let n=0;n<=axisEnd;n+=major()){
      const mark=document.createElement('span');
      mark.className='ruler-tick';
      mark.style.left=(n*unit).toFixed(3)+'px';
      mark.textContent=timeTick(n).slice(0,5);
      mark.setAttribute('aria-hidden','true');
      ticks.append(mark);
    }
    ruler.replaceChildren(ticks);
    setAt(state.at);
  }
  function paintClips(focusId=null){
    if(!focusId&&document.activeElement?.classList.contains('clip')) focusId=document.activeElement.dataset.id;
    for(const kind of ['voice','back']){
      const fragment=document.createDocumentFragment();
      for(const empty of model.gaps(clips,kind)){
        const x=document.createElement('span');
        x.className='gap-zone';
        x.setAttribute('aria-hidden','true');
        x.dataset.start=empty.start;
        x.dataset.ticks=empty.end-empty.start;
        paintPosition(x,empty.start,empty.end);
        if((empty.end-empty.start)*unit>=35){
          const num=document.createElement('span');
          num.textContent=((empty.end-empty.start)/100).toFixed(2)+' s';
          x.append(num);
        }
        fragment.append(x);
      }
      for(const clip of model.sorted(clips,kind)){
        const button=document.createElement('button');
        button.type='button';
        button.className='clip';
        for(const [key,value] of Object.entries({id:clip.id,kind:clip.kind,start:clip.start/100,from:clip.start,to:clip.end,source:clip.sourceId,in:clip.sourceIn,out:clip.sourceOut})) button.dataset[key]=value;
        paintPosition(button,clip.start,clip.end);
        button.setAttribute('aria-pressed',String(clip.id===state.selected));
        button.setAttribute('aria-label',clip.name+'，'+timeTick(clip.start)+' 至 '+timeTick(clip.end));
        button.innerHTML='<span class="clip-title"><strong>'+escapeText(clip.name)+'</strong><small>'+timeTick(model.len(clip))+'</small></span>'+
          '<span class="clip-wave">'+clipWave(clip)+'</span>';
        fragment.append(button);
      }
      laneOf(kind).replaceChildren(fragment);
    }
    if(focusId) (clipButton(focusId)||clipButton(state.selected))?.focus({preventScroll:true});
  }
  function renderLayout(focusId=null){
    paintAxis(rulerEnd(model.lastEnd(clips)));
    by('time-end').textContent=time(projectEnd());
    paintClips(focusId);
    selectClip(state.selected,false);
    syncHistory();
  }
  function resizeTimeline(force=false){
    if(gesture?.dragging) return;
    const available=Math.max(scroll.clientWidth,360);
    const next=available/scaleBase*state.zoom;
    if(Math.abs(unit-next)<.00001&&!force) return;
    const center=unit>0?(scroll.scrollLeft+scroll.clientWidth*.42)/unit:null;
    unit=next;
    paintAxis(rulerEnd(model.lastEnd(clips)),true);
    paintClips();
    if(center!==null) scroll.scrollLeft=Math.max(0,center*unit-scroll.clientWidth*.42);
  }
  function setAt(value,follow=false){
    state.at=clamp(value,0,axisEnd/100);
    const shown=time(state.at), offset=state.at*unit*100;
    playhead.style.left='clamp(1px,'+offset.toFixed(3)+'px,calc(100% - 1px))';
    by('time-current').textContent=shown;
    ruler.setAttribute('aria-valuenow',state.at.toFixed(2));
    ruler.setAttribute('aria-valuetext',shown);
    if(follow&&scroll.scrollWidth>scroll.clientWidth&&
       (offset<scroll.scrollLeft+5||offset>scroll.scrollLeft+scroll.clientWidth-12)) scroll.scrollLeft=offset-22;
  }

  function take(){return {clips,values:structuredClone(state.values),selected:state.selected,at:state.at};}
  function saveEdit(){
    saveClean=false;reportCutter();
    past.push(take());
    if(past.length>80) past.shift();
    future.length=0;
  }
  function syncHistory(){
    by('edit-undo').disabled=!past.length;
    by('edit-redo').disabled=!future.length;
  }
  function goHistory(forward){
    const from=forward?future:past, to=forward?past:future;
    if(!from.length||mediaTask||busy()) return;
    saveClean=false;reportCutter();
    to.push(take());
    const entry=from.pop();
    setPlaying(false);
    clips=entry.clips;state.values=entry.values;state.selected=entry.selected;state.at=entry.at;
    renderLayout();
    setAt(entry.at,true);
    playSound('undo');
    const message=forward?'已重做剪接。':'已復原剪接。';
    hint(message,'hold',true);announce(message);
  }
  function failEdit(reason){
    const text=reason==='edge'?'切點太近邊緣；兩邊至少要有 0.12 秒。':
      reason==='lane'?'片段只可以喺原本音軌移動。':
      reason==='overlap'?'位置重疊，已保留原位；請揀空白位置。':'超出時間軸可用位置。';
    hint(text,'invalid',true);announce(text);playSound('warn');
  }
  function cutAt(id,at,focus=false){
    if(mediaTask||busy())return false;
    const newId='P'+(state.serial+1);
    const result=model.cut(clips,id,at,newId);
    if(!result.ok){failEdit(result.reason);return false;}
    setPlaying(false);
    saveEdit();
    const values=state.values[id]||{};
    state.values[result.right.id]={...values,fadeIn:0};
    state.values[id]={...values,fadeOut:0};
    state.serial++;
    clips=result.list;
    state.selected=result.right.id;
    marker.hidden=true;
    renderLayout(focus?state.selected:null);
    setAt(at/100,true);
    const msg='已在 '+timeTick(at)+' 切開；兩段可以各自移動。';
    hint(msg,'hold',true);announce(msg);playSound('cut');
    return true;
  }
  function moveTo(id,target,focus=false){
    if(!target.ok){failEdit(target.reason);return false;}
    const result=model.move(clips,id,target);
    if(!result.ok){failEdit(result.reason);return false;}
    if(!result.changed){selectClip(id,false);return true;}
    setPlaying(false);
    saveEdit();
    clips=result.list;
    state.selected=id;
    renderLayout(focus?id:null);
    const msg='已移動至 '+timeTick(result.clip.start)+' · 前方留白 '+labelGap(target.before);
    hint(msg,'hold',true);announce(msg);playSound('drop');
    return true;
  }
  function applyGap(){
    const clip=getClip(state.selected);
    if(!clip||mediaTask||busy())return;
    const value=gapInput.valueAsNumber;
    if(!Number.isFinite(value)||value<0){
      gapInput.setAttribute('aria-invalid','true');failEdit('bounds');return;
    }
    const target=model.planGap(clips,clip.id,Math.round(value*100));
    if(!target.ok){gapInput.setAttribute('aria-invalid','true');failEdit(target.reason);return;}
    gapInput.removeAttribute('aria-invalid');
    moveTo(clip.id,target);
  }
  gapInput.addEventListener('change',applyGap);
  gapInput.addEventListener('input',()=>gapInput.removeAttribute('aria-invalid'));
  gapInput.addEventListener('keydown',ev=>{
    if(ev.key==='Enter'){ev.preventDefault();applyGap();}
    else if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();refreshGap(getClip(state.selected));hint();}
  });
  function editSelection(action,keepFocus=false){
    const c=getClip(state.selected);if(!c||mediaTask||busy())return;
    const at=Math.round(state.at*100);let next=null;
    if(action!=='remove'){
      if(!model.canCut(c,at)){failEdit('edge');return;}
      const offset=c.sourceIn+at-c.start;
      next=action==='left'?{...c,start:at,sourceIn:offset}:{...c,end:at,sourceOut:offset};
    }
    setPlaying(false);saveEdit();clips=clips.flatMap(row=>row.id!==c.id?[row]:next?[next]:[]);
    if(!next)state.selected=clips[0]?.id||'';
    renderLayout(keepFocus&&state.selected?state.selected:null);
    if(keepFocus&&!state.selected)ruler.focus({preventScroll:true});
    tell(next?'已裁剪所選片段。':'已移除片段，保留空位；可以復原。');playSound(next?'cut':'drop');
  }
  function copyClip(){
    const clip=getClip(state.selected);
    if(!clip||gesture)return false;
    // Source audio is immutable for a project. Store just the clip and its settings,
    // not a second AudioBuffer, and keep the system text clipboard untouched.
    clipClipboard={clip:{...clip},values:structuredClone(state.values[clip.id]||{})};
    pasteTrack=clip.kind;by('paste-clip').disabled=false;
    tell('已複製「'+clip.name+'」。揀時間軸位置，再按 Ctrl+V。');playSound('select');
    return true;
  }
  function pasteClip(keepFocus=false){
    if(!clipClipboard||gesture||mediaTask||busy())return false;
    const {clip,values}=clipClipboard;
    if(!sources.has(clip.sourceId)){clipClipboard=null;by('paste-clip').disabled=true;return false;}
    const kind=pasteTrack||getClip(state.selected)?.kind||clip.kind;
    const result=model.duplicateAt(clips,clip,Math.round(state.at*100),'P'+(state.serial+1),kind);
    if(!result.ok){tell('播放頭之後未有足夠空位；可移前播放頭或另外揀一條軌。');playSound('warn');return false;}
    setPlaying(false);saveEdit();state.serial++;
    state.values[result.clip.id]=structuredClone(values);
    clips=result.list;state.selected=result.clip.id;pasteTrack=kind;
    renderLayout(keepFocus?state.selected:null);setAt(result.clip.start/100,true);
    tell('已貼上至'+(kind==='back'?'背景軌':'對白軌')+' '+time(result.clip.start/100)+(result.shifted?'（順延至首個空位）':'')+'。可按 Ctrl+Z 復原。');
    playSound('drop');return true;
  }
  by('copy-clip').addEventListener('click',copyClip);
  by('paste-clip').addEventListener('click',()=>pasteClip());
  by('trim-left').addEventListener('click',()=>editSelection('left'));
  by('trim-right').addEventListener('click',()=>editSelection('right'));
  by('remove-clip').addEventListener('click',()=>editSelection('remove'));
  by('edit-undo').addEventListener('click',()=>goHistory(false));
  by('edit-redo').addEventListener('click',()=>goHistory(true));

  function setTool(tool,focus=false){
    if(!['move','cut'].includes(tool)) return;
    if(gesture) finishGesture();
    const changed=state.tool!==tool;
    state.tool=tool;timeline.dataset.tool=tool;marker.hidden=true;
    $$('[data-edit-mode]').forEach(button=>{
      const active=button.dataset.editMode===tool;
      button.setAttribute('aria-pressed',String(active));
      if(focus&&active) button.focus({preventScroll:true});
    });
    hint();
    if(changed){playSound('tool');announce(defaultHint());}
  }
  $$('[data-edit-mode]').forEach(btn=>btn.addEventListener('click',()=>setTool(btn.dataset.editMode)));
  by('snap').addEventListener('click',()=>{
    state.snap=!state.snap;
    by('snap').setAttribute('aria-pressed',String(state.snap));
    const text=state.snap?'已開啟吸附；按住 Shift 可暫停。':'吸附已關閉，可以自由微調位置。';
    hint(text,'hold',true);announce(text);playSound('select');
  });

  function drawCutHover(x,button){
    if(!button){marker.hidden=true;return;}
    const clip=getClip(button.dataset.id), at=Math.round(world(x));
    if(!clip) return;
    const valid=model.canCut(clip,at);
    showMarker(at,clip.kind,valid?timeTick(at):'位置太近邊緣',valid?'cut':'invalid');
  }
  function beginDrag(g){
    g.dragging=true;
    setPlaying(false);
    selectClip(g.clip.id,false);
    g.button.classList.add('is-moving');
    timeline.dataset.drag='true';
    g.origin=document.createElement('span');
    g.origin.className='clip-origin';
    g.origin.setAttribute('aria-hidden','true');
    paintPosition(g.origin,g.clip.start,g.clip.end);
    laneOf(g.clip.kind).prepend(g.origin);
  }
  function updateDrag(g){
    const track=laneOf(g.clip.kind).getBoundingClientRect();
    const sameLane=g.y>track.top-12&&g.y<track.bottom+12;
    const candidate=model.plan(clips,g.clip.id,world(g.x)-g.grab,
      {snap:state.snap&&!g.shift?Math.min(65,Math.max(1,Math.round(8/unit))):0,playhead:Math.round(state.at*100)});
    g.target=sameLane?candidate:{...candidate,ok:false,reason:'lane'};
    paintAxis(Math.max(axisEnd,rulerEnd(candidate.end)));
    paintPosition(g.button,candidate.at,candidate.end);
    g.button.classList.toggle('is-invalid',!g.target.ok);
    if(!g.target.ok){
      const text=g.target.reason==='lane'?'只可以拖喺同一條軌':'重疊 · 放開會返原位';
      showMarker(candidate.at,g.clip.kind,text,'invalid');
      hint(text,'invalid');
    } else {
      const after=candidate.after===null?'':' · 後方 '+labelGap(candidate.after);
      const title=candidate.snapMark===null?timeTick(candidate.at):'吸附 '+timeTick(candidate.snapMark);
      showMarker(candidate.snapMark??candidate.at,g.clip.kind,title,candidate.snapMark===null?'cut':'snap');
      hint('前方 '+labelGap(candidate.before)+after,'hold');
    }
  }
  function runEdgeScroll(){
    if(edgeScroll||!gesture?.dragging) return;
    const step=()=>{
      edgeScroll=0;
      const g=gesture;
      if(!g?.dragging) return;
      const rect=scroll.getBoundingClientRect();
      const margin=24;
      const velocity=g.x<rect.left+margin?-(rect.left+margin-g.x):g.x>rect.right-margin?g.x-(rect.right-margin):0;
      if(Math.abs(velocity)<1) return;
      const before=scroll.scrollLeft;
      scroll.scrollLeft+=clamp(velocity*.31,-16,16);
      if(scroll.scrollLeft!==before) updateDrag(g);
      if(scroll.scrollLeft!==before) edgeScroll=requestAnimationFrame(step);
    };
    edgeScroll=requestAnimationFrame(step);
  }
  function finishGesture(keepExtent=false){
    const g=gesture;
    if(!g) return null;
    gesture=null;
    cancelAnimationFrame(edgeScroll);edgeScroll=0;
    if(timeline.hasPointerCapture(g.pointer)) timeline.releasePointerCapture(g.pointer);
    if(g.dragging){
      g.button.classList.remove('is-moving','is-invalid');
      paintPosition(g.button,g.clip.start,g.clip.end);
      g.origin?.remove();
      delete timeline.dataset.drag;
      if(!keepExtent) paintAxis(rulerEnd(model.lastEnd(clips)));
    }
    marker.hidden=true;
    hint();
    return g;
  }
  timeline.addEventListener('pointerdown',ev=>{
    if(!ev.isPrimary||ev.button!==0||gesture||mediaTask||busy()||ev.target.closest('#ruler')) return;
    const button=ev.target.closest('.clip');
    if(!button){
      const lane=ev.target.closest('.lane');
      if(lane){pasteTrack=lane.dataset.trackZone;setAt(world(ev.clientX)/100);ruler.focus({preventScroll:true});}
      return;
    }
    const clip=getClip(button.dataset.id);pasteTrack=clip.kind;
    gesture={pointer:ev.pointerId,tool:state.tool,clip,button,x0:ev.clientX,y0:ev.clientY,
      x:ev.clientX,y:ev.clientY,shift:ev.shiftKey,grab:world(ev.clientX)-clip.start,dragging:false};
    timeline.setPointerCapture(ev.pointerId);
  });
  timeline.addEventListener('pointermove',ev=>{
    const g=gesture;
    if(g&&g.pointer===ev.pointerId){
      g.x=ev.clientX;g.y=ev.clientY;g.shift=ev.shiftKey;
      if(g.tool==='cut'){drawCutHover(g.x,g.button);return;}
      if(!g.dragging&&Math.hypot(g.x-g.x0,g.y-g.y0)>=5) beginDrag(g);
      if(g.dragging){updateDrag(g);runEdgeScroll();}
    } else if(state.tool==='cut'&&ev.pointerType!=='touch') drawCutHover(ev.clientX,ev.target.closest('.clip'));
  });
  timeline.addEventListener('pointerleave',()=>{if(!gesture)marker.hidden=true;});
  timeline.addEventListener('pointerup',ev=>{
    const g=gesture;
    if(!g||g.pointer!==ev.pointerId) return;
    if(g.dragging){
      g.x=ev.clientX;g.y=ev.clientY;g.shift=ev.shiftKey;updateDrag(g);
      const target=g.target;finishGesture(target.ok);
      moveTo(g.clip.id,target,true);
      return;
    }
    const at=Math.round(world(ev.clientX));
    const stayed=Math.hypot(ev.clientX-g.x0,ev.clientY-g.y0)<9;
    finishGesture();
    if(!stayed) return;
    if(g.tool==='cut') cutAt(g.clip.id,at,true);
    else {g.button.focus({preventScroll:true});selectClip(g.clip.id);}
  });
  timeline.addEventListener('pointercancel',ev=>{if(gesture?.pointer===ev.pointerId)finishGesture();});
  timeline.addEventListener('lostpointercapture',ev=>{if(gesture?.pointer===ev.pointerId)finishGesture();});
  timeline.addEventListener('click',ev=>{
    const button=ev.target.closest('.clip');
    if(!button||ev.detail!==0) return;
    if(state.tool==='cut') cutAt(button.dataset.id,Math.round(state.at*100),true);
    else selectClip(button.dataset.id);
  });
  timeline.addEventListener('keydown',ev=>{
    const button=ev.target.closest('.clip');
    if(mediaTask||busy()||state.tool!=='move'||!button||!['ArrowLeft','ArrowRight'].includes(ev.key))return;
    ev.preventDefault();
    const clip=getClip(button.dataset.id), delta=(ev.key==='ArrowLeft'?-1:1)*(ev.shiftKey?1:10);
    moveTo(clip.id,model.plan(clips,clip.id,clip.start+delta,{exact:true}),true);
  });
  function handleEditKeys(ev){
    const target=ev.target instanceof Element?ev.target:null;
    if(!cutterActive||ev.defaultPrevented||ev.isComposing||target?.closest('input,select,textarea,audio,video,[role=textbox],[contenteditable]:not([contenteditable=false])')) return false;
    const noModifiers=!ev.ctrlKey&&!ev.metaKey&&!ev.altKey&&!ev.shiftKey;
    if((ev.code==='Space'||ev.key===' ')&&noModifiers&&
        !target?.closest('button:not(.clip):not(#play),a,[role=button]:not(.clip),[data-text-entry]')){
      ev.preventDefault();if(!ev.repeat)togglePlay();return true;
    }
    if(ev.key==='Escape'&&gesture){ev.preventDefault();finishGesture();return true;}
    if(ev.key==='Escape'&&state.tool==='cut'){ev.preventDefault();setTool('move');return true;}
    if((ev.key==='Delete'||ev.key==='Backspace')&&noModifiers&&getClip(state.selected)){
      ev.preventDefault();if(!ev.repeat&&!gesture)editSelection('remove',!!target?.closest('.clip'));return true;
    }
    const key=ev.key.toLowerCase(), shortcut=(ev.ctrlKey||ev.metaKey)&&!ev.altKey;
    if(shortcut&&!ev.shiftKey&&key==='c'&&getClip(state.selected)&&!getSelection()?.toString()){
      ev.preventDefault();if(!ev.repeat)copyClip();return true;
    }
    if(shortcut&&!ev.shiftKey&&key==='v'&&clipClipboard){
      ev.preventDefault();if(!ev.repeat)pasteClip(!!target?.closest('.clip,#ruler'));return true;
    }
    if(shortcut&&['z','y'].includes(key)){
      ev.preventDefault();goHistory(ev.key.toLowerCase()==='y'||ev.shiftKey);return true;
    }
    if(!ev.ctrlKey&&!ev.metaKey&&!ev.altKey&&['c','v'].includes(ev.key.toLowerCase())){
      ev.preventDefault();setTool(ev.key.toLowerCase()==='c'?'cut':'move');return true;
    }
    return false;
  }

  ruler.addEventListener('pointerdown',ev=>{
    if(ev.button!==0) return;
    setPlaying(false);
    ruler.setPointerCapture(ev.pointerId);scrubbing=ev.pointerId;
    setAt(world(ev.clientX)/100);
  });
  ruler.addEventListener('pointermove',ev=>{if(ev.pointerId===scrubbing)setAt(world(ev.clientX)/100);});
  ruler.addEventListener('lostpointercapture',()=>{scrubbing=null;});
  ruler.addEventListener('keydown',ev=>{
    const steps={ArrowLeft:state.at-.25,ArrowDown:state.at-.25,ArrowRight:state.at+.25,ArrowUp:state.at+.25,
      Home:0,End:projectEnd(),PageUp:state.at+3,PageDown:state.at-3};
    if(!(ev.key in steps)) return;
    ev.preventDefault();setPlaying(false);setAt(steps[ev.key],true);
  });
  let playSequence=0;
  function tick(){
    if(!state.playing)return;
    const end=projectEnd();setAt(Math.min(end,last+Math.max(0,Media.clock()-playStart)),true);
    if(state.at>=end)setPlaying(false);else playRaf=requestAnimationFrame(tick);
  }
  let playStart=0;
  function setPlaying(flag){
    if(state.playing===flag||flag&&(!clips.length||mediaTask||!allowSound||!cutterActive))return;
    state.playing=flag;const stamp=++playSequence;
    const play=by('play');play.setAttribute('aria-pressed',String(flag));
    play.setAttribute('aria-label',flag?'暫停試聽':'試聽');setIcon($('i',play),flag?'pause':'play');
    cancelAnimationFrame(playRaf);Media.stop();
    if(flag){
      if(state.at>=projectEnd())setAt(0,true);
      last=state.at;
      Media.play(sources,Media.select(clips,state.muted,state.solo,'mix'),state.values,last,()=>stamp===playSequence).then(start=>{
        if(stamp===playSequence){playStart=start;playRaf=requestAnimationFrame(tick);}
      }).catch(e=>{setPlaying(false);tell(e.message);});
    }
  }
  function togglePlay(){setPlaying(!state.playing);playSound('tap');}
  by('play').addEventListener('click',togglePlay);
  by('restart').addEventListener('click',()=>{setPlaying(false);setAt(0,true);playSound('tap');});
  function zoomTo(value){
    state.zoom=clamp(Math.round(value*100)/100,1,2.5);
    by('zoom-value').textContent=Math.round(state.zoom*100)+'%';
    by('zoom-out').disabled=state.zoom===1;
    by('zoom-in').disabled=state.zoom===2.5;
    if(value===1&&clips.length)fitScale();else resizeTimeline();
    setAt(state.at,true);
  }
  by('zoom-out').addEventListener('click',()=>{zoomTo(state.zoom-.25);playSound('tap');});
  by('zoom-in').addEventListener('click',()=>{zoomTo(state.zoom+.25);playSound('tap');});
  by('zoom-reset').addEventListener('click',()=>{zoomTo(1);playSound('tap');});
  $$('[data-track-option]').forEach(btn=>btn.addEventListener('click',()=>{
    const {track,trackOption}=btn.dataset, map=trackOption==='mute'?state.muted:state.solo;
    const resume=state.playing;setPlaying(false);map[track]=!map[track];if(resume)setPlaying(true);
    btn.setAttribute('aria-pressed',String(map[track]));
    const solo=Object.values(state.solo).some(Boolean);
    $$('[data-track-zone]').forEach(lane=>{
      const id=lane.dataset.trackZone;
      lane.classList.toggle('is-dimmed',state.muted[id]||(solo&&!state.solo[id]));
    });
    playSound('select');
  }));
  resizeTimeline(true);
  renderLayout();
  setTool('move');
  zoomTo(1);
  new ResizeObserver(()=>resizeTimeline()).observe(scroll);

  const divider = by('divider'), body = by('bench-body');
  let resizeDrag = null;
  const asideWidth = () => by('inspector').getBoundingClientRect().width;
  function resizeAside(px) {
    px = clamp(Math.round(px),246,365);
    body.style.setProperty('--aside', px + 'px');
    divider.setAttribute('aria-valuenow',px);
  }
  divider.addEventListener('pointerdown', ev => {
    if (ev.button !== 0) return;
    resizeDrag = {id:ev.pointerId,x:ev.clientX,w:asideWidth()};
    divider.setPointerCapture(ev.pointerId);
  });
  divider.addEventListener('pointermove', ev => {
    if (resizeDrag?.id === ev.pointerId) resizeAside(resizeDrag.w + ev.clientX - resizeDrag.x);
  });
  divider.addEventListener('lostpointercapture', () => { resizeDrag = null; });
  divider.addEventListener('keydown', ev => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(ev.key)) return;
    ev.preventDefault();
    resizeAside(ev.key === 'Home' ? 246 : ev.key === 'End' ? 365 : asideWidth() + (ev.key === 'ArrowLeft' ? -8 : 8));
  });

  const motion = by('motion'), heroArt = by('hero-art'), dock = by('dock'), dockPill = by('dock-pill');
  const dockCluster = by('dock-cluster'), dockRow = by('dock-row'), dockGrid = by('dock-grid'), dockToggle = by('tools-open');
  const pop = by('popover'), popSurface = by('pop-surface'), popInner = by('pop-inner'), island = by('island'), islandInner = by('island-inner');
  const jobButton = by('job-open'), jobIcon = $('.job-indicator i',jobButton), draftButton = by('draft-open');
  const themes = {
    warm:{short:'溫暖',name:'溫暖模式',icon:'sun'},
    dark:{short:'黑夜',name:'黑夜模式',icon:'moon'},
    minimal:{short:'簡潔',name:'簡潔模式',icon:'simple'}
  };
  const themeOf = () => document.documentElement.dataset.theme;
  let openPop = null, popAnim = null, popShadow = null, openIsland = null, islandAnim = null, mutedAnchor = null;
  let dockExpanded = false, themeChange = null;
  let draftMode = 'idle', draftAt = null, draftTimer = 0, jobTimer = 0;
  const prefersLess = () => reduces();
  function syncTheme() {
    const theme = themes[themeOf()] || themes.warm;
    if(!by('theme-open'))return;
    setIcon(by('theme-icon'),theme.icon);
    by('theme-name').textContent = theme.short;
    by('theme-open').setAttribute('aria-label','主題：' + theme.name);
  }
  function switchTheme(id) {
    if (!Object.hasOwn(themes,id)) return;
    const from = themeOf();
    closePopover(true,true);
    if (id === from) return;
    const setTheme = () => {
      const root = document.documentElement;
      root.dataset.themeSwitch = '';
      root.dataset.theme = id;
      syncTheme();
      requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.themeSwitch));
      try { localStorage.setItem('timbredeck.audio-cutter.v4.theme',id); } catch {}
      announce('已切換至' + themes[id].name + '。');playSound('select');
    };
    if (!prefersLess() && 'startViewTransition' in document && document.visibilityState === 'visible') {
      themeChange?.skipTransition();
      const change = document.startViewTransition(setTheme);
      themeChange = change;
      change.finished.catch(() => {}).finally(() => { if (themeChange === change) themeChange = null; });
    } else setTheme();
  }

  function syncMotion() {
    const less = prefersLess();
    motion.setAttribute('aria-pressed',String(less));
    motion.dataset.tooltipAnchor = less ? '動效已減少；按此恢復' : '減少動效';
    motion.removeAttribute('title');
    if (less) {
      resetDecor();
      heroArt.style.removeProperty('--hero-shift');
      themeChange?.skipTransition();
      [popAnim,popShadow,islandAnim].filter(Boolean).forEach(a => { if (a.playState === 'running') a.finish(); });
      $$('.island-body,.task-card,.num-window>span').forEach(el => el.getAnimations().forEach(a => a.cancel()));
    }
  }
  motion.addEventListener('click', () => {
    document.documentElement.dataset.motion = prefersLess() ? 'full' : 'less';
    syncMotion();
    announce(prefersLess() ? '已減少介面動效。' : '已恢復介面動效。');playSound('tap');
  });
  motionQuery.addEventListener('change',syncMotion);
  function resetPull(btn) { btn.style.removeProperty('--pull-x');btn.style.removeProperty('--pull-y'); }
  function resetDecor() {
    heroArt.style.setProperty('--rx','0deg');
    heroArt.style.setProperty('--ry','0deg');
    $$('.dock-item').forEach(el => { el.style.removeProperty('--lift');el.style.removeProperty('--scale'); });
    dock.style.removeProperty('--shine-x');
    dock.style.removeProperty('--shine-y');
    $$('[data-pull]').forEach(resetPull);
  }
  $$('[data-pull]').forEach(btn => {
    btn.addEventListener('pointermove',ev => {
      if (prefersLess() || !hoverQuery.matches) return;
      const r = btn.getBoundingClientRect();
      btn.style.setProperty('--pull-x',clamp((ev.clientX-r.left-r.width/2)*.066,-3.5,3.5)+'px');
      btn.style.setProperty('--pull-y',clamp((ev.clientY-r.top-r.height/2)*.14,-2,2)+'px');
    });
    btn.addEventListener('pointerleave',() => resetPull(btn));
  });
  heroArt.addEventListener('pointermove',ev => {
    if (prefersLess() || !hoverQuery.matches) return;
    const r = heroArt.getBoundingClientRect(), x = (ev.clientX-r.left)/r.width, y = (ev.clientY-r.top)/r.height;
    heroArt.style.setProperty('--mx',x*100+'%');
    heroArt.style.setProperty('--my',y*100+'%');
    heroArt.style.setProperty('--rx',(.5-y)*6+'deg');
    heroArt.style.setProperty('--ry',(x-.5)*8+'deg');
  });
  heroArt.addEventListener('pointerleave',resetDecor);
  let scrollTick = 0;
  window.addEventListener('scroll',() => {
    if (scrollTick || prefersLess() || narrow.matches) return;
    scrollTick = requestAnimationFrame(() => {
      scrollTick = 0;
      heroArt.style.setProperty('--hero-shift',Math.min(15,window.scrollY*.115)+'px');
    });
  },{passive:true});
  dock.addEventListener('pointermove',ev => {
    if (prefersLess() || !hoverQuery.matches) return;
    const area = dock.getBoundingClientRect();
    dock.style.setProperty('--shine-x',(ev.clientX-area.left)/area.width*100+'%');
    dock.style.setProperty('--shine-y',(ev.clientY-area.top)/area.height*100+'%');
    if (dockExpanded) return;
    $$('[data-dock]',dockRow).forEach(btn => {
      const r = btn.getBoundingClientRect(), f = Math.max(0,1-Math.abs(ev.clientX-(r.left+r.width/2))/76);
      btn.style.setProperty('--lift',-3.8*f+'px');
      btn.style.setProperty('--scale',1+.23*f);
    });
  });
  dock.addEventListener('pointerleave',resetDecor);
  function refreshDock() {
    const active = openPop?.trigger?.dataset.dock === 'layers' ? 'layers' : state.tab;
    $$('[data-dock]',dockRow).forEach(tile => tile.setAttribute('aria-pressed',String(tile.dataset.dock === active)));
    const tile = $('[data-dock='+active+']',dockRow);
    dockPill.style.width = tile.offsetWidth+'px';
    dockPill.style.transform = 'translateX('+tile.offsetLeft+'px)';
  }
  function setDock(open,{focus=false,restore=false}={}) {
    if (dockExpanded === open) return;
    dockExpanded = open;
    dockCluster.classList.toggle('is-expanded',open);
    dockToggle.setAttribute('aria-expanded',String(open));
    dockToggle.setAttribute('aria-label',open?'收合更多工具':'更多工具');
    dockToggle.title = open?'收合更多工具':'更多工具';
    dockRow.inert = open;dockGrid.inert = !open;
    resetDecor();
    if (open && focus) $('button',dockGrid).focus({preventScroll:true});
    if (!open && restore) dockToggle.focus({preventScroll:true});
    if(open||restore) playSound(open?'open':'close');
  }
  dockToggle.addEventListener('click', () => {
    if (!dockExpanded) { closePopover(false,true);closeIsland(false,true); }
    setDock(!dockExpanded,{focus:true,restore:true});
  });
  dockGrid.addEventListener('keydown',ev => {
    const a = $$('[data-tool]',dockGrid), i = a.indexOf(ev.target);
    if (i < 0 || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(ev.key)) return;
    ev.preventDefault();
    const shift = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-3,ArrowDown:3};
    a[ev.key === 'Home' ? 0 : ev.key === 'End' ? a.length-1 : (i+shift[ev.key]+a.length)%a.length].focus();
  });
  $$('[data-dock=edit],[data-dock=fx]').forEach(btn => btn.addEventListener('click', () => {
    closePopover();closeIsland();
    selectTab(btn.dataset.dock,{focus:true,reveal:true});
  }));
  dockGrid.addEventListener('click',ev => {
    const id = ev.target.closest('[data-tool]')?.dataset.tool;
    if (!id) return;
    setDock(false,{restore:true});
    if (id === 'draft') {
      draftButton.scrollIntoView({block:'nearest',behavior:'instant'});
      if (draftMode === 'saved') openSharedIsland('draft',draftButton);
      else startDraft();
    } else if (id === 'cut') {
      by('tool-cut').scrollIntoView({block:'nearest',behavior:'instant'});
      setTool('cut',true);
    } else if (id === 'fade') selectTab('edit',{focus:true,reveal:true});
    else {
      selectTab('fx',{focus:true,reveal:true});
      pickEffect(id);
    }
  });

  function syncSoundControls(){
    const button=by('sound-open'), audible=soundPrefs.enabled&&soundPrefs.volume>0;
    button.dataset.on=String(audible);
    button.title='介面音效設定'+(audible?'':'（靜音）');
    setIcon($('i',button),audible?'speaker':'speaker-off');
    const toggle=by('sound-enable'), slider=by('sound-volume'), meter=by('sound-level'), sample=by('sound-sample');
    if(toggle){toggle.setAttribute('aria-checked',String(soundPrefs.enabled));toggle.textContent=soundPrefs.enabled?'開啟':'已靜音';}
    if(slider){slider.value=Math.round(soundPrefs.volume*100);slider.disabled=!soundPrefs.enabled;}
    if(meter) meter.textContent=Math.round(soundPrefs.volume*100)+'%';
    if(sample) sample.disabled=!audible;
  }
  function setSoundPrefs(changes){
    soundPrefs=kit.normalize({...soundPrefs,...changes});
    player.update({...soundPrefs,enabled:allowSound&&studioSound&&soundPrefs.enabled});
    syncSoundControls();
    try{localStorage.setItem(soundKey,JSON.stringify(soundPrefs));}catch{}
  }
  const content = {
    sound:()=>['介面音效','只係操作提示；唔會播放或者改動片段本身。',
      '<div class="sound-setting-row"><span id="sound-enable-label">介面音效</span><button type="button" id="sound-enable" role="switch" aria-labelledby="sound-enable-label" aria-checked="true" data-do="sound-toggle">開啟</button></div>'+
      '<div class="slider-row sound-range"><label for="sound-volume">音效音量</label><output id="sound-level" for="sound-volume">28%</output><input type="range" id="sound-volume" min="0" max="100" step="1" value="28"></div>'+
      '<button type="button" class="button secondary block" id="sound-sample" data-do="sound-preview">試聽完成提示'+glyph('speaker')+'</button>'],

    import:()=>['匯入素材','揀音軌同檔案；影片只會擷取聲音。',
      '<div class="cutter-import"><label>放到 <select id="cutter-lane"><option value="voice">對白軌</option><option value="back">背景軌</option></select></label><button type="button" class="button accent block" data-do="import-files">選擇音訊或影片</button><button class="button secondary block" type="button" data-do="load-project">開啟 .tdcut 專案</button><small>WAV / MP3 / MP4 / M4A / AAC / MOV / FLAC / OGG</small></div>'],
    split:()=>['分離對白／背景','將所選對白片段交俾 UVR 5.6 · MDX-Net，兩條結果用同一個起點。',
      '<button type="button" class="button accent block" data-do="simulate-split">開始分軌'+glyph('up-right')+'</button>'],
    export:()=>['匯出剪接','保留片段之間嘅留白；原檔唔會覆蓋。',
      '<div class="cutter-form"><label>檔名<input id="cutter-export-name" value="剪接音訊"></label><label class="form-label">輸出範圍<select id="sample-export-scope"><option value="mix">雙軌混合（依靜音／獨奏設定）</option><option value="voice">只匯出對白</option><option value="back">只匯出背景</option><option value="both">分開匯出兩條音軌</option></select></label><label class="form-label">格式<select id="cutter-export-format"><option>wav</option><option>mp3</option><option>m4a</option><option>aac</option><option>flac</option><option>ogg</option></select></label><button type="button" class="button primary block" data-do="simulate-export">匯出'+glyph('up-right')+'</button></div>'],
    theme:() => ['介面主題','即時換色，保留目前選取嘅片段同播放位置。',
      '<div class="theme-grid" role="radiogroup" aria-label="介面主題">'+Object.entries(themes).map(([id,item]) => {
        const chosen = id === themeOf();
        return '<button type="button" class="theme-option" data-theme-choice="'+id+'" role="radio" aria-checked="'+chosen+'" tabindex="'+(chosen?0:-1)+'">'+
          '<span class="theme-swatch" aria-hidden="true"><span class="theme-swatch-head"></span><span class="theme-swatch-line"></span><span class="theme-swatch-line"></span></span>'+
          '<span class="theme-option-text">'+item.name+'<span class="theme-check">'+glyph('check')+'</span></span></button>';
      }).join('')+'</div>']
  };
  function placePop() {
    if (!openPop || pop.hidden) return;
    const {trigger} = openPop;
    const r = trigger.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, margin = 12, gap = 8;
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const align = trigger.dataset.dock === 'layers';
    const up = align || (r.bottom+gap+h>vh-margin && r.top-margin>vh-r.bottom);
    const left = clamp(align?r.left+(r.width-w)/2:r.right-w,margin,Math.max(margin,vw-w-margin));
    const top = clamp(up?r.top-gap-h:r.bottom+gap,margin,Math.max(margin,vh-h-margin));
    pop.style.left = Math.round(left)+'px';
    pop.style.top = Math.round(top)+'px';
    const start = clamp(r.left-left,0,Math.max(0,w-36)), width = clamp(r.width,36,w-start);
    openPop.from = 'inset('+(up?Math.max(0,h-33):0)+'px '+Math.max(0,w-start-width)+'px '+(up?0:Math.max(0,h-32))+'px '+start+'px round 10px)';
    openPop.shift = up?'translateY(6px)':'translateY(-6px)';
  }
  const popOpenClip = 'inset(0px round 17px)';
  const cssValue = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  function stopPopMotion() {
    popAnim?.cancel();popShadow?.cancel();popAnim=null;popShadow=null;
  }
  function openPopover(type,trigger,toggle=false) {
    if (!content[type]) return;
    if (openPop && openPop.trigger === trigger && toggle) {closePopover(true);return;}
    closeIsland(false,true);
    setDock(false);
    stopPopMotion();
    if (openPop) openPop.trigger.setAttribute('aria-expanded','false');
    const [title,description,panel] = content[type]();
    pop.dataset.type = type;
    popInner.innerHTML = '<div class="pop-header"><h2 id="pop-title">'+title+'</h2><button type="button" class="icon-button" data-do="dismiss" aria-label="關閉面板">'+
      glyph('close')+'</button></div><p class="pop-description">'+description+'</p>'+panel;
    openPop = {type,trigger};
    pop.hidden = false;
    trigger.setAttribute('aria-expanded','true');
    placePop();
    syncBlocked();
    syncSoundControls();
    refreshDock();
    playSound('open');
    if (!prefersLess()) {
      const timing = {duration:365,easing:'cubic-bezier(.24,.70,.27,1)'};
      popAnim = popSurface.animate([{clipPath:openPop.from,opacity:.58,transform:openPop.shift},
        {clipPath:popOpenClip,opacity:1,transform:'translateY(0)'}],timing);
      // The mask belongs to the inner surface: the wrapper always renders its shadow outside that mask.
      popShadow = pop.animate([{filter:cssValue('--drop-start')},{filter:cssValue('--drop-full')}],timing);
    }
    $(type === 'theme'?'[aria-checked=true]':'[data-do=dismiss]',pop).focus({preventScroll:true});
  }
  function closePopover(restore=false,fast=false) {
    if (!openPop) {
      if (fast) {stopPopMotion();pop.hidden=true;}
      return;
    }
    const {trigger,from,shift} = openPop;
    const current = getComputedStyle(popSurface), filter = getComputedStyle(pop).filter;
    const head = {clipPath:current.clipPath==='none'?popOpenClip:current.clipPath,opacity:current.opacity,transform:current.transform};
    openPop = null;
    trigger.setAttribute('aria-expanded','false');
    if (restore) trigger.focus({preventScroll:true});
    stopPopMotion();
    refreshDock();
    if(restore&&!fast) playSound('close');
    if (fast || prefersLess()) {pop.hidden=true;return;}
    const timing = {duration:210,easing:'cubic-bezier(.40,0,.32,1)'};
    const a = popSurface.animate([head,{clipPath:from,opacity:0,transform:shift}],timing);
    popAnim = a;
    popShadow = pop.animate([{filter},{filter:cssValue('--drop-start')}],timing);
    a.finished.then(() => { if (!openPop && popAnim===a) {pop.hidden=true;stopPopMotion();} }).catch(() => {});
  }
  $$('[data-pop]').forEach(btn => {
    btn.setAttribute('aria-haspopup','dialog');
    btn.setAttribute('aria-controls','popover');
    btn.setAttribute('aria-expanded','false');
    btn.addEventListener('click',() => openPopover(btn.dataset.pop,btn,true));
  });
  pop.addEventListener('click',ev => {
    const choice = ev.target.closest('[data-theme-choice]');
    if (choice) { switchTheme(choice.dataset.themeChoice);return; }
    const id = ev.target.closest('[data-do]')?.dataset.do;
    if (id === 'dismiss') closePopover(true);
    else if (id === 'use-demo') {closePopover(true);announce('繼續使用示範素材；未有讀取檔案。');}
    else if (id === 'import-files'){const lane=by('cutter-lane').value;selectFile(audioKinds,true,files=>{closePopover(true);importFiles(files,lane);});}
    else if (id === 'load-project')selectFile('.tdcut',false,files=>{closePopover(true);loadProject(files[0]);});
    else if (id === 'simulate-split') simulate('split');
    else if (id === 'simulate-export') simulate('export');
    else if (id === 'sound-toggle') {
      const enable=!soundPrefs.enabled;
      setSoundPrefs({enabled:enable});
      if(enable) playSound('select',{preview:true});
      announce(enable?'已開啟介面音效。':'介面音效已靜音。');
    } else if (id === 'sound-preview') playSound('complete',{preview:true});
  });
  pop.addEventListener('input',ev=>{if(ev.target.id==='sound-volume')setSoundPrefs({volume:ev.target.valueAsNumber/100});});
  pop.addEventListener('keydown',ev => {
    if (openPop?.type !== 'theme' || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(ev.key)) return;
    const a = $$('[data-theme-choice]',pop), i = a.indexOf(ev.target);
    if (i < 0) return;
    ev.preventDefault();
    const target = a[ev.key==='Home'?0:ev.key==='End'?a.length-1:(i+(ev.key==='ArrowLeft'||ev.key==='ArrowUp'?-1:1)+a.length)%a.length];
    a.forEach(item => {item.tabIndex = item===target?0:-1;});
    target.focus({preventScroll:true});
  });


  function taskLabels(job) {
    const action = job?.kind==='split'?'分軌':'匯出';
    if (!job) return {title:'未有作業',caption:'可以試分軌或匯出'};
    if (job.mode==='done') return {title:action+'完成',caption:job.info||'已完成'};
    if(job.mode==='failed')return {title:action+'失敗',caption:job.info};
    if (job.mode==='paused') return {title:action+'已暫停',caption:'示意 · 可繼續'};
    const step = job.progress < stageBounds[1] ? 0 : job.progress < stageBounds[2] ? 1 : 2;
    return {title:job.kind==='split'?'分離對白／背景':'示範匯出',caption:job.info||'處理中'};
  }
  function islandMarkup(kind) {
    const fold = '<button type="button" class="island-close icon-button" data-status-action="fold" aria-label="收合詳情" title="收合詳情">'+glyph('chevron-down')+'</button>';
    if (kind === 'draft') {
      return '<div class="island-head"><span class="island-sigil">'+glyph('check')+'</span><h2 id="island-title">草稿已儲存</h2>'+fold+'</div>'+
        '<div class="island-body"><p class="island-copy">草稿狀態示意：冇寫入檔案或改動原素材。</p><div class="draft-card"><b>專案</b><span>本機專案</span><b>音軌</b><span>對白＋背景</span><b>播放位置</b><span>'+
        time(draftAt??state.at)+'</span></div><div class="island-actions"><button type="button" data-status-action="undo">撤銷示範</button><button type="button" data-status-action="fold">完成</button></div></div>';
    }
    const job = state.job, mode = job?.mode??'idle', labels=taskLabels(job), live=mode==='running'||mode==='paused';
    const pct = live ? '<span id="island-percent" class="task-percent num-window" role="progressbar" aria-label="示範進度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span>0%</span></span>':'';
    const controls = false ? '<div class="task-controls" aria-hidden="false"><div class="task-control-clip"><div class="task-control-row"><div class="task-line" aria-hidden="true"><span></span></div>'+
      '<button type="button" class="task-pause icon-button" id="job-pause" data-status-action="pause" aria-label="暫停示範" title="暫停示範">'+glyph('pause')+'</button></div></div></div>':'';
    return '<div class="task-card" data-mode="'+mode+'"><div class="task-main"><span class="task-sigil">'+glyph(mode==='done'?'check':mode==='paused'?'pause':mode==='idle'?'dot':'wave')+'</span>'+
      '<div class="task-copy"><h2 id="island-title">'+labels.title+'</h2><p id="task-caption">'+labels.caption+'</p></div>'+pct+fold+'</div>'+controls+'</div>';
  }
  function placeIsland() {
    if (!openIsland || island.hidden) return null;
    const r = openIsland.trigger.getBoundingClientRect();
    const margin = 12, vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const w = Math.max(170,Math.min(openIsland.kind==='job'?290:310,vw-2*margin));
    island.style.width = w+'px';
    island.style.setProperty('--inner-width',(w-2)+'px');
    const h = island.offsetHeight;
    const left = clamp(Math.round(r.right-w),margin,Math.max(margin,vw-w-margin));
    const top = clamp(Math.round(r.top),margin,Math.max(margin,vh-h-margin));
    island.style.left = left+'px';
    island.style.top = top+'px';
    return {left,top,width:w,height:h};
  }
  const islandBox = (rect,radius,shadow) => ({left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',borderRadius:radius,boxShadow:shadow});
  function stopIslandAnimation() {
    const a = islandAnim;
    islandAnim = null;
    a?.cancel();
    island.classList.remove('is-animating');
  }
  function makeIslandAnimation(from,to,opening,complete,visual) {
    if (prefersLess()) {complete();return;}
    island.classList.add('is-animating');
    const near = cssValue('--float-shadow-start'), far = cssValue('--float-shadow-full');
    const a = island.animate([
      islandBox(from,opening?'999px':visual.radius,opening?near:visual.shadow),
      islandBox(to,opening?'17px':'999px',opening?far:near)
    ],{duration:opening?444:295,easing:opening?'cubic-bezier(.22,.73,.24,1)':'cubic-bezier(.40,0,.29,1)'});
    islandAnim = a;
    const content = $('.island-body,.task-card',island);
    content?.getAnimations().forEach(animation => animation.cancel());
    if (content && opening) content.animate([{opacity:.24,transform:'translateY(-3px)'},{opacity:1,transform:'translateY(0)'}],
      {duration:374,easing:'cubic-bezier(.27,.72,.24,1)'});
    if (content && !opening) content.animate([{opacity:1},{opacity:.08}],{duration:172,easing:'ease-out',fill:'forwards'});
    a.finished.then(() => {
      if (islandAnim !== a) return;
      islandAnim = null;
      island.classList.remove('is-animating');
      complete();
    }).catch(() => {});
  }
  function restoreAnchor() {
    if (!mutedAnchor) return;
    mutedAnchor.classList.remove('is-island-anchor');
    mutedAnchor.tabIndex = 0;
    mutedAnchor = null;
  }
  function openSharedIsland(kind,trigger,auto=false) {
    if (openIsland?.trigger === trigger) {closeIsland(true);return;}
    closeIsland(false,true);
    closePopover(false,true);
    setDock(false);
    const start = trigger.getBoundingClientRect();
    openIsland = {kind,trigger,auto,hold:false};
    island.dataset.kind = kind;
    islandInner.innerHTML = islandMarkup(kind);
    island.hidden = false;
    trigger.setAttribute('aria-expanded','true');
    trigger.classList.add('is-island-anchor');
    trigger.tabIndex = -1;
    mutedAnchor = trigger;
    if (kind === 'job') syncJob();
    const target = placeIsland();
    if (auto) island.focus({preventScroll:true});
    else $('.island-close',island).focus({preventScroll:true});
    makeIslandAnimation(start,target,true,() => {});
    if(!auto)playSound('open');
  }
  function closeIsland(restore=false,fast=false) {
    if (!openIsland) {
      if (fast) {stopIslandAnimation();island.hidden=true;restoreAnchor();}
      return;
    }
    const {trigger,auto,hold} = openIsland;
    if(restore&&!fast&&!(auto&&!hold&&state.job?.mode==='done'))playSound('close');
    const from = island.getBoundingClientRect(), to = trigger.getBoundingClientRect();
    const current = getComputedStyle(island), visual = {radius:current.borderTopLeftRadius,shadow:current.boxShadow};
    openIsland = null;
    trigger.setAttribute('aria-expanded','false');
    stopIslandAnimation();
    const after = () => {
      if (openIsland) return;
      island.hidden = true;
      restoreAnchor();
      if (restore) trigger.focus({preventScroll:true});
    };
    if (fast || prefersLess()) after();
    else makeIslandAnimation(from,to,false,after,visual);
  }
  island.addEventListener('pointermove',ev => {
    if (openIsland?.auto && ev.pointerType !== 'touch') openIsland.hold = true;
  });
  island.addEventListener('focusin',ev => {
    if (openIsland?.auto && ev.target !== island) openIsland.hold = true;
  });
  island.addEventListener('click',ev => {
    const action = ev.target.closest('[data-status-action]')?.dataset.statusAction;
    if (action === 'fold') closeIsland(true);
    else if (action === 'undo') {
      draftMode = 'idle';
      draftAt = null;
      closeIsland(true);
      syncDraft();
      announce('已撤銷儲存示範。');playSound('undo');
    }
  });
  jobButton.addEventListener('click',() => openSharedIsland('job',jobButton));
  draftButton.addEventListener('click',() => {
    if (draftMode === 'saved') openSharedIsland('draft',draftButton);
    else startDraft();
  });
  function syncDraft() {
    const saving = draftMode === 'saving', done = draftMode === 'saved';
    draftButton.classList.toggle('is-saving',saving);
    draftButton.classList.toggle('is-saved',done);
    by('draft-label').textContent = saving?'儲存中…':done?'已儲存':'儲存專案';
    setIcon($('i',draftButton),done?'check':'draft');
    draftButton.setAttribute('aria-label','儲存剪接專案');
    draftButton.setAttribute('aria-disabled',String(saving));
    if (done) draftButton.setAttribute('aria-haspopup','dialog');
    else draftButton.removeAttribute('aria-haspopup');
  }
  function startDraft(){saveProject();}
  const busy = () => ['running','paused'].includes(state.job?.mode);
  const stageBounds = [0,22,73,100];
  const totalMs = 5270;
  function syncBlocked() {
    $$('[data-do^=simulate-]',pop).forEach(btn => {
      btn.disabled = busy()||mediaTask||!clips.length;
      if (busy()) btn.title = '等目前示範完成，或去作業卡繼續。';
      else btn.removeAttribute('title');
    });
  }
  function setNumber(wrapper,pct,roll=true) {
    if (!wrapper) return;
    const node = $('span',wrapper), label = pct === null?'':pct+'%';
    if (node.textContent === label) return;
    node.textContent = label;
    if (roll && !prefersLess()) {
      node.getAnimations().forEach(a => a.cancel());
      node.animate([{opacity:.70,transform:'translateY(.18em)'},{opacity:1,transform:'translateY(0)'}],{duration:155,easing:'cubic-bezier(.18,.66,.28,1)'});
    }
  }
  function syncJob(roll=true) {
    const job = state.job, pct = job?.progress??0;
    const active=job?.mode==='running', paused=job?.mode==='paused', done=job?.mode==='done', live=active||paused;
    jobButton.classList.toggle('is-running',active);
    jobButton.classList.toggle('is-paused',paused);
    jobButton.classList.toggle('is-done',done);
    jobButton.style.setProperty('--status-p',pct/100);
    setIcon(jobIcon,done?'check':paused?'pause':active?'wave':'dot');
    const action = job?.kind==='split'?'分軌':'匯出';
    by('job-label').textContent = active?action+'中':done?action+'完成':job?.mode==='failed'?'作業失敗':'未有作業';
    setNumber(by('job-pct'),live?pct:null,roll);
    syncBlocked();
    if (!job || openIsland?.kind !== 'job') return;
    const card = $('.task-card',island), labels=taskLabels(job);
    card.dataset.mode = job.mode;
    card.style.setProperty('--progress-p',pct/100);
    setIcon($('.task-sigil i',card),done?'check':paused?'pause':'wave');
    by('island-title').textContent = labels.title;
    by('task-caption').textContent = labels.caption;
    const num = by('island-percent');
    if (num) {
      num.hidden = !live;
      num.setAttribute('aria-valuenow',pct);
      setNumber(num,pct,roll&&live);
    }
    const controls = $('.task-controls',card), pause=by('job-pause');
    if (controls && pause) {
      if (!live && controls.contains(document.activeElement)) $('.island-close',card).focus({preventScroll:true});
      controls.inert = !live;
      controls.setAttribute('aria-hidden',String(!live));
      const actionName=paused?'繼續示範':'暫停示範';
      pause.setAttribute('aria-label',actionName);
      pause.title=actionName;
      setIcon($('i',pause),paused?'play':'pause');
    }
  }
  async function simulate(kind){
    if(busy()||mediaTask||!clips.length)return;
    const selected=getClip(state.selected);
    const scope=by('sample-export-scope')?.value??'mix';
    const format=by('cutter-export-format')?.value??'wav';
    const name=by('cutter-export-name')?.value||'剪接音訊';
    if(kind==='split'&&(!selected||selected.kind!=='voice')){
      tell('先揀對白軌嘅片段，再開始分離。');return;
    }
    if(kind==='split'&&clips.some(c=>c.kind==='back'&&c.start<selected.end&&c.end>selected.start)){
      tell('對應時間嘅背景軌有片段；請先移開，唔會覆蓋。');return;
    }
    if(kind==='split'&&model.len(selected)>18000){tell('UVR 一次最多 3 分鐘，請先切開片段。');return;}
    setPlaying(false);
    const job=state.job={kind,mode:'running',progress:12,info:'準備音訊'};reportCutter();
    openSharedIsland('job',jobButton,true);
    const phase=(progress,info)=>{Object.assign(job,{progress,info});syncJob(false);tell(info);};
    try{
      if(kind==='export'){
        const groups=(scope==='both'?['voice','back']:[scope])
          .map(key=>({key,rows:Media.select(clips,state.muted,state.solo,key)})).filter(v=>v.rows.length);
        if(!groups.length)throw Error('沒有可匯出嘅音軌。');
        const rendered=[];
        for(const {key,rows} of groups){
          phase(35,'正在混合片段及留白');
          const wav=Media.wav(await Media.mix(sources,rows,state.values,0,groups.length>1?projectEnd():model.lastEnd(rows)/100));
          phase(74,'正在準備檔案');
          const result=format==='wav'?wav:await (await Media.request('cutter/encode/'+format,wav)).blob();
          rendered.push([result,name+(key==='voice'?'_對白':key==='back'?'_背景':''),format]);
        }
        for(const args of rendered)Media.download(...args);
        job.info='已送出 '+rendered.length+' 個音檔下載。';
      } else {
        const input=await mixOne(selected,false);
        if(input.size>32*1024*1024)throw Error('分軌單檔上限 32 MiB，請先切短片段。');
        const ref=await (await Media.request('reference',input)).json();
        const ack=await (await Media.request('clean',{references:[ref.id],mode:'uvr-stems',audioName:selected.name,gapMs:0})).json();
        phase(35,'UVR 正在分軌（引擎進度以作業島為準）');
        let result=ack;
        while(['running','cancelling'].includes(result.status)){
          await new Promise(resolve=>setTimeout(resolve,1050));
          result=await (await Media.request('jobs/'+ack.id)).json();
        }
        if(result.status!=='done')throw Error(result.detail||'分軌未完成。');
        phase(80,'讀取對白及背景音軌');
        const items=await Promise.all(['','?track=background'].map(async(q,i)=>({
          name:selected.name+(i?' · 背景':' · 對白'),
          audio:await Media.decode(await (await Media.request('clean/audio/'+ack.id+q)).arrayBuffer())
        })));
        const span=Math.min(model.len(selected),...items.map(durationTicks));
        if(span<model.MIN_CLIP||span<model.len(selected)-2)throw Error('分軌結果同原片段長度不符。');
        acceptSources(items);saveEdit();
        const to=selected.start+span, next={...selected,name:items[0].name,end:to,sourceId:items[0].id,sourceIn:0,sourceOut:span};
        const back={...clipFor(items[1],'back',selected.start),end:to,sourceOut:span};
        clips=clips.map(c=>c.id===selected.id?next:c).concat(back);renderLayout();
        job.info='對白同背景已放返同一起點。';
      }
      job.progress=100;job.mode='done';tell(job.info);playSound('complete');
      const shown=openIsland;
      if(shown?.auto)setTimeout(()=>{if(openIsland===shown&&!shown.hold)closeIsland();},1500);
    }catch(e){job.mode='failed';job.info=e.message;tell(e.message);playSound('warn');}
    finally{syncJob(false);reportCutter();}
  }

  document.addEventListener('pointerdown',ev => {
    const t = ev.target;
    if (openPop && !pop.contains(t) && !t.closest('[data-pop]')) closePopover();
    if (openIsland && !island.contains(t) && !t.closest('.status-anchor')) closeIsland();
    if (dockExpanded && !dockCluster.contains(t)) setDock(false);
  });
  document.addEventListener('keydown',ev => {
    if (ev.key === 'Escape') {
      if (openIsland) {ev.preventDefault();closeIsland(true);return;}
      if (openPop) {ev.preventDefault();closePopover(true);return;}
      if (dockExpanded) {ev.preventDefault();setDock(false,{restore:true});return;}
    }
    if (!openPop && !openIsland && !dockExpanded) handleEditKeys(ev);
  });
  function alignPanels(ev) {
    if (openPop && ev.target !== pop && !pop.contains(ev.target)) placePop();
    if (openIsland && ev.target !== island && !island.contains(ev.target)) placeIsland();
  }
  window.addEventListener('resize', () => {
    placePop();placeIsland();refreshDock();
    if (!narrow.matches) divider.setAttribute('aria-valuenow',Math.round(asideWidth()));
  });
  document.addEventListener('scroll',alignPanels,true);

  const isFile = ev => Array.from(ev.dataTransfer?.types ?? []).includes('Files');
  const overlay = by('drop-overlay'), board = by('workbench');
  board.addEventListener('dragenter',ev => { if(isFile(ev)){ev.preventDefault();overlay.hidden=false;} });
  board.addEventListener('dragover',ev => { if(isFile(ev)){ev.preventDefault();overlay.hidden=false;ev.dataTransfer.dropEffect='copy';} });
  board.addEventListener('dragleave',ev => { if (!board.contains(ev.relatedTarget)) overlay.hidden=true; });
  board.addEventListener('drop',ev => {
    if (!isFile(ev)) return;
    ev.preventDefault();
    overlay.hidden=true;
    const kind=ev.clientY>laneOf('back').getBoundingClientRect().top?'back':'voice';
    importFiles([...ev.dataTransfer.files],kind);
  });
  document.addEventListener('dragover',ev => {if(isFile(ev)) ev.preventDefault();});
  window.addEventListener('drop',ev => {if(isFile(ev)) ev.preventDefault();overlay.hidden=true;});
  syncTheme();
  sendParent({ready:true});
  syncSoundControls();
  syncMotion();
  refreshDock();
  syncDraft();
  syncJob();
  divider.setAttribute('aria-valuenow',Math.round(asideWidth()));
})();
