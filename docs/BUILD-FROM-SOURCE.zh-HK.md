# 未封裝源碼版（Windows x64）

Release 內名為 `TimbreDeck-<版本>-source.zip` 嘅檔案係該版本嘅 Git 源碼存檔，唔附預編譯執行檔。只想開聲台請下載 `TimbreDeck-Windows-x64.zip`，解壓後雙擊 `TimbreDeck.exe`，毋須安裝。

要重建未封裝版本，喺解壓後嘅源碼根目錄用 PowerShell 執行以下命令。使用 Windows x64、Go 1.25.x 及在 PATH 內嘅 Python 3.12。AI CLI／MCP 呢個版本會使用原有 Python 腳本，毋須先用 PyInstaller。

```powershell
go build -trimpath -o Start.exe ./studio
go build -trimpath -o TimbreDeck-AI.exe ./cmd/td-agent
```

兩個命令成功後，雙擊 **Open-TimbreDeck.cmd**，或以 `./TimbreDeck-AI.exe ensure-running` 喺背景開啟，再用 `./TimbreDeck-AI.exe status` 查版本。語音引擎、模型、使用者資料同 FFmpeg 唔隨源碼提供。建議喺獨立資料夾重建，避免覆蓋既有聲台。
