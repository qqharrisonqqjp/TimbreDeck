"use strict";
const CutterMedia=(()=>{
  let ac,playing=[];
  const rate=48000, limit=360, maxSamples=42e6;
  async function request(path,body){
    const response=await fetch('/api/'+path,{method:body?'POST':'GET',headers:body?{'X-TimbreDeck':'1'}:{},body:body instanceof Blob?body:body?JSON.stringify(body):undefined});
    if(!response.ok){const msg=await response.json().catch(()=>null);throw Error(msg?.error||'音訊處理失敗 ('+response.status+')');}
    return response;
  }
  async function decode(bytes){
    const result=await new OfflineAudioContext(2,1,rate).decodeAudioData(bytes);
    if(!result.length||result.duration>limit+.001||result.numberOfChannels>2)throw Error('請選用單聲道或立體聲，最長 6 分鐘。');
    return result;
  }
  async function load(file){
    if(file.size>80*1024*1024)throw Error('單檔上限 80 MiB。');
    const force= /\.(mov|mp4|aac)$/i.test(file.name);
    if(!force){try{return await decode(await file.arrayBuffer());}catch{}}
    return decode(await (await request('cutter/decode',file)).arrayBuffer());
  }
  function peaks(buffer){
    const count=Math.max(8,Math.ceil(buffer.duration*32)), out=Array(count).fill(0);
    const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
    for(let i=0;i<count;i++){
      const start=Math.floor(i*buffer.length/count), end=Math.floor((i+1)*buffer.length/count);
      let peak=0;
      for(const samples of channels)for(let p=start;p<end;p++)peak=Math.max(peak,Math.abs(samples[p]));
      out[i]=Math.min(24,peak*24);
    }
    return out;
  }
  function select(clips,muted,solo,scope){
    if(scope==='voice'||scope==='back')return clips.filter(c=>c.kind===scope);
    const any=Object.values(solo).some(Boolean);
    return clips.filter(c=>!muted[c.kind]&&(!any||solo[c.kind]));
  }
  function envelope(clip,settings,elapsed){
    const duration=(clip.end-clip.start)/100;
    const a=Math.min(1,Math.max(0,elapsed/Math.max(.00001,settings.fadeIn??clip.fadeIn)));
    const b=Math.min(1,Math.max(0,(duration-elapsed)/Math.max(.00001,settings.fadeOut??clip.fadeOut)));
    const start=(settings['fx-envelope']??100)/100;
    return Math.min(a,b)*(start+(1-start)*Math.min(1,elapsed/duration));
  }
  function graph(ctx,destination,source,clip,settings,at,base){
    const end=clip.end/100,start=clip.start/100,begin=Math.max(at,start);
    if(end<=begin)return;
    const node=ctx.createBufferSource(),gain=ctx.createGain();
    node.buffer=source;
    node.connect(gain).connect(destination);
    const when=base+begin-at,elapsed=begin-start,d=end-begin;
    const shape=new Float32Array(129);
    for(let i=0;i<shape.length;i++)shape[i]=envelope(clip,settings,elapsed+d*i/(shape.length-1));
    gain.gain.setValueCurveAtTime(shape,when,d);
    node.start(when,clip.sourceIn/100+elapsed,d);
    return node;
  }
  function bus(ctx){const a=ctx.createGain();a.connect(ctx.destination);return a;}
  function stop(){for(const node of playing){try{node.stop();}catch{}}playing=[];}
  async function play(sources,clips,values,at,stillPlaying){
    stop();ac??=new AudioContext();
    if(ac.state!=='running')await ac.resume();
    if(!stillPlaying())return;
    const start=ac.currentTime+.025, dest=bus(ac);
    playing=clips.map(c=>graph(ac,dest,sources.get(c.sourceId).audio,c,values[c.id]||{},at,start)).filter(Boolean);
    return start;
  }
  function clock(){return ac?.currentTime??0;}
  async function mix(sources,clips,values,start,end){
    if(!clips.length||end<=start)throw Error('未有可輸出嘅片段。');
    const ctx=new OfflineAudioContext(2,Math.round((end-start)*rate),rate);
    const dest=bus(ctx);
    for(const c of clips)graph(ctx,dest,sources.get(c.sourceId).audio,c,values[c.id]||{},start,0);
    return ctx.startRendering();
  }
  function wav(audio){
    const c=audio.numberOfChannels, frames=audio.length, b=new ArrayBuffer(44+frames*c*2), v=new DataView(b);
    const s=(p,text)=>{for(let i=0;i<text.length;i++)v.setUint8(p+i,text.charCodeAt(i));};
    s(0,'RIFF');v.setUint32(4,b.byteLength-8,true);s(8,'WAVEfmt ');v.setUint32(16,16,true);
    v.setUint16(20,1,true);v.setUint16(22,c,true);v.setUint32(24,audio.sampleRate,true);
    v.setUint32(28,audio.sampleRate*2*c,true);v.setUint16(32,2*c,true);v.setUint16(34,16,true);
    s(36,'data');v.setUint32(40,frames*c*2,true);
    const arrays=Array.from({length:c},(_,i)=>audio.getChannelData(i));
    let p=44;for(let k=0;k<frames;k++)for(const data of arrays){v.setInt16(p,Math.round(Math.max(-1,Math.min(1,data[k]))*32767),true);p+=2;}
    return new Blob([b],{type:'audio/wav'});
  }
  function download(blob,name,ext){
    const a=document.createElement('a'),url=URL.createObjectURL(blob);
    a.href=url;a.download=(String(name||'Audio Cutter').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').trim().slice(0,100)||'Audio Cutter')+'.'+ext;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  return {request,decode,load,peaks,select,stop,play,clock,mix,wav,download,maxSamples};
})();
