"use strict";
const mediaAccept = ".wav,.mp3,.mp4,.m4a,.aac,.mov";
const $ = (id) => document.getElementById(id);
const catalog = {
  "gpt-sovits": ["GPT-SoVITS", "以參考錄音及逐字稿複製聲線。"],
  cosyvoice3: [
    "CosyVoice 3",
    "以同一段錄音進行聲音複製、跨語言朗讀或指令朗讀。",
  ],
  voxcpm2: ["VoxCPM2", "錄音複製、錄音延續與文字聲線設計。"],
  indextts2: ["IndexTTS-2", "分開選擇角色音色與情緒示範。"],
  "qwen3-tts": [
    "Qwen3-TTS",
    "以 Base、CustomVoice 或 VoiceDesign 選擇聲線。",
  ],
};
const cleanWorkspace = ["去除雜聲", "批量清理本機 WAV，按指定次序合併及匯出。"];
let cleanOpen = false;
const integrated = (k) => Boolean(engines[k]?.modes?.length);
const lang = {
  yue: "粵語（可夾英語）",
  zh: "普通話",
  en: "英語",
  ja: "日語",
  ko: "韓語",
  de: "德語",
  fr: "法語",
  ru: "俄語",
  pt: "葡萄牙語",
  es: "西班牙語",
  it: "意大利語",
  auto: "自動辨識",
};
const referenceLanguages = Object.fromEntries(
  ["yue", "zh", "en", "ja", "ko", "auto"].map((id) => [id, lang[id]]),
);
const emotions = ["喜悅", "憤怒", "悲傷", "恐懼", "厭惡", "憂鬱", "驚訝", "平靜"];
let draft,
  engines,
  studioBuild,
  voices = [],
  editingVoice = null,
  trainingProject = null,
  trainedModels = [],
  historySelection = new Set(),
  currentJob,
  timer,
  writes = Promise.resolve(),
  revision = 0, savedRevision = 0,
  renderID = 0;
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(props)) {
    if (val === undefined || val === null) continue;
    if (key.startsWith("aria-")) node.setAttribute(key, val);
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), val);
    else node[key] = val;
  }
  node.append(...children);
  return node;
}
function btn(label, fn, props = {}) {
  return el(
    "button",
    {
      type: "button",
      onclick: () => Promise.resolve().then(fn).catch(notice),
      ...props,
    },
    label,
  );
}
function notice(e) {
  $("notice").textContent = e?.message || String(e);
}
function field(title, control) {
  return el("label", { className: "field" }, el("span", {}, title), control);
}
function card(title, ...body) {
  return el("section", { className: "card" }, el("h2", {}, title), ...body);
}
function hint(text) {
  return el("p", { className: "hint" }, text);
}
function box(cls, ...nodes) {
  return el("div", { className: cls }, ...nodes);
}
async function api(path, method = "GET", data, {responseType = "json", signal} = {}) {
  const blob = data instanceof Blob;
  const opts = { method, signal, headers: { "X-TimbreDeck": "1" } };
  if (data !== undefined) {
    opts.headers["Content-Type"] = blob
      ? "application/octet-stream"
      : "application/json";
    opts.body = blob ? data : JSON.stringify(data);
  }
  const res = await fetch("/api/" + path, opts);
  if (res.ok && responseType === "blob") return res.blob();
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err=Error(body.error || "HTTP " + res.status);
    err.status=res.status;
    throw err;
  }
  return body;
}
function d() {
  return (draft.drafts[draft.engine] ||= {});
}
function selectedMode(engine, id) {
  return engine.modes.find((mode) => mode.id === id) ??
    engine.modes.find((mode) => engine.availableVariants?.includes(mode.variant)) ??
    engine.modes[0];
}
function canRun(engine, mode, variant = mode.variant) {
  return engine.ready && (!variant || engine.availableVariants?.includes(variant));
}
function persist() {
  clearTimeout(timer);
  const rev = ++revision;
  const copy = structuredClone(draft);
  writes = writes
    .catch(() => {})
    .then(() => api("draft", "PUT", copy))
    .then(() => {
      savedRevision = rev;
      if (rev === revision) $("saved").textContent = "草稿已儲存至本機";
      return true;
    })
    .catch((e) => {
      notice(e);
      $("saved").textContent = "草稿儲存失敗";
      return false;
    });
  return writes;
}
function changed() {
  clearTimeout(timer);
  revision++;
  $("saved").textContent = "正在儲存草稿…";
  timer = setTimeout(persist, 250);
}
function select(values, current, fn, id) {
  const node = el("select", { id, onchange: (e) => fn(e.target.value) });
  for (const [k, v] of Object.entries(values)) node.add(new Option(v, k));
  node.value = current;
  return node;
}
function area(id, value, placeholder, update) {
  return el("textarea", {
    id,
    value,
    placeholder,
    oninput: (e) => update(e.target.value),
  });
}
function setEngine(k) {
  if(k==="clean")return setTab("clean");
  if(!engines[k])return;
  if($("engine-dialog").open)$("engine-dialog").close();
  if(draft.engine!==k){draft.engine=k;persist()}
  render();
}
function setTab(key,focus=false) {
  if(!Object.hasOwn(routesByKey,key))return;
  if(workspace==="sts" && key!=="sts" && mic) {
    studioControls.confirm("離開流式 STS？","離開呢頁會停止咪高峰收音。","停止收音並離開").then(confirmed=>{
      if(confirmed&&workspace==="sts"){if(mic)stopMic();setTab(key,focus)}
    });
    return;
  }
  if(workspace==="training" && key!=="training")rememberReview();
  workspace=key;
  setWorkspaceFlags();
  draft.workspace=key;
  persist();
  setDrawer(false);
  render();
  if(focus)(key==="cutter"?cutterFrame:$("title"))?.focus({preventScroll:true});
}
function setWorkspaceFlags() {
  cleanOpen=workspace==="clean";
  arenaOpen=["sts","tts","asr"].includes(workspace)?workspace:"";
}
function selectedVoice() {
  return voices.find((voice) => voice.id === draft.voiceId);
}
let referenceMutation = 0, voiceUploadTicket = 0, emotionUploadTicket = 0;
function useVoice(voice) {
  referenceMutation++;
  draft.voiceId = voice.id;
  draft.reference = voice.reference;
  draft.referenceName = voice.name;
}
const gptVariants=["v2Pro","v5dev","v5turbo"];
const roleModelChoice="@role-default";
function trainedFor(key,variant){return trainedModels.find(m=>m.id===key&&(m.variant||"v2Pro")===variant)}
function profileTrainedDefault(voice,variant){
  const key=Object.hasOwn(voice?.modelDefaults||{},variant)?voice.modelDefaults[variant]:voice?.modelProject;
  return trainedFor(key,variant)?.id||"";
}
function modelChoice(settings,variant){
  const voice=draft.voiceId||"", rule=settings.modelOverrides?.[variant];
  if(rule?.voice===voice && (rule.project===""||trainedFor(rule.project,variant)))return rule.project;
  if(!rule && settings.modelVoice===voice && trainedFor(settings.modelProject,variant))return settings.modelProject;
  return voice?roleModelChoice:"";
}
function saveModelChoice(settings,variant,key){
  settings.modelOverrides||={};
  settings.modelOverrides[variant]={voice:draft.voiceId||"",project:key};
}
function selectedTrainedModel(settings,variant="v2Pro"){
  const choice=modelChoice(settings,variant);
  return choice===roleModelChoice?profileTrainedDefault(selectedVoice(),variant):choice;
}
function modelOptions(base, selected, variant = "v2Pro") {
  const models = { "": base, ...Object.fromEntries(trainedModels.filter(m=>(m.variant||"v2Pro")===variant).map((model) => [model.id, model.name])) };
  if (selected && !models[selected]) models[selected] = "找不到已選模型";
  return models;
}
function variantName(value) {
  if (value === "v5turbo") return "V5 Turbo";
  if (value === "v5dev") return "V5 Dev";
  return value === "Fun-CosyVoice3-0.5B" ? "Fun-CosyVoice3-0.5B-2512" : value;
}
function referenceTranscript(settings) {
  const voice = selectedVoice();
  const belongsToReference = settings.transcriptFor === draft.reference;
  if (voice) {
    return belongsToReference && settings.transcriptVoice === voice.id
      ? settings.transcript
      : voice.transcript;
  }
  return (!settings.transcriptFor || belongsToReference) ? settings.transcript : "";
}
function replaceReference(reference, name) {
  referenceMutation++;
  for (const settings of Object.values(draft.drafts)) {
    if (!settings.transcriptFor && settings.transcript)
      settings.transcriptFor = draft.reference || "";
  }
  draft.reference = reference;
  draft.referenceName = name;
  delete draft.voiceId;
}
function render() {
  synthDesk.beforeRender();
  studioControls.dismiss(true);
  clearTrainingPreviews();
  renderID++;
  const k=draft.engine;
  document.body.dataset.engine=cleanOpen?"clean":k;
  showWorkspaceHeadline();
  $("notice").textContent="";
  $("engine-dialog-name").textContent = cleanOpen ? "選擇清理模型" : "選擇合成引擎";
  const options = cleanOpen ? cleanModels : Object.fromEntries(Object.keys(engines).map(key=>[key,catalog[key]?.[0]||key]));
  $("switcher").replaceChildren(...Object.entries(options).map(([key,label])=>
    btn(label,()=>cleanOpen?setCleanModel(key):setEngine(key),{"aria-pressed":String(key===(cleanOpen?cleanModel():k))})));
  drawSections();
  synthDesk.hero(workspace==="synth",engines[k]);
  voiceWorkspaces.hero(workspace);
  pageDesk.hero(workspace);
  cutterWorkspace();
  switch(workspace) {
    case "cutter": $("work").replaceChildren();break;
    case "sts": drawSTS();break;
    case "asr": case "tts": drawArena();break;
    case "clean": cleaning();break;
    case "synth":
      if(integrated(k))synthesis();
      else $("work").replaceChildren(card("先連接合成引擎",btn("開啟模型管理",()=>setTab("models"),{className:"primary"})));
      break;
    case "models": models();break;
    case "voices": voiceLibrary();break;
    case "training": training();break;
    case "storage": storageSettings();break;
    default: history();
  }
  showJob();
}
const cleanModes = {
  denoise: "基礎去噪",
  mossformer: "MossFormer2 SE · 48 kHz 降噪",
  "mossformer-sr": "MossFormer2 SR · 48 kHz 超解析",
  "mossformer-se-sr": "MossFormer2 SE → SR · 先降噪，再超解析",
  "mossformer-ss": "MossFormer2 SS · 16 kHz 雙人分軌",
  lavasr: "LavaSR v2 · 頻寬修復",
  "lavasr-denoise": "LavaSR v2 · 頻寬修復＋去噪",
  uvr: "UVR 5.6 MDX-Net · 只保留人聲",
  "uvr-stems": "UVR 5.6 MDX-Net · 人聲與背景各一軌",
  "uvr-vr-deecho":"UVR VR · 去回聲",
  "uvr-vr-dereverb":"UVR VR · 去混響＋抑制回聲",
  both: "UVR 5.6 → MossFormer2 SE · 先分離人聲，再去底噪",
};
const cleanModels = {denoise:"基礎去噪", mossformer:"ClearerVoice · MossFormer2", uvr:"UVR 5.6 · MDX-Net", vr:"UVR 5.6 · VR Architecture", lavasr:"LavaSR v2"};
const cleanModelTasks = {
  denoise:["denoise"],
  mossformer:["mossformer","mossformer-sr","mossformer-se-sr","mossformer-ss"],
  uvr:["uvr","uvr-stems","both"],
  vr:["uvr-vr-deecho","uvr-vr-dereverb"],
  lavasr:["lavasr","lavasr-denoise"],
};
function cleanModel() {
  return Object.keys(cleanModels).find(k=>cleanModelTasks[k].includes(cleanMode)) || "denoise";
}
function setCleanModel(model) {
  if ($("engine-dialog").open) $("engine-dialog").close();
  if (cleanModel() !== model && !cleanEditLocked()) { cleanMode=cleanModelTasks[model][0]; if(model==="vr"){vrEcho=true;vrReverb=false;} render(); $("engine-open").focus(); }
}
let vrEcho=true, vrReverb=false;
const cleanHelp = {
  "":"已清理或原聲乾淨嘅素材可跳過。",
  denoise:"一般背景底噪，可先試基礎去噪。",
  mossformer:"適合有底噪、但聲線清楚嘅訓練素材。48 kHz 遮罩式去噪；不等於超解析。先試聽齒音同尾音。",
  "mossformer-sr":"低採樣率或聲音發悶嘅錄音：修復部分高頻至 48 kHz。可能改變音色，乾淨素材毋須開。",
  "mossformer-se-sr":"先去底噪，再用另一個模型修復高頻；同時存在底噪同高頻缺失時才需要。",
  "mossformer-ss":"將一段重疊嘅雙人對話拆成兩個 16 kHz WAV。唔係音樂分離，亦唔會認出邊個係指定角色。請分別試聽兩軌。",
  uvr:"用 NVIDIA CUDA 提取人聲；適合有人聲同音樂嘅混音。44.1 kHz 雙聲道。不會指定保留某位講者。",
  "uvr-vr-deecho":"抑制重複回聲，唔係用嚟拆伴奏。先試聽短句同尾音。",
  "uvr-vr-dereverb":"減淡房間嘅拖尾，所用官方模型亦抑制回聲。先同原音比較，唔好預設用喺乾淨素材。",
  "uvr-stems":"輸出兩個 44.1 kHz 雙聲道 WAV：人聲，以及原混音扣除人聲後嘅背景。",
  both:"音樂分離後再去除環境底噪；只匯出 32 kHz 單聲道人聲。",
  lavasr:"適合低採樣率、電話或舊影片嘅悶聲；會重建部分高頻，可能改變音色。乾淨素材毋須用。",
  "lavasr-denoise":"適合又悶又嘈嘅素材。比單純頻寬修復多做去噪；建議先試聽。",
};
function cleanPicker(options, value, change, id) {
  const help = hint(cleanHelp[value] || "將人聲與伴奏分開，視乎所選模式再去噪。");
  help.id = id+"-help";
  const picker = select(options,value,v=>{change(v);help.textContent=cleanHelp[v]||"將人聲與伴奏分開，視乎所選模式再去噪。";},id);
  picker.setAttribute("aria-describedby",help.id);
  return box("stack",field("清理模式",picker),help);
}
function trainingCleanPicker(value, change, id) {
  const options = {"":"不處理"};
  for (const k of ["denoise","mossformer","mossformer-sr","mossformer-se-sr","lavasr","lavasr-denoise"]) options[k]=cleanModes[k];
  return cleanPicker(options,value,change,id);
}
const cleanMaxClips = 24;
const cleanMaxGap = 3000;
const cleanMaxSeconds = 180;
const cleanQueue = [];
const cleanNames = new Map();
let cleanChoices = new Map(),
  cleanChoice = "",
  cleanMode = "denoise",
  cleanGap = "0",
  cleanLoading = false,
  cleanImporting = false,
  cleanSubmitting = false;
