"use strict";

// Keep the existing API and data controls on their routes; the desk defines
// shared page structure, motion, accessible file wells and appearance controls.
const pageDesk=(()=>{
  const routes={
    clean:{label:"音訊修復",badge:"素材 → 清理 → 對照",icon:"wave"},
    training:{label:"GPT-SoVITS",badge:"資料集 → 校對 → 微調",icon:"layers"},
    tts:{label:"語音合成",badge:"逐組生成，並排試聽",icon:"play"},
    asr:{label:"語音辨識",badge:"同一錄音，逐款比較",icon:"mic"},
    models:{label:"本機引擎",badge:"引擎與權重分開管理",icon:"layers"},
    history:{label:"本機輸出",badge:"搜尋、試聽、比較及匯出",icon:"file"},
    storage:{label:"整個工作室",badge:"外觀、音效與儲存空間",icon:"check"},
  };
  const info={
    warm:["溫暖","米白、暖啡同柔和陰影。"],
    dark:["黑夜","深灰背景，只有黑、白同灰。"],
    minimal:["簡潔","灰白背景，低對比中性色。"],
  };
  function hero(route){
    const host=$("page-hero-tools"), conf=routes[route];
    host.replaceChildren();host.hidden=!conf;
    document.body.classList.toggle("workspace-refresh",!!conf);
    if(!conf)return;
    if(route==="models"||route==="clean"){
      const trigger=$("engine-open"), name=trigger.textContent.replace(/\s*▾\s*$/u,"");
      trigger.replaceChildren(box("ws-engine-icon",studioControls.icon(conf.icon)),el("span",{},name),studioControls.icon("chevron"));
      $("engine-dialog").dataset.look="synth"; // same anchored, animated chooser
      const status=route==="clean"?"為目前工作枱揀清理模型":$("state").textContent;
      $("state").hidden=true;
      host.append(el("span",{className:"ws-overline"},route==="clean"?"清理模型":"合成引擎"),trigger,
        el("span",{className:"ws-chip"},status));
      return;
    }
    const row=box("ws-hero-note",box("ws-engine-icon",studioControls.icon(conf.icon)),
      box("ws-hero-note-copy",el("span",{className:"ws-overline"},conf.label),el("strong",{},conf.badge)));
    if(route==="tts"||route==="asr"){
      row.append(btn(route==="tts"?"轉到 ASR":"轉到 TTS",()=>setTab(route==="tts"?"asr":"tts",true),{className:"ws-quiet"}));
    }
    host.append(row);
  }
  function tile(mark,title,blurb,...content){
    const result=card(title,...content);
    decorate(result,mark,blurb);
    return result;
  }
  function decorate(card,mark="",blurb=""){
    if(!card||card.classList.contains("ws-card"))return card;
    card.classList.add("ws-card");
    const title=card.querySelector(":scope > h2");
    if(title){
      title.classList.add("ws-title");
      const tag=el("span",{className:"ws-number","aria-hidden":"true"},mark||studioControls.icon("wave"));
      title.prepend(tag);
      if(blurb)title.after(el("p",{className:"ws-card-subtitle"},blurb));
    }
    return card;
  }
  function layout(kind,...children){
    const result=box("workspace-page ws-"+kind,...children);
    result.dataset.pageLayout=kind;
    return result;
  }
  function enhance(root){
    if(!root?.isConnected)return;
    studioControls.enhance(root);
    studioControls.disclosures(root);
  }
  function reveal(node,frames=[{opacity:.46,transform:"translateY(5px)"},{opacity:1,transform:"none"}]){
    if(!node||!studioControls.motion())return;
    node.getAnimations().filter(a=>a.id==="workspace-reveal").forEach(a=>a.cancel());
    const anim=node.animate(frames,{duration:225,easing:"cubic-bezier(.21,.72,.18,1)"});
    anim.id="workspace-reveal";
  }
  function fileWell(input,title,note){
    input.classList.add("ws-file-input");
    input.setAttribute("aria-label",title);
    if(!input.id)input.id="ws-file-"+ ++fileSequence;
    const label=el("label",{className:"ws-file-drop",htmlFor:input.id},
      input,box("ws-engine-icon",studioControls.icon("file")),
      box("ws-file-copy",el("strong",{},title),el("span",{},note)));
    let depth=0;
    const fileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes("Files");
    label.addEventListener("dragenter",e=>{
      if(!fileDrag(e))return;e.preventDefault();
      if(!input.matches(":disabled")){depth++;label.classList.add("is-dragging")}
    });
    label.addEventListener("dragover",e=>{
      if(fileDrag(e)){e.preventDefault();e.dataTransfer.dropEffect=input.matches(":disabled")?"none":"copy"}
    });
    label.addEventListener("dragleave",()=>{if(--depth<=0){depth=0;label.classList.remove("is-dragging")}});
    label.addEventListener("drop",e=>{
      if(!fileDrag(e))return;
      e.preventDefault();depth=0;label.classList.remove("is-dragging");
      if(input.matches(":disabled")||e.dataTransfer.files.length===0)return;
      const dropped=new DataTransfer();
      const allowed=input.multiple?Array.from(e.dataTransfer.files):[e.dataTransfer.files[0]];
      for(const file of allowed)dropped.items.add(file);
      input.files=dropped.files;
      input.dispatchEvent(new Event("change",{bubbles:true}));
    });
    return label;
  }
  let fileSequence=0;
  function appearance(){
    const options=el("fieldset",{className:"ws-theme-group"},el("legend",{},"介面主題"));
    for(const [id,[label,description]] of Object.entries(info)){
      const input=el("input",{id:"studio-theme-"+id,name:"studio-theme",type:"radio",value:id,
        checked:document.documentElement.dataset.theme===id,onchange:()=>{
          if(!input.checked)return;
          setStudioAppearance({theme:id});
        }});
      const sample=box("ws-theme-swatch",box("ws-theme-rail"),box("ws-theme-panel",el("span"),el("span")));
      sample.dataset.swatch=id;sample.setAttribute("aria-hidden","true");
      options.append(el("label",{className:"ws-theme-option"},input,sample,el("strong",{},label),el("small",{},description)));
    }
    const tone=el("output",{id:"studio-volume-readout",htmlFor:"studio-volume"},studioCueVolume()+"%");
    const slider=el("input",{type:"range",id:"studio-volume",min:0,max:100,step:1,value:studioCueVolume(),
      oninput:e=>{
        draft.uiCueVolume=e.target.valueAsNumber;applyStudioDesign();changed();
      },onchange:()=>persist()});
    const mute=btn("",()=>setStudioAppearance({muteUISounds:!draft.muteUISounds}),{id:"studio-sound",role:"switch",
      "aria-labelledby":"studio-sound-name","aria-checked":String(!!draft.muteUISounds),className:"ws-switch"});
    mute.append(el("span",{className:"ws-switch-track","aria-hidden":"true"}),el("span",{id:"studio-sound-state"}));
    const sample=btn("試聽完成提示",()=>playStudioPreviewCue(),{id:"studio-cue-preview"});
    const sound=box("ws-sound-settings",box("ws-sound-line",box("ws-sound-copy",
      el("strong",{id:"studio-sound-name"},"靜音介面提示音"),
      hint("只影響操作同完成提示；錄音、合成、Cutter 試聽同 STS 播放唔會被靜音。")),mute),
      box("ws-volume-line",el("label",{htmlFor:"studio-volume"},"介面音效音量"),tone,slider),sample);
    return tile("01","外觀與音效","主題、音量與靜音會同步套用到所有頁面，包括 Audio Cutter。",options,sound);
  }
  return {hero,tile,decorate,layout,enhance,reveal,fileWell,appearance};
})();
