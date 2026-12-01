"use strict";

// STS and Voice Library share the new instrument cards, while the resident
// worker, mic stream, profile API, and export handlers keep their original roles.
const voiceWorkspaces = (() => {
  const {icon,motion}=studioControls;
  const audioFormats="WAV · MP3 · MP4 · M4A · AAC · MOV";
  const jobKinds=new Set(["sts","sts-live","sts-warm"]);
  let stsMode="file", monitor=null, voiceQuery="", saving=null, avatarUpload=0, stsCommand=false, devicesExpanded=false;

  function heading(mark,title,description,glyph){
    return box("vw-heading",box("vw-index",mark?el("span",{},mark):icon(glyph)),
      box("vw-heading-copy",el("h2",{},title),description?el("p",{},description):""));
  }
  function card(mark,title,description,...children){
    return el("section",{className:"vw-card"},heading(mark,title,description,"wave"),...children);
  }
  function minor(text){return el("p",{className:"vw-note"},text)}
  function action(text,handler,glyph,props={}){
    const button=btn(text,handler,props);
    if(glyph)button.prepend(icon(glyph));
    return button;
  }
  function chip(text,tone=""){
    const node=el("span",{className:"vw-chip"},text);
    if(tone)node.dataset.tone=tone;
    return node;
  }
  function hero(route){
    const host=$("voice-hero-tools");
    host.replaceChildren();
    host.hidden=!["sts","voices"].includes(route);
    monitor=null;
    if(route==="voices"){
      $("subtitle").textContent="集中試聽、編輯同管理每個角色嘅聲線及微調模型。";
      host.append(box("vw-hero-copy",el("span",{className:"vw-overline"},"本機收藏"),
        el("strong",{},voices.length+" 個角色")),
      action("新增角色",()=>beginEdit(),"plus",{id:"voice-new",className:"primary"}));
    }else if(route==="sts"){
      $("subtitle").textContent="保留原句內容同講法，換成目標音色。";
    }
  }
  function reveal(element){
    if(!element||!motion()||!element.animate)return;
    element.animate([{opacity:.48,transform:"translateY(5px)"},{opacity:1,transform:"none"}],
      {duration:225,easing:"cubic-bezier(.21,.72,.18,1)"});
  }
  function tabs(id,labels,current,activate){
    const row=el("div",{id:id+"-tabs",className:"vw-tabs",role:"tablist","aria-label":id==="sts-workflow"?"STS 來源方式":"微調版本"});
    const buttons=labels.map(([key,label,glyph])=>{
      const button=el("button",{type:"button",id:id+"-tab-"+key,role:"tab","aria-controls":id+"-"+key,
        onclick:()=>select(key,true)},...(glyph?[icon(glyph)]:[]),el("span",{},label));
      return button;
    });
    row.append(...buttons);
    row.style.setProperty("--vw-tabs-count",labels.length);
    function select(key,fire=false,focus=false){
      const index=labels.findIndex(x=>x[0]===key);
      if(index<0||buttons[index].disabled)return;
      row.style.setProperty("--vw-tabs-index",index);
      buttons.forEach((b,i)=>{
        b.setAttribute("aria-selected",String(i===index));b.tabIndex=i===index?0:-1;
      });
      if(focus)buttons[index].focus({preventScroll:true});
      if(fire)activate(key);
    }
    row.addEventListener("keydown",e=>{
      const current=buttons.indexOf(e.target);if(current<0)return;
      const key=e.key,n=buttons.length;
      if(!["ArrowLeft","ArrowRight","Home","End"].includes(key))return;
      const next=key==="Home"?0:key==="End"?n-1:(current+(key==="ArrowLeft"?n-1:1))%n;
      e.preventDefault();select(labels[next][0],true,true);
    });
    select(current);
    return {row,buttons};
  }
  function audioNode(id,label,preload="none"){
    return el("audio",{controls:true,preload,src:"/api/reference/"+id,"aria-label":label});
  }
  function importDrop(id,title,description,accept,pick,disabled=false){
    const input=el("input",{type:"file",id,accept,disabled,"aria-label":title,className:"vw-file-input",
      onchange:e=>{const file=e.target.files[0];e.target.value="";if(file)choose(file)}});
    const note=el("p",{className:"vw-note vw-upload-status",role:"status"});
    const target=el("label",{className:"vw-drop"+(disabled?" is-disabled":"")},
      input,box("vw-drop-icon",icon("file")),box("vw-drop-text",el("strong",{},title),el("span",{},description)));
    let depth=0;
    const owns=e=>Array.from(e.dataTransfer?.types||[]).includes("Files");
    async function choose(file) {
      if(disabled)return;
      const ext=file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
      if(!accept.split(",").includes(ext)){note.textContent="呢個格式未支援。";return}
      try{await pick(file)}catch(error){if(note.isConnected)note.textContent=error.message;else notice(error)}
    }
    target.addEventListener("dragenter",e=>{if(owns(e)){e.preventDefault();if(!disabled){depth++;target.classList.add("is-dragging")}}});
    target.addEventListener("dragover",e=>{if(owns(e)){e.preventDefault();e.dataTransfer.dropEffect=disabled?"none":"copy"}});
    target.addEventListener("dragleave",()=>{if(--depth<=0){depth=0;target.classList.remove("is-dragging")}});
    target.addEventListener("drop",e=>{
      if(!owns(e))return;
      e.preventDefault();depth=0;target.classList.remove("is-dragging");
      if(disabled)return;
      if(e.dataTransfer.files.length!==1){note.textContent="每次匯入一個檔案。";return}
      choose(e.dataTransfer.files[0]);
    });
    return box("vw-import",target,note);
  }
  function soundPreview(value,label,clear){
    if(!value)return null;
    return box("vw-listen",
      box("vw-listen-head",icon("wave"),el("strong",{},value.name),
        Number.isFinite(value.seconds)?chip(value.seconds.toFixed(1)+" 秒"):"",
        ...(clear?[btn("移除",clear,{"aria-label":"移除"+label})]:[])),
      audioNode(value.id,"試聽"+label,"metadata"));
  }
  function rolePills(pressed,pick,disabled){
    return box("voice-choices vw-pills",...voices.map((voice,i)=>{
      const b=btn("",()=>pick(voice.id,"sts-voice-"+i),{id:"sts-voice-"+i,className:"voice-choice",
        "aria-label":"選擇角色 "+voice.name,"aria-pressed":String(voice.id===pressed),disabled});
      b.append(avatarIcon(voice),el("span",{},voice.name));return b;
    }));
  }

  async function command(run,focus){
    if(stsCommand||jobActive(currentJob))return;
    stsCommand=true;stsState(currentJob,jobIsland.resident);
    try{await run()}finally{stsCommand=false;if(panel()==="sts")stsDesk(focus)}
  }
  function stsDesk(focus=""){
    if(panel()!=="sts")return;
    const oldDesk=$("work").querySelector(".vw-sts");
    if(oldDesk && oldDesk.contains(document.activeElement) && !focus)focus=document.activeElement.id.replace(/-trigger$/,"");
    studioControls.dismiss(true);
    if(!sts.models&&!sts.catalogPending){
      sts.catalogPending=true;
      api("sts/models").then(rows=>{
        if(!Array.isArray(rows))throw Error("模型清單格式有誤。");
        sts.models=rows;
        if(panel()==="sts")stsDesk();
      }).catch(err=>stsStatus("未能讀取 STS 模型："+err.message)).finally(()=>{sts.catalogPending=false});
    }
    const details=sts.models?.find(x=>x.id===sts.model);
    const ready=details?.ready??(sts.model==="cosyvoice3"&&!!engines.cosyvoice3?.ready);
    const canMic=details?.mic??sts.model==="cosyvoice3";
    const seed=sts.model==="seed-vc-tiny";
    const locked=!!(mic||sts.running||sts.loading||sts.warming||stsCommand);
    const labels=sts.models?.length?sts.models:Object.entries(stsNames).map(([id,name])=>({id,name}));
    const picker=select(Object.fromEntries(labels.map(x=>[x.id,x.name+(x.ready===false?" · 未就緒":"")])),
      sts.model,value=>{
        if(locked)return;
        stopSTSPreview();sts.model=value;sts.message="";sts.warmMessage="";sts.job=null;sts.result=null;
        render();studioControls.focus("sts-model");
      },"sts-model");
    picker.disabled=locked;
    const heroHost=$("voice-hero-tools");
    const engineState=chip(ready?"模型已就緒":"模型未就緒",ready?"ready":"");
    heroHost.replaceChildren(box("vw-sts-engine",field("STS 模型",picker),
      box("vw-chipline",engineState,chip(canMic?"錄音及即時":"錄音轉換"))));
    studioControls.enhance(heroHost);
    async function upload(key,file){
      if(sts.loading||sts.running||sts.warming||mic||stsCommand)return;
      sts.loading=true;stsStatus("正在匯入「"+file.name+"」…");stsDesk();
      try{
        const reference=await api("reference","POST",file);
        sts[key]={...reference,name:file.name};
        if(key==="reference")sts.voiceId="";
        sts.result=null;sts.job=null;stsStatus("");
      }catch(error){stsStatus(error.message)}
      finally{sts.loading=false;if(panel()==="sts")stsDesk()}
    }
    function clear(key){
      if(locked)return;
      sts[key]=null;
      if(key==="reference")sts.voiceId="";
      sts.result=null;sts.job=null;stsStatus("");stsDesk("sts-"+key);
    }
    function applyRole(id,focusId){
      if(locked)return;
      const role=voices.find(v=>v.id===id);
      sts.voiceId=role?.id||"";
      sts.reference=role?.reference?{id:role.reference,name:role.name,seconds:role.seconds}:null;
      sts.result=null;sts.job=null;stsStatus("");
      stsDesk(focusId);
    }
    const role=select({"":"自選參考檔",...Object.fromEntries(voices.map(v=>[v.id,v.name]))},
      sts.voiceId||"",value=>applyRole(value,"sts-role"),"sts-role");
    role.disabled=locked;
    const target=card("02","目標音色","揀聲音庫角色，或者匯入單次參考錄音。",
      field("角色參考",role),voices.length?rolePills(sts.voiceId,applyRole,locked):minor("聲音庫未有角色。可直接匯入目標音色。"),
      importDrop("sts-reference","目標音色參考 · 2–20 秒",audioFormats,mediaAccept,file=>upload("reference",file),locked),
      ...(sts.reference?[soundPreview(sts.reference,"目標音色",locked?null:()=>clear("reference"))]:
        [minor("揀一段較乾淨、同一個人講嘢嘅錄音。")]));
    target.classList.add("vw-target");

    const micLabel=el("p",{id:"sts-mic",className:"vw-feedback",role:"status"},sts.micMessage||"");
    const micStart=action(mic?"停止咪高峰":"啟動咪高峰",async()=>{
      if(mic){stopMic();return}
      await command(openMic,"sts-mic-toggle");
    },"mic",{id:"sts-mic-toggle",className:mic?"":"primary"});
    const micPane=el("section",{id:"sts-workflow-mic",role:"tabpanel","aria-labelledby":"sts-workflow-tab-mic"},
      box("vw-mic-surface",box("vw-mic-orb",icon("mic")),box("vw-mic-copy",el("strong",{},"TimbreDeck STS"),
        minor(mic?"即時收音已啟動。":canMic?"收音同變聲播放會同步進行。":"呢款模型只支援錄音轉換。"))),
      ...(canMic?[el("details",{className:"vw-device-details",open:devicesExpanded,ontoggle:e=>{devicesExpanded=e.target.open}},el("summary",{},"音訊裝置"),stsDevices(),
        minor("要畀其他程式使用，請選已安裝嘅虛擬音訊線作輸出。"))]:[]),
      canMic&&seed?minor("Seed-VC Tiny 以 300 ms 分幀，跨段保留上下文；請先預熱模型。"):"",
      ...(canMic?[micStart]:[]),micLabel);
    const fileConversion=action("開始轉換及試聽",()=>command(startSTSPreview,"sts-convert"),"play",{id:"sts-convert",className:"primary"});
    const filePane=el("section",{id:"sts-workflow-file",role:"tabpanel","aria-labelledby":"sts-workflow-tab-file"},
      importDrop("sts-source","來源錄音 · 1–25 秒",audioFormats,mediaAccept,file=>upload("source",file),locked),
      ...(sts.source?[soundPreview(sts.source,"來源錄音",locked?null:()=>clear("source"))]:[minor("錄音保留原句語言同節奏，唔會先轉成文字。")]),
      ...(seed&&canMic?[field("Seed-VC 錄音模式",select({"whole":"整段轉換","realtime":"原生即時分幀（300 ms）"},
        sts.seedStreaming?"realtime":"whole",v=>{sts.seedStreaming=v==="realtime"},"sts-seed-mode"))]:[]),
      box("vw-actions",fileConversion,...(sts.audio?[btn("停止試聽",()=>{
        stopSTSPreview();stsStatus("已停止試聽，轉換作業可以繼續。");stsDesk("sts-convert");
      })]:[])));
    const seedPicker=filePane.querySelector("#sts-seed-mode");if(seedPicker)seedPicker.disabled=locked;
    const set=(key,animate=true)=>{
      stsMode=key;
      const showMic=key==="mic";
      for(const [pane,hide] of [[filePane,showMic],[micPane,!showMic]]){
        if(hide)pane.querySelectorAll("audio").forEach(a=>a.pause());
        pane.hidden=hide;
      }
      if(animate)reveal(showMic?micPane:filePane);
    };
    const sourceTabs=tabs("sts-workflow",[["file","錄音轉換","wave"],["mic","咪高峰即時","mic"]],stsMode,set);
    sourceTabs.buttons.forEach((button,i)=>{button.disabled=locked&&((i===1)!==(stsMode==="mic"))});
    set(stsMode,false);
    const source=card("01","來源","先揀錄音轉換，或者用咪高峰即時輸入。",sourceTabs.row,filePane,micPane);
    source.classList.add("vw-source");

    const phase=chip("待命"), progress=el("progress",{className:"vw-progress",hidden:true,"aria-label":"STS 作業進度"});
    const resultInfo=el("p",{id:"sts-audio-status",className:"vw-feedback",role:"status"},sts.message||"");
    const residentLabel=el("p",{className:"vw-note",id:"sts-resident-label",role:"status"},"正在查詢常駐模型…");
    const warm=action("開始啟動 STS 模型",()=>command(warmSTSMic,"sts-warm"),"layers",{id:"sts-warm"});
    const unload=btn("停止 STS 模型",async()=>{
      if(stsCommand)return;
      stsCommand=true;stsState(currentJob,jobIsland.resident);
      try{await unloadSTSMic();jobIsland.resident=await api("tts/resident")}
      finally{stsCommand=false;if(panel()==="sts")stsDesk("sts-unload")}
    },{id:"sts-unload"});
    const output=card("03","模型預熱與輸出","可先預熱模型，完成轉換後喺度試聽同匯出。",
      box("vw-status-line",phase,el("strong",{},stsNames[sts.model]||details?.name||sts.model)),
      ...(details?.summary?[minor(details.summary)]:[]),
      ...(!ready?[minor(sts.model==="cosyvoice3"?"請先喺「模型管理」連接引擎同模型。":"呢款模型未完成安裝。")]:[]),
      progress,
      box("vw-resident",residentLabel,box("vw-actions",warm,unload),
        minor(sts.warmMessage||"預熱後模型會保持常駐，切換前會先確認。")),
      resultInfo,
      ...(sts.job&&sts.result==="done"?[box("vw-listen vw-result",el("strong",{},"轉換結果"),
        el("audio",{controls:true,preload:"metadata",src:"/api/audio/"+sts.job,"aria-label":"試聽 STS 結果"}),
        exportFile("下載完整 WAV","/api/audio/"+sts.job+"?download=1",outputExportName({input:{engine:sts.model,mode:"voice-convert",audioName:sts.source?.name}}),".wav"))]:[]));
    output.classList.add("vw-output");
    const desk=box("vw-sts vw-grid",source,target,output);
    $("work").replaceChildren(desk);
    studioControls.enhance(desk);
    studioControls.disclosures(desk);
    monitor={desk,phase,progress,residentLabel,warm,unload,fileConversion,micStart,ready,canMic,locked};
    stsState(currentJob,jobIsland.resident);
    if(focus)studioControls.focus(focus);
  }
  function stsState(j,resident){
    if(panel()!=="sts"||!monitor?.desk.isConnected)return;
    const {phase,progress,residentLabel,warm,unload,fileConversion,micStart,ready,canMic}=monitor;
    const active=jobActive(j), ourJob=jobKinds.has(j?.kind)&&j?.engine===sts.model;
    const pinned=resident?.kind==="sts"&&resident.engine===sts.model&&!!resident.id;
    const busy=active||!!resident?.busy;
    const loading=!!(sts.warming||sts.running||sts.loading||stsCommand);
    warm.disabled=!ready||!!mic||loading||busy||pinned;
    unload.disabled=loading||!(resident?.kind==="sts"&&resident.id)||(!mic&&busy);
    fileConversion.disabled=!ready||!!mic||loading||busy||!sts.source||!sts.reference;
    micStart.disabled=!mic&&(!ready||!canMic||loading||busy||!sts.reference);
    const state=mic?"即時收音":sts.loading?"匯入中":sts.warming?"模型預熱中":sts.running?"轉換中":
      sts.result==="done"?"已完成":sts.result==="failed"?"未完成":sts.result==="cancelled"?"已取消":busy?"聲台忙碌":pinned?"已預熱":"待命";
    if(phase.textContent!==state)phase.textContent=state;
    phase.dataset.tone=sts.result==="done"||pinned?"ready":mic||busy?"working":"";
    const label=resident?.id?"常駐中："+residentName(resident):resident?"未有常駐模型。":"正在查詢常駐模型…";
    if(residentLabel.textContent!==label)residentLabel.textContent=label;
    progress.hidden=!(ourJob&&active&&!mic);
    if(ourJob&&active&&j.total>0){progress.max=j.total;progress.value=j.completed||0}
    else progress.removeAttribute("value");
  }


  let libraryVariant="v2Pro", profileUpload=0, profilePending=null;
  function linkedKeys(voice){
    return [...new Set([voice.modelProject,...(voice.modelProjects||[]),...Object.values(voice.modelDefaults||{})].filter(Boolean))];
  }
  function modelFor(key){return trainedModels.find(m=>m.id===key)}
  const describes={
    v2Pro:"使用 v2Pro 專用配對權重。",
    v5dev:"只會喺 V5 Dev 合成載入，唔會同 Turbo 權重混用。",
    v5turbo:"只會喺 V5 Turbo 合成載入，唔會同 Dev 權重混用。",
  };
  function beginEdit(voice){
    if(saving)return;
    avatarUpload++;profileUpload++;profilePending=null;
    if(voice)editingVoice={...voice,modelProjects:linkedKeys(voice),modelDefaults:{...(voice.modelDefaults||{})}};
    else{
      const current=draft.reference?speakerASR(draft.engine,d()):null;
      editingVoice={name:"",reference:draft.reference||"",transcript:current?.text||"",language:current?.language||"auto",modelProjects:[],modelDefaults:{}};
    }
    const requested=draft.drafts?.["gpt-sovits"]?.variant;
    libraryVariant=gptVariants.includes(requested)?requested:"v2Pro";
    render();
    $("voice-edit-name")?.focus();
    reveal($("voice-editor"));
  }
  function profileModels(voice){
    const root=card("03","GPT-SoVITS 微調模型","每個版本可以連結多款微調，並獨立指定一個預設。");
    function refresh(focusId){
      if(editingVoice!==voice||!root.isConnected)return;
      const next=profileModels(voice);
      root.replaceWith(next);
      studioControls.enhance(next);
      studioControls.disclosures(next);
      if(focusId)studioControls.focus(focusId);
    }
    const keys=linkedKeys(voice), names={
      "v2Pro":"v2Pro","v5dev":"V5 Dev","v5turbo":"V5 Turbo",
    };
    function add(id){
      if(!id||editingVoice!==voice)return;
      voice.modelProjects=[...new Set([...linkedKeys(voice),id])];
    }
    function detach(key,variant){
      if(voice.modelProject===key)delete voice.modelProject;
      for(const [v,id] of Object.entries(voice.modelDefaults||{}))if(id===key)voice.modelDefaults[v]="";
      voice.modelProjects=linkedKeys(voice).filter(id=>id!==key);
      refresh("voice-model-tab-"+variant);
    }
    const panels=gptVariants.map(variant=>{
      const name=names[variant], attached=keys.map(modelFor).filter(m=>m&&(m.variant||"v2Pro")===variant);
      const available=trainedModels.filter(m=>(m.variant||"v2Pro")===variant&&!keys.includes(m.id));
      const defaultID=profileTrainedDefault(voice,variant);
      const def=select(Object.fromEntries([["",name+" 基礎模型"],...attached.map(m=>[m.id,m.name])]),defaultID,id=>{
        voice.modelDefaults[variant]=id;
        refresh("voice-default-"+variant);
      },"voice-default-"+variant);
      const addChoice=select(Object.fromEntries([["","揀一款已匯入嘅權重"],...available.map(m=>[m.id,m.name])]),"",id=>{
        if(!id)return;
        add(id);refresh("voice-default-"+variant);
      },"voice-add-"+variant);
      const content=el("section",{id:"voice-model-"+variant,role:"tabpanel","aria-labelledby":"voice-model-tab-"+variant},
        minor(describes[variant]),field(name+" 預設權重",def),
        box("vw-linked-list",...(attached.length?attached.map(model=>box("vw-linked-model",
          icon("link"),box("vw-linked-name",el("strong",{},model.name),minor(name)),
          ...(model.id===defaultID?[chip("預設","ready")]:[]),
          btn("解除連結",()=>detach(model.id,variant),{"aria-label":"解除連結 "+model.name}))) :
          [minor("呢個版本未有連結權重，會使用基礎模型。")])),
        ...(available.length?[field("加入 "+name+" 微調模型",addChoice)]:[]),
        action("匯入微調模型 ZIP",()=>showModelImport(entry=>{
          if(editingVoice!==voice)return;
          add(entry.id);
          if(gptVariants.includes(entry.variant))libraryVariant=entry.variant;
        }),"plus",{className:"vw-secondary"}));
      return content;
    });
    function set(variant,animate=true){
      libraryVariant=variant;
      for(const pane of panels){pane.hidden=pane.id!=="voice-model-"+variant;if(!pane.hidden&&animate)reveal(pane)}
    }
    const switches=tabs("voice-model",gptVariants.map(v=>[v,names[v]]),libraryVariant,set);
    const unavailable=keys.filter(key=>!modelFor(key));
    root.append(switches.row,...panels,
      ...(!unavailable.length?[]:[el("details",{className:"vw-missing-models"},el("summary",{},"已失效連結（"+unavailable.length+"）"),
        minor("若原有權重已刪除，可以解除失效連結，再儲存角色。"),
        ...unavailable.map(key=>box("vw-linked-model",el("code",{},key.slice(0,8)),btn("解除連結",()=>detach(key,libraryVariant)))))]));
    set(libraryVariant,false);
    return root;
  }
  function collection(editing){
    const root=card("","角色收藏","試聽參考、套用角色，或者打開編輯。");
    root.classList.add("vw-collection");
    const search=el("input",{id:"voice-search",type:"search",value:voiceQuery,placeholder:"輸入角色名稱",
      oninput:()=>{voiceQuery=search.value;redraw()}});
    const stats=el("span",{className:"vw-note",role:"status"});
    const rows=box("vw-role-list");
    root.append(box("vw-search-line",field("搜尋角色",search),stats),rows);
    function redraw(){
      const q=voiceQuery.trim().toLocaleLowerCase();
      const list=voices.filter(vo=>!q||vo.name.toLocaleLowerCase().includes(q));
      stats.textContent=list.length+" 個角色";
      rows.replaceChildren(...list.map((voice,i)=>{
        const favs=gptVariants.filter(v=>profileTrainedDefault(voice,v)).map(variantName);
        const tile=el("article",{className:"vw-role-card"},
          box("vw-role-head",avatarIcon(voice),box("vw-role-heading",el("h3",{},voice.name),
            minor((lang[voice.language]||voice.language||"未設定語言")+" · "+(linkedKeys(voice).length||0)+" 款微調"))),
          ...(favs.length?[box("vw-chipline",...favs.map(v=>chip(v,"ready")))]:[]),
          ...(voice.reference?[audioNode(voice.reference,"試聽 "+voice.name,i<6?"metadata":"none")]:[]),
          box("vw-actions",action("使用",()=>{useVoice(voice);setTab("synth")},"arrow",
            {className:"primary","aria-label":"使用 "+voice.name}),
            btn(editing?.id===voice.id?"編輯中":"編輯",()=>beginEdit(voice),{"aria-label":"編輯 "+voice.name,"aria-pressed":String(editing?.id===voice.id)})));
        return tile;
      }));
      if(!list.length)rows.append(minor(q?"搵唔到符合條件嘅角色。":"仲未有角色，可用右上角「新增角色」建立。"));
    }
    redraw();
    return root;
  }
  function library(){
    if(panel()!=="voices")return;
    const voice=editingVoice;
    const list=collection(voice);
    const root=box("vw-library"+(voice?" is-editing":""),list);
    if(voice)root.append(editor(voice));
    $("work").replaceChildren(root);
    studioControls.enhance(root);
    studioControls.disclosures(root);
  }
  function editor(voice){
    voice.modelDefaults||={};voice.modelProjects||=[];
    const root=el("section",{id:"voice-editor",className:"vw-editor","aria-label":"角色編輯"});
    const status=el("p",{id:"voice-edit-status",className:"vw-feedback",role:"status"});
    const name=el("input",{id:"voice-edit-name",type:"text",value:voice.name,maxLength:80,placeholder:"例如：粵語旁白",
      oninput:()=>{voice.name=name.value;save.disabled=!voice.name.trim()||!voice.reference||!!saving||profilePending===voice}});
    const portrait=avatarIcon(voice);
    name.addEventListener("input",()=>{
      if(!voice.avatar)portrait.textContent=Array.from(voice.name.trim()||"?")[0];
    });
    const basics=card("01",voice.id?"編輯角色":"新增角色","資料只會喺撳「儲存角色」後套用。",
      field("名稱",name),
      box("vw-portrait",portrait,
        importDrop("voice-avatar","角色頭像","JPEG · PNG",".jpg,.jpeg,.png",async file=>{
          const ticket=++avatarUpload;
          const result=await api("avatars","POST",file);
          if(ticket!==avatarUpload||editingVoice!==voice||panel()!=="voices")return;
          voice.avatar=result.id;library();studioControls.focus("voice-avatar");
        }),
        ...(voice.avatar?[btn("移除頭像",()=>{avatarUpload++;delete voice.avatar;library();studioControls.focus("voice-avatar")})]:[])));
    const audio=card("02","參考錄音與逐字稿","試聽同校對逐字稿，之後套用到語音合成或即時 STS。",
      importDrop("voice-reference","參考錄音",audioFormats,mediaAccept,async file=>{
        const ticket=++profileUpload, saveAtStart=save;
        profilePending=voice;saveAtStart.disabled=true;status.textContent="正在匯入「"+file.name+"」…";
        try{
          const ref=await api("reference","POST",file);
          if(ticket!==profileUpload||editingVoice!==voice||panel()!=="voices")return;
          if(ref.id!==voice.reference)voice.transcript="";
          voice.reference=ref.id;profilePending=null;
          recognizeReference(profileASR(voice));library();
          studioControls.focus("voice-transcript",{preventScroll:true});
        }finally{
          if(ticket===profileUpload)profilePending=null;
          if(saveAtStart.isConnected){saveAtStart.disabled=!voice.name.trim()||!voice.reference||!!saving;status.textContent=""}
        }
      }),
      ...(voice.reference?[soundPreview({name:"角色參考錄音",id:voice.reference},"角色錄音")]:[]),
      asrPanel("voice",profileASR(voice),{textLabel:"參考逐字稿"}));
    const save=btn("儲存角色",async()=>{
      if(saving||profilePending===voice||editingVoice!==voice)return;
      saving=voice;save.disabled=true;status.textContent="正在儲存角色…";
      const defaults=voice.modelDefaults||{};
      const prior=modelFor(voice.modelProject);
      // Keep one compatible legacy field for older studio binaries, but never
      // let it override an explicit per-version preference in the current build.
      const legacyVariant=prior?.variant||"v2Pro";
      const legacy=Object.hasOwn(defaults,legacyVariant)?defaults[legacyVariant]:voice.modelProject;
      try{
        const result=await api(voice.id?"profiles/"+voice.id:"profiles",voice.id?"PUT":"POST",
          {...voice,modelProject:legacy||"",modelProjects:linkedKeys(voice)});
        const i=voices.findIndex(v=>v.id===result.id);
        voices=(i<0?[...voices,result]:voices.map((v,k)=>k===i?result:v)).sort((a,b)=>a.name.localeCompare(b.name,"zh-HK"));
        if(draft.voiceId===result.id){useVoice(result);persist()}
        if(sts.voiceId===result.id)sts.reference={id:result.reference,name:result.name,seconds:result.seconds};
        if(editingVoice===voice)editingVoice=null;
        if(panel()==="voices"){render();notice("角色已儲存。")}
      }catch(e){if(status.isConnected)status.textContent=e.message;else notice(e)}
      finally{saving=null;if(save.isConnected)save.disabled=!voice.name.trim()||!voice.reference}
    },{className:"primary",disabled:!voice.name.trim()||!voice.reference||!!saving,id:"voice-save"});
    const cancel=btn("取消",()=>{if(saving)return;editingVoice=null;render();studioControls.focus("voice-new")});
    const output=box("vw-editor-footer",status,box("vw-actions",save,cancel));
    if(voice.id)output.append(btn("移除角色",async()=>{
      if(saving||!await studioControls.confirm("移除「"+voice.name+"」？","角色設定會移除；已儲存錄音同歷史仍可用。","移除角色"))return;
      await api("profiles/"+voice.id,"DELETE");
      voices=voices.filter(v=>v.id!==voice.id);
      if(draft.voiceId===voice.id){delete draft.voiceId;persist()}
      if(sts.voiceId===voice.id){sts.voiceId="";sts.reference=null}
      editingVoice=null;
      if(panel()==="voices")render();
    },{className:"vw-quiet-danger"}));
    root.append(basics,audio,profileModels(voice),output);
    return root;
  }
  return {hero,sts:stsDesk,stsState,library};
})();