const cleanRefURL = (id) => "/api/reference/" + id;
const cleanAudioURL = (id) => "/api/clean/audio/" + id;
const validRef = (id) => typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
const clipName = (id) => "參考錄音 " + id.slice(0, 8);
function cleanGapValue() {
  if (cleanMode === "mossformer-ss") return 0;
  const n = Number(cleanGap);
  return cleanGap.trim() && Number.isInteger(n) && n >= 0 && n <= cleanMaxGap ? n : null;
}
function cleanDuration() {
  const gap = cleanGapValue();
  if (gap === null || !cleanQueue.length || !cleanQueue.every((clip) => Number.isFinite(clip.seconds))) return null;
  return cleanQueue.reduce((total, clip) => total + clip.seconds, 0) + (cleanQueue.length - 1) * gap / 1000;
}
function cleanEditLocked() {
  return cleanSubmitting || cleanImporting;
}
function cleanStatus() {
  const run = $("clean-run");
  if (!run) return;
  const busy = ["running", "cancelling"].includes(currentJob?.status);
  const gap = cleanGapValue(), duration = cleanDuration();
  run.disabled = busy || cleanEditLocked() || !cleanQueue.length || gap === null ||
    (cleanMode === "mossformer-ss" && cleanQueue.length !== 1) ||
    (cleanModel() === "vr" && !vrEcho && !vrReverb) ||
    (duration !== null && duration > cleanMaxSeconds);
  const capacity = cleanQueue.length >= cleanMaxClips;
  $("clean-add").disabled = cleanEditLocked() || capacity || !cleanChoices.has(cleanChoice);
  $("clean-upload").disabled = cleanEditLocked() || capacity;
  const errors = [
    gap === null && "間隔必須是 0 至 3,000 毫秒的整數。",
    duration !== null && duration > cleanMaxSeconds && "合併後超過 180 秒，請減少音檔或縮短間隔。",
  ].filter(Boolean);
  $("clean-gap")?.setAttribute("aria-invalid", String(gap === null));
  $("clean-length").textContent = [
    cleanMode === "mossformer-ss" ? "雙人分軌限一段錄音" : cleanQueue.length + " / " + cleanMaxClips + " 段",
    duration !== null && "預計 " + duration.toFixed(1) + " 秒",
    cleanImporting && "正在匯入…",
    cleanSubmitting && "正在提交…",
    ...errors,
  ].filter(Boolean).join(" · ");
}
function cleanPreview() {
  const p = $("clean-reference-preview");
  if (!p) return;
  const clip = cleanChoices.get(cleanChoice);
  p.replaceChildren(...(clip ? [
    el("audio", { controls: true, preload: "none", src: cleanRefURL(clip.id), "aria-label": "試聽已選參考錄音" }),
  ] : []));
}
function fillCleanPicker() {
  const picker = $("clean-existing");
  if (!picker) return;
  if (!cleanChoices.has(cleanChoice)) cleanChoice = "";
  picker.replaceChildren(new Option(cleanChoices.size ? "選擇一段參考錄音" :
    cleanLoading ? "正在尋找本機錄音…" : "沒有已存參考錄音", ""), ...Array.from(
    cleanChoices.values(), ({ id, name }) => new Option(name, id),
  ));
  picker.value = cleanChoice;
  studioControls.sync(picker);
  const shown = $("clean-reference-preview")?.querySelector("audio")?.getAttribute("src");
  if (shown !== (cleanChoice ? cleanRefURL(cleanChoice) : undefined)) cleanPreview();
  cleanStatus();
}
function collectCleanRefs(...groups) {
  const choices = new Map();
  function add(clip) {
    if (!validRef(clip.id)) return;
    const old = choices.get(clip.id);
    const known = cleanNames.get(clip.id);
    choices.set(clip.id, {
      id: clip.id,
      name: known?.name || old?.name || clip.name || clipName(clip.id),
      seconds: known?.seconds ?? old?.seconds ?? clip.seconds,
    });
  }
  for (const v of voices) add({ id: v.reference, name: v.name });
  add({ id: draft.reference, name: draft.referenceName });
  for (const settings of Object.values(draft.drafts)) {
    if (!settings) continue;
    for (const field of ["reference", "emotionReference", "transcriptFor", "refLangFor"]) {
      const name = field === "emotionReference" ? settings.emotionReferenceName : undefined;
      add({ id: settings[field], name });
    }
  }
  for (const group of groups) group.forEach(add);
  for (const clip of cleanNames.values()) add(clip);
  return choices;
}
async function loadCleanRefs(mark) {
  cleanLoading = true;
  fillCleanPicker();
  const settled = await Promise.allSettled([api("unused-recordings"), api("history"), api("training")]);
  if (mark !== renderID || !cleanOpen) return;
  const [unused, history, projects] = settled.map((r) => Array.isArray(r.value) ? r.value : []);
  cleanChoices = collectCleanRefs(
    projects.flatMap((p) => (p.clips || []).map((clip) => ({
      id: clip.reference, name: clip.sourceName || p.name,
    }))),
    history.flatMap(({ input, voiceName }) => input ? [
      { id: input.reference, name: voiceName }, { id: input.emotionReference },
    ] : []),
    unused,
  );
  cleanLoading = false;
  fillCleanPicker();
  $("clean-refs-info").textContent = settled.some((r) => r.status === "rejected")
    ? "部分舊錄音未能列出；仍可匯入錄音，或使用目前可見的錄音。" : "";
}
function drawCleanQueue() {
  const list = $("clean-queue");
  if (!list) return;
  function changeClip(index, shift) {
    if (cleanEditLocked()) return;
    if (shift) {
      const to = index + shift;
      [cleanQueue[index], cleanQueue[to]] = [cleanQueue[to], cleanQueue[index]];
      drawCleanQueue();
      const focus = $("clean-" + (shift < 0 ? "up" : "down") + "-" + to);
      (focus.disabled ? $("clean-remove-" + to) : focus).focus();
    } else {
      cleanQueue.splice(index, 1);
      drawCleanQueue();
      ($("clean-remove-" + Math.min(index, cleanQueue.length - 1)) || $("clean-upload")).focus();
    }
  }
  list.replaceChildren(...cleanQueue.map((clip, i) =>
    el("li", { className: "clean-clip" },
      box("clean-row",
        el("strong", { className: "file-name" }, clip.name),
        Number.isFinite(clip.seconds) ? el("small", {}, clip.seconds.toFixed(1) + " 秒") : "",
        box("actions clean-actions",
          btn("上移", () => changeClip(i, -1), { id: "clean-up-" + i, disabled: i === 0 || cleanEditLocked(), "aria-label": "上移第 " + (i + 1) + " 段" }),
          btn("下移", () => changeClip(i, 1), { id: "clean-down-" + i, disabled: i === cleanQueue.length - 1 || cleanEditLocked(), "aria-label": "下移第 " + (i + 1) + " 段" }),
          btn("移除", () => changeClip(i, 0), { id: "clean-remove-" + i, disabled: cleanEditLocked(), "aria-label": "移除第 " + (i + 1) + " 段" }),
          btn("辨識", () => { cleanASRReference = clip.id; drawCleanASR(); }, { "aria-label": "辨識第 " + (i + 1) + " 段" }),
        ),
      ),
      el("audio", { controls: true, preload: "none", src: cleanRefURL(clip.id), "aria-label": "試聽 " + clip.name }),
    ),
  ));
  $("clean-queue-empty").hidden = cleanQueue.length > 0;
  cleanStatus();
  drawCleanASR();
}
async function cleanUpload(input) {
  if (cleanImporting || cleanSubmitting) return;
  const files = Array.from(input.files);
  if (!files.length) return;
  input.value = "";
  cleanImporting = true;
  drawCleanQueue();
  const problems = [];
  let accepted = 0;
  try {
    for (const file of files) {
      if (cleanQueue.length >= cleanMaxClips) {
        problems.push("待清理清單上限為 24 段，未匯入其餘檔案。");
        break;
      }
      try {
        const r = await api("reference", "POST", file);
        if (!validRef(r.id)) throw Error("啟動器沒有回傳錄音編號。");
        const clip = { id: r.id, name: file.name, seconds: r.seconds };
        if (!cleanNames.has(r.id)) cleanNames.set(r.id, clip);
        cleanChoices.set(r.id, cleanNames.get(r.id));
        cleanQueue.push(clip);
        accepted++;
      } catch (e) {
        problems.push(file.name + "：" + e.message);
      }
    }
  } finally {
    cleanImporting = false;
    if (cleanOpen) {
      drawCleanQueue();
      fillCleanPicker();
      notice([accepted && "已匯入 " + accepted + " 段 WAV。", ...problems].filter(Boolean).join(" "));
    }
  }
}
async function startClean() {
  if ($("clean-run").disabled) return;
  cleanSubmitting = true;
  drawCleanQueue();
  try {
    currentJob = await api("clean", "POST", {
      references: cleanQueue.map(({ id }) => id),
      audioName: cleanQueue[0]?.name?.replace(/\.[^./]+$/,"")+(cleanQueue.length>1?"_合併"+cleanQueue.length+"段":""),
      mode: cleanMode,
      gapMs: cleanGapValue(),
    });
    showJob();
  } finally {
    cleanSubmitting = false;
    if (cleanOpen) drawCleanQueue();
  }
}
let cleanHistoryRequest = 0;
async function loadCleanHistory(mark = renderID) {
  const history = $("clean-history-content");
  if (!history) return;
  const request = ++cleanHistoryRequest;
  const live = () => mark === renderID && cleanOpen && request === cleanHistoryRequest;
  try {
    const rows = await api("clean/history");
    if (!live()) return;
    const files = (rows || []).filter((row) => typeof row.id === "string" && /^[a-f0-9]{32}$/.test(row.id));
    history.replaceChildren(...(files.length ? files.map(({ id, mode, count, seconds, audioName, sampleRate, secondary }) =>
      el("article", { className: "clean-result" },
        el("h3", {}, cleanModes[mode] || "清理完成"),
        hint(count + " 段 · " + Number(seconds).toFixed(1) + " 秒 · " + Number(sampleRate)/1000 + " kHz"),
        ...(secondary ? [["",secondary==="speaker-2"?"說話人 1":"人聲"],[secondary,secondary==="speaker-2"?"說話人 2":"背景"]] :
          [["",cleanModelTasks.uvr.includes(mode)?"人聲":"清理結果"]]).map(([track,label])=>{
          const url=cleanAudioURL(id), query=track?"&track="+encodeURIComponent(track):"";
          return box("history-actions", hint(label),
            el("audio", { controls: true, preload: "none", src: url+(track?"?track="+encodeURIComponent(track):""), "aria-label": "試聽"+label }),
            exportFile("匯出"+label+" WAV",url+"?download=1"+query,
              "去除雜聲_"+exportPart(cleanModes[mode]||mode,"清理")+"_"+exportPart(audioName,"錄音")+(secondary?"_"+label:""),".wav"));
        }),
      ),
    ) : [hint("完成清理後，可在這裏試聽和下載 WAV。")]));
  } catch (e) {
    if (live()) history.replaceChildren(hint("未能讀取清理歷史：" + e.message));
  }
}
function cleaning() {
  const realMark = renderID;
  cleanChoices = collectCleanRefs(Array.from(cleanChoices.values()));
  const upload = el("input", {
    id: "clean-upload", type: "file", accept: mediaAccept, multiple: true,
    onchange: (e) => cleanUpload(e.target).catch(notice),
  });
  const picker = el("select", {
    id: "clean-existing",
    onchange: (e) => {
      cleanChoice = e.target.value;
      cleanPreview();
      cleanStatus();
    },
  });
  const options = Object.fromEntries(cleanModelTasks[cleanModel()].map(k=>[k,cleanModes[k]]));
  let mode;
  if(cleanModel()==="vr"){
    const explanation=hint(cleanHelp[cleanMode]);
    const change=()=>{cleanMode=vrReverb?"uvr-vr-dereverb":"uvr-vr-deecho";
      explanation.textContent=vrEcho||vrReverb?cleanHelp[cleanMode]:"至少剔選一項。"; cleanStatus();};
    const toggle=(id,label,value,set)=>el("label",{className:"row"},
      el("input",{type:"checkbox",id,checked:value,onchange:e=>{set(e.target.checked);change();}}),label);
    mode=box("stack",toggle("vr-deecho","去回聲",vrEcho,v=>{vrEcho=v;}),
      toggle("vr-dereverb","去混響（亦會抑制回聲）",vrReverb,v=>{vrReverb=v;}),
      explanation,hint("兩項都剔選時只跑一次組合模型，唔會重複處理同一段聲音。"));
  } else mode = Object.keys(options).length === 1 ? hint(cleanHelp[cleanMode]) :
    cleanPicker(options, cleanMode, (v) => { cleanMode = v; render(); studioControls.focus("clean-mode"); }, "clean-mode");
  const separate = cleanMode === "mossformer-ss";
  const gap = el("input", {
    type: "number", id: "clean-gap", min: "0", max: String(cleanMaxGap), step: "1", value: cleanGap,
    "aria-describedby": "clean-length",
    oninput: (e) => { cleanGap = e.target.value; cleanStatus(); },
  });
  const inputCard=pageDesk.tile("01","加入錄音","拖入多個檔案，或揀已有嘅參考錄音。",
    pageDesk.fileWell(upload,"匯入錄音（可選多個）","WAV · MP3 · MP4 · M4A · AAC · MOV"),
    field("已存參考錄音",picker),
    el("p",{id:"clean-refs-info",className:"hint",role:"status"}),
    box("clean-preview"),
    btn("加入所選錄音",()=>{
      const clip=cleanChoices.get(cleanChoice);
      if(!clip||cleanEditLocked()||cleanQueue.length>=cleanMaxClips)return;
      cleanQueue.push(clip);drawCleanQueue();
    },{id:"clean-add"}));
  inputCard.querySelector(".clean-preview").id="clean-reference-preview";
  const setup=pageDesk.tile("02",cleanModels[cleanModel()]+"設定","按清理模型顯示可用選項。",mode,
    ...(separate?[hint("每次揀一段雙人錄音，完成後可逐軌試聽及匯出。")]:[
      field("段與段之間的間隔（毫秒）",gap),hint("最多 24 段；合併後連間隔最多 180 秒。")]),
    el("p",{id:"clean-length",className:"hint",role:"status"}),
    btn("開始清理",startClean,{id:"clean-run",className:"primary"}));
  const queue=pageDesk.tile("03","清理次序","試聽原音、調整合併次序，或者先辨識台詞。",
    el("p",{id:"clean-queue-empty",className:"hint"},separate?"匯入一段雙人對話。":"匯入錄音或加入已存錄音。順序會用於合併。"),
    el("ol",{id:"clean-queue",className:"clean-queue",role:"list","aria-label":"待清理錄音次序"}),el("div",{id:"clean-asr-work"}));
  const historyCard=pageDesk.tile("04","清理歷史","按輸出音軌試聽，同原音比較再匯出。",
    el("div",{id:"clean-history-content","aria-live":"polite"},hint("正在讀取清理歷史…")));
  const page=pageDesk.layout("clean",box("ws-columns",inputCard,setup),queue,historyCard);
  $("work").replaceChildren(page);pageDesk.enhance(page);
  drawCleanQueue();
  loadCleanRefs(realMark);
  loadCleanHistory(realMark);
}

