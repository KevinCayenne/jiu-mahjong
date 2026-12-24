# 出牌顯示、節奏設定、新手練習 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 棄牌更明顯、三種時間可調、加上單人新手練習。

**Architecture:** 新的 `settings.js` 放純函式（預設、合法值、時限計算），房主計時與兩處設定畫面共用。練習模式沿用房主流程，換成不送訊息的假連線。

**Tech Stack:** 原生 ES modules、CSS、node:test；不加相依套件。

**Spec:** docs/superpowers/specs/2026-12-24-pace-and-practice-design.md

## Review Focus
- 舊存檔或別人送來的 cfg 缺欄位、超出範圍、不是數字：補成合法值。
- 棄牌後下家立刻補花：事件被蓋掉，仍要顯示棄牌。
- 牌局中改設定：這一手的倒數不變，下一手才套用。
- 練習中重新整理：回到原局，不連線。
- 360px 寬手機：上方工具列與吃碰按鈕不溢出。

### Task 1: settings.js
- [ ] `test/settings.test.mjs` 先寫失敗測試
- [ ] 匯出 `FRIENDS`、`PRACTICE`、`fixCfg(cfg, base)`、`stepCfg(cfg, key, dir)`、`canStep(cfg, key, dir)`、`label(cfg, key)`、`limitMs(S)`、`botMs(cfg, r)`
- [ ] `node --test test/*.test.mjs` 通過

### Task 2: 計時、設定畫面、練習模式（app.js、engine.js、index.html、style.css）
- [ ] `newRoom(host, name, cfg)`；push／hostTick 改用 `limitMs`、`botMs`
- [ ] 等待室與「設定」對話框共用同一組 －／＋ 列；非房主唯讀
- [ ] 首頁「新手練習」：`S.solo`，不開連線

### Task 3: 棄牌顯示（app.js、style.css）
- [ ] 以 `S.last` 判斷新棄牌，不靠事件；放大牌飛入牌池；減少動態時只停留顯示
- [ ] 吃碰胡時在 `#acts` 顯示來源玩家與放大的牌

### Task 4: 瀏覽器驗證
- [ ] 練習、重新整理、兩人連線（本機 broker）、360px 直式與橫式截圖
