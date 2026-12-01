"use strict";
// Packaged Studio browser acceptance; test audio is synthesized, not personal data.
const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const {spawn}=require("node:child_process"), readline=require("node:readline");
const [exe,out,mode="modified"]=process.argv.slice(2), qa=path.resolve(out), before=mode!=="modified";
const links=path.join(os.homedir(),"AppData/Local/ms-playwright/.links");
const core=fs.readdirSync(links).map(x=>fs.readFileSync(path.join(links,x),"utf8").trim())
  .find(x=>x.endsWith("playwright-core")&&fs.existsSync(x));
const {chromium}=require(core),eq=assert.equal;
const id=(c,n=32)=>c.repeat(n),ref=id("a",64);
const audio=Buffer.alloc(44+3*16000*2);
audio.write("RIFF",0);audio.writeUInt32LE(audio.length-8,4);audio.write("WAVEfmt ",8);
audio.writeUInt32LE(16,16);audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22);
audio.writeUInt32LE(16000,24);audio.writeUInt32LE(32000,28);audio.writeUInt16LE(2,32);
audio.writeUInt16LE(16,34);audio.write("data",36);audio.writeUInt32LE(audio.length-44,40);
for(let i=0;i<(audio.length-44)/2;i++)audio.writeInt16LE(Math.round(1100*Math.sin(i*.12)),44+i*2);
const upload={name:"fixture.wav",mimeType:"audio/wav",buffer:audio};
const tuneDev=id("5"),tuneTurbo=id("6");
const tuned=[{id:tuneDev,name:"測試 Dev 權重",variant:"v5dev"},{id:tuneTurbo,name:"測試 Turbo 權重",variant:"v5turbo"}];
const now="2026-12-01T00:00:00Z";
const rows=[{id:id("b"),audioAvailable:true,created:now,seconds:3,sampleRate:16000,
  input:{engine:"gpt-sovits",text:"比較台詞測試。",mode:"clone"},
  timing:{resident:true,generationSeconds:.9,totalSeconds:1.3}}];
