"use strict";
let cutterFrame=null,cutterDirty=false,cutterWorking=false;
const themeNames={warm:"溫暖",dark:"黑夜",minimal:"簡潔"};
const studioCueVolume=()=>typeof draft.uiCueVolume==="number"&&Number.isFinite(draft.uiCueVolume)?
  Math.max(0,Math.min(100,Math.round(draft.uiCueVolume))):22;
let designPlayer, startedJob=null;
const studioAudible=()=>!mic&&!document.hidden&&![...document.querySelectorAll("audio")].some(a=>!a.paused&&!a.ended);
function pushCutterDesign(){
  if(!cutterFrame)return;
  cutterFrame.contentWindow?.postMessage({channel:"timbredeck-cutter",theme:document.documentElement.dataset.theme,
    quiet:!studioAudible(),active:panel()==="cutter"&&!document.hidden,reduce:!!draft.reduceMotion,
    sound:draft.muteUISounds!==true,volume:studioCueVolume()/100},location.origin);
}
function cutterWorkspace(){
  const pane=$("cutter-pane");
  const active=panel()==="cutter";
  pane.hidden=!active;
  $("work").hidden=active;
  if(active&&!cutterFrame){
    cutterFrame=document.createElement("iframe");
    cutterFrame.title="Audio Cutter 音訊剪輯";
    cutterFrame.src="/cutter.html";
    cutterFrame.addEventListener("load",pushCutterDesign);
    pane.append(cutterFrame);
  }
  if(active) document.querySelectorAll("audio").forEach(a=>{if(!a.paused)a.pause()});
  pushCutterDesign();
}
function applyStudioDesign(){
  const root=document.documentElement;
  root.dataset.theme=Object.hasOwn(themeNames,draft.theme)?draft.theme:"warm";
  const muted=!!draft.muteUISounds, vol=studioCueVolume();
  const theme=$("studio-theme-"+root.dataset.theme), mute=$("studio-sound"), state=$("studio-sound-state");
  if(theme)theme.checked=true;
  if(mute)mute.setAttribute("aria-checked",String(muted));
  if(state)state.textContent=muted?"已靜音":"未靜音";
  if($("studio-volume")){$("studio-volume").disabled=muted;$("studio-volume").value=vol}
  if($("studio-volume-readout"))$("studio-volume-readout").textContent=vol+"%";
  if($("studio-cue-preview"))$("studio-cue-preview").disabled=muted||!vol;
  designPlayer?.update({enabled:!muted,volume:vol/100});
  pushCutterDesign();
}
function setStudioAppearance(change){
  Object.assign(draft,change);
  applyStudioDesign();persist();
  if(studioAudible()&&!draft.muteUISounds)designPlayer.play("select");
}
function playStudioPreviewCue(){
  if(studioAudible()&&!draft.muteUISounds)designPlayer.play("complete",{preview:true});
}
function mountStudioDesign(){
  designPlayer=CutterSounds.player({enabled:!draft.muteUISounds,volume:studioCueVolume()/100});
  applyStudioDesign();
  for(const type of ["click","keydown"])document.addEventListener(type,e=>{
    if(e.isTrusted&&studioAudible())designPlayer.unlock();
  },true);
  document.addEventListener("click",e=>{
    if(!e.isTrusted||!studioAudible())return;
    const btn=e.target.closest("button");
    if(!btn||btn.disabled||["studio-sound","studio-cue-preview"].includes(btn.id))return;
    designPlayer.play(btn.matches("[data-workspace], [aria-pressed]")?"select":"tap");
  },true);
  for(const event of ["play","pause","ended","visibilitychange"])document.addEventListener(event,pushCutterDesign,true);
  window.addEventListener("message",e=>{
    if(!cutterFrame||e.source!==cutterFrame.contentWindow||e.origin!==location.origin||e.data?.channel!=="timbredeck-cutter")return;
    if(e.data.ready)pushCutterDesign();
    if(Number.isFinite(e.data.height))cutterFrame.style.height=Math.min(2200,Math.max(520,Math.round(e.data.height)))+"px";
    if(typeof e.data.dirty==="boolean")cutterDirty=e.data.dirty;
    if(typeof e.data.working==="boolean")cutterWorking=e.data.working;
  });
}
function playStudioJobCue(job){
  if(jobActive(job)){startedJob=job.id;return;}
  if(!job||job.id!==startedJob)return;
  startedJob=null;
  // Cutter plays its own cue when both output tracks are actually attached.
  if(panel()!=="cutter"&&studioAudible())designPlayer?.play(job.status==="done"?"complete":"warn");
}
