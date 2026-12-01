"use strict";

// The synthesis desk owns presentation only. Engine selection, reference ASR,
// job submission, the resident slot and exports use the existing Studio flows.
const synthDesk = (() => {
  const shapes = {
    wave:"M2 12h2l2-5 3 11 3-15 3 17 3-11 2 3h2", down:"m6 9 6 6 6-6",
    play:"m9 5 12 7-12 7V5z", arrow:"M4 12h15m-6-6 6 6-6 6",
    file:"M6 3h8l4 4v14H6zM14 3v5h4M9 14h6m-3-3v6",
    edit:"m5 16-1 4 4-1L20 7l-3-3L5 16zm9-9 3 3",
    split:"M5 4v16m14-16v16M9 12h6m-3-3 3 3-3 3",
    check:"m5 12 4 4L19 6", close:"m6 6 12 12M6 18 18 6",
    clock:"M12 7v5l4 2m5-2a9 9 0 1 1-18 0 9 9 0 1 1 18 0",
  };
  const titles = {
    install:"安裝", synthesis:"語音合成", transcription:"素材轉錄", clean:"音訊清理",
    archive:"封存", dataset:"建立資料集", training:"微調訓練", "auto-training":"一鍵生成及訓練",
    "tts-warm":"TTS 模型預熱", sts:"STS 語音轉換", "sts-live":"STS 即時收音", "sts-warm":"STS 模型預熱",
  };
  const states = {running:"進行中", cancelling:"取消中", done:"已完成", failed:"失敗", cancelled:"已取消"};
  let desk, session, shelf, sessionOpen=false, flight=false, uploading=null;
  let splitOpen=false, expressionTab="reference", escapeEngine=null, uiHeight=null;

  function icon(name) {
    const ns="http://www.w3.org/2000/svg", svg=document.createElementNS(ns,"svg"), path=document.createElementNS(ns,"path");
    svg.setAttribute("viewBox","0 0 24 24");
    svg.setAttribute("aria-hidden","true");
    svg.setAttribute("class","synth-icon");
    path.setAttribute("d",shapes[name]);svg.append(path);
    return svg;
  }
  function badge(mark, title, copy) {
    return box("synth-heading",
      el("span",{className:"synth-index","aria-hidden":"true"},mark),
      box("synth-heading-copy",el("h2",{},title),...(copy?[el("p",{},copy)]:[])));
  }
  function quietText(label, value) {
    if (label.textContent !== value) label.textContent=value;
  }
  function motion() {
    return document.body.dataset.motion!=="reduce" &&
      matchMedia("(prefers-reduced-motion: no-preference)").matches;
  }
  const easing="cubic-bezier(.2,.72,.2,1)";

  // Use real measured bounds so the transition tracks its trigger at any width.
  // The initial shape and destination shadow move together, not in two jumps.
  function morph(surface, from, collapse=false, milliseconds=260) {
    if (!motion() || !surface.animate || !from?.width || !from?.height) return null;
    const to=surface.getBoundingClientRect();
    if (!to.width || !to.height) return null;
    const dx=from.left-to.left, dy=from.top-to.top;
    const sx=from.width/to.width, sy=from.height/to.height;
    const radius=getComputedStyle(surface).borderRadius;
    const shadow=getComputedStyle(surface).boxShadow;
    const a={
      transform:"translate("+dx+"px,"+dy+"px) scale("+sx+","+sy+")",
      borderRadius:"32px",opacity:.44,boxShadow:"0 1px 3px var(--shadow)",
    };
    const b={transform:"none",borderRadius:radius,opacity:1,boxShadow:shadow};
    return surface.animate(collapse?[b,a]:[a,b],{duration:milliseconds,easing,fill:collapse?"forwards":"none"});
  }
  function cancelAnimations(surface) {
    for (const a of surface.getAnimations?.()||[]) a.cancel();
  }
  function reopenFocus(id) {
    render();
    studioControls.focus(id);
  }
  function beforeRender() {
    uiHeight?.disconnect();
    uiHeight=null;
    document.body.style.removeProperty("--synth-dock-height");
    shelf=desk=session=null;
    if (panel()!=="synth") sessionOpen=false;
    const dialog=$("engine-dialog");
    if (dialog?.open && dialog.dataset.look==="synth") dialog.close();
    escapeEngine?.cancel();
    escapeEngine=null;
  }
  function hero(active,engine) {
    const target=$("synth-hero-controls"), trigger=$("engine-open"), dialog=$("engine-dialog");
    if (!active || !engine) {
      if(trigger.parentElement!==$("engine-header-home")) $("engine-header-home").append(trigger);
      target.hidden=true;
      delete dialog.dataset.look;
      return;
    }
    target.hidden=false;
    const mode=selectedMode(engine,d().mode), variant=draft.engine==="gpt-sovits"?gptVariant(d(),engine):mode.variant;
    $("state").hidden=true;
    $("subtitle").textContent="寫低台詞，選擇音色，再開始合成。";
    dialog.dataset.look="synth";
    const ready=canRun(engine,mode,variant);
    const text=trigger.textContent.replace(/\s*▾$/u,"");
    trigger.replaceChildren(box("synth-engine-mark",icon("wave")),el("span",{className:"synth-engine-name"},text),icon("down"));
    const status=el("span",{className:"synth-engine-status"},ready?"已就緒":engine.engineInstalled?"所選模型未就緒":"引擎未連接");
    status.dataset.ready=String(ready);
    target.replaceChildren(el("span",{className:"synth-caption"},"合成引擎"),trigger,status);
  }
  function showEngine() {
    const dialog=$("engine-dialog"), trigger=$("engine-open");
    if (dialog.open) return;
    if (dialog.dataset.look!=="synth") {dialog.showModal();trigger.setAttribute("aria-expanded","true");return}
    cancelAnimations(dialog);
    const anchor=trigger.getBoundingClientRect();
    dialog.showModal();
    trigger.setAttribute("aria-expanded","true");
    positionEngine();
    morph(dialog,anchor);
    ($("switcher").querySelector('[aria-pressed="true"]')||$("engine-dialog-close")).focus({preventScroll:true});
  }
  function positionEngine() {
    const dialog=$("engine-dialog");
    if (!dialog.open || dialog.dataset.look!=="synth") return;
    const a=$("engine-open").getBoundingClientRect(), width=dialog.offsetWidth;
    const x=Math.max(12,Math.min(window.innerWidth-width-12,a.right-width));
    const below=a.bottom+8, above=a.top-8-dialog.offsetHeight;
    const y=below+dialog.offsetHeight<=window.innerHeight-12?below:
      above>=12?above:Math.max(12,window.innerHeight-dialog.offsetHeight-12);
    dialog.style.setProperty("--synth-menu-x",x+"px");
    dialog.style.setProperty("--synth-menu-y",y+"px");
  }
  function closeEngine() {
    const dialog=$("engine-dialog");
    if(!dialog.open || escapeEngine) return;
    cancelAnimations(dialog);
    const finish=()=>{escapeEngine=null;if(dialog.open)dialog.close()};
    escapeEngine=morph(dialog,$("engine-open").getBoundingClientRect(),true,155);
    if (escapeEngine) escapeEngine.finished.then(finish,()=>{});else finish();
  }
  function mount() {
    const dialog=$("engine-dialog"), trigger=$("engine-open");
    trigger.onclick=showEngine;
    $("engine-dialog-close").form.addEventListener("submit",event=>{
      if(dialog.dataset.look==="synth"){event.preventDefault();closeEngine()}
    });
    dialog.addEventListener("cancel",event=>{
      if(dialog.dataset.look==="synth"){event.preventDefault();closeEngine()}
    });
    dialog.addEventListener("click",event=>{
      if (dialog.dataset.look!=="synth" || event.target!==dialog) return;
      const b=dialog.getBoundingClientRect();
      if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)closeEngine();
    });
    dialog.addEventListener("close",()=>{
      if(dialog.open)return;
      cancelAnimations(dialog);
      escapeEngine=null;
      trigger.setAttribute("aria-expanded","false");
      if (["synth","clean","models"].includes(panel()) && !trigger.hidden) trigger.focus({preventScroll:true});
    });
    window.addEventListener("resize",positionEngine);
    document.addEventListener("keydown", event=>{
      if(panel()!=="synth" || !session || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      if(event.key==="Escape" && sessionOpen && session.host.contains(document.activeElement)){
        event.preventDefault();setSession(false,true);
      }
      if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key==="Enter" && !event.repeat && !event.isComposing){
        event.preventDefault();
        if (!session.go.disabled) session.go.click();
      }
    });
    document.addEventListener("pointerdown",event=>{
      if(sessionOpen && session?.host.isConnected && !session.host.contains(event.target))setSession(false,false);
    });
  }

  // A disclosure expands in flow, so it never covers editors or number inputs.
  function splitting(settings) {
    const put=(key,val)=>{settings[key]=val;changed()};
    const title=el("span",{className:"synth-split-title"},"切分及輸出設定");
    const value=el("span",{className:"synth-split-value"});
    const expanded=el("button",{type:"button",className:"synth-disclose","aria-controls":"synth-split-body"},icon("split"),title,value,icon("down"));
    const threshold=el("input",{type:"number",min:20,max:2000,value:settings.splitAt||160,id:"synth-split-at",
      onchange:e=>{put("splitAt",e.target.valueAsNumber||160);describe()}});
    const gap=field("段落停頓（ms）",el("input",{type:"number",min:0,max:5000,value:settings.splitGapMs??150,id:"synth-split-gap",
      onchange:e=>put("splitGapMs",e.target.valueAsNumber||0)}));
    const merge=el("input",{type:"checkbox",checked:!settings.splitSeparate,
      onchange:e=>{put("splitSeparate",!e.target.checked);describe()}});
    const fields=box("synth-split-fields",field("每段最多字數",threshold),gap,
      el("label",{className:"synth-check"},merge,"合併輸出"));
    const enabled=el("input",{type:"checkbox",checked:!!settings.splitEnabled,
      onchange:e=>{put("splitEnabled",e.target.checked);describe()}});
    const inner=box("synth-disclosure-inner",el("label",{className:"synth-check"},enabled,"切分生成"),
      hint("會盡量喺標點前切段；同一個模型會保持載入，直到全篇完成。"),fields);
    const content=box("synth-disclosure-body",inner);
    content.id="synth-split-body";
    function describe(){
      value.textContent=!settings.splitEnabled?"不切分":(settings.splitAt||160)+" 字 · "+(settings.splitSeparate?"分開輸出":"合併輸出");
      fields.hidden=!settings.splitEnabled;
      gap.hidden=!!settings.splitSeparate;
    }
    function sync(){
      expanded.setAttribute("aria-expanded",String(splitOpen));
      content.inert=!splitOpen;
      content.classList.toggle("is-open",splitOpen);
    }
    expanded.onclick=()=>{splitOpen=!splitOpen;sync()};
    describe();sync();
    return box("synth-disclosure",expanded,content);
  }
  function composer(engine,mode,settings,update) {
    const count=el("span",{id:"synth-character-count",className:"synth-count"});
    const editor=area("text",draft.text||"","例如：今晚八點半喺旺角站等。",v=>{
      draft.text=v;changed();meters();syncControls();
    });
    editor.maxLength=10000;
    editor.setAttribute("aria-describedby","synth-character-count");
    function meters(){
      const n=Array.from(editor.value).length;
      count.textContent=n.toLocaleString("zh-HK")+" 字";
      count.parentElement?.style.setProperty("--script-fill",(n?Math.max(6,n/100)+"%":"0%"));
    }
    const filters=[field("工作模式",select(Object.fromEntries(engine.modes.map(m=>[m.id,m.label])),mode.id,
      v=>{update("mode",v);expressionTab="reference";reopenFocus("mode");},"mode"))];
    if(mode.languages)filters.push(field("台詞語言",select(Object.fromEntries(engine.languageOptions.map(id=>[id,lang[id]])),
      engine.languageOptions.includes(settings.language)?settings.language:engine.languageOptions[0],v=>update("language",v),"language")));
    if(engine.speed)filters.push(field("語速",select({0.5:"0.5 ×",0.75:"0.75 ×",1:"1.0 ×",1.25:"1.25 ×",1.5:"1.5 ×",2:"2.0 ×"},
      String(settings.speed||1),v=>update("speed",Number(v)),"speed")));
    const result=el("section",{className:"synth-card synth-copy"},
      badge("01","台詞","用同一段台詞試讀，或者合成全文。"),
      box("synth-filters",...filters),
      box("synth-paper",box("synth-paper-header",el("label",{htmlFor:"text"},"要讀出的文字"),icon("edit")),editor,
        box("synth-paper-footer",el("span",{},"台詞草稿會自動儲存"),count)),
      splitting(settings));
    meters();
    return result;
  }


  function voiceSource(k,engine,settings,mode) {
    const root=box("synth-source"), active=selectedVoice();
    function choose(id,focus){
      const voice=voices.find(v=>v.id===id);
      if(voice){
        useVoice(voice);
        const asr=speakerASR(k,settings);
        if(!asr.text&&!asr.pending&&!asr.manual)recognizeReference(asr);
      }else replaceReference("","");
      persist();
      reopenFocus(focus);
    }
    if(voices.length){
      const roles=Object.fromEntries([["","單次錄音"],...voices.map(v=>[v.id,v.name])]);
      root.append(field("角色",select(roles,active?.id||"",id=>choose(id,"voice"),"voice")),
        box("voice-choices synth-roles",...voices.map((voice,index)=>{
          const id="synth-role-"+index;
          const choice=btn("",()=>choose(voice.id,id),{
            id,className:"voice-choice","aria-pressed":String(voice.id===active?.id),
            "aria-label":"選擇角色 "+voice.name,title:voice.name,
          });
          choice.append(avatarIcon(voice),el("span",{},voice.name));
          return choice;
        })));
    }
    const rule=engine.minReference?"建議 "+engine.minReference+" 至 "+engine.maxReference+" 秒清晰單人錄音。":
      engine.maxReference?"建議最多 "+engine.maxReference+" 秒清晰單人錄音。":"建議用清晰、無背景音樂嘅單人錄音。";
    const fileTitle=el("strong",{},draft.reference?"更換參考錄音":"拖入參考錄音，或點擊匯入");
    const inner=box("synth-import-copy",fileTitle,el("span",{},"WAV · MP3 · MP4 · M4A · AAC · MOV"));
    const load=el("p",{className:"synth-upload-status hint",role:"status"});
    const file=el("input",{type:"file",id:"reference",accept:mediaAccept,className:"synth-file-input",
      "aria-label":"參考錄音",onchange:e=>{const selected=e.target.files[0];e.target.value="";if(selected)importFile(selected)}});
    const drop=el("label",{className:"synth-import"},file,box("synth-file-mark",icon("file")),inner);
    const containsFiles=e=>Array.from(e.dataTransfer.types).includes("Files");
    let dragDepth=0;
    drop.addEventListener("dragenter",e=>{if(containsFiles(e)){e.preventDefault();dragDepth++;drop.classList.add("is-dragging")}});
    drop.addEventListener("dragover",e=>{if(containsFiles(e)){e.preventDefault();e.dataTransfer.dropEffect="copy"}});
    drop.addEventListener("dragleave",()=>{if(--dragDepth<=0){dragDepth=0;drop.classList.remove("is-dragging")}});
    drop.addEventListener("drop",e=>{
      if(!containsFiles(e))return;
      e.preventDefault();dragDepth=0;drop.classList.remove("is-dragging");
      const files=e.dataTransfer.files;
      if(files.length!==1){load.textContent="每次只可匯入一段參考錄音。";return}
      importFile(files[0]);
    });
    async function importFile(selected) {
      const ext=selected.name.slice(selected.name.lastIndexOf(".")).toLowerCase();
      if(!mediaAccept.split(",").includes(ext)){load.textContent="請揀 WAV、MP3、MP4、M4A、AAC 或 MOV。";return}
      const ticket=++referenceMutation;
      uploading={k,ticket};
      load.textContent="正在匯入 "+selected.name+"…";syncControls();
      try{
        const res=await api("reference","POST",selected);
        if(ticket!==referenceMutation || draft.engine!==k || panel()!=="synth" ||
            !selectedMode(engines[k],settings.mode).reference)return;
        const chosen=speakerASR(k,settings).language;
        replaceReference(res.id,selected.name);
        settings.refLang=chosen;settings.refLangFor=res.id;
        const asr=speakerASR(k,settings);
        asr.language=chosen;
        recognizeReference(asr);
        persist();render();
      }catch(err){
        if(ticket===referenceMutation && draft.engine===k && panel()==="synth"){
          load.textContent=err.message;
          if(!load.isConnected)notice(err);
        }
      }finally{
        if(uploading?.ticket===ticket){uploading=null;syncControls()}
      }
    }
    root.append(drop,hint(rule),load);
    if(draft.reference){
      const clear=btn("移除參考",()=>{replaceReference("","");persist();reopenFocus(voices.length?"voice":"reference")});
      root.append(box("synth-listen",box("synth-listen-top",icon("wave"),
        el("strong",{},draft.referenceName||"已匯入錄音"),clear),
        el("audio",{controls:true,preload:"metadata",src:"/api/reference/"+draft.reference,"aria-label":"試聽參考錄音"})));
      root.append(asrPanel("reference-asr",speakerASR(k,settings),{
        textID:"transcript",languageID:"refLang",textLabel:"參考逐字稿",
        hint:mode.transcript?"請核對逐字稿，令音訊同文字吻合。":"此模式只用參考音訊；逐字稿只供查看與校對。",
      }));
    }else root.append(hint("匯入之後可選語言、自動辨識同手動校對。"));
    return root;
  }
  function expression(engine,mode,settings,update) {
    const fields=[];
    if(mode.speaker)fields.push(field("預設聲線",select(
      Object.fromEntries(engine.speakers.map(name=>[name,name])),
      settings.speaker||engine.speakers[0],v=>update("speaker",v),"speaker")));
    if(mode.instruction||mode.style)fields.push(field(
      mode.id==="design"?"聲線描述":mode.emotion==="text"?"情緒描述":"講法指示",
      area("instruction",settings.instructions?.[mode.id]??settings.instruction??"",
        "例如：節奏稍慢，聲音自然，像跟朋友聊天。",v=>{
          settings.instructions||={};settings.instructions[mode.id]=v;changed();syncControls();
        })));
    if(mode.emotion)fields.push(...emotionFields(mode.emotion,settings,update));
    return box("synth-expression",hint(mode.reference?"喺參考音色之上調整講法，唔會改動原錄音。":"所選模式毋須參考錄音。"),...fields);
  }
  function direction(k,engine,mode,settings,update) {
    const label=badge("02","音色與講法",mode.reference?"揀角色，或者匯入你想參考嘅錄音。":"用預設聲線或文字描述設定講法。");
    const needsExpression=!!(mode.speaker||mode.instruction||mode.style||mode.emotion);
    if(!mode.reference || !needsExpression)
      return el("section",{className:"synth-card synth-direction"},label,
        mode.reference?voiceSource(k,engine,settings,mode):expression(engine,mode,settings,update));
    const keys=["reference","expression"], panes=[
      voiceSource(k,engine,settings,mode),expression(engine,mode,settings,update),
    ];
    const tabs=el("div",{className:"synth-tabs",role:"tablist","aria-label":"音色設定頁籤"});
    const buttons=keys.map((key,i)=>el("button",{type:"button",role:"tab",id:"synth-tab-"+key,
      "aria-controls":"synth-panel-"+key,onclick:()=>activate(i,true)},i?"講法與情緒":"參考音色"));
    tabs.append(...buttons);
    keys.forEach((key,i)=>{
      panes[i].id="synth-panel-"+key;
      panes[i].setAttribute("role","tabpanel");
      panes[i].setAttribute("aria-labelledby",buttons[i].id);
    });
    function activate(i,animate=false){
      expressionTab=keys[i];
      tabs.classList.toggle("is-second",i===1);
      buttons.forEach((button,index)=>{
        button.setAttribute("aria-selected",String(i===index));button.tabIndex=i===index?0:-1;
        if(index!==i)panes[index].querySelectorAll("audio").forEach(audio=>audio.pause());
        panes[index].hidden=i!==index;
      });
      const pane=panes[i];
      if(animate && motion() && pane.animate){
        cancelAnimations(pane);pane.animate([{opacity:.32,transform:"translateY(4px)"},{opacity:1,transform:"none"}],{duration:200,easing});
      }
    }
    tabs.addEventListener("keydown",event=>{
      const i=buttons.indexOf(event.target);
      if(i<0||!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
      event.preventDefault();const next=event.key==="Home"?0:event.key==="End"?1:1-i;
      activate(next,true);buttons[next].focus();
    });
    activate(expressionTab==="expression"?1:0);
    return el("section",{className:"synth-card synth-direction"},label,tabs,...panes);
  }
  function models(k,engine,mode,settings,variant,update) {
    const options=[];
    if(k==="gpt-sovits"){
      if(engine.variants.length>1)options.push(field("GPT-SoVITS 基礎版本",select(
        Object.fromEntries(engine.variants.map(v=>[v,variantName(v)+(engine.availableVariants?.includes(v)?"":"（未就緒）")])),
        variant,v=>{update("variant",v);reopenFocus("gpt-variant")},"gpt-variant")));
      const trained=selectedTrainedModel(settings,variant), choice=modelChoice(settings,variant), voice=selectedVoice();
      const base=variantName(variant)+" 基礎模型";
      const weights=modelOptions(base,trained,variant);
      if(voice){
        const defaultKey=profileTrainedDefault(voice,variant);
        weights[roleModelChoice]="跟角色預設 · "+(trainedFor(defaultKey,variant)?.name||base);
      }
      options.push(field("GPT-SoVITS 模型",select(weights,choice,id=>{
        saveModelChoice(settings,variant,id);changed();reopenFocus("trained-model");
      },"trained-model")));
      if(selectedVoice() && trained && !selectedVoice().modelProjects?.includes(trained))options.push(
        btn("將所選模型加入此角色",async()=>{
          const voice=selectedVoice();
          const updated=await api("profiles/"+voice.id,"PUT",{...voice,modelProjects:[...(voice.modelProjects||[]),trained]});
          voices=voices.map(item=>item.id===updated.id?updated:item);
          render();notice("已連結「"+updated.name+"」；可在聲音庫設定預設模型。");
        },{className:"synth-attach-model"}));
      options.push(btn("匯入微調模型 ZIP",()=>showModelImport(model=>{
        saveModelChoice(settings,model.variant||variant,model.id);persist();
      }),{className:"synth-attach-model"}));
    }else{
      options.push(box("synth-model-description",
        el("strong",{},catalog[k]?.[0]||engine.title||k),
        hint(variantName(variant)||engine.variants.map(variantName).join(" · ")||"目前工作模式："+mode.label)));
    }
    const target=selectedTTS(k,settings,engine,mode);
    const status=el("p",{id:"tts-resident-status",role:"status"},"正在讀取常駐模型…");
    const ready=canRun(engine,mode,variant);
    const start=btn("開始啟動 TTS 模型",async()=>{
      if(shelf?.start!==start||shelf.lock)return;
      const local=shelf;
      local.lock=true;updateShelf();
      try{await startResidentTTS(target)}
      finally{local.lock=false;await refreshShelf(local)}
    });
    const stop=btn("停止 TTS 模型",async()=>{
      if(shelf?.stop!==stop||shelf.lock)return;
      const local=shelf;
      local.lock=true;updateShelf();
      try{
        const p=await api("tts/resident");
        if(p.kind==="tts")await api("tts/stop","POST",{id:p.id});
      }finally{local.lock=false;await refreshShelf(local)}
    },{disabled:true});
    const resident=box("synth-resident",
      el("strong",{},"模型常駐"),status,
      box("synth-resident-buttons",start,stop));
    shelf={target,ready,start,stop,status,resident:null,lock:false,error:""};
    updateShelf(jobIsland.resident);
    // Normal status comes from the shared poller. Seed it on first entry.
    if(!jobIsland.resident)refreshShelf(shelf);
    return el("section",{className:"synth-card synth-models"},badge("03","模型與預熱","切換基礎版本、微調權重，或預先載入模型。"),
      box("synth-model-controls",...options,
        ...(!ready?[btn("前往模型管理",()=>setTab("models"),{className:"synth-attach-model"})]:[])),resident);
  }
  async function refreshShelf(local){
    try{
      const resident=await api("tts/resident");
      if(shelf===local){local.error="";jobIsland.resident=resident;updateShelf(resident);syncControls()}
    }catch(err){
      if(shelf===local){local.error=err.message;updateShelf()}
    }
  }
  function updateShelf(resident) {
    if(!shelf)return;
    if(resident)shelf.resident=resident;
    const {status,ready,start,stop,lock,error,target}=shelf;
    const p=shelf.resident;
    start.disabled=!ready || lock || ttsSwitching || !!p?.busy || jobActive(currentJob) || !!(p?.id&&sameTTS(p,target)) || (!p&&!error);
    stop.disabled=lock || !!p?.busy || jobActive(currentJob) || p?.kind!=="tts";
    quietText(status,p?.id?"常駐中："+residentName(p)+(sameTTS(p,target)?"":"（與所選模型唔同）"):
      p?.busy?"正在處理作業。":error||(!p?"正在讀取常駐模型…":"目前無常駐模型。"));
  }


  function consoleBar(){
    const glyph=box("synth-job-icon",icon("wave"));
    const stage=el("span",{className:"synth-stage"},"等候作業");
    const percentage=el("span",{className:"synth-percentage",hidden:true});
    const toggle=el("button",{type:"button",className:"synth-task-toggle",id:"synth-task-toggle",
      "aria-controls":"synth-task-detail","aria-expanded":"false","aria-label":"作業狀態",
      onclick:()=>setSession(!sessionOpen,false)},glyph,stage,percentage,icon("down"));
    const message=el("p",{id:"synth-readiness",className:"synth-readiness",role:"status"});
    const title=el("strong",{id:"synth-task-title"},"作業狀態");
    const detailText=el("p",{className:"synth-detail-copy",role:"status"});
    const process=el("progress",{"aria-label":"合成作業進度",hidden:true});
    const detailsActions=box("synth-detail-actions");
    const detail=el("section",{id:"synth-task-detail",className:"synth-task-detail",hidden:true,inert:true,
      "aria-labelledby":title.id},
      box("synth-detail-head",title,btn("",()=>setSession(false,true),{"aria-label":"收起作業狀態",className:"synth-icon-button"})),
      process,detailText,detailsActions);
    detail.querySelector("button").append(icon("close"));
    const preview=btn("試讀第一句",()=>run(true),{className:"synth-preview","aria-describedby":message.id});
    preview.prepend(icon("play"));
    const go=btn("生成全文",()=>run(false),{className:"primary synth-generate","aria-describedby":message.id});
    go.append(icon("arrow"));
    const host=el("section",{className:"synth-console","aria-label":"合成同作業狀態"},
      detail,box("synth-console-inner",box("synth-console-state",toggle,message),
      box("synth-console-actions",preview,go)));
    session={host,detail,title,detailText,process,detailsActions,glyph,stage,percentage,toggle,message,preview,go,
      statusKey:null,iconName:"wave",animation:null};
    if(sessionOpen){detail.hidden=false;detail.inert=false;toggle.setAttribute("aria-expanded","true")}
    return host;
  }
  function setSession(open,focus=false){
    if(!session || sessionOpen===open)return;
    const s=session;
    const {detail,toggle}=s;
    const anchor=toggle.getBoundingClientRect();
    sessionOpen=open;
    toggle.setAttribute("aria-expanded",String(open));
    s.animation?.cancel();
    s.animation=null;
    if(open){
      detail.hidden=false;detail.inert=false;
      s.animation=morph(detail,anchor);
    }else{
      if(focus||detail.contains(document.activeElement))toggle.focus({preventScroll:true});
      detail.inert=true;
      const finish=()=>{
        if(session===s&&!sessionOpen){detail.hidden=true;s.animation?.cancel();s.animation=null}
      };
      s.animation=morph(detail,anchor,true,170);
      if(s.animation)s.animation.finished.then(finish,()=>{});else finish();
    }
  }
  function disableReason(){
    if(!desk)return "";
    const {k,engine,mode,settings,variant}=desk;
    if(jobActive(currentJob)||mic||shelf?.resident?.busy)return "聲台有作業進行中";
    if(!canRun(engine,mode,variant))return "所選模型未就緒";
    if(shelf?.lock)return "正在切換常駐模型";
    if(flight)return "正在提交合成";
    if(uploading?.k===k && uploading.ticket===referenceMutation && mode.reference)return "正在匯入參考錄音";
    if(!draft.text?.trim())return "請先輸入台詞";
    if(mode.reference && !draft.reference)return "請選擇角色或匯入參考錄音";
    if(mode.transcript){
      const ctx=speakerASR(k,settings);
      if(!ctx.text?.trim())return ctx.pending?"正在辨識參考錄音":"請補上參考逐字稿";
    }
    if(mode.instruction && !(settings.instructions?.[mode.id]??settings.instruction??"").trim())
      return "請填寫「講法與情緒」嘅描述";
    if(mode.emotion==="audio" && !settings.emotionReference)return "請喺「講法與情緒」匯入情緒錄音";
    return "";
  }
  function syncControls(){
    if(!session||!desk)return;
    const why=disableReason();
    session.preview.disabled=session.go.disabled=!!why;
    quietText(session.message,why||"可以生成 · Ctrl + Enter");
  }
  async function run(preview){
    if(!session||disableReason())return;
    flight=true;syncControls();
    try{
      await submit(preview);
    }finally{
      flight=false;syncControls();
    }
  }
  function updateJob(j,resident) {
    if(!session?.host.isConnected)return;
    updateShelf(resident);
    syncControls();
    const s=session, active=jobActive(j), label=titles[j?.kind]||"聲台作業";
    const total=Number(j?.total)||0, complete=Math.max(0,Math.min(total,Number(j?.completed)||0));
    const known=active&&total>0;
    const name=j?active?label+" · "+states[j.status]:states[j.status]||label:
      mic?"STS 即時收音":resident?.id?"模型常駐中":"等候作業";
    const glyph=j?.status==="done"?"check":j?.status==="failed"||j?.status==="cancelled"?"close":
      active||mic?"wave":resident?.id?"clock":"wave";
    if(glyph!==s.iconName){
      s.glyph.replaceChildren(icon(glyph));s.iconName=glyph;
      if(glyph==="check"&&motion())s.glyph.animate([{transform:"scale(.8)"},{transform:"scale(1.1)"},{transform:"scale(1)"}],{duration:300,easing});
    }
    s.toggle.dataset.state=j?.status||"idle";
    quietText(s.stage,name);quietText(s.title,j?label+" · "+(states[j.status]||"狀態"):"作業狀態");
    s.percentage.hidden=!known;
    quietText(s.percentage,known?Math.round(100*complete/total)+"%":"");
    s.process.hidden=!active;
    if(known){s.process.max=total;s.process.value=complete}else s.process.removeAttribute("value");
    const info=[...(j?[j.detail,j.warning,known?complete+" / "+total+" 段":""]:[]),
      resident?.id?"常駐："+residentName(resident):"",mic?"咪高峰收音中":""].filter(Boolean);
    quietText(s.detailText,info.join(" · ")||"呢度會顯示生成、預熱同其他聲台作業嘅進度。");
    const key=[j?.id,j?.status,mic?"mic":"file"].join(":");
    if(s.statusKey!==key){
      s.statusKey=key;
      const buttons=[];
      if(mic)buttons.push(btn("停止收音",stopMic));
      else if(active)buttons.push(btn("取消作業",async()=>{
        currentJob=await api("cancel/"+j.id,"POST");showJob();
      },{disabled:j.status==="cancelling"}));
      else if(j?.status==="done"&&["synthesis","sts"].includes(j.kind))
        buttons.push(btn("試聽及匯出",()=>setTab("history")));
      else if(j?.status==="done"&&j.kind==="clean")buttons.push(btn("查看清理結果",()=>setTab("clean")));
      else if(["dataset","training","auto-training"].includes(j?.kind)&&["done","failed"].includes(j.status))
        buttons.push(btn("查看訓練結果",()=>setTab("training")));
      s.detailsActions.replaceChildren(...buttons);
    }
  }

  function draw(){
    const k=draft.engine,engine=engines[k],settings=d(),mode=selectedMode(engine,settings.mode);
    const variant=k==="gpt-sovits"?gptVariant(settings,engine):mode.variant;
    desk={k,engine,settings,mode,variant};
    const update=(key,value)=>{settings[key]=value;changed();syncControls()};
    const workspace=box("synth-desk",
      box("synth-layout",composer(engine,mode,settings,update),direction(k,engine,mode,settings,update),
        models(k,engine,mode,settings,variant,update)),
      consoleBar());
    $("work").replaceChildren(workspace);
    studioControls.enhance(workspace);
    studioControls.disclosures(workspace);
    syncControls();
    const host=session.host;
    const measure=()=>{
      if(host.isConnected)document.body.style.setProperty("--synth-dock-height",Math.ceil(host.getBoundingClientRect().height)+"px");
    };
    measure();
    uiHeight=new ResizeObserver(measure);uiHeight.observe(host);
  }
  return {mount,hero,beforeRender,render:draw,syncControls,updateJob};
})();