const asrContexts = new Map();
let asrOwnerID = 0;
const asrOwners = new WeakMap();
function ownerID(owner) {
  if (!asrOwners.has(owner)) asrOwners.set(owner, ++asrOwnerID);
  return asrOwners.get(owner);
}
function knownRefLanguage(v, fallback = "auto") {
  return Object.hasOwn(referenceLanguages, v) ? v : fallback;
}
function refLanguage(k, settings, ref = draft.reference || "", voice = selectedVoice()) {
  const fallback = k === "gpt-sovits" ? "yue" : "auto";
  const matching = settings.refLangFor === ref || !settings.refLangFor;
  return knownRefLanguage(
    (settings.refLangFor === ref && settings.refLang) ||
    voice?.language || (matching && settings.refLang), fallback);
}
function asrContext(key, source) {
  let ctx = asrContexts.get(key);
  if (!ctx) {
    ctx = {
      reference: source.reference,
      language: knownRefLanguage(source.language),
      text: source.text || "",
      manual: !!source.manual,
      ticket: 0, pending: false, requested: false, message: "", suggestion: null,
    };
    asrContexts.set(key, ctx);
  }
  ctx.commit = source.commit;
  return ctx;
}
function speakerASR(k, settings) {
  const reference = draft.reference || "", voice = selectedVoice(), identity = voice?.id || "";
  const key = ["synth", k, reference, identity, voice?.transcript || ""].join("|");
  const initialText = reference ? referenceTranscript(settings) || "" : "";
  const bound = settings.transcriptFor === reference && (!voice || settings.transcriptVoice === identity);
  const owner = asrContext(key, {
    reference, text: initialText, language: refLanguage(k, settings, reference, voice),
    manual: bound ? settings.transcriptManual !== false && (!!initialText || settings.transcriptManual === true) : !!initialText,
    commit: (ctx) => {
      if ((draft.reference || "") !== reference || (draft.voiceId || "") !== identity || !reference) return;
      settings.refLangFor = reference;
      settings.refLang = ctx.language;
      settings.transcriptFor = reference;
      settings.transcriptVoice = identity;
      settings.transcript = ctx.text;
      settings.transcriptManual = ctx.manual;
      changed();
    },
  });
  return owner;
}
function emotionASR(settings) {
  const reference = settings.emotionReference || "";
  const saved = settings.emotionASR?.reference === reference ? settings.emotionASR : {};
  return asrContext(["emotion", ownerID(settings), reference].join("|"), {
    reference, text: saved.text, language: saved.language, manual: saved.manual,
    commit: (ctx) => {
      if (!reference || settings.emotionReference !== reference) return;
      settings.emotionASR = { reference, language: ctx.language, text: ctx.text, manual: ctx.manual };
      changed();
    },
  });
}
function profileASR(voice) {
  const reference = voice.reference || "";
  return asrContext(["voice", ownerID(voice), reference].join("|"), {
    reference, language: voice.language, text: voice.transcript, manual: !!voice.transcript,
    commit: (ctx) => {
      if (voice === editingVoice && reference === voice.reference) {
        voice.language = ctx.language;
        voice.transcript = ctx.text;
      }
    },
  });
}
function asrPaint(ctx) {
  const bound = ctx.view;
  if (!bound) return;
  if (bound.text.value !== ctx.text) bound.text.value = ctx.text;
  if (bound.language.value !== ctx.language) { bound.language.value = ctx.language; studioControls.sync(bound.language); }
  bound.status.textContent = ctx.message || (!ctx.reference ? "先匯入或選擇參考錄音。" : "");
  bound.retry.disabled = !ctx.reference || ctx.pending;
  bound.apply.hidden = !ctx.suggestion;
  bound.apply.disabled = !ctx.suggestion;
  bound.proposal.hidden = !ctx.suggestion;
  bound.proposal.textContent = ctx.suggestion?.text || "";
  if (bound.text.id === "transcript" && bound.root.isConnected) syncSynthesisControls();
}
async function recognizeReference(ctx) {
  if (!ctx.reference) return;
  const ticket = ++ctx.ticket, language = ctx.language, reference = ctx.reference;
  ctx.requested = true;
  ctx.pending = true;
  ctx.suggestion = null;
  ctx.message = "正在辨識本機錄音…";
  asrPaint(ctx);
  try {
    const result = await api("asr", "POST", { reference, language, ...(asrChoice ? {model:asrChoice} : {}) });
    if (ticket !== ctx.ticket) return;
    const text = typeof result.text === "string" ? result.text.trim().slice(0, 10000) : "";
    if (!text) throw Error("未辨識出清楚對白。");
    const label = [result.model || (typeof result.provider === "string" && result.provider),
      typeof result.language === "string" && (lang[result.language] || result.language)].filter(Boolean).join(" · ");
    if (ctx.manual) {
      ctx.suggestion = text === ctx.text ? null : { text };
      ctx.message = "已保留手動編輯" + (ctx.suggestion ? "；可另行採用辨識結果" : "") + (label ? "（" + label + "）" : "") + "。";
    } else {
      ctx.text = text;
      ctx.commit?.(ctx);
      ctx.message = "逐字稿已自動填入，可先校對" + (label ? "（" + label + "）" : "") + "。";
    }
    if(result.warning) ctx.message+=" "+result.warning;
  } catch (e) {
    if (ticket !== ctx.ticket) return;
    ctx.message = "辨識未完成：" + e.message + " 可重試或手動輸入。";
  } finally {
    if (ticket === ctx.ticket) {
      ctx.pending = false;
      asrPaint(ctx);
    }
  }
}
function asrPanel(prefix, ctx, options = {}) {
  const language = select(referenceLanguages, ctx.language, (value) => {
    if (value === ctx.language) return;
    ctx.language = knownRefLanguage(value);
    if (!ctx.manual) ctx.text = "";
    ctx.commit?.(ctx);
    recognizeReference(ctx);
  }, options.languageID || prefix + "-language");
  language.disabled = !ctx.reference && !!options.disableLanguageWithoutRef;
  const text = area(options.textID || prefix + "-transcript", ctx.text, "可手動校對錄音中的實際對白", (value) => {
    ctx.text = value;
    ctx.manual = true;
    ctx.commit?.(ctx);
    asrPaint(ctx);
  });
  text.maxLength = 10000;
  text.disabled = !ctx.reference;
  const status = el("p", { id: prefix + "-status", className: "asr-status hint", role: "status" });
  const proposal = el("p", { className: "asr-status hint", hidden: true });
  const retry = btn("重新辨識", () => recognizeReference(ctx));
  const apply = btn("採用辨識結果", () => {
    if (!ctx.suggestion) return;
    ctx.text = ctx.suggestion.text;
    ctx.suggestion = null;
    ctx.manual = false;
    ctx.message = "已採用辨識結果，可繼續校對。";
    ctx.commit?.(ctx);
    asrPaint(ctx);
  });
  const root = box("asr-panel",
    field(options.languageLabel || "錄音語言", language),
    field("辨識模型", asrModelPicker(model=>{ saveASRChoice(model);recognizeReference(ctx); })),
    field(options.textLabel || "參考逐字稿", text),
    status, proposal, box("actions asr-actions", retry, apply),
    ...(options.hint ? [hint(options.hint)] : []),
  );
  ctx.view = { root, text, language, status, proposal, retry, apply };
  asrPaint(ctx);
  if (ctx.reference && !ctx.requested && !ctx.text && !ctx.manual) recognizeReference(ctx);
  return root;
}

