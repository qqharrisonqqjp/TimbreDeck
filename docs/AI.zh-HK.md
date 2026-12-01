# TimbreDeck AI 通道

桌面與 AI 共用程式旁的 `StudioData` 和同一個工作槽。免安裝版雙擊 `TimbreDeck.exe`；AI CLI 及 MCP 都已編譯，唔需要系統 Python。啟動 `TimbreDeck-AI.exe ensure-running`，先查 `capabilities` 或 `status`。只使用用戶指定的素材；忙碌時回報，不取消既有作業。本機 stdio MCP 用同一個執行檔，參數為 `mcp`；預設使用程式旁的 AI-Inbox 與 AI-Exports。

| 功能 | CLI / MCP |
|---|---|
| 模型查詢 | `capabilities` 列 TTS 引擎、可用版本及 Cutter 能力；`models` / `timbredeck_models` 列 ASR／STS 就緒狀態及可選 GPT‑SoVITS 微調模型。微調清單每頁 30 筆，用 `--variant` 篩選及 `--offset` 讀取回傳的 `nextOffset`。 |
| Audio Cutter | `cutter` / `timbredeck_cutter`。只處理指定片段，剪裁、分割、依序拼接、留白、淡入淡出、音量包絡、對白／背景混音或分軌匯出。支援 WAV、MP3、M4A、AAC、FLAC、OGG，亦可由 MP4／MOV 抽取音軌。 |
| 語音合成 | `synthesize` / `timbredeck_synthesize`。GPT‑SoVITS 可選 `v2Pro`、`v5turbo` 或 `v5dev`，權重按版本相配。`--model-project` 指定微調模型；`--use-base-model` 忽略角色的微調預設。支援分段合成和獨立片段 ZIP。 |
| 辨識及轉換 | `asr` 用 `--asr-model` 指定已就緒辨識模型；`sts` 用 `--reference` 或 `--voice-id` 選音色，`--model` 選已就緒模型。Seed‑VC Tiny 只有回報 `streaming: true` 時才啟用 `--streaming` 檔案分幀。 |
| 清理 | `mossformer`（SE）、`mossformer-sr`、`mossformer-se-sr` 輸出 48 kHz；`mossformer-ss` 每次接受一段錄音，回傳兩個 16 kHz WAV。`uvr`／`uvr-stems` 用 NVIDIA CUDA 提取人聲／分開回傳人聲與背景。讀 `readyCleaningModes` 確認檔案已備妥。VR 對應 `uvr-vr-deecho`（去回聲）或 `uvr-vr-dereverb`（去混響及回聲）。 |
| 資料集 | `dataset --clean-mode mossformer`（可選）、`--no-split`、`--no-transcribe`、`--skip-unrecognized`。只準備 ZIP，不訓練；無逐字稿可匯入手動校對。 |
| 常駐 | `resident-status` → `warm-model --kind tts --engine gpt-sovits --variant v5turbo`。不自動換掉已常駐模型。只有用戶確認後才對當刻的 ID 用 `stop-model --resident-id …`。MCP 對應 `resident_status`、`warm_model`、`stop_model`。 |
| 角色及結果 | `voices` 只列 ID、名稱、語言，不回傳音訊或逐字稿。TTS／STS 都可指定 `--voice-id`；完成後回傳新產物，以及該作業的模型、耗時及 CUDA 證據（若有）。 |

擂臺可由 AI 逐個呼叫已有工具比較，不會並行搶用工作槽。咪高峰／虛擬咪路由、手動校對與啟動微調、刪除、打包後清理以及結束工作室，保留喺桌面，避免代理誤動其他分頁。參考音不等於訓練素材。不要為製作訓練集去搜尋角色庫。

### Audio Cutter 範例

以下 MCP 輸入將對白由 0.5 秒剪到 2.5 秒，放喺時間軸 0 秒，背景延遲 0.8 秒開始：

```json
{
  "clips": [
    {"source":"對白.wav","start_ms":500,"end_ms":2500,"fade_in_ms":150},
    {"source":"背景.wav","track":"background","end_ms":2000,"at_ms":800}
  ],
  "track":"mix",
  "format":"wav",
  "name":"試聽"
}
```

CLI 每個片段用一個 `--clip`，值係同一個 JSON 物件。所有時間係毫秒；唔指定 `at_ms` 時接喺同軌最後，指定之後可以留白。重用同一個來源嘅不同範圍就可以分割。每個片段可設定 `fade_in_ms`、`fade_out_ms`（0–2000）、`gain_start_percent`（從 0–100% 線性增至全音量）。分軌時分別指定 `track: "dialogue"` 同 `track: "background"`。每次最多 24 段、時間軸最長六分鐘。單檔上限 80 MiB，所有來源原檔及解碼後音訊各自合計不超過 128 MiB。同軌不可重疊；兩軌可疊放。

PCM16 單聲道／立體聲 WAV 剪接唔需要 FFmpeg。壓縮格式、影片抽聲及可選輸出效果需 FFmpeg：`normalize`（-30 至 -10 LUFS）、`eq`（-12 至 12 dB）、`compress`（-45 至 0 dB）、`clean`（0–100）、`speed`（0.5–2 倍，另可設定 `pitch` ±12 半音）；選效果必須指定 `effect_value`。如需只對其中一段施加效果，可以先單獨匯出再合併。需要 AI 分離原聲時，用 `clean --mode uvr-stems`，再把兩個輸出作為對白及背景輸入。Cutter 不讀寫瀏覽器時間軸、`.tdcut` 專案或剪貼簿。

**可重用指令：**「先查 TimbreDeck 的 `capabilities`／`status`，需要模型時先查 `models`。只用 AI-Inbox 裏我指定嘅檔案；忙碌就回報。完成後用 `artifacts` 裏實際存在嘅檔案交付，並列出模型和時間（如果有）。」

套件只附 [2B 的參考 WAV](examples/2B/reference.wav) 和 [角色資料](examples/2B/profile.json)。要試用，複製 WAV 到 AI-Inbox 或在聲音庫選它、根據資料填入名稱和逐字稿；不會自動加入個人工作室。
