(function(root,factory){
  const kit=factory();
  if(typeof module==='object'&&module.exports) module.exports=kit;
  else root.CutterSounds=kit;
})(globalThis,()=>{
  'use strict';
  // Original synthetic cues: [start, length, pitch, ending pitch, amplitude, harmonic].
  const library={
    tap:[[0,.061,473,397,.48,.24]],
    select:[[0,.065,629,529,.43,.17],[.021,.072,370,322,.15,.13]],
    tool:[[0,.065,359,429,.34,.2],[.047,.09,569,553,.28,.19]],
    open:[[0,.12,296,580,.20,.14],[.059,.072,610,562,.23,.12]],
    close:[[0,.088,510,281,.25,.13]],
    cut:[[0,.045,718,785,.43,.23],[.037,.065,342,272,.36,.21]],
    drop:[[0,.094,324,236,.44,.18],[.032,.089,507,460,.17,.19]],
    undo:[[0,.11,498,343,.32,.16]],
    warn:[[0,.106,336,289,.36,.2],[.104,.102,254,226,.18,.11]],
    saved:[[0,.16,554.37,554.37,.34,.15],[.081,.15,745,741,.22,.13]],
    complete:[[0,.215,554.37,555.4,.54,.16],[.106,.24,698.46,697.7,.41,.14],[.248,.252,932.33,932.33,.34,.11]]
  };
  const defaults=Object.freeze({enabled:true,volume:.28});
  const PI2=Math.PI*2;
  const limit=v=>Math.max(0,Math.min(1,Number.isFinite(v)?v:defaults.volume));
  function normalize(prefs={}){
    return {enabled:prefs.enabled!==false,volume:limit(prefs.volume)};
  }
  function samples(name,rate=48000){
    const voices=library[name];
    if(!voices)throw new RangeError('Unknown UI cue: '+name);
    const end=Math.max(...voices.map(([t,d])=>t+d))+.012;
    const data=new Float32Array(Math.ceil(end*rate));
    for(const [start,d,f0,f1,g,h] of voices){
      const offset=Math.round(start*rate), count=Math.floor(d*rate);
      for(let i=0;i<count;i++){
        const t=i/rate, x=t/d, attack=Math.min(1,t/.0065);
        const release=Math.min(1,(1-x)*8);
        const phase=PI2*(f0*t+((f1-f0)/(2*d))*t*t);
        const primary=Math.sin(phase)+h*Math.sin(phase*2.014)*Math.exp(-3.7*x);
        const body=.13*Math.sin(phase*.501)*Math.exp(-4*x);
        data[offset+i]+=g*attack*attack*release*release*Math.exp(-3.75*x)*(primary+body);
      }
    }
    let peak=0;
    for(const v of data) peak=Math.max(peak,Math.abs(v));
    const scale=peak>0 ? (name==='complete'?.66:name==='warn'?.36:.41)/peak : 1;
    for(let i=0;i<data.length;i++) data[i]*=scale;
    return data;
  }
  function player(initial){
    let prefs=normalize(initial), context=null, master=null, generation=0, pending=null;
    const cache=new Map(), active=new Set(), lastCue=new Map();
    function unlock(){
      const Constructor=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!prefs.enabled||prefs.volume===0||!Constructor) return null;
      try{
        if(!context){
          context=new Constructor();
          master=context.createGain();
          master.gain.value=prefs.volume;
          master.connect(context.destination);
        }
        if(context.state==='running') return null;
        if(!pending) pending=context.resume().catch(()=>{}).finally(()=>{pending=null;});
        return pending;
      } catch {return null;}
    }
    function play(name,{preview=false}={}){
      if(!prefs.enabled||prefs.volume===0||!Object.hasOwn(library,name)) return;
      const generationAtCall=generation;
      const start=()=>{
        if(!context||context.state!=='running'||!prefs.enabled||prefs.volume===0||generationAtCall!==generation) return;
        const eventTime=performance.now();
        if(!preview&&name!=='complete'&&eventTime-(lastCue.get(name)??-Infinity)<46) return;
        try{
          let buffer=cache.get(name);
          if(!buffer){
            const data=samples(name,context.sampleRate);
            buffer=context.createBuffer(1,data.length,context.sampleRate);
            buffer.copyToChannel(data,0);
            cache.set(name,buffer);
          }
          if(active.size>=4) active.values().next().value.stop();
          const source=context.createBufferSource();
          source.buffer=buffer;
          source.connect(master);
          source.onended=()=>{active.delete(source);source.disconnect();};
          active.add(source);
          source.start();
          lastCue.set(name,eventTime);
        }catch{}
      };
      const wait=unlock();
      if(wait) wait.then(start);
      else start();
    }
    function update(value){
      prefs=normalize(value);
      generation++;
      if(master){
        const now=context.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(prefs.enabled?prefs.volume:0,now,.010);
        if(!prefs.enabled||prefs.volume===0){
          active.forEach(source=>{ try{source.stop(now+.027);}catch{} });
        }
      }
    }
    return {play,update,unlock};
  }
  return {defaults,normalize,samples,player,events:Object.keys(library)};
});