let cleanASRReference = "";
function drawCleanASR() {
  const panel = $("clean-asr-work");
  if (!panel) return;
  const clip = cleanQueue.find(({ id }) => id === cleanASRReference);
  if (!clip) {
    cleanASRReference = "";
    panel.replaceChildren();
    return;
  }
  if (panel.dataset.reference === clip.id && panel.firstChild) return;
  panel.dataset.reference = clip.id;
  const ctx = asrContext("clean|" + clip.id, { reference: clip.id, language: "auto" });
  panel.replaceChildren(el("h3", {}, "辨識：" + clip.name),
    asrPanel("clean-asr", ctx, { hint: "逐字稿只供校對，不會改變清理或合併作業。" }));
  pageDesk.enhance(panel);
}

let ttsSwitching=false;
function gptVariant(settings, engine) {
  if (engine.variants.includes(settings.variant)) return settings.variant;
  if (engine.availableVariants?.length && !engine.availableVariants.includes("v2Pro")) return engine.availableVariants[0];
  return "v2Pro";
}
function selectedTTS(k, settings, engine, mode){
  const variant=k==="gpt-sovits"?gptVariant(settings,engine):mode.variant||engine.variants[0];
  return {engine:k,variant,modelProject:k==="gpt-sovits"?selectedTrainedModel(settings,variant):""};
}
function residentName(p){
  const project=trainedModels.find(m=>m.id===p.modelProject)?.name;
  return [p.kind==="sts"?(stsNames[p.engine]||p.engine):catalog[p.engine]?.[0]||p.engine,
    variantName(p.variant),project||(p.modelProject?"微調權重":"")].filter(Boolean).join(" · ");
}
function sameTTS(a,b){
  return a.kind==="tts"&&a.engine===b.engine&&a.variant===b.variant&&(a.modelProject||"")===(b.modelProject||"");
}
async function ttsWaitJob(job) {
  if(job?.kind!=="tts-warm")return;
  currentJob=job;showJob();
  await waitForJob(job,{timeout:5*60*1000});
}
async function startResidentTTS(target){
  if(ttsSwitching)return false;
  ttsSwitching=true;
  try{
    const resident=await api("tts/resident");
    if(resident.busy)throw Error("請等目前作業完成，才切換模型。");
    if(!resident.id||sameTTS(resident,target)){
      try{
        await ttsWaitJob(await api("tts/warm","POST",target));
        return true;
      }catch(e){if(!resident.id||e.status!==409)throw e;}
    }
    if(!window.confirm("目前常駐："+residentName(resident)+"。\n先停止佢，再啟動所選 TTS 模型？"))return false;
    await ttsWaitJob(await api("tts/warm","POST",{...target,replace:resident.id}));
    return true;
  }finally{ttsSwitching=false;}
}
async function confirmSTSResident() {
  const current=await api("tts/resident");
  if(current.busy)throw Error("請等目前作業完成。");
  if(!current.id || current.kind==="sts"&&current.engine===sts.model)return "";
  const confirmed=await studioControls.confirm("切換常駐模型？",
    "目前常駐："+residentName(current)+"。確認後先停止佢，再使用所選 STS 模型。","切換模型");
  return confirmed?current.id:null;
}
function synthesis() { synthDesk.render(); }
function emotionFields(kind, settings, update, options = {}) {
  const fields = [];
  if (kind === "audio") {
    const input = el("input", {
      type: "file", accept: mediaAccept, id: options.id ?? "emotion-reference",
      onchange: async (event) => {
        const file = event.target.files[0];
        if (!file) return;
        if (options.upload) return options.upload(file);
        const upload = ++emotionUploadTicket;
        try {
          const ref = await api("reference", "POST", file);
          if (upload !== emotionUploadTicket || draft.engine !== "indextts2" || panel() !== "synth" ||
            selectedMode(engines.indextts2, settings.mode).emotion !== "audio") return;
          const language = emotionASR(settings).language;
          update("emotionReference", ref.id);
          update("emotionName", file.name);
          const asr = emotionASR(settings);
          asr.language = language;
          recognizeReference(asr);
          render();
        } catch (err) {
          if (upload === emotionUploadTicket && draft.engine === "indextts2" && panel() === "synth") notice(err);
        }
      },
    });
    fields.push(field("情緒參考錄音（最多 15 秒）", input));
    if (settings.emotionReference) fields.push(
      hint(settings.emotionName || "已匯入情緒錄音"),
      el("audio", { controls: true, preload: "none", src: "/api/reference/" + settings.emotionReference }),
    );
    if (!options.upload) fields.push(asrPanel("emotion-asr", emotionASR(settings), {
      languageLabel: "情緒錄音語言", textLabel: "情緒錄音逐字稿",
      hint: "只供查看與校對，不會送入情緒合成。",
    }));
  }
  if (kind === "vector") {
    const weights = settings.emotionWeights || Array(8).fill(0);
    fields.push(box("grid", ...emotions.map((name, index) => field(name, el("input", {
      type: "number", step: "0.05", min: 0, max: 1, value: weights[index],
      onchange: (event) => {
        weights[index] = event.target.valueAsNumber || 0;
        update("emotionWeights", weights);
      },
    })))));
  }
  fields.push(field("情緒強度（0 至 1）", el("input", {
    type: "number", step: "0.05", min: 0, max: 1, value: settings.emotionStrength ?? 1,
    onchange: (event) => update("emotionStrength", event.target.valueAsNumber || 0),
  })));
  return fields;
}
async function submit(preview) {
  const k = draft.engine,
    s = d();
  const engine = engines[k];
  const mode = selectedMode(engine, s.mode);
  const payload = {
    engine: k,
    mode: mode.id,
    text: draft.text || "",
    ...(mode.transcript ? { transcript: speakerASR(k, s).text } : {}),
    instruction: mode.instruction || mode.style ? s.instructions?.[mode.id] ?? s.instruction ?? "" : "",
    reference: mode.reference ? draft.reference || "" : "",
    audioName: mode.reference ? selectedVoice()?.name || draft.referenceName?.replace(/\.[^./]+$/,"") || "" : "",
    voiceId: mode.reference ? draft.voiceId || "" : "",
    language: engine.languageOptions?.includes(s.language) ? s.language : engine.languageOptions?.[0] || "yue",
    ...(k === "gpt-sovits" && mode.reference ? { refLang: speakerASR(k, s).language } : {}),
    speed: engine.speed ? s.speed || 1 : 1,
    preview,
  };
  if (s.splitEnabled && !preview) {
    payload.splitAt=s.splitAt||160;
    payload.splitGapMs=s.splitGapMs??150;
    payload.splitSeparate=!!s.splitSeparate;
  }
  if (mode.variant) payload.variant = mode.variant;
  if (k === "gpt-sovits") {
    payload.variant = gptVariant(s,engine);
    payload.modelProject = selectedTrainedModel(s,payload.variant);
    payload.useBaseModel = !payload.modelProject;
  }
  if (mode.speaker) payload.speaker = s.speaker || engine.speakers[0];
  if (mode.emotion) payload.emotionStrength = s.emotionStrength ?? 1;
  if (mode.emotion === "audio") payload.emotionReference = s.emotionReference || "";
  if (mode.emotion === "vector") payload.emotionWeights = s.emotionWeights || Array(8).fill(0);
  const resident=await api("tts/resident");
  const target=selectedTTS(k,s,engine,mode);
  if(resident.id&&!sameTTS(resident,target) && !await startResidentTTS(target))return;
  persist();
  currentJob = await api("synthesize", "POST", payload);
  showJob();
}
function voiceLibrary(){voiceWorkspaces.library()}
const upstreamEngineLinks = {
  "gpt-sovits": "https://huggingface.co/lj1995/GPT-SoVITS-windows-package/tree/main",
  cosyvoice3: "https://github.com/FunAudioLLM/CosyVoice",
  voxcpm2: "https://github.com/OpenBMB/VoxCPM",
  indextts2: "https://github.com/index-tts/index-tts",
  "qwen3-tts": "https://github.com/QwenLM/Qwen3-TTS",
};
const upstreamModelLinks = {
  "gpt-sovits": "https://huggingface.co/lj1995/GPT-SoVITS",
  cosyvoice3: "https://huggingface.co/FunAudioLLM/Fun-CosyVoice3-0.5B-2512",
  voxcpm2: "https://huggingface.co/openbmb/VoxCPM2",
  indextts2: "https://huggingface.co/IndexTeam/IndexTTS-2",
};
function downloadControl(engine, kind, label, variant = "") {
  const suffix = new URLSearchParams({ kind, variant }).toString();
  const route = engine + "?" + suffix;
  const info = el("div", { className: "stack", role: "status" });
  const gb = (bytes) => (bytes / 1e9).toFixed(2) + " GB";
  const lookup = async () => {
    info.textContent = "正在查詢下載版本…";
    try {
      const p = await api("pack/" + route);
      info.replaceChildren(
        hint(p.source + " · " + p.version + "　下載 " + gb(p.bytes) + "　安裝後 " + gb(p.expanded)
          + "　可用空間 " + gb(p.free)),
        btn("確認下載並安裝", async () => {
          currentJob = await api("install/" + route, "POST", { hash: p.hash });
          showJob();
        }, { className: "primary" }),
      );
    } catch (err) {
      info.textContent = err.message;
      if (kind === "runtime" && upstreamEngineLinks[engine]) {
        info.append(el("a", {
          className: "linkbtn", href: upstreamEngineLinks[engine], target: "_blank", rel: "noopener noreferrer",
        }, engine === "gpt-sovits" ? "開啟官方 Windows 下載頁" : "查看上游安裝說明"));
      }
      if (kind === "model") {
        const href = engine === "qwen3-tts"
          ? "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-" + variant
          : upstreamModelLinks[engine];
        if (href) info.append(el("a", {
          className: "linkbtn", href, target: "_blank", rel: "noopener noreferrer",
        }, "開啟官方模型頁"));
      }
    }
  };
  return box("stack", box("actions", btn(label, lookup)), info);
}