const calls={drafts:[],asr:[],tts:[],clean:[],modal:[]}, completed=new Map();
const jobs=(engine,kind,digit)=>({id:id(digit),status:"done",engine,kind,detail:"QA complete"});
const wait=async(fn,name)=>{
  for(let i=0;i<115;i++){if(await fn())return;await new Promise(r=>setTimeout(r,40))}
  throw Error("Timed out: "+name);
};
async function run(){
  const data=fs.mkdtempSync(path.join(qa,mode+"-studio-"));
  const host=spawn(exe,["-no-browser","-data",data],{windowsHide:true,stdio:["ignore","pipe","inherit"]});
  let browser;
  try{
    const url=await new Promise((resolve,reject)=>{
      readline.createInterface({input:host.stdout}).once("line",s=>resolve(s.trim().split(/\s+/).at(-1)));
      host.once("error",reject);host.once("exit",code=>reject(Error("Studio startup "+code)));
    });
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
    const header={"X-TimbreDeck":"1"}, readState=()=>fetch(url+"/api/state",{headers:header}).then(r=>r.json());
    const build=await readState();
    eq(build.build.version,before?"0.1.0-preview.14":fs.readFileSync(path.join(__dirname,"../studio/VERSION"),"utf8").trim());
    const response=await fetch(url+"/workspace-pages.js");
    eq(response.status,before?404:200);
    console.log("ASSET "+build.build.version+" + "+build.build.id+" /workspace-pages.js HTTP "+response.status);
    const engines=Object.fromEntries(Object.entries(build.engines).map(([k,v])=>[k,
      {...v,ready:true,engineInstalled:true,availableVariants:v.variants}]));
    browser=await chromium.launch({headless:true,chromiumSandbox:true});
    const page=await browser.newPage({viewport:{width:1480,height:1040},reducedMotion:"no-preference"});
    page.setDefaultTimeout(6800);
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/api/**",async route=>{
      const req=route.request(),key=new URL(req.url()).pathname, json=(obj,status=200)=>route.fulfill({json:obj,status});
      if(key.startsWith("/api/reference/")||key.startsWith("/api/audio/")||key.startsWith("/api/clean/audio/"))
        return route.fulfill({body:audio,contentType:"audio/wav"});
      if(key.startsWith("/api/jobs/"))return json(completed.get(key.split("/").at(-1))||{});
      if(key.startsWith("/api/installed-models/"))return json([{id:id("d"),variant:"v5turbo",version:"QA installed Turbo",
        provider:"local",source:"external-read-only",path:"D:\\Fixtures\\weights\\turbo.pth"}]);
      switch(key){
        case "/api/state":{
          const persisted=await readState();
          return json({build:build.build,engines,draft:{engine:"gpt-sovits",text:"QA 朗讀",drafts:{},...persisted.draft}});
        }
        case "/api/draft":
          if(req.method()==="PUT")calls.drafts.push(req.postDataJSON());
          return route.continue();
        case "/api/profiles": return json([]);
        case "/api/trained-models":return json(tuned);
        case "/api/asr/models":return json([{id:"",name:"自動",status:"ready",note:"按語言選"},
          {id:"qa-a",name:"QA 語音甲",status:"ready",note:"驗證一"},{id:"qa-b",name:"QA 語音乙",status:"ready",note:"驗證二"}]);
        case "/api/asr":{
          const body=req.postDataJSON();calls.asr.push(body);return json({text:"測試逐字稿 "+body.model,model:body.model});
        }
        case "/api/reference":return json({id:ref,seconds:3});
        case "/api/job":return json(null);
        case "/api/tts/resident":return json({busy:false});
        case "/api/archives":return json([]);
        case "/api/history":return json(rows);
        case "/api/clean/history":return json([{id:id("c"),mode:"mossformer-ss",count:1,seconds:3,sampleRate:16000,secondary:"speaker-2"}]);
        case "/api/clean":{
          calls.clean.push(req.postDataJSON());
          return json(jobs("clean","clean","c"),202);
        }
        case "/api/synthesize":{
          const body=req.postDataJSON();calls.tts.push(body);
          const j=jobs(body.engine,"synthesis",calls.tts.length===1?"1":"2");
          completed.set(j.id,j);return json({...j,status:"running"},202);
        }
      }
      if(key.startsWith("/api/history/")&&completed.has(key.split("/").at(-1))){
        const j=completed.get(key.split("/").at(-1));return json({id:j.id,input:calls.tts[j.id[0]==="1"?0:1],audioAvailable:true,created:now,seconds:3});
      }
      return json([]);
    });
    const navigate=async key=>{
      if(await page.locator("#nav-toggle").isVisible())await page.locator("#nav-toggle").click();
      await page.locator("#sections [data-workspace="+key+"]").click();
      await page.waitForFunction(k=>document.body.dataset.workspace===k,key);
      await page.evaluate(()=>window.scrollTo(0,0));
    };
    const pick=async(which,value)=>{
      const native=page.locator(which),button=page.locator(which+"-trigger");
      await button.waitFor();
      if(await native.inputValue()===value)return;
      const title=await native.locator("option").evaluateAll((rows,target)=>rows.find(x=>x.value===target)?.label,value);
      assert.ok(title,which+" option "+value);
      await button.click();const list=page.locator("#"+await button.getAttribute("aria-controls"));
      await list.getByRole("option",{name:title,exact:true}).click();
      eq(await native.inputValue(),value);
    };
    const screenshot=async(name)=>page.screenshot({path:path.join(qa,name),animations:"disabled"});
    await page.goto(url);
    await page.locator("#title").waitFor();
    await page.getByRole("heading",{name:"語音合成",exact:true}).waitFor();
    if(before){
      eq(await page.locator("header #studio-theme").isVisible(),true);
      console.log("BASELINE theme and mute still in top bar");
      await navigate("history");
      eq(await page.locator("[data-page-layout]").count(),0);
    }else{
      eq(await page.locator("header #studio-theme,header #studio-sound").count(),0);
      await navigate("storage");
      await page.getByRole("heading",{name:"外觀與音效",exact:true}).waitFor();
      const dark=page.locator("label.ws-theme-option").filter({has:page.locator("#studio-theme-dark")});
      await dark.click();
      const mute=page.getByRole("switch",{name:"靜音介面提示音"});
      eq(await mute.getAttribute("aria-checked"),"false");
      const slider=page.locator("#studio-volume");
      await slider.fill("37");await slider.dispatchEvent("change");
      await mute.click();
      eq(await mute.getAttribute("aria-checked"),"true");
      eq(await page.locator("#studio-cue-preview").isDisabled(),true);
      await wait(async()=>{const live=(await readState()).draft;return live.theme==="dark"&&live.muteUISounds===true&&live.uiCueVolume===37},
        "real Go draft persistence");
      await page.reload();
      await mute.waitFor();
      eq(await mute.getAttribute("aria-checked"),"true");
      eq(await slider.inputValue(),"37");
      eq(await page.locator("html").getAttribute("data-theme"),"dark");
      await screenshot("appearance-dark.png");
      console.log("PASS theme/mute only in Settings, volume and appearance persist in the real draft after reload");

      await navigate("clean");
      const engine=page.locator("#page-hero-tools #engine-open");await engine.click();
      const chooser=page.locator("#engine-dialog");
      assert.ok(await chooser.evaluate(n=>n.getAnimations().some(a=>a.effect.getKeyframes().some(x=>"boxShadow" in x))));
      await page.locator("#switcher").getByRole("button",{name:/ClearerVoice/}).click();
      await pick("#clean-mode","mossformer-ss");
      eq(await page.locator("#clean-gap").count(),0);
      await page.locator("#clean-upload").setInputFiles(upload);
      await page.getByRole("button",{name:"開始清理",exact:true}).click();
      await wait(()=>calls.clean.length===1,"clean payload");
      assert.deepEqual(calls.clean[0].references,[ref]);
      eq(calls.clean[0].mode,"mossformer-ss");
      await page.getByLabel("試聽說話人 2").waitFor({state:"attached"});
      await screenshot("clean-dark.png");
      console.log("PASS Clean: animated engine/mode choice, file selection, exact separation request and output tracks");

      await navigate("training");
      await page.locator("#training-variant-trigger").waitFor();
      await pick("#training-variant","v5dev");
      await page.getByRole("button",{name:"手動校對",exact:true}).click();
      await page.getByRole("button",{name:"新增專案",exact:true}).click();
      await page.locator("#training-media").setInputFiles(upload);
      const dialog=page.getByRole("dialog",{name:"匯入錄音選項",exact:true});
      await dialog.waitFor();
      const lang=dialog.getByRole("combobox",{name:"錄音語言",exact:true});
      await lang.click();
      await page.locator("#"+await lang.getAttribute("aria-controls")).getByRole("option",{name:"英語",exact:true}).click();
      eq(await dialog.locator("#training-import-lang").inputValue(),"en");
      await dialog.getByRole("button",{name:"取消",exact:true}).click();
      await page.getByRole("button",{name:"快速訓練",exact:true}).click();
      await page.locator("#quick-training-settings").click();
      await page.locator("#training-quick").getByLabel("訓練輪數",{exact:true}).fill("6");
      eq(await page.locator("#training-quick").getByLabel("訓練輪數",{exact:true}).inputValue(),"6");
      await page.evaluate(()=>window.scrollTo(0,0));
      await screenshot("training-dark.png");
      console.log("PASS Training: Quick/Manual, animated settings, real modal dropdown and editable epochs");

      await navigate("asr");
      await page.getByLabel("共同錄音",{exact:true}).setInputFiles(upload);
      for(const name of ["QA 語音甲","QA 語音乙"])await page.getByRole("checkbox",{name}).check();
      await page.getByRole("button",{name:"開始比較",exact:true}).click();
      await page.getByText("測試逐字稿 qa-b",{exact:true}).waitFor();
      assert.deepEqual(calls.asr.map(x=>x.model),["qa-a","qa-b"]);

      await navigate("tts");
      const add=page.getByRole("button",{name:"添加模型",exact:true});await add.click();await add.click();
      await page.getByLabel("共同台詞",{exact:true}).fill("This is a speech comparison.");
      await page.getByLabel("共同參考錄音",{exact:true}).setInputFiles(upload);
      await page.getByText("fixture.wav",{exact:true}).waitFor();
      await page.getByLabel("參考逐字稿（留空可自動辨識）").fill("Here is a test reference.");
      await pick("#arena-variant-1","v5dev");await pick("#arena-tuned-1",tuneDev);
      await pick("#arena-variant-2","v5turbo");await pick("#arena-tuned-2",tuneTurbo);
      await page.getByRole("button",{name:"開始比較",exact:true}).click();
      await wait(async()=>await page.locator(".arena-result audio").count()===2,"TTS arena results");
      assert.deepEqual(calls.tts.map(x=>[x.variant,x.modelProject]),[["v5dev",tuneDev],["v5turbo",tuneTurbo]]);
      await page.evaluate(()=>window.scrollTo(0,0));
      await screenshot("arena-dark.png");
      console.log("PASS Arenas: same recording across ASR models and same script across separate V5 variants; results preserved");


      await navigate("models");
      const pathDisclosure=page.getByText("模型檔案位置",{exact:true}).first();
      await pathDisclosure.waitFor();
      await pathDisclosure.click();
      await page.getByText("D:\\Fixtures\\weights\\turbo.pth",{exact:true}).waitFor();
      assert.ok(await pathDisclosure.locator("..").locator(".td-disclosure-content").evaluate(e=>e.getAnimations().length>0));
      await page.evaluate(()=>window.scrollTo(0,0));
      await screenshot("models-dark.png");
      await navigate("history");
      await page.getByText("比較台詞測試。",{exact:true}).waitFor();
      await page.getByRole("button",{name:"加入比較",exact:true}).click();
      const prior=await page.locator(".history-list audio").first().elementHandle();
      await page.getByText("耗時、模型及設定",{exact:true}).click();
      await page.getByText("不適用（模型已常駐）",{exact:true}).waitFor();
      await pick("#history-kind","sts");
      eq(await prior.evaluate(e=>e.isConnected),true);
      await page.evaluate(()=>window.scrollTo(0,0));
      await screenshot("history-dark.png");
      await page.setViewportSize({width:390,height:790});
      const routes=["clean","training","asr","tts","models","history","storage"];
      for(const route of routes){
        await navigate(route);
        await page.locator("#work [data-page-layout]").waitFor();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),route+" overflow at 390px");
        eq(await page.locator("#work .ws-card").count()>0,true,route+" page cards");
      }
      await screenshot("settings-dark-390.png");
      await page.setViewportSize({width:1480,height:1040});
      console.log("PASS Models and History: expandable details, compare node intact; all seven redesigned desks fit 390px");
    }

    await navigate("cutter");
    const frame=page.frameLocator("#cutter-pane iframe"), work=frame.locator("#workbench");
    await work.waitFor();
    if(!before){
      await frame.locator('html[data-theme="dark"][data-studio-sound="off"]').waitFor();
      eq(await frame.locator("#sound-open").isVisible(),false);
    }
    await work.evaluate((board,b64)=>{
      const transfer=new DataTransfer(),bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
      for(const name of ["fixture-first.wav","fixture-second.wav"])transfer.items.add(new File([bytes],name,{type:"audio/wav"}));
      const y=document.querySelector("#lane-voice").getBoundingClientRect().top+5;
      board.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:transfer,clientY:y}));
    },audio.toString("base64"));
    const voice=frame.locator("#lane-voice .clip"),back=frame.locator("#lane-back .clip"),ruler=frame.locator("#ruler");
    await wait(async()=>await voice.count()===2,"Cutter loaded two WAVs");
    await voice.first().click();
    if(before){
      await page.keyboard.press("Control+c");await page.keyboard.press("Control+v");await page.keyboard.press("Backspace");
      eq(await voice.count(),2);
      eq(await frame.locator("#copy-clip").count(),0);
      console.log(mode.toUpperCase()+" Cutter clip count stays 2 after Ctrl+C, Ctrl+V and Backspace");
    }else{
      await page.keyboard.press("Space");
      eq(await frame.locator("#play").getAttribute("aria-pressed"),"true");
      await page.keyboard.press("Space");
      eq(await frame.locator("#play").getAttribute("aria-pressed"),"false");
      const fade=frame.locator("#fade-in");
      await fade.fill("0.4");
      await voice.first().click();
      await page.keyboard.press("Control+c");
      await frame.locator("#cutter-notice").getByText(/已複製/).waitFor();
      await ruler.press("Home");
      await ruler.press("Control+v");
      await wait(async()=>await voice.count()===3,"paste after overlapping tracks");
      const pasteState=await work.evaluate(()=>({name:document.querySelector('#selection-name').textContent,
        start:document.querySelector('#clip-start').textContent, notice:document.querySelector('#cutter-notice').textContent,
        clips:[...document.querySelectorAll('.clip')].map(e=>[e.dataset.id,e.dataset.from,e.getAttribute('aria-pressed')]),active:document.activeElement?.outerHTML.slice(0,100)}));
      eq(pasteState.start,"00:06.00",JSON.stringify({pasteState,errors}));
      eq(await fade.inputValue(),"0.4");
      const pasted=voice.nth(2), pastedID=await pasted.getAttribute("data-id");
      eq(await pasted.getAttribute("aria-pressed"),"true");
      eq(await pasted.evaluate(n=>n===document.activeElement),true);
      await page.keyboard.press("Backspace");
      eq(await voice.count(),2);
      await voice.first().dispatchEvent("keydown",{key:"Backspace",code:"Backspace",repeat:true});
      eq(await voice.count(),2);
      await page.keyboard.press("Control+z");
      eq(await voice.count(),3);
      eq(await voice.nth(2).getAttribute("data-id"),pastedID);
      await voice.nth(2).click();await page.keyboard.press("Delete");
      eq(await voice.count(),2);

      await frame.locator("#lane-back").click({position:{x:45,y:15}});
      await page.keyboard.press("Control+v");
      eq(await back.count(),1);
      eq(await fade.inputValue(),"0.4");
      const gap=frame.locator("#gap-before");
      await gap.focus();await page.keyboard.press("Control+c");await page.keyboard.press("Control+v");await page.keyboard.press("Backspace");
      eq(await voice.count(),2);eq(await back.count(),1);
      // Cancel the native numeric edit before moving focus; otherwise its blur can add a separate undo entry.
      await gap.press("Escape");
      await frame.locator("#ruler").focus();
      await page.keyboard.press("Control+z");
      // The input may have committed an unchanged gap; undo must remove the actual paste.
      eq(await back.count(),0);
      await page.keyboard.press("Control+Shift+z");eq(await back.count(),1);
      await page.evaluate(()=>window.scrollTo(0,0));
      await screenshot("cutter-shortcuts-dark.png");
      console.log("PASS Cutter: Ctrl+C/V retained fade, finds first gap, cross-track paste, undo/redo, Backspace/Delete and input guard; clip playback still works while UI is muted");
    }
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(qa,mode+"-refresh-results.json"),JSON.stringify({build:build.build,calls,errors},null,2));
  }finally{
    if(browser)await browser.close();
    if(host.exitCode===null)host.kill();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
