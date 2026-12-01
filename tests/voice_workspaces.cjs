// Acceptance for the packaged motion controls, voice pages and Cutter keyboard flow.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawn}=require("node:child_process"),readline=require("node:readline");
const [exe,out,mode="modified"]=process.argv.slice(2),qa=path.resolve(out);
const links=path.join(os.homedir(),"AppData/Local/ms-playwright/.links");
const core=fs.readdirSync(links).map(p=>fs.readFileSync(path.join(links,p),"utf8").trim())
  .find(p=>p.endsWith("playwright-core")&&fs.existsSync(p));
const {chromium}=require(core),eq=assert.equal;
const baseline=mode==="baseline",voiceId="c".repeat(32),otherVoice="d".repeat(32),ref="f".repeat(64),sourceRef="b".repeat(64);
const id=k=>k.repeat(32);
const variants=["v2Pro","v5dev","v5turbo"];
const tuned=[{id:id("1"),name:"QA v2Pro",variant:"v2Pro"},{id:id("2"),name:"QA V5 Dev",variant:"v5dev"},
  {id:id("3"),name:"QA V5 Turbo",variant:"v5turbo"},{id:id("4"),name:"QA Dev 另一款",variant:"v5dev"}];
const role=variant=>tuned.find(m=>m.variant===variant).id;
const tuneMap=Object.fromEntries(variants.map(v=>[v,role(v)]));
const wav=(seconds=3)=>{
  const b=Buffer.alloc(44+seconds*16000*2),n=b.length-44;
  b.write("RIFF",0);b.writeUInt32LE(b.length-8,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(n,40);
  for(let i=0;i<n/2;i++)b.writeInt16LE(Math.round(980*Math.sin(i*.09)),44+i*2);
  return b;
};
const sample=wav(),jobId=id("e"),requests={profiles:[],asr:[],warm:[],stop:[],sts:[],live:0};
const chooseTheme=async(page,theme)=>{
  if(await page.locator("#studio-theme").count()){await page.locator("#studio-theme").selectOption(theme);return}
  const route=await page.locator("body").getAttribute("data-workspace");
  const jump=async key=>{
    if(await page.locator("#nav-toggle").isVisible())await page.locator("#nav-toggle").click();
    await page.locator("#sections [data-workspace="+key+"]").click();
  };
  await jump("storage");
  await page.locator("label.ws-theme-option").filter({has:page.locator("#studio-theme-"+theme)}).click();
  if(route!=="storage")await jump(route);
};
const wait=async(fn,label)=>{
  for(let i=0;i<100;i++){if(await fn())return;await new Promise(r=>setTimeout(r,45))}
  throw Error("Timed out: "+label);
};
const otherName="QA 第二角色";
let profiles=[
  {id:voiceId,name:"QA 旁白",reference:ref,transcript:"今晚八點出發。",language:"yue",modelProjects:[role("v2Pro")],modelProject:role("v2Pro")},
  {id:otherVoice,name:otherName,reference:sourceRef,transcript:"今天天氣不錯。",language:"zh"},
];
let job=null,resident={busy:false};
async function launch(){
  const data=fs.mkdtempSync(path.join(qa,mode+"-workspaces-"));
  const server=spawn(exe,["-no-browser","-data",data],{windowsHide:true,stdio:["ignore","pipe","inherit"]});
  let browser;
  try{
    const url=await new Promise((resolve,reject)=>{
      readline.createInterface({input:server.stdout}).once("line",line=>resolve(line.trim().split(/\s+/).pop()));
      server.once("error",reject);server.once("exit",code=>reject(Error("Studio exited: "+code)));
    });
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
    const actual=await fetch(url+"/api/state",{headers:{"X-TimbreDeck":"1"}}).then(r=>r.json());
    assert.match(actual.build.version,baseline?/^0\.1\.0-preview\.13$/:/^(?:0\.1\.0-preview\.1[45]|\d+\.\d+\.\d+)$/);
    const asset=await fetch(url+"/studio-controls.js");
    eq(asset.status,baseline?404:200);
    console.log("ASSET "+actual.build.version+" + "+actual.build.id+" /studio-controls.js HTTP "+asset.status);
    const keys=Object.keys(actual.engines);
    const available=Object.fromEntries(keys.map(k=>[k,{...actual.engines[k],ready:true,engineInstalled:true,availableVariants:actual.engines[k].variants}]));
    const state={...actual,engines:available,draft:{engine:"gpt-sovits",text:"今晚八點出發。我哋到旺角集合。",drafts:{},voiceId,reference:ref,referenceName:"QA 旁白",muteUISounds:true}};
    const browserErrors=[];
    browser=await chromium.launch({headless:true,chromiumSandbox:true,args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
    const context=await browser.newContext({viewport:{width:1480,height:975},reducedMotion:"no-preference"});
    await context.grantPermissions(["microphone"],{origin:url});
    const page=await context.newPage();page.setDefaultTimeout(7000);
    page.on("pageerror",error=>browserErrors.push(error.message));
    await page.route("**/api/**",async r=>{
      const req=r.request(),key=new URL(req.url()).pathname;
      const json=data=>r.fulfill({json:data});
      if(key.startsWith("/api/reference/")||key.startsWith("/api/audio/"))return r.fulfill({contentType:"audio/wav",body:sample});
      if(key.startsWith("/api/profiles/")&&req.method()==="PUT"){
        const row=req.postDataJSON();requests.profiles.push(row);profiles=profiles.map(x=>x.id===row.id?row:x);return json(row);
      }
      if(key.endsWith("/stream")||key==="/api/sts/live"){
        if(key.endsWith("/live"))requests.live++;
        return r.fulfill({contentType:"application/octet-stream",headers:{"X-Audio-Format":"pcm-s16le-mono","X-Sample-Rate":"24000"},body:Buffer.alloc(2400)});
      }
      switch(key){
        case "/api/state":return json(state);
        case "/api/profiles":return json(profiles);
        case "/api/asr/models":return json([{id:"",status:"ready",name:"自動",note:"按參考語言選擇"},
          {id:"quick",status:"ready",name:"QA ASR",note:"測試用"},{id:"missing",status:"missing",name:"QA 未安裝",note:"用嚟驗證禁用選項"}]);
        case "/api/asr":requests.asr.push(req.postDataJSON());return json({text:"測試自動稿。",model:"QA ASR",language:"yue"});
        case "/api/reference":return json({id:sourceRef,seconds:3});
        case "/api/trained-models":return json(tuned);
        case "/api/draft":if(req.method()==="PUT")state.draft=req.postDataJSON();return json({});
        case "/api/job":return json(job);
        case "/api/tts/resident":return json(resident);
        case "/api/sts/models":return json([{id:"cosyvoice3",name:"CosyVoice 3",ready:true,mic:true,summary:"QA CosyVoice"},
          {id:"seed-vc-tiny",name:"Seed-VC Tiny",ready:true,mic:true,summary:"300 ms 原生分幀"},
          {id:"x-vc",name:"X-VC",ready:true,mic:false,summary:"只用錄音素材"},
          {id:"meanvc2",name:"MeanVC 2",ready:false,mic:false},
          {id:"tvtsyn1",name:"TVTSyn1",ready:false,mic:false}]);
        case "/api/sts/warm":{
          const selected=new URL(req.url()).searchParams.get("model");
          requests.warm.push([selected,req.postDataJSON().replace]);
          resident={id:"qa-sts",kind:"sts",engine:selected,busy:false};
          job={id:id("7"),status:"done",kind:"sts-warm",engine:selected};
          return json(job);
        }
        case "/api/sts/stop":
          requests.stop.push(req.postDataJSON());resident={busy:false};job=null;return json(resident);
        case "/api/sts":
          requests.sts.push(req.postDataJSON());job={id:jobId,kind:"sts",engine:"seed-vc-tiny",status:"running",completed:1,total:2};return json(job);
        case "/api/sts/worker":return json({pinned:true,model:"seed-vc-tiny"});
      }
      return json([]);
    });
    const menu=(button)=>button.getAttribute("aria-controls").then(key=>page.locator("#"+key));
    const pick=async(which,value,check=true)=>{
      const native=page.locator(which),button=page.locator(which+"-trigger");
      if(await native.inputValue()===value)return;
      const label=await native.locator("option").evaluateAll((opts,val)=>opts.find(x=>x.value===val)?.label,value);
      assert.ok(label,"missing "+which+" option "+value);
      await button.click();const open=await menu(button);
      await open.getByRole("option",{name:label,exact:true}).click();
      if(check)eq(await native.inputValue(),value);
    };
    const navigate=async(key,small=false)=>{
      if(small)await page.locator("#nav-toggle").click();
      await page.locator("#sections [data-workspace="+key+"]").click();
      await page.waitForFunction(k=>document.body.dataset.workspace===k,key);
    };
    async function captureMenuMotion(button){
      await button.scrollIntoViewIfNeeded();
      const a=await button.boundingBox();
      const clip={x:Math.max(0,Math.floor(a.x-105)),y:Math.max(0,Math.floor(a.y-34)),width:426,height:325};
      const dir=path.join(qa,"motion-frames");fs.mkdirSync(dir,{recursive:true});
      const key=await button.getAttribute("aria-controls");
      const movie=await button.evaluate(el=>{
        el.click();const item=document.getElementById(el.getAttribute("aria-controls"));
        const anim=item.getAnimations()[0];if(!anim)return false;
        anim.pause();anim.currentTime=0;return true;
      });
      assert.ok(movie,"could not record live animation");
      let count=0;
      for(const t of [0,25,50,75,100,125,150,175,200,225,237,237,237,237,237,237,237,237]){
        await page.locator("#"+key).evaluate((node,ms)=>{node.getAnimations()[0].currentTime=ms},t);
        await page.screenshot({path:path.join(dir,"frame-"+String(count++).padStart(3,"0")+".png"),clip});
      }
      await button.evaluate(el=>{
        el.click();const item=document.getElementById(el.getAttribute("aria-controls"));
        const anim=item.getAnimations()[0];anim.pause();anim.currentTime=0;
      });
      for(const t of [25,50,75,100,125,150,154,154,154,154]){
        await page.locator("#"+key).evaluate((node,ms)=>{node.getAnimations()[0].currentTime=ms},t);
        await page.screenshot({path:path.join(dir,"frame-"+String(count++).padStart(3,"0")+".png"),clip});
      }
      await page.locator("#"+key).evaluate(node=>node.getAnimations()[0].finish());
      await page.locator("#"+key).waitFor({state:"detached"});
    }
    await page.goto(url);
    await page.locator("#text").waitFor();
    if(baseline){
      eq(await page.locator("#language").isVisible(),true);
      eq(await page.locator("#language-trigger").count(),0);
      console.log("BASELINE native TTS language select has no animated popup");
    }else{
      const button=page.getByRole("combobox",{name:"台詞語言",exact:true});
      eq(await button.count(),1);
      eq(await page.locator("#language").isVisible(),false);
      await button.focus();await page.keyboard.press("ArrowDown");
      const overlay=await menu(button);
      eq(await button.getAttribute("aria-expanded"),"true");
      assert.ok(await overlay.evaluate(x=>x.getAnimations().some(a=>a.effect.getKeyframes().some(f=>"boxShadow" in f&&"transform" in f))));
      await page.screenshot({path:path.join(qa,"tts-animated-menu.png"),animations:"disabled"});
      await page.keyboard.press("ArrowDown");await page.keyboard.press("Enter");
      eq(await page.locator("#language").inputValue(),"zh");
      eq(await button.evaluate(x=>x===document.activeElement),true);
      await button.click();await page.keyboard.press("Escape");
      eq(await button.getAttribute("aria-expanded"),"false");
      await overlay.waitFor({state:"detached"});
      for(const id of ["mode","speed","voice","refLang","gpt-variant","trained-model"]){
        eq(await page.locator("#"+id+"-trigger").isVisible(),true,id);
      }
      await page.getByRole("combobox",{name:"辨識模型",exact:true}).click();
      const models=await menu(page.getByRole("combobox",{name:"辨識模型",exact:true}));
      eq(await models.getByRole("option",{name:/QA 未安裝/}).getAttribute("aria-disabled"),"true");
      await page.keyboard.press("Escape");await models.waitFor({state:"detached"});
      const guide=page.locator(".synth-direction .td-disclosure");
      await guide.locator("summary").click();
      eq(await guide.evaluate(x=>x.open),true);
      assert.ok(await guide.locator(".td-disclosure-content").evaluate(x=>x.getAnimations().length>0));
      await guide.locator("summary").click();
      await page.waitForFunction(()=>!document.querySelector(".synth-direction .td-disclosure").open);
      await page.emulateMedia({reducedMotion:"reduce"});
      await button.click();eq(await overlay.evaluate(x=>x.getAnimations().length),0);
      await page.keyboard.press("Escape");await overlay.waitFor({state:"detached"});
      await page.emulateMedia({reducedMotion:"no-preference"});
      if(process.env.TD_RECORD_MENU==="1")await captureMenuMotion(button);
      console.log("PASS animated TTS language/mode/role/ASR/version selectors, keyboard/disabled options, collapsible guide and reduced motion");
    }

    await navigate("voices");
    if(baseline){
      await page.getByRole("button",{name:"編輯",exact:true}).first().click();
      eq(await page.locator("#voice-trained-model").isVisible(),true);
      eq(await page.getByRole("tab",{name:"V5 Dev",exact:true}).count(),0);
      console.log("BASELINE old Voice Library shows one v2Pro-labelled default");
    }else{
      await page.locator("#voice-search").fill(otherName);
      eq(await page.locator(".vw-role-card").count(),1);
      await page.locator("#voice-search").fill("");
      eq(await page.locator(".vw-role-card").count(),2);
      eq(await page.locator(".vw-role-card .avatar").first().evaluate(e=>getComputedStyle(e).borderRadius),"50%");
      await page.screenshot({path:path.join(qa,"voice-library.png"),animations:"disabled"});
      await page.getByRole("button",{name:"編輯 QA 旁白",exact:true}).click();
      for(const variant of ["v5dev","v5turbo"]){
        await page.locator("#voice-model-tab-"+variant).click();
        const listing=page.locator("#voice-add-"+variant+" option");
        const choices=await listing.evaluateAll(opts=>opts.map(o=>o.value));
        assert.ok(choices.includes(tuneMap[variant]));
        assert.ok(!choices.includes(tuneMap[variant==="v5dev"?"v5turbo":"v5dev"]));
        await pick("#voice-add-"+variant,tuneMap[variant],false);
        await pick("#voice-default-"+variant,tuneMap[variant]);
      }
      await page.locator("#voice-model-tab-v5dev").click();
      const modelBox=page.locator("#voice-model-v5dev");
      await modelBox.scrollIntoViewIfNeeded();
      await page.screenshot({path:path.join(qa,"voice-library-v5.png"),animations:"disabled"});
      await page.getByRole("button",{name:"移除角色",exact:true}).click();
      const confirm=page.getByRole("dialog",{name:/移除「QA 旁白」/});
      await confirm.waitFor();await page.keyboard.press("Escape");await confirm.waitFor({state:"detached"});
      await page.getByRole("button",{name:"儲存角色",exact:true}).click();
      await page.getByText("角色已儲存。",{exact:true}).waitFor();
      eq(requests.profiles.length,1);
      assert.deepEqual(requests.profiles[0].modelDefaults,{v5dev:role("v5dev"),v5turbo:role("v5turbo")});
      eq(requests.profiles[0].modelProject,role("v2Pro"));
      await page.getByRole("button",{name:"使用 QA 旁白",exact:true}).click();
      const selected=()=>page.evaluate(()=>selectedTrainedModel(d(),gptVariant(d(),engines["gpt-sovits"])));
      for(const variant of variants){
        await pick("#gpt-variant",variant);eq(await selected(),tuneMap[variant]);
      }
      await pick("#trained-model","");eq(await selected(),"");
      await pick("#gpt-variant","v5dev");eq(await selected(),role("v5dev"));
      await pick("#gpt-variant","v5turbo");eq(await selected(),"");
      await pick("#trained-model","@role-default");eq(await selected(),role("v5turbo"));
      console.log("PASS Voice Library search, real control save payload retaining v2Pro, independent Dev/Turbo defaults and TTS per-variant override");
    }

    await navigate("sts");
    if(!baseline){
      const stspicker=page.locator("#sts-model-trigger");
      await stspicker.waitFor();
      await wait(async()=>await page.locator("option[value=seed-vc-tiny]").count()>0,"STS model list");
      await pick("#sts-model","seed-vc-tiny");
      const choose=page.getByRole("button",{name:"選擇角色 QA 旁白",exact:true});
      await choose.click();
      eq(await page.locator("#sts-role").inputValue(),voiceId);
      eq(await page.getByLabel("試聽目標音色").getAttribute("src"),"/api/reference/"+ref);
      await page.locator("#sts-source").setInputFiles({name:"qa-input.wav",mimeType:"audio/wav",buffer:sample});
      await page.getByLabel("試聽來源錄音").waitFor();
      await pick("#sts-seed-mode","realtime");
      await page.locator("#sts-workflow-tab-file").focus();
      await page.keyboard.press("ArrowRight");
      eq(await page.locator("#sts-workflow-tab-mic").getAttribute("aria-selected"),"true");
      await page.locator(".vw-device-details summary").click();
      await page.getByRole("combobox",{name:/咪高峰（停止後切換）/}).waitFor();
      resident={id:"qa-old",kind:"tts",engine:"gpt-sovits",variant:"v2Pro",busy:false};
      await page.getByText(/常駐中：GPT-SoVITS/).waitFor();
      await page.locator("#sts-warm").click();
      let switchbox=page.getByRole("dialog",{name:"切換常駐模型？"});
      await switchbox.waitFor();await switchbox.getByRole("button",{name:"返回",exact:true}).click();
      await switchbox.waitFor({state:"detached"});eq(requests.warm.length,0);
      await page.locator("#sts-warm").click();
      await switchbox.getByRole("button",{name:"切換模型",exact:true}).click();
      await page.getByText("常駐中：Seed-VC Tiny",{exact:true}).waitFor();
      assert.deepEqual(requests.warm,[["seed-vc-tiny","qa-old"]]);
      await page.locator("#sts-workflow-tab-mic").click();
      await page.locator("#sts-mic-toggle").click();
      await page.waitForFunction(()=>document.body.dataset.recording==="true");
      await wait(()=>requests.live>0,"mic request from Chromium fake device");
      await page.setViewportSize({width:1480,height:1230});
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:path.join(qa,"sts-live-workspace.png"),animations:"disabled"});
      await page.setViewportSize({width:1480,height:975});
      await page.getByRole("button",{name:"停止咪高峰",exact:true}).click();
      await page.waitForFunction(()=>document.body.dataset.recording==="false");
      await page.locator("#sts-workflow-tab-file").click();
      await page.getByRole("button",{name:"開始轉換及試聽",exact:true}).click();
      await wait(()=>requests.sts.length===1,"file conversion request");
      assert.deepEqual(requests.sts[0],{source:sourceRef,reference:ref,model:"seed-vc-tiny",streaming:true,audioName:"qa-input",replace:""});
      await page.getByText(/開始串流試聽/).waitFor();
      job={...job,status:"done",completed:2};
      await page.getByRole("button",{name:"下載完整 WAV",exact:true}).waitFor();
      await page.locator("#sts-unload").click();
      await page.getByText("未有常駐模型。",{exact:true}).waitFor();
      eq(requests.stop[0]?.id,"qa-sts");
      console.log("PASS STS role and two-source workflows, 300 ms Seed mode, warm/stop, fake microphone stream and file export controls");
      await chooseTheme(page,"dark");
      const rgb=await page.locator(".vw-card").first().evaluate(e=>getComputedStyle(e).backgroundColor.match(/\d+/g).map(Number));
      assert.ok(rgb.every(x=>x===rgb[0]));
      await page.setViewportSize({width:393,height:830});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.screenshot({path:path.join(qa,"sts-dark-393.png"),animations:"disabled"});
      await navigate("voices",true);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await chooseTheme(page,"warm");
      await page.setViewportSize({width:1480,height:975});
    }

    await navigate("cutter");
    const frame=page.frameLocator("#cutter-pane iframe"), work=frame.locator("#workbench");
    await frame.locator("#ruler").waitFor();
    await work.evaluate((el,b64)=>{
      const d=new DataTransfer(),bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
      d.items.add(new File([bytes],"qa-first.wav",{type:"audio/wav"}));
      d.items.add(new File([bytes],"qa-second.wav",{type:"audio/wav"}));
      const y=document.querySelector("#lane-voice").getBoundingClientRect().top+5;
      el.dispatchEvent(new DragEvent("drop",{dataTransfer:d,clientY:y,bubbles:true,cancelable:true}));
    },sample.toString("base64"));
    const clips=frame.locator("#lane-voice .clip");
    await wait(async()=>await clips.count()===2,"two real Cutter imports");
    await clips.first().click();
    const first=await clips.first().getAttribute("data-id"),second=await clips.nth(1).getAttribute("data-id");
    await page.keyboard.press("Space");
    const play=frame.locator("#play");
    if(baseline){
      eq(await play.getAttribute("aria-pressed"),"false");
      console.log("BASELINE Space on a selected Cutter clip does not play");
    }else{
      eq(await play.getAttribute("aria-pressed"),"true");
      await page.keyboard.press("Space");eq(await play.getAttribute("aria-pressed"),"false");
      await page.keyboard.press("Delete");
      await wait(async()=>await clips.count()===1,"single deletion");
      eq(await clips.first().getAttribute("data-id"),second);
      eq(await clips.first().evaluate(e=>e===document.activeElement),true);
      await clips.first().dispatchEvent("keydown",{key:"Delete",code:"Delete",repeat:true});
      eq(await clips.count(),1);
      await page.keyboard.press("Control+z");
      await wait(async()=>await clips.count()===2,"undo");
      eq(await clips.first().getAttribute("data-id"),first);
      const input=frame.locator("#clip-gap");
      const editable=await input.count()?input:frame.locator("input[type=number]").first();
      await editable.focus();
      await page.keyboard.press("Delete");eq(await clips.count(),2);
      await page.keyboard.press("Space");eq(await play.getAttribute("aria-pressed"),"false");
      eq(await play.getAttribute("aria-keyshortcuts"),"Space");
      assert.match(await frame.locator("#remove-clip").getAttribute("aria-keyshortcuts"),/^Delete(?: Backspace)?$/);
      console.log("PASS Cutter plays and pauses from selected clip, Delete only once, focus recovery, Undo and input guard");
    }
    assert.deepEqual(browserErrors,[]);
    fs.writeFileSync(path.join(qa,mode+"-workspaces.json"),JSON.stringify({build:actual.build,requests,errors:browserErrors},null,2));
  }finally{
    if(browser)await browser.close();
    if(server.exitCode===null)server.kill();
  }
}
launch().catch(e=>{console.error(e);process.exitCode=1});