async function refreshAssets(message) {
  const [state, models] = await Promise.all([api("state"), api("trained-models")]);
  engines = state.engines;
  trainedModels = models;
  render();
  notice(message);
}

function models() {
  const k = draft.engine;
  const engine = engines[k];
  const root = engine.path;
  const path = el("input", { type: "text", id: "path", placeholder: root });
  const versions = el("div", { className: "stack" });
  const runtime = pageDesk.tile("01","引擎程式","安裝引擎或選用版本；模型權重分開管理。",
    hint(engine.engineInstalled ? "已找到引擎程式" : "未安裝引擎程式"),
    downloadControl(k, "runtime", "下載引擎"),
    versions,
  );
  api("installed-packs/" + k)
    .then((packs) => {
      if (!packs.length) return;
      versions.replaceChildren(
        el("h3", {}, "已安裝引擎版本"),
        ...packs.map((pack) => {
          const label = pack.version || pack.id;
          return box("stack",
            hint(label + (pack.intact ? (pack.active ? " · 使用中" : "") : " · 缺少引擎檔案")),
            box("actions",
              ...(!pack.active && pack.intact ? [btn("選用引擎版本", async () => {
                await api("installed-packs/" + k, "POST", { id: pack.id });
                await refreshAssets("已切換引擎版本。");
              })] : []),
              ...(pack.managed ? [btn("刪除引擎", async () => {
                if(!await studioControls.confirm("刪除引擎？",label+" 會移除。模型、錄音同紀錄會保留。","刪除引擎"))return;
                await api("installed-packs/" + k + "/" + pack.id, "DELETE");
                await refreshAssets("已刪除引擎，錄音、模型及紀錄已保留。");
              })] : []),
            ),
          );
        }),
      );
    })
    .catch((err) => { versions.textContent = err.message; });

  const official=pageDesk.tile("02","官方模型","逐款安裝、管理同核對本機權重。");
  const installed = api("installed-models/" + k);
  for (const variant of engine.variants) {
    const files = el("div", { className: "stack" });
    official.append(box("stack ws-model-version",
      el("h3", {}, variantName(variant)),
      hint(engine.availableVariants?.includes(variant) ? "已找到模型檔案" : "未安裝此模型"),
      downloadControl(k, "model", "下載模型", variant),
      files,
    ));
    installed.then((items) => {
        files.replaceChildren(...items.filter((item) => item.variant === variant).map((item) =>
          box("stack",
            hint([item.version || item.id, item.provider, item.source === "bundle" ? "原整合包" : item.source === "external-v5" ? "已連接 · 只移除本版本權重" : item.source === "external-read-only" ? "現用外部權重 · 驗收版唯讀" : ""]
              .filter(Boolean).join(" · ")),
            item.source === "external-read-only" ? null : box("actions", btn("刪除模型", async () => {
              if (!window.confirm("刪除 " + variantName(variant) + " 模型權重？錄音及生成紀錄會保留。"+(item.source==="external-v5"?"\n只會刪除這個檔案：\n"+item.path:""))) return;
              await api("installed-models/" + k + "/" + encodeURIComponent(variant) + "/" + item.id
                + "?source=" + item.source, "DELETE");
              await refreshAssets("已刪除模型權重，錄音及紀錄已保留。");
            })),
            el("details", {}, el("summary", {}, "模型檔案位置"), el("p", { className: "path" }, item.path)),
          ),
        ));
        pageDesk.enhance(files);
      })
      .catch((err) => { files.textContent = err.message; });
  }

  const manifest = el("input", {
    type: "text", id: "manifest", placeholder: "D:\\Packs\\" + k + "-runtime.json",
  });
  const localPack=pageDesk.tile("","離線匯入","使用已下載嘅封包，唔需要重新下載。",
    hint("支援獨立引擎包、模型包及舊整合包。把清單及分卷放在同一資料夾。"),
    field("JSON 清單完整路徑", manifest),
    btn("校驗並安裝", async () => {
      if (!manifest.value.trim()) throw Error("請輸入 JSON 清單完整路徑。");
      currentJob = await api("import-pack/" + k, "POST", { path: manifest.value.trim() });
      showJob();
    }),
    el("details", {}, el("summary", {}, "下載舊整合包"), downloadControl(k, "", "下載整合包")),
  );
  const folder=pageDesk.tile("03","連接現有引擎","驗證路徑，再使用已有嘅本機引擎。",
    el("p", { className: "path" }, root),
    field("引擎資料夾", path),
    box("actions",
      btn("驗證並連接", async () => {
        if (!path.value.trim()) throw Error("請輸入引擎資料夾路徑。");
        await api("engine", "POST", { engine: k, path: path.value.trim() });
        await refreshAssets("已連接引擎。");
      }),
      btn("重新偵測", () => refreshAssets("已重新偵測引擎及模型。")),
      ...(engine.external ? [btn("解除連接", async () => {
        await api("engine", "POST", { engine: k, path: "" });
        await refreshAssets("已解除連接，原本資料夾仍可使用。");
      })] : []),
    ),
  );
  const trained = [];
  if (k === "gpt-sovits") {
    const v5Path = el("input", {type:"text", id:"gpt-v5-runtime", placeholder:engine.gptV5Path || "D:\\Engines\\GPT-SoVITS-V5"});
    trained.push(pageDesk.tile("","連接 GPT-SoVITS V5","同 v2Pro 分開安裝及運行。",
      hint(engine.gptV5Installed ? "已連接獨立 V5 引擎。唔會取代 v2Pro。" : "V5 Turbo 同 V5 Dev 用獨立引擎。連接後可下載或使用已校驗權重。"),
      ...(engine.gptV5Path?[el("p",{className:"path"},engine.gptV5Path)]:[]),
      field("V5 引擎資料夾",v5Path),box("actions",
        btn("驗證並連接 V5",async()=>{
          if(!v5Path.value.trim())throw Error("請輸入 V5 引擎資料夾。");
          await api("engine","POST",{engine:k,variant:"v5",path:v5Path.value.trim()});
          await refreshAssets("已連接 GPT-SoVITS V5。");
        }),
        ...(engine.gptV5Path?[btn("解除 V5 連接",async()=>{
          await api("engine","POST",{engine:k,variant:"v5",path:""});
          await refreshAssets("已解除 V5 連接；原始資料夾同 v2Pro 都保留。");
        })]:[]))));
  }
  if (k === "gpt-sovits") {
    trained.push(pageDesk.tile("04","微調權重庫","按版本匯入、下載、改名或移除。",
      btn("訓練角色模型", () => setTab("training")),
      btn("匯入微調模型 ZIP", () => showModelImport()),
      ...(trainedModels.length ? trainedModels.map((model) => box("stack", hint(model.name+" · "+variantName(model.variant||"v2Pro")),
        box("actions",
        exportFile("下載 ZIP","/api/trained-models/"+model.id+"/download","微調模型_"+(model.variant||"v2Pro")+"_"+exportPart(model.name,"權重"),".zip"),
        btn("改名",async()=>{
          const name = window.prompt("微調模型名稱",model.name);
          if (name?.trim() && name.trim()!==model.name) {
            await api("trained-models/"+model.id,"PATCH",{name:name.trim()});
            await refreshAssets("微調模型已改名。");
          }
        }),
        btn("刪除微調模型", async () => {
          if(!await studioControls.confirm("刪除微調權重？","「"+model.name+"」嘅權重同訓練檢查點會移除；專案、素材同紀錄會保留。","刪除權重"))return;
          await api("trained-models/" + model.id, "DELETE");
          await refreshAssets("已刪除微調權重，專案及素材已保留。");
        })),
      )) : [hint("完成微調後，模型會在這裏出現。")]),
      btn("重新偵測微調模型", () => refreshAssets("已重新偵測微調模型。")),
    ));
  }
  const page=pageDesk.layout("models",box("ws-columns",box("ws-stack",runtime,official),box("ws-stack",folder,localPack,...trained)));
  $("work").replaceChildren(page);pageDesk.enhance(page);
}

