(function(root,factory){
  const model=factory();
  if(typeof module==='object'&&module.exports) module.exports=model;
  else root.CutterTimeline=model;
})(globalThis,()=>{
  'use strict';
  // The editor clock is integral centiseconds. Source bounds never depend on zoom or drag position.
  const MIN_CLIP=12, MAX_END=36000, MARK=600, BASE=4200;
  const len=clip=>clip.end-clip.start;
  const sorted=(list,kind)=>list.filter(clip=>clip.kind===kind).sort((a,b)=>a.start-b.start||a.end-b.end||a.id.localeCompare(b.id));
  const lastEnd=list=>list.reduce((end,clip)=>Math.max(end,clip.end),0);
  const extent=end=>Math.max(BASE,Math.ceil((end+MARK)/MARK)*MARK);
  function neighbors(list,id,kind,start,end) {
    const track=sorted(list,kind).filter(clip=>clip.id!==id);
    const previous=track.filter(clip=>clip.end<=start).at(-1)??null;
    const next=track.find(clip=>clip.start>=end)??null;
    return {previous,next,before:start-(previous?.end??0),after:next?next.start-end:null};
  }
  function gaps(list,kind) {
    let end=0;
    const all=[];
    for(const clip of sorted(list,kind)){
      if(clip.start>end) all.push({start:end,end:clip.start});
      end=clip.end;
    }
    return all;
  }
  function canCut(clip,tick) {
    return Boolean(clip&&Number.isInteger(tick)&&tick-clip.start>=MIN_CLIP&&clip.end-tick>=MIN_CLIP);
  }
  function cut(list,id,tick,rightId) {
    const leftOriginal=list.find(clip=>clip.id===id);
    if(!canCut(leftOriginal,tick)) return {ok:false,reason:'edge'};
    if(list.some(clip=>clip.id===rightId)) throw new Error('Cut needs a fresh clip id.');
    const sourcePoint=leftOriginal.sourceIn+tick-leftOriginal.start;
    const suffix=list.filter(clip=>clip.sourceId===leftOriginal.sourceId).length+1;
    const left={...leftOriginal,end:tick,sourceOut:sourcePoint,fadeOut:0};
    const right={...leftOriginal,id:rightId,name:leftOriginal.sourceName+' · '+suffix,start:tick,sourceIn:sourcePoint,fadeIn:0};
    return {ok:true,left,right,list:list.flatMap(clip=>clip.id===id?[left,right]:[clip])};
  }
  function plan(list,id,requested,{snap=0,playhead=null,exact=false}={}) {
    const clip=list.find(clip=>clip.id===id);
    if(!clip||!Number.isFinite(requested)) return {ok:false,reason:'bounds'};
    const size=len(clip), high=MAX_END-size;
    const wanted=Math.round(requested);
    if(exact&&(wanted<0||wanted>high)) return {ok:false,reason:'bounds'};
    const raw=Math.max(0,Math.min(high,wanted));
    const others=list.filter(item=>item.kind===clip.kind&&item.id!==id);
    const clear=at=>at>=0&&at<=high&&!others.some(other=>at<other.end&&at+size>other.start);
    let at=raw, snapMark=null;
    if(snap>0){
      const markers=[0,...(Number.isInteger(playhead)?[playhead]:[]),...others.flatMap(other=>[other.start,other.end])];
      let dist=snap+1;
      for(const mark of markers){
        for(const origin of [mark,mark-size]) {
          const delta=Math.abs(origin-raw);
          if(delta<=snap&&delta<dist&&clear(origin)){dist=delta;at=origin;snapMark=mark;}
        }
      }
    }
    return clear(at)
      ? {ok:true,at,end:at+size,snapMark,...neighbors(list,id,clip.kind,at,at+size)}
      : {ok:false,reason:'overlap',at:raw,end:raw+size,snapMark:null};
  }
  function planGap(list,id,blank) {
    const clip=list.find(item=>item.id===id);
    if(!clip||!Number.isInteger(blank)||blank<0) return {ok:false,reason:'bounds'};
    const {previous,next}=neighbors(list,id,clip.kind,clip.start,clip.end);
    const start=(previous?.end??0)+blank;
    if(next&&start+len(clip)>next.start) return {ok:false,reason:'overlap'};
    return plan(list,id,start,{exact:true});
  }
  function move(list,id,target) {
    if(!target.ok) return {ok:false,reason:target.reason};
    const clip=list.find(item=>item.id===id);
    const checked=plan(list,id,target.at,{exact:true});
    if(!clip||!checked.ok) return {ok:false,reason:checked.reason};
    const next={...clip,start:checked.at,end:checked.end};
    return {ok:true,changed:next.start!==clip.start,clip:next,list:list.map(item=>item.id===id?next:item)};
  }
  // Paste never pushes existing audio or changes the other track. If the playhead
  // is occupied, use the first complete gap on or after it.
  function duplicateAt(list,clip,requested,id,kind=clip?.kind) {
    if(!clip||!['voice','back'].includes(kind)||!Number.isInteger(requested)||requested<0||
      !id||list.some(row=>row.id===id)||list.length>=1200)return {ok:false,reason:'bounds'};
    const size=len(clip);
    if(!Number.isInteger(size)||size<MIN_CLIP||clip.sourceOut-clip.sourceIn!==size)return {ok:false,reason:'bounds'};
    let pos=requested;
    for(const current of sorted(list,kind)){
      if(current.end<=pos)continue;
      if(pos+size<=current.start)break;
      pos=current.end;
    }
    if(pos+size>MAX_END)return {ok:false,reason:'bounds'};
    const name=String(clip.name||clip.sourceName||'音訊').replace(/ · 副本$/u,'').slice(0,105)+' · 副本';
    const next={...clip,id,kind,name,start:pos,end:pos+size};
    return {ok:true,clip:next,list:[...list,next],shifted:pos!==requested};
  }
  return {MIN_CLIP,MAX_END,MARK,BASE,len,sorted,lastEnd,extent,neighbors,gaps,canCut,cut,plan,planGap,move,duplicateAt};
});
