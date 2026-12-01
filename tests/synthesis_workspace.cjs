// Packaged Studio UI acceptance. All personal/engine operations are in-memory.
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const {spawn}=require("node:child_process"), rl=require("node:readline"), assert=require("node:assert/strict");
const links=path.join(os.homedir(),"AppData/Local/ms-playwright/.links");
const playwright=fs.readdirSync(links).map(f=>fs.readFileSync(path.join(links,f),"utf8").trim())
  .find(f=>f.endsWith("playwright-core")&&fs.existsSync(f));
const {chromium}=require(playwright);
const [exe,out]=process.argv.slice(2);
const firstRef="a".repeat(64),roleRef="b".repeat(64),roleID="c".repeat(32),jobID="d".repeat(32);
const role={id:roleID,name:"QA 音色",reference:roleRef,transcript:"角色參考逐字稿",language:"ja"};
const modelIDs={"v2Pro":"1".repeat(32),"v5dev":"2".repeat(32),"v5turbo":"3".repeat(32)};
const modelRows=Object.entries(modelIDs).map(([variant,id])=>({variant,id,name:"QA "+variant}));
const audio=Buffer.alloc(44+4*16000*2);
audio.write("RIFF",0);audio.writeUInt32LE(audio.length-8,4);audio.write("WAVEfmt ",8);
audio.writeUInt32LE(16,16);audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22);
audio.writeUInt32LE(16000,24);audio.writeUInt32LE(32000,28);audio.writeUInt16LE(2,32);
audio.writeUInt16LE(16,34);audio.write("data",36);audio.writeUInt32LE(audio.length-44,40);
for(let i=0;i<(audio.length-44)/2;i++)audio.writeInt16LE(Math.round(520*Math.sin(i*.084)),44+i*2);
const fixtures={job:null,resident:{busy:false},asr:[],synth:[],warm:[],stop:[],references:0,drafts:0,holdASR:null,holdSynth:null};
const tmp=fs.mkdtempSync(path.join(out,"tts-fixture-"));
const server=spawn(exe,["-no-browser","-data",tmp],{windowsHide:true,stdio:["ignore","pipe","inherit"]});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const eq=assert.equal;
const line=s=>console.log("PASS "+s);
const rect=(locator)=>locator.boundingBox();
const options=(page,selector)=>page.locator(selector+" option").evaluateAll(xs=>xs.map(x=>x.value));
const pickOption=async(page,which,target)=>{
  const native=page.locator(which), button=page.locator(which+"-trigger");
  await native.waitFor({state:"attached"});
  if(!await button.count())return native.selectOption(target);
  if(await native.inputValue()===target)return;
  const name=await native.locator("option").evaluateAll((rows,v)=>rows.find(x=>x.value===v)?.label,target);
  if(!name)throw Error("Missing option for "+which+" "+target);
  await button.click();
  const id=await button.getAttribute("aria-controls");
  await page.locator("#"+id).getByRole("option",{name,exact:true}).click();
};
const selectBy=pickOption;
const has=async(page,which)=>(await page.locator(which).isVisible())||(await page.locator(which+"-trigger").isVisible());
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
async function application() {
  let browser,url;
  const errors=[], badRequests=[];
  try {
    url=await new Promise((resolve,reject)=>{
      rl.createInterface({input:server.stdout}).once("line",s=>resolve(s.trim().split(/\s+/).pop()));
      server.once("error",reject);server.once("exit",code=>reject(Error("Studio exited "+code)));
    });
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
    const header={"X-TimbreDeck":"1"};
    const state=await fetch(url+"/api/state",{headers:header}).then(r=>r.json());
    assert.match(state.build.version,/^(?:0\.1\.0-preview\.1[345]|\d+\.\d+\.\d+)$/);
    const keys=["gpt-sovits","cosyvoice3","voxcpm2","indextts2","qwen3-tts"];
    assert.ok(keys.every(k=>state.engines[k]));
    const engines=Object.fromEntries(keys.map(k=>[k,{...state.engines[k],ready:true,engineInstalled:true,availableVariants:state.engines[k].variants}]));
    state.engines=engines;
    state.draft={engine:"gpt-sovits",drafts:{},text:"",muteUISounds:true};
    const rawJS=await fetch(url+"/synthesis-workspace.js");
    eq(rawJS.status,200);assert.match(await rawJS.text(),/const synthDesk/);
    const rawCSS=await fetch(url+"/synthesis-workspace.css");
    eq(rawCSS.status,200);assert.match(await rawCSS.text(),/\.synth-desk/);
    line("compiled "+state.build.version+" serves the redesign assets and real engine catalog");

    browser=await chromium.launch({headless:true,chromiumSandbox:true});
    const page=await browser.newPage({viewport:{width:1536,height:924},reducedMotion:"no-preference"});
    page.setDefaultTimeout(6000);
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/api/**",async r=>{
      const req=r.request(), key=new URL(req.url()).pathname;
      const json=value=>r.fulfill({json:value});
      switch(key){
        case "/api/state": return json(state);
        case "/api/profiles": return json([role]);
        case "/api/trained-models": return json(modelRows);
        case "/api/job": return json(fixtures.job);
        case "/api/asr/models": return json([{id:"",name:"自動（推薦）",status:"ready",note:"自動按語言選擇"},
          {id:"fw",name:"Faster Whisper",status:"ready",note:"測試模型說明"}]);
        case "/api/tts/resident": return json(fixtures.resident);
        case "/api/tts/warm":
          fixtures.warm.push(req.postDataJSON());fixtures.resident={...req.postDataJSON(),id:"qa-slot",kind:"tts",busy:false};
          return json(fixtures.resident);
        case "/api/tts/stop":
          fixtures.stop.push(req.postDataJSON());fixtures.resident={busy:false};
          return json(fixtures.resident);
        case "/api/draft":
          if(req.method()==="PUT"){state.draft=req.postDataJSON();fixtures.drafts++;return json({})}
          return json(state.draft);
        case "/api/reference":
          fixtures.references++;
          return json({id:firstRef});
        case "/api/asr": {
          fixtures.asr.push(req.postDataJSON());
          if(fixtures.holdASR)await fixtures.holdASR;
          const q=fixtures.asr[fixtures.asr.length-1];
          return json({text:"行經街角，聽到有人同我打招呼。",model:"Fixture ASR",language:q.language});
        }
        case "/api/synthesize": {
          const q=req.postDataJSON();fixtures.synth.push(q);
          if(fixtures.holdSynth)await fixtures.holdSynth;
          fixtures.job={id:jobID,kind:"synthesis",engine:q.engine,status:"running",total:4,completed:1,detail:"生成第 2 段"};
          return json(fixtures.job);
        }
        case "/api/history": return json([{id:jobID,created:"2026-12-01T00:00:00Z",seconds:4,sampleRate:16000,
          audioAvailable:true,input:{engine:"gpt-sovits",text:"QA speech"}}]);
        case "/api/history/"+jobID: return json({id:jobID,audioAvailable:true,input:{engine:"gpt-sovits",text:"QA speech"}});
      }
      if(key.startsWith("/api/reference/")||key.startsWith("/api/audio/"))return r.fulfill({body:audio,contentType:"audio/wav"});
      badRequests.push(key);return json([]);
    });
    const go=page.getByRole("button",{name:"生成全文",exact:true}),tryFirst=page.getByRole("button",{name:"試讀第一句",exact:true});
    const trigger=page.locator("#engine-open"), menu=page.locator("#engine-dialog"), pill=page.locator("#synth-task-toggle");
    const details=page.locator("#synth-task-detail");
    await page.goto(url);
    await page.getByRole("heading",{name:"語音合成",exact:true}).waitFor();
    await page.locator(".synth-desk").waitFor();
    eq(await trigger.locator("xpath=..").getAttribute("id"),"synth-hero-controls");
    eq(await go.isDisabled(),true);
    eq(await page.locator("#synth-readiness").innerText(),"請先輸入台詞");
    await page.locator("#text").fill("今晚八點半喺旺角站等。");
    eq(await page.locator("#synth-character-count").innerText(),"11 字");
    eq(await page.locator("#synth-readiness").innerText(),"請選擇角色或匯入參考錄音");

    await trigger.click();
    eq(await trigger.getAttribute("aria-expanded"),"true");
    assert.ok(await menu.evaluate(m=>m.getAnimations().some(a=>a.effect.getKeyframes().some(f=>"boxShadow" in f))));
    await page.keyboard.press("Escape");
    await menu.waitFor({state:"hidden"});
    eq(await trigger.evaluate(b=>b===document.activeElement),true);
    const warm=page.getByRole("button",{name:"開始啟動 TTS 模型",exact:true});
    const stop=page.getByRole("button",{name:"停止 TTS 模型",exact:true});
    await warm.click();
    await page.getByText(/常駐中：GPT-SoVITS/).waitFor();
    eq(await warm.isDisabled(),true);
    eq(await stop.isEnabled(),true);
    await stop.click();await page.getByText("目前無常駐模型。",{exact:true}).waitFor();
    assert.deepEqual(fixtures.warm,[{engine:"gpt-sovits",variant:"v2Pro",modelProject:""}]);
    assert.deepEqual(fixtures.stop,[{id:"qa-slot"}]);
    fixtures.resident={id:"fixture-other-slot",engine:"qwen3-tts",variant:"Base",kind:"tts",busy:false};
    await page.getByText(/常駐中：Qwen3-TTS/).waitFor();
    for(const yes of [false,true]){
      const pending=page.waitForEvent("dialog"), action=warm.click();
      const confirm=await pending;assert.match(confirm.message(),/目前常駐：Qwen3-TTS/);
      if(yes)await confirm.accept();else await confirm.dismiss();
      await action;
      if(!yes){await warm.waitFor();eq(fixtures.warm.length,1);await page.waitForFunction(()=>!document.querySelector(".synth-resident-buttons button").disabled);}
    }
    await page.getByText(/常駐中：GPT-SoVITS/).waitFor();
    assert.deepEqual(fixtures.warm[1],{engine:"gpt-sovits",variant:"v2Pro",modelProject:"",replace:"fixture-other-slot"});
    await stop.click();await page.getByText("目前無常駐模型。",{exact:true}).waitFor();
    line("morph and shadow keyframes, Escape focus, resident start/stop, cancel and confirm compare-and-switch");

    let resolveASR;
    fixtures.holdASR=new Promise(ok=>{resolveASR=ok});
    const upload=page.locator(".synth-import");
    await upload.evaluate(el=>{
      const dt=new DataTransfer();
      dt.items.add(new File([new Uint8Array(64)],"QA 舊錄音.m4a",{type:"audio/mp4"}));
      el.dispatchEvent(new DragEvent("dragenter",{bubbles:true,cancelable:true,dataTransfer:dt}));
      el.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:dt}));
    });
    await page.locator("#transcript").waitFor();
    eq(fixtures.references,1);
    assert.deepEqual(fixtures.asr[0],{reference:firstRef,language:"yue"});
    eq(await go.isDisabled(),true);
    await page.locator("#transcript").fill("人手核對：請保留呢句。");
    resolveASR();fixtures.holdASR=null;
    await page.getByText(/已保留手動編輯/).waitFor();
    eq(await page.locator("#transcript").inputValue(),"人手核對：請保留呢句。");
    await page.locator(".synth-listen audio").evaluate(a=>a.readyState>=1?null:new Promise((resolve,reject)=>{
      a.addEventListener("loadedmetadata",resolve,{once:true});a.addEventListener("error",reject,{once:true});
    }));
    await page.getByRole("button",{name:"採用辨識結果",exact:true}).click();
    eq(await page.locator("#transcript").inputValue(),"行經街角，聽到有人同我打招呼。");
    await page.getByRole("button",{name:"選擇角色 QA 音色",exact:true}).click();
    eq(await page.locator("#voice").inputValue(),roleID);
    eq(await page.locator("#transcript").inputValue(),role.transcript);
    eq(await page.getByRole("button",{name:"選擇角色 QA 音色",exact:true}).getAttribute("aria-pressed"),"true");
    line("M4A drag/import, playback metadata, ASR and hand-corrected transcript, role selection");

    await selectBy(page,"#gpt-variant","v5dev");
    assert.deepEqual(await options(page,"#trained-model"),["",modelIDs.v5dev,...(!state.build.version.endsWith(".13")?["@role-default"]:[])]);
    await selectBy(page,"#trained-model",modelIDs.v5dev);
    await selectBy(page,"#language","ja");
    await selectBy(page,"#speed","1.25");
    const split=page.getByRole("button",{name:/切分及輸出設定/});
    await split.click();eq(await split.getAttribute("aria-expanded"),"true");
    const splitBox=page.locator("#synth-split-body");
    eq(await splitBox.evaluate(x=>x.inert),false);
    await page.getByRole("checkbox",{name:"切分生成",exact:true}).check();
    await page.locator("#synth-split-at").fill("110");
    await page.locator("#synth-split-gap").fill("260");
    await page.locator("#synth-split-gap").press("Tab");
    const merge=page.getByRole("checkbox",{name:"合併輸出",exact:true});
    await merge.uncheck();eq(await has(page,"#synth-split-gap"),false);
    await merge.check();eq(await has(page,"#synth-split-gap"),true);
    await split.click();
    eq(await splitBox.evaluate(x=>x.inert),true);
    let resolveSynth;
    fixtures.holdSynth=new Promise(ok=>{resolveSynth=ok});
    await page.locator("#text").press("Control+Enter");
    await page.waitForFunction(()=>document.getElementById("synth-readiness").textContent==="正在提交合成");
    for(let i=0;i<100&&fixtures.synth.length<1;i++)await pause(20);
    eq(fixtures.synth.length,1);
    eq(await go.isDisabled(),true);eq(await tryFirst.isDisabled(),true);
    resolveSynth();fixtures.holdSynth=null;
    await page.getByText("25%",{exact:true}).waitFor();
    const q=fixtures.synth[0];
    assert.deepEqual(
      [q.mode,q.variant,q.modelProject,q.reference,q.voiceId,q.transcript,q.refLang,q.language,q.speed,q.splitAt,q.splitGapMs,q.splitSeparate,q.preview],
      ["clone","v5dev",modelIDs.v5dev,roleRef,roleID,role.transcript,"ja","ja",1.25,110,260,false,false]);
    await pill.click();
    await page.getByRole("progressbar",{name:"合成作業進度"}).waitFor();
    eq(await details.locator("progress").evaluate(p=>p.value),1);
    assert.ok(await details.evaluate(m=>m.getAnimations().some(a=>a.effect.getKeyframes().some(f=>"boxShadow" in f))));
    fixtures.job={...fixtures.job,completed:3};
    await page.getByText("75%",{exact:true}).waitFor();
    await page.keyboard.press("Escape");
    await details.waitFor({state:"hidden"});
    fixtures.job={...fixtures.job,completed:4,status:"done",detail:"生成完成"};
    await pill.getByText("已完成",{exact:true}).waitFor();
    await tryFirst.click();
    await pill.getByText(/語音合成/).waitFor();
    const preview=fixtures.synth[1];
    eq(preview.preview,true);eq(Object.hasOwn(preview,"splitAt"),false);
    fixtures.job={...fixtures.job,completed:4,status:"done",detail:"試讀完成"};
    await pill.getByText("已完成",{exact:true}).waitFor();
    await pill.click();
    await page.getByRole("button",{name:"試聽及匯出",exact:true}).click();
    await page.getByRole("heading",{name:"輸出歷史",exact:true}).waitFor();
    eq(await trigger.isVisible(),false);
    line("V5 weight isolation, split+merge payload, keyboard submit, real reported progress, first-sentence preview, history");

    const side=page.locator("#sections").getByRole("button",{name:"語音合成",exact:true});
    await side.click();
    const names=["GPT-SoVITS","CosyVoice 3","VoxCPM2","IndexTTS2","Qwen3-TTS"];
    let count=0;
    for(let i=0;i<keys.length;i++){
      const k=keys[i],engine=engines[k];
      await trigger.click();
      const exact=page.locator("#switcher").getByRole("button",{name:new RegExp(names[i].replace("IndexTTS2","IndexTTS.*2"),"i")});
      await exact.click();
      await menu.waitFor({state:"hidden"});
      assert.match(await trigger.innerText(),new RegExp(names[i].replace("IndexTTS2","IndexTTS.*2"),"i"));
      assert.deepEqual(await options(page,"#mode"),engine.modes.map(m=>m.id));
      for(const m of engine.modes){
        await selectBy(page,"#mode",m.id);
        eq(await has(page,".synth-import"),m.reference,k+"/"+m.id+" reference visibility");
        eq(await has(page,"#language"),m.languages,k+"/"+m.id+" language");
        const hasTabs=m.reference&&!!(m.speaker||m.instruction||m.style||m.emotion);
        eq(await has(page,".synth-tabs"),hasTabs);
        if(hasTabs){
          const ref=page.getByRole("tab",{name:"參考音色"}), fx=page.getByRole("tab",{name:"講法與情緒"});
          await ref.focus();await page.keyboard.press("ArrowRight");
          eq(await fx.getAttribute("aria-selected"),"true");
          if(m.emotion==="audio")eq(await page.locator("#emotion-reference").count(),1);
          if(m.emotion==="vector")eq(await page.locator(".synth-expression input[type=number]").count(),9);
          if(m.instruction||m.style)eq(await has(page,"#instruction"),true);
          await page.keyboard.press("ArrowLeft");
          eq(await ref.getAttribute("aria-selected"),"true");
        }else{
          eq(await has(page,"#instruction"),!!(m.instruction||m.style));
          eq(await has(page,"#speaker"),!!m.speaker);
        }
        count++;
      }
    }
    eq(count,15);
    line("all 15 engine modes, context-dependent fields, and keyboard tabs (no GPU inference)");

    await trigger.click();
    await page.locator("#switcher").getByRole("button",{name:"GPT-SoVITS",exact:true}).click();
    await menu.waitFor({state:"hidden"});
    await page.locator("#text").fill("今晚八點半喺旺角站等。到咗之後，記得揀個安靜嘅地方，我哋可以慢慢傾。");
    await selectBy(page,"#gpt-variant","v5dev");
    await page.evaluate(()=>window.scrollTo(0,0));
    const tone=()=>page.locator(".synth-card").first().evaluate(e=>
      [getComputedStyle(e).backgroundColor,getComputedStyle(e).color,getComputedStyle(document.body).backgroundColor]
       .map(x=>x.match(/\d+/g).slice(0,3).map(Number)));
    await chooseTheme(page,"warm");
    assert.ok((await tone()).every(([r,g,b])=>r>=g&&g>=b));
    await page.setViewportSize({width:1536,height:1250});
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:path.join(out,"synthesis-warm.png"),animations:"disabled"});
    await page.setViewportSize({width:1536,height:924});
    await chooseTheme(page,"dark");
    assert.ok((await tone()).every(([r,g,b])=>r===g&&g===b));
    await pill.click();
    await page.screenshot({path:path.join(out,"synthesis-dark.png"),animations:"disabled"});
    await page.keyboard.press("Escape");await details.waitFor({state:"hidden"});
    await chooseTheme(page,"minimal");
    assert.ok((await tone()).every(([r,g,b])=>r===g&&g===b));
    await page.emulateMedia({reducedMotion:"reduce"});
    await trigger.click();
    eq(await menu.evaluate(m=>m.getAnimations().length),0);
    await page.keyboard.press("Escape");await menu.waitFor({state:"hidden"});
    await page.setViewportSize({width:390,height:844});
    const noScroll=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
    assert.ok(noScroll);
    const dock=await rect(page.locator(".synth-console"));
    assert.ok(dock.x>=0 && dock.x+dock.width<=390 && dock.y+dock.height<=844);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:path.join(out,"synthesis-minimal-390.png"),animations:"disabled"});
    eq(await go.isVisible(),true);
    const existing=fixtures.synth.length;
    fixtures.job={id:"qa-other-job",status:"running",kind:"training",detail:"Working elsewhere"};
    await page.getByText("聲台有作業進行中",{exact:true}).waitFor();
    await page.locator("#text").press("Control+Enter");
    eq(fixtures.synth.length,existing);
    fixtures.job={...fixtures.job,status:"failed",detail:"QA training error"};
    await pill.getByText("失敗",{exact:true}).waitFor();
    await pill.click();await details.getByText("QA training error",{exact:true}).waitFor();
    eq(await go.isEnabled(),true);
    assert.deepEqual(errors,[]);
    line("warm-only / dark monochrome / neutral monochrome, reduced motion, 390px without overflow; busy/error isolation; 0 page errors");
    fs.writeFileSync(path.join(out,"synthesis-run.json"),JSON.stringify({
      build:state.build,engines:keys,modeCount:count,requests:{asr:fixtures.asr,synthesis:fixtures.synth,residentWarm:fixtures.warm,residentStop:fixtures.stop,uploads:fixtures.references},
      errors,unexpectedFixturePaths:[...new Set(badRequests)],
    },null,2));
  } finally {
    if(browser)await browser.close();
    if(server.exitCode===null)server.kill();
  }
}
application().catch(e=>{console.error(e);process.exitCode=1});