async function storageSettings() {
  const mark = renderID;
  const about=pageDesk.tile("","關於 TimbreDeck","本機安裝版本。",hint(studioBuild ?
    "版本 "+studioBuild.version+" · 建置 "+studioBuild.id : "啟動程式未回報建置資料。"));
  const choice=pageDesk.tile("02","操作與辨識","設定減少動效同預設辨識模型。",
    trainingToggle("減少介面動效及視差",!!draft.reduceMotion,v=>{
      draft.reduceMotion=v;
      document.body.dataset.motion=v?"reduce":"system";
      if(v)$("work").getAnimations().forEach(a=>a.cancel());
      scheduleDepth();applyStudioDesign();changed();
    }),
    field("預設辨識模型",asrModelPicker(saveASRChoice)),
    btn("重新偵測模型",async()=>{asrOptions=await api("asr/models");render()}));
  const library=box("ws-storage-list",hint("正在讀取儲存空間…"));
  const desk=pageDesk.layout("storage",box("ws-columns",pageDesk.appearance(),box("ws-stack",choice,about)),library);
  $("work").replaceChildren(desk);pageDesk.enhance(desk);applyStudioDesign();
  try {
    const [unused, outputs, exports] = await Promise.all([api("unused-recordings"), api("history"), api("archives")]);
    if (mark !== renderID||!library.isConnected) return;
    const refresh = async (message) => {
      if (panel() === "storage") {
        await storageSettings();
        notice(message);
      }
    };
    const reference=pageDesk.tile("","未使用的參考錄音","只列出目前並未用到嘅參考檔。",
      hint("草稿、角色、訓練及歷史用到的參考錄音會保留。"),
      ...(unused.length ? unused.map((item) => box("stack",
        el("audio", { controls: true, preload: "none", src: "/api/reference/" + item.id }),
        box("actions", hint((item.bytes / 1e6).toFixed(2) + " MB"),
          btn("刪除參考錄音", async () => {
            if(!await studioControls.confirm("永久刪除參考錄音？","只會移除此未使用嘅檔案。","刪除錄音"))return;
            await api("unused-recordings/" + item.id, "DELETE");
            await refresh("已刪除參考錄音。");
          })),
      )) : [hint("沒有可清理的參考錄音。")]),
    );
    const files = outputs.filter((output) => output.audioAvailable);
    const generated=pageDesk.tile("","已生成的錄音","可先試聽，再揀要移除嘅 WAV。",
      hint("刪除 WAV 後，歷史仍保留台詞、模型和合成設定。"),
      ...(files.length ? files.map((item) => box("stack",
        hint(item.input.text),
        el("audio", { controls: true, preload: "none", src: "/api/audio/" + item.id }),
        box("actions", btn("刪除生成 WAV", async () => {
          if(!await studioControls.confirm("永久刪除 WAV？","音檔會移除，合成紀錄會保留。","刪除 WAV"))return;
          await api("audio/" + item.id, "DELETE");
          historySelection.delete(item.id);
          await refresh("已刪除 WAV，合成紀錄已保留。");
        })),
      )) : [hint("沒有已生成的錄音。")]),
    );
    const archive=pageDesk.tile("03","一鍵打包及清理","先保留一份校驗過嘅封存，再釋放原檔空間。",
      hint("封存生成 WAV、分段 ZIP、去噪輸出和已製作的訓練集。ZIP 先寫到本機並逐檔校驗，再移除已封存的原檔；參考音、草稿、角色和微調權重不動。封存仍佔磁碟空間，可移往其他磁碟。"),
      btn("打包輸出並清理",async()=>{
        const plan=await api("archives/plan");
        if(!plan.count){notice("沒有可封存的檔案。");return;}
        const name=chooseExportName("TimbreDeck_輸出封存_"+new Date().toISOString().slice(0,10),".zip");
        if(!name || !window.confirm("確認封存 "+plan.count+" 個檔案（"+(plan.bytes/1048576).toFixed(1)+" MiB）？校驗後會移除這些原檔。"))return;
        const ack=await api("archives","POST",{name,token:plan.token});
        currentJob=ack;showJob();
        await waitForJob(ack,{timeout:45*60*1000});
        downloadNamed("/api/archives/"+ack.id,name);
        await refresh("封存已驗證，原檔已清理。");
      },{className:"primary"}),
      ...(Array.isArray(exports)?exports:[]).slice().reverse().map(x=>box("actions",hint(x.count+" 個檔案 · "+(x.bytes/1048576).toFixed(1)+" MiB"),
        exportFile("下載 "+x.name,"/api/archives/"+x.id,x.name.replace(/\.zip$/i,""),".zip"))));
    library.replaceChildren(archive,box("ws-columns",reference,generated));pageDesk.enhance(library);
  } catch(err){
    if(mark===renderID&&library.isConnected)library.replaceChildren(pageDesk.tile("","儲存空間","未能讀取本機記錄。",hint(err.message),
      btn("重試讀取",storageSettings)));
  }
}
function syncSynthesisControls() { synthDesk.syncControls(); }
const jobIsland={key:"",dismissed:"",resident:null};
function showJob() {
  syncSynthesisControls();
  cleanStatus();
  datasetControls();
  syncTrainingControls();
  const capturing=!!mic;
  const j=capturing && currentJob?.kind==="sts-live"?null:currentJob;
  const busy=jobActive(j),host=$("job");
  const key=j ? [j.id,j.status,panel(),j.total||0,capturing].join(":") : capturing?"mic":"idle";
  const compact=j?.id===jobIsland.dismissed && !busy;
  if(key!==jobIsland.key) {
    jobIsland.key=key;
    const dot=el("span",{className:"activity-dot","aria-hidden":"true"});
    if(j)dot.dataset.status=j.status;
    const status=el("span",{className:"activity-status",role:"status",id:"job-status"});
    const progress=el("progress",{id:"job-progress","aria-label":"作業進度",hidden:!busy});
    const parts=el("span",{className:"activity-count",id:"job-count"});
    const buttons=[];
    if(busy) buttons.push(btn("取消作業",async()=>{
      currentJob=await api("cancel/"+j.id,"POST");showJob();
    },{disabled:j.status==="cancelling"}));
    if(["synthesis","sts"].includes(j?.kind) && j.status==="done" && panel()!=="history")
      buttons.push(btn("試聽及匯出",()=>setTab("history")));
    if(j?.kind==="clean" && j.status==="done" && !cleanOpen)
      buttons.push(btn("查看清理結果",()=>setTab("clean")));
    if(["dataset","training","auto-training"].includes(j?.kind) && ["done","failed"].includes(j.status) && panel()!=="training")
      buttons.push(btn("查看訓練結果",()=>setTab("training")));
    if(capturing)buttons.push(btn("停止收音",()=>stopMic()));
    else if(j && !busy)buttons.push(btn("收起",()=>{jobIsland.dismissed=j.id;showJob()}));
    host.replaceChildren(dot,status,progress,parts,...buttons);
  }
  host.hidden=!!compact || !j && !jobIsland.resident?.id && !mic;
  const states={running:"進行中",cancelling:"正在取消",cancelled:"已取消",done:"已完成",failed:"失敗"};
  const labels={install:"安裝",synthesis:"語音合成",transcription:"素材轉錄",clean:"音檔清理",
    archive:"封存輸出",dataset:"建立訓練資料集",training:"微調訓練","auto-training":"一鍵生成及訓練","tts-warm":"常駐預載",sts:"STS 語音轉換","sts-live":"即時收音","sts-warm":"STS 預熱"};
  const resident=jobIsland.resident;
  const message=[
    j ? [labels[j.kind]||j.kind,states[j.status]||j.status,j.detail,j.warning].filter(Boolean).join(" · ") : "",
    resident?.id ? "常駐："+residentName(resident) : "",
    mic ? "咪高峰收音中" : "",
  ].filter(Boolean).join("　");
  if($("job-status").textContent!==message)$("job-status").textContent=message;
  const progress=$("job-progress");
  if(busy && j.total>0){
    progress.max=j.total;progress.value=j.completed||0;
    $("job-count").textContent=(j.completed||0)+"/"+j.total+" 段";
  }else{
    progress.removeAttribute("value");
    $("job-count").textContent="";
  }
  synthDesk.updateJob(j,resident);
  voiceWorkspaces.stsState(j,resident);
}
async function poll() {
  if(studioExited) return;
  if (studioExitPending) { setTimeout(poll,1200); return; }
  try {
    const [j,resident]=await Promise.all([api("job"),api("tts/resident").catch(()=>null)]);
    if(studioExited) return;
    if(resident)jobIsland.resident=resident;
    const changed=JSON.stringify(j)!==JSON.stringify(currentJob);
    if(changed){
      currentJob=j;
      if(j?.status==="done" && j.kind==="install"){
        engines=(await api("state")).engines;
        if(["models","synth"].includes(panel()))render();
      }
      if(j?.status==="done" && j.kind==="clean" && cleanOpen)loadCleanHistory();
      trainingJobChanged(j).catch(notice);
      if(j?.status==="done" && ["synthesis","sts"].includes(j.kind) && panel()==="history") history(j.id);
      onSTSJob(j);
    }
    playStudioJobCue(j);pushCutterDesign();
    showJob();
  }catch(e){if(!studioExitPending && !studioExited) notice("與本機工作室嘅連線中斷，請確認啟動程式仍在執行。")}
  if(!studioExited)setTimeout(poll,1200);
}
let arenaOpen="";
let asrOptions=[{id:"",name:"自動（推薦）",status:"ready",note:"有可用模型時會按語言選擇。"}];
let asrChoice="";
function saveASRChoice(model){asrChoice=model;draft.asrModel=model;persist()}
function avatarIcon(voice){
  return voice.avatar?el("img",{className:"avatar",src:"/api/avatars/"+voice.avatar,alt:""}):el("span",{className:"avatar avatar-initial","aria-hidden":"true"},Array.from(voice.name||"?").slice(0,1).join(""));
}
function asrModelPicker(commit,current=asrChoice,label="辨識模型"){
  const input=el("select"),desc=hint("");
  for(const m of asrOptions)input.append(el("option",{value:m.id,disabled:m.status!=="ready",title:m.note},m.name+(m.status==="ready"?"":m.status==="missing"?"（未安裝）":"（待整合）")));
  input.value=current;
  input.setAttribute("aria-label",label);
  if(input.selectedIndex<0)input.value="";
  const describe=()=>{desc.textContent=asrOptions.find(m=>m.id===input.value)?.note||"";input.title=desc.textContent};
  input.onchange=()=>{describe();commit(input.value)};
  const guide=el("details",{},el("summary",{},"比較模型"),...asrOptions.filter(m=>m.id).map(m=>el("p",{title:m.note},el("strong",{},m.name+"："),m.note)));
  describe();return box("model-choice",input,desc,guide);
}
const sts={model:"cosyvoice3"};
const stsNames={cosyvoice3:"CosyVoice 3","x-vc":"X-VC","seed-vc-tiny":"Seed-VC Tiny",meanvc2:"MeanVC 2",tvtsyn1:"TVTSyn1"};
function stsStatus(message){
  sts.message=message;
  if($("sts-audio-status"))$("sts-audio-status").textContent=message;
}
function drawSTS(){voiceWorkspaces.sts()}
function stopSTSPreview(){
  sts.abort?.abort();
  sts.audio?.close().catch(()=>{});
  sts.audio=null;
  sts.abort=null;
}
async function startSTSPreview(){
  if(sts.running)return;
  const replace=await confirmSTSResident();
  if(replace===null)return;
  stopSTSPreview();
  const ctx=new AudioContext(),abort=new AbortController();
  sts.audio=ctx;sts.abort=abort;sts.running=true;sts.result=null;sts.job=null;
  stsStatus("準備模型及錄音，未收到音訊。");
  drawSTS();
  try{
    await ctx.resume();
    const begin=performance.now();
    currentJob=await api("sts","POST",{source:sts.source.id,reference:sts.reference.id,model:sts.model,
      streaming:sts.model==="seed-vc-tiny"&&!!sts.seedStreaming,audioName:sts.source.name.replace(/\.[^./]+$/,""),replace});
    const ack=currentJob,key=sts.job=ack.id;
    showJob();
    waitForJob(ack,{terminal:true}).then(onSTSJob).catch(notice);
    if(abort.signal.aborted)return;
    const response=await fetch("/api/sts/"+key+"/stream",{signal:abort.signal});
    if(!response.ok||response.headers.get("X-Audio-Format")!=="pcm-s16le-mono")throw Error("未收到即時音訊；請查看作業狀態。");
    const rate=Number(response.headers.get("X-Sample-Rate")),reader=response.body.getReader();
    if(rate!==24000)throw Error("不支援的試聽取樣率。");
    let next=0,extra=null,played=false;
    while(true){
      const {done,value}=await reader.read();if(done)break;
      let bytes=value;
      if(extra!==null){bytes=new Uint8Array(value.length+1);bytes[0]=extra;bytes.set(value,1);extra=null}
      if(bytes.length%2)extra=bytes[bytes.length-1];
      const n=bytes.length>>1;if(!n)continue;
      const audio=ctx.createBuffer(1,n,rate),samples=audio.getChannelData(0),dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      for(let i=0;i<n;i++)samples[i]=dv.getInt16(i*2,true)/32768;
      const node=ctx.createBufferSource();node.buffer=audio;node.connect(ctx.destination);
      if(next<ctx.currentTime+.015)next=ctx.currentTime+.04;
      node.start(next);next+=audio.duration;
      if(!played){played=true;stsStatus("開始串流試聽 · 首段 "+((performance.now()-begin)/1000).toFixed(2)+" 秒")}
    }
    if(extra!==null)throw Error("串流資料未完整。");
  } catch(err){
    if(!abort.signal.aborted)stsStatus(err.message);
    if(!sts.job)sts.running=false;
  } finally{
    if(sts.audio===ctx && !sts.job){stopSTSPreview();if(arenaOpen==="sts")drawSTS()}
  }
}

function onSTSJob(j) {
  if(j?.kind!=="sts" || j.id!==sts.job || jobActive(j) || sts.result===j.status)return;
  sts.running=false;sts.result=j.status;
  if(arenaOpen==="sts")drawSTS();
}
