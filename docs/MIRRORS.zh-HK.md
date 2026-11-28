# TimbreDeck 上游鏡像與下載

引擎程式碼與官方權重分開保存。不要將多個專案的 Git 歷史合併到 TimbreDeck 主分支，亦不要把權重、錄音、角色資料或 StudioData 混進程式碼鏡像。

1. **程式碼**：每個上游各有一個新的獨立儲存庫（非 fork）。用 `git clone --mirror` 保存上游 refs；可用 `git bundle create <bundle> --branches --tags` 另做離線備份。驗證所有 branch/tag 的 object ID、實際安裝所用的 revision、子模組 commit（例如 CosyVoice 的 Matcha-TTS）。相同短名稱的 branch 和 tag 須對照完整 ref。不要把 `--mirror` 用在現有 TimbreDeck repo。
2. **大檔**：Git bundle 並不攜帶 LFS/Xet 物件、Release 附件、wheel 或其他外部下載。按每個檔案的原授權檢核再發布，保留 LICENSE/NOTICE；IndexTTS-2 需要獨立保留原模型條款；另確認 runtime 的 CUDA、音訊編解碼器、模型輔助檔及 gated 權重。私有位置亦不可當成已取得再發布權。
3. **分卷**：對每個實際用到的版本列出來源 commit／revision、檔名、大小和 SHA-256。將允許分發的大檔拆成小於 GitHub Release 單檔上限的分卷，使用現有 TimbreDeck 模型包清單。不能只上載 LFS pointer。
4. **下載切換**：現有 TTS 下載已優先找 `qqharrisonqqjp/TimbreDeck` 的 `packs-v1` Release，缺清單時才用上游。逐套包實際上載、在新工作區驗證整包及續傳、關閉原來源後試離線載入，才移除個別 fallback。ASR／STS／去噪及其依賴亦需同樣的合格套件，不把未證實的 URL 硬填入程式。

參考：[GitHub 獨立鏡像與 Git LFS](https://docs.github.com/en/repositories/creating-and-managing-repositories/duplicating-a-repository) · [GitHub 大檔案限制](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github) · [IndexTTS-2 模型授權](https://huggingface.co/IndexTeam/IndexTTS-2/blob/main/LICENSE.txt)
