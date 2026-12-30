// 莓煩惱 BerryGuard — 主應用程式控制器（嚴格使用 BerryDecision.decide，不改寫公式）
(function () {
  const STORAGE_KEY = "berryguard_v5_state";

  const FRUIT_META = [
    { key: "ripe",    label: "全熟", icon: "fruitRipe" },
    { key: "turning", label: "轉色", icon: "fruitTurning" },
    { key: "white",   label: "白果", icon: "fruitWhite" },
    { key: "green",   label: "綠果", icon: "fruitGreen" },
    { key: "cracked", label: "裂果", icon: "fruitCracked" }
  ];

  const PARAM_FIELDS = [
    { key: "plants",      label: "全園株數",     step: 100 },
    { key: "berryG",      label: "單果重(g)",    step: 0.1 },
    { key: "calib",       label: "校正係數",     step: 0.05 },
    { key: "rainMm",      label: "大雨門檻(mm)", step: 0.5 },
    { key: "rainHours",   label: "雨時門檻(時)", step: 1 },
    { key: "freezerCap",  label: "冷凍上限(斤)", step: 5 },
    { key: "laborCap",    label: "採收上限(斤)", step: 5 },
    { key: "pricePick",   label: "現場價(元)",   step: 10 },
    { key: "priceEarly",  label: "先採價(元)",   step: 10 },
    { key: "priceFrozen", label: "冷凍價(元)",   step: 10 }
  ];

  const PROVIDER_DEFAULTS = {
    simulation:    { model: "", url: "", needsKey: false, needsUrl: false, needsModel: false },
    gemini:        { model: "gemini-2.5-flash", url: "", needsKey: true, needsUrl: false, needsModel: true },
    openai:        { model: "gpt-4o-mini", url: "", needsKey: true, needsUrl: false, needsModel: true },
    claude:        { model: "claude-sonnet-4-20250514", url: "", needsKey: true, needsUrl: false, needsModel: true },
    custom_openai: { model: "openai/gpt-4o-mini", url: "https://openrouter.ai/api/v1", needsKey: true, needsUrl: true, needsModel: true },
    ollama:        { model: "llama3.1:8b", url: "http://localhost:11434", needsKey: false, needsUrl: true, needsModel: true }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function ic(name, size) { return window.BerryIcons.get(name, size || 18); }

  const state = {
    activeTab: "today",
    theme: "light",
    scenarioId: "A",
    isDemoData: true,
    isOffline: false,
    segments: clone(window.BerryData.DEFAULT_SEGMENTS),
    weatherData: clone(window.BerryData.DEMO_SCENARIOS.A),
    freezerStock: 20,
    sellable: 20,
    modifiedPick: null,
    modifyOpen: false,
    todayReport: { pickJin: 0, freezeJin: 0, wasteJin: 0 },
    actualLogs: [],      // 僅存真實手動回報紀錄，預設空陣列（不補假數字）
    decisionLogs: [],
    ideaLogs: [],
    ideaDraft: "",
    ideaResult: null,
    currentIdeaId: null,
    ideaLoading: false,
    loyverseRecords: clone(window.BerryData.DEFAULT_LOYVERSE_RECORDS),
    paramOverrides: {},
    weatherCfg: clone(window.BerryEngine.DEFAULT_WEATHER_CFG),
    aiConfig: {
      provider: "simulation",
      geminiApiKey: "", geminiModel: "gemini-2.5-flash",
      openaiApiKey: "", openaiModel: "gpt-4o-mini",
      claudeApiKey: "", claudeModel: "claude-sonnet-4-20250514",
      customApiKey: "", customBaseUrl: "https://openrouter.ai/api/v1", customModel: "openai/gpt-4o-mini",
      ollamaUrl: "http://localhost:11434", ollamaModel: "llama3.1:8b"
    },
    aiResult: null,
    expandedRoles: {}
  };

  function hydrateStaticIcons() {
    document.querySelectorAll(".ic-slot").forEach(el => {
      el.innerHTML = ic(el.dataset.icon, Number(el.dataset.size) || 18);
    });
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2300);
  }

  const DOWS_ZH = ["日", "一", "二", "三", "四", "五", "六"];
  let dbSynced = false;
  let syncTimer = null;
  let hasLocalMutation = false;
  let lastDbUpdatedAt = null;

  function toIsoDate(raw, weatherData) {
    if (typeof raw === "string") {
      const text = raw.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
      const m = text.match(/^(\d{1,2})[/-](\d{1,2})/);
      if (m) {
        const mm = parseInt(m[1], 10);
        const dd = parseInt(m[2], 10);
        const now = new Date();
        let yr = now.getFullYear();
        let refMonth = now.getMonth() + 1;
        if (weatherData && Array.isArray(weatherData.isoDates) && /^\d{4}-\d{2}-\d{2}$/.test(weatherData.isoDates[0])) {
          yr = parseInt(weatherData.isoDates[0].slice(0, 4), 10);
          refMonth = parseInt(weatherData.isoDates[0].slice(5, 7), 10);
        }
        if (refMonth === 12 && mm === 1) yr += 1;
        return `${yr}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
      }
    }
    if (weatherData && Array.isArray(weatherData.isoDates) && /^\d{4}-\d{2}-\d{2}$/.test(weatherData.isoDates[0])) {
      return weatherData.isoDates[0];
    }
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function getTodayIsoDate() {
    if (state.weatherData && Array.isArray(state.weatherData.isoDates) && /^\d{4}-\d{2}-\d{2}$/.test(state.weatherData.isoDates[0])) {
      return state.weatherData.isoDates[0];
    }
    if (state.weatherData && Array.isArray(state.weatherData.dates) && state.weatherData.dates[0]) {
      return toIsoDate(state.weatherData.dates[0], state.weatherData);
    }
    return toIsoDate(null, state.weatherData);
  }

  function formatDecisionDate(raw) {
    if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
      const [y, m, d] = raw.trim().split("-").map(Number);
      const dt = new Date(y, m - 1, d);
      if (!isNaN(dt.getTime())) {
        return `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}（${DOWS_ZH[dt.getDay()]}）`;
      }
    }
    return String(raw || "");
  }

  function normalizeActualLogs(list) {
    const byDate = new Map();
    list.forEach(item => {
      if (!item || typeof item !== "object") return;
      const iso = toIsoDate(item.date, state.weatherData);
      byDate.set(iso, Object.assign({}, item, { date: iso }));
    });
    return Array.from(byDate.values());
  }

  const IDEA_SAMPLE_TEXT = "想把提前採收的 20 斤熟果做成草莓糖葫蘆，加速熟果去化。";
  const ALLOWED_IDEA_DECISIONS = ["採用", "修改", "放棄", "待決定"];

  function generateIdeaId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `idea-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function normalizeDecisionLogs(list) {
    return list
      .filter(item => item && typeof item === "object")
      .map(item => Object.assign({}, item, { date: toIsoDate(item.date, state.weatherData) }));
  }

  function normalizeIdeaLogs(list) {
    const seen = new Set();
    const out = [];
    list.forEach(item => {
      if (!item || typeof item !== "object") return;
      const id = typeof item.id === "string" && item.id.trim() ? item.id.trim() : generateIdeaId();
      if (seen.has(id)) return;
      const ideaTxt = typeof item.idea === "string" ? item.idea.trim().slice(0, 200) : "";
      if (!ideaTxt) return;
      seen.add(id);
      const nowIso = new Date().toISOString();
      out.push({
        id,
        date: toIsoDate(item.date, state.weatherData),
        idea: ideaTxt,
        result: item.result && typeof item.result === "object" && !Array.isArray(item.result) ? item.result : {},
        mode: typeof item.mode === "string" && item.mode.trim() ? item.mode.trim() : "離線示範",
        decision: ALLOWED_IDEA_DECISIONS.includes(item.decision) ? item.decision : "待決定",
        created_at: typeof item.created_at === "string" && item.created_at ? item.created_at : nowIso,
        updated_at: typeof item.updated_at === "string" && item.updated_at ? item.updated_at : nowIso
      });
    });
    return out.slice(0, 200);
  }

  function canUseBackend() {
    return window.location.protocol === "http:" || window.location.protocol === "https:";
  }

  function updateStorageStatusUI() {
    const modalCard = document.querySelector("#settings-modal .card");
    if (!modalCard) return;
    let el = document.getElementById("db-storage-status");
    if (!el) {
      el = document.createElement("div");
      el.id = "db-storage-status";
      el.className = "card-note";
      el.style.marginTop = "8px";
      modalCard.appendChild(el);
    }
    el.textContent = dbSynced ? "已存入資料庫" : "僅存在此瀏覽器";
  }

  function buildBackendPayload() {
    return {
      lastUpdated: lastDbUpdatedAt,
      theme: state.theme,
      segments: state.segments,
      freezerStock: state.freezerStock,
      sellable: state.sellable,
      actualLogs: state.actualLogs,
      decisionLogs: state.decisionLogs,
      ideaLogs: state.ideaLogs,
      paramOverrides: state.paramOverrides,
      weatherCfg: state.weatherCfg
    };
  }

  function saveLocalOnly() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        theme: state.theme,
        segments: state.segments,
        freezerStock: state.freezerStock,
        sellable: state.sellable,
        actualLogs: state.actualLogs,
        decisionLogs: state.decisionLogs,
        ideaLogs: state.ideaLogs,
        paramOverrides: state.paramOverrides,
        weatherCfg: state.weatherCfg,
        aiConfig: state.aiConfig
      }));
    } catch (_) {}
  }

  async function pushStateToBackend() {
    if (!canUseBackend()) {
      dbSynced = false;
      updateStorageStatusUI();
      return false;
    }
    try {
      const resp = await fetch("/api/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildBackendPayload())
      });
      if (resp.status === 409) {
        dbSynced = false;
        updateStorageStatusUI();
        showToast("資料已在其他視窗更新，請重新整理");
        return false;
      }
      if (resp.ok) {
        try {
          const resData = await resp.json();
          if (resData && resData.lastUpdated) lastDbUpdatedAt = resData.lastUpdated;
        } catch (_) {}
        dbSynced = true;
        updateStorageStatusUI();
        return true;
      }
      dbSynced = false;
      updateStorageStatusUI();
      return false;
    } catch (_) {
      dbSynced = false;
      updateStorageStatusUI();
      return false;
    }
  }

  function saveState() {
    hasLocalMutation = true;
    saveLocalOnly();
    if (!canUseBackend()) {
      dbSynced = false;
      updateStorageStatusUI();
      return;
    }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      pushStateToBackend();
    }, 500);
  }

  function normalizeSegments(list) {
    const defaults = window.BerryData.DEFAULT_SEGMENTS;
    const byId = new Map(defaults.map(d => [d.id, d]));
    return list.map((seg, idx) => {
      const def = (seg && byId.get(seg.id)) || defaults[idx];
      if (!def) return seg;
      return {
        id: def.id,
        stratum: def.stratum,
        name: def.name,
        ripe: Math.max(0, Number(seg && seg.ripe) || 0),
        turning: Math.max(0, Number(seg && seg.turning) || 0),
        white: Math.max(0, Number(seg && seg.white) || 0),
        green: Math.max(0, Number(seg && seg.green) || 0),
        cracked: Math.max(0, Number(seg && seg.cracked) || 0)
      };
    });
  }

  function applyStateFields(p, includeAiConfig) {
    if (!p || typeof p !== "object") return;
    if (p.theme === "light" || p.theme === "dark") state.theme = p.theme;
    if (Array.isArray(p.segments) && p.segments.length === 6) state.segments = normalizeSegments(p.segments);
    if (typeof p.freezerStock === "number") state.freezerStock = p.freezerStock;
    if (typeof p.sellable === "number") state.sellable = p.sellable;
    if (Array.isArray(p.actualLogs)) state.actualLogs = normalizeActualLogs(p.actualLogs);
    if (Array.isArray(p.decisionLogs)) state.decisionLogs = normalizeDecisionLogs(p.decisionLogs);
    if (Array.isArray(p.ideaLogs)) state.ideaLogs = normalizeIdeaLogs(p.ideaLogs);
    if (p.paramOverrides && typeof p.paramOverrides === "object") state.paramOverrides = p.paramOverrides;
    if (p.weatherCfg && typeof p.weatherCfg === "object") state.weatherCfg = Object.assign({}, state.weatherCfg, p.weatherCfg);
    if (includeAiConfig && p.aiConfig && typeof p.aiConfig === "object") {
      state.aiConfig = Object.assign({}, state.aiConfig, p.aiConfig);
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      applyStateFields(p, true);
    } catch (_) {}
  }

  async function loadStateFromBackend(scParam, themeParam) {
    if (!canUseBackend()) {
      dbSynced = false;
      updateStorageStatusUI();
      return;
    }
    try {
      const resp = await fetch("/api/state", { cache: "no-store" });
      if (!resp.ok) {
        dbSynced = false;
        updateStorageStatusUI();
        return;
      }
      const data = await resp.json();
      if (!data || typeof data !== "object") {
        dbSynced = false;
        updateStorageStatusUI();
        return;
      }
      lastDbUpdatedAt = data.lastUpdated || null;
      if (data.hasData) {
        if (!hasLocalMutation) {
          if (scParam && window.BerryData.DEMO_SCENARIOS[scParam]) {
            if (Array.isArray(data.actualLogs)) state.actualLogs = normalizeActualLogs(data.actualLogs);
            if (Array.isArray(data.decisionLogs)) state.decisionLogs = normalizeDecisionLogs(data.decisionLogs);
            if (Array.isArray(data.ideaLogs)) state.ideaLogs = normalizeIdeaLogs(data.ideaLogs);
            if (data.theme === "light" || data.theme === "dark") state.theme = data.theme;
          } else {
            applyStateFields(data, false);
          }
          if (themeParam === "dark" || themeParam === "light") state.theme = themeParam;
          saveLocalOnly();
          applyTheme();
          renderAll();
        }
        dbSynced = true;
        updateStorageStatusUI();
      } else {
        await pushStateToBackend();
      }
    } catch (_) {
      dbSynced = false;
      updateStorageStatusUI();
    }
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const btn = document.getElementById("btn-theme-toggle");
    if (btn) {
      btn.innerHTML = state.theme === "dark"
        ? `${ic("sun", 16)}<span>切換淺色</span>`
        : `${ic("moon", 16)}<span>切換深色</span>`;
    }
  }

  function applyScenario(id) {
    const sc = window.BerryData.DEMO_SCENARIOS[id];
    if (!sc) return;
    state.scenarioId = id;
    state.isDemoData = true;
    state.isOffline = false;
    state.segments = clone(window.BerryData.DEFAULT_SEGMENTS);
    state.weatherData = clone(sc);
    state.freezerStock = sc.freezerStock;
    state.sellable = sc.sellable;
    state.modifiedPick = null;
    state.modifyOpen = false;
    state.aiResult = null;
    renderAll();
  }

  function getActiveParams() {
    return Object.assign({}, window.BerryDecision.PARAMS, state.paramOverrides);
  }

  function computeAll() {
    const { counts, input, result } = window.BerryEngine.runDecision(
      state.segments,
      state.weatherData,
      state.freezerStock,
      state.sellable,
      state.paramOverrides
    );
    const params = getActiveParams();
    const displayPick = state.modifiedPick !== null ? state.modifiedPick : result.pick;
    return { counts, input, result, params, displayPick };
  }

  // ==================== 主渲染 ====================
  function renderAll() {
    const ctx = computeAll();

    document.getElementById("top-date-label").textContent = state.weatherData.todayLabel || "今日";
    document.getElementById("badge-data-mode").style.display = state.isDemoData ? "inline-flex" : "none";
    document.getElementById("badge-offline").style.display = state.isOffline ? "inline-flex" : "none";

    if (state.activeTab === "today") renderToday(ctx);
    else if (state.activeTab === "input") renderInput(ctx);
    else if (state.activeTab === "trend") renderTrend(ctx);
    else if (state.activeTab === "ai") renderAI(ctx);
  }

  // ==================== 分頁一：今日結論 ====================
  function updateHeroPickDisplay(displayPick) {
    const rainDay = Math.max(1, Math.round(Number(state.weatherData && state.weatherData.rainDay) || 1));
    const heroEl = document.getElementById("hero-pick-text");
    const rainDayNote = document.getElementById("hero-rainday-note");
    if (rainDay > 1) {
      const avgPerDay = Math.round((displayPick / rainDay) * 10) / 10;
      heroEl.textContent = `雨前共採 ${displayPick} 斤`;
      if (rainDayNote) {
        rainDayNote.textContent = `距離下雨還有 ${rainDay} 天，平均每天約 ${avgPerDay} 斤`;
        rainDayNote.style.display = "block";
      }
    } else {
      heroEl.textContent = `今天先採 ${displayPick} 斤`;
      if (rainDayNote) {
        rainDayNote.textContent = "";
        rainDayNote.style.display = "none";
      }
    }
  }

  function renderToday(ctx) {
    const { result, params, displayPick } = ctx;
    const w = state.weatherData;

    // 1. 主卡
    updateHeroPickDisplay(displayPick);
    document.getElementById("hero-note").textContent =
      `全園 ${params.plants.toLocaleString()} 株｜雨前熟果 ${result.beforeRain} 斤`;

    // 修改滑桿同步
    const slider = document.getElementById("modify-pick-slider");
    slider.max = String(Math.max(10, result.beforeRain));
    slider.value = String(displayPick);
    document.getElementById("modify-val-label").textContent = `${displayPick} 斤`;
    document.getElementById("modify-slider-box").classList.toggle("open", state.modifyOpen);

    // 條件顯示「詢問團購」
    document.getElementById("btn-ask-groupbuy").style.display = result.askGroupBuy ? "inline-flex" : "none";

    // 1b. 先採哪一區（三區雨損優先順序）
    const zoneRankBox = document.getElementById("zone-rank-box");
    if (zoneRankBox) {
      const ranked = window.BerryEngine.rankZones(state.segments, w, state.paramOverrides);
      if (!ranked.rainHit) {
        zoneRankBox.innerHTML = `<div class="zone-rank-empty">${esc(ranked.message)}</div>`;
      } else {
        zoneRankBox.innerHTML = `
          <div class="zone-rank-grid">
            ${ranked.zones.map(z => `
              <div class="zone-rank-tile ${z.rank === 1 ? "is-first" : ""}" data-zone-key="${esc(z.key)}">
                <div class="zone-rank-top">
                  <span class="pill ${z.rank === 1 ? "pill-bad" : (z.rank === 2 ? "pill-gold" : "pill-soft")}">第 ${z.rank} 順位</span>
                  <span class="zone-rank-loss tabular">雨損 ${z.estLoss} 斤</span>
                </div>
                <div class="zone-rank-name">${esc(z.label)}</div>
                <div class="zone-rank-bar-track">
                  <div class="zone-rank-bar-fill" style="width:${Math.max(z.estLoss > 0 ? 6 : 0, z.barPct)}%; background:${z.rank === 1 ? "var(--c-red)" : (z.rank === 2 ? "var(--c-yellow)" : "var(--c-blue)")};"></div>
                </div>
              </div>
            `).join("")}
          </div>
        `;
      }
    }

    // 2. 採收分配圖（橫向堆疊）
    window.BerryCharts.renderAllocationStackedBar(document.getElementById("chart-alloc-bar"), result);

    // 3. 降雨門檻半圓儀表
    const rainProbPct = Math.round((w.rainProb || 0) * 100);
    window.BerryCharts.renderRainThresholdGauge(
      document.getElementById("chart-rain-gauge"),
      rainProbPct,
      result.threshold
    );

    // 4. 冷凍庫水位圖 ＋ 使用量達 70% 提示標籤
    window.BerryCharts.renderFreezerTank(
      document.getElementById("chart-freezer-tank"),
      state.freezerStock,
      result.toFreeze,
      params.freezerCap
    );
    const procWrap = document.getElementById("freezer-processor-wrap");
    if (procWrap) {
      const afterFreeze = state.freezerStock + result.toFreeze;
      const usageRatio = afterFreeze / Math.max(1, params.freezerCap);
      procWrap.style.display = usageRatio >= 0.7 ? "block" : "none";
    }

    // 5. 採與不採比較圖
    requestAnimationFrame(() => {
      window.BerryCharts.drawCompareWasteChart(
        document.getElementById("canvas-compare-waste"),
        result.wasteIfNot,
        result.wasteIfPick
      );
    });

    // 6. 未來 3 天天氣（索引 1, 2, 3）
    const wGrid = document.getElementById("weather-3day-grid");
    const next3 = [1, 2, 3].filter(i => i < w.temps.length);
    wGrid.innerHTML = next3.map(i => {
      const mm = (w.dailyRainMm && w.dailyRainMm[i] !== undefined) ? w.dailyRainMm[i] : 0;
      const pct = Math.round(((w.dailyRainProb && w.dailyRainProb[i] !== undefined) ? w.dailyRainProb[i] : 0) * 100);
      const temp = w.temps[i];
      const dateStr = (w.dates && w.dates[i]) || `D+${i}`;
      const dowStr = (w.dows && w.dows[i]) || "";
      const isRain = mm >= params.rainMm || pct >= 60;
      return `
        <div class="w3-tile ${isRain ? "is-rain" : ""}">
          <div class="tabular">${esc(dateStr)}(${esc(dowStr)})</div>
          <div>${ic(window.BerryIcons.weatherKey(mm, pct), 32)}</div>
          <div class="tabular">${mm} 毫米</div>
          <div class="tabular">降雨 ${pct}%</div>
          <div class="tabular">${temp}°C</div>
        </div>
      `;
    }).join("");
  }

  // ==================== 分頁二：填寫資料 ====================
  function renderInput(ctx) {
    const { counts } = ctx;

    // 1. 6 個觀測段（分 3 層，每層 2 段）
    const strata = ["低窪易積水", "日照充足", "遮陰"];
    const segBox = document.getElementById("segments-container");
    segBox.innerHTML = strata.map(st => {
      const segs = state.segments.filter(s => s.stratum === st);
      return `
        <div class="stratum-title">${esc(st)}（2 段 × 5 株）</div>
        <div class="segment-grid">
          ${segs.map(seg => `
            <div class="seg-card">
              <div class="seg-head">
                <span class="seg-name">${esc(seg.name)}</span>
                <button class="cam-disabled" disabled>
                  ${ic("camera", 16)}<span>影像辨識：開發中</span>
                </button>
              </div>
              ${FRUIT_META.map(fm => `
                <div class="fruit-row">
                  <span class="fruit-label">${ic(fm.icon, 20)}<span>${fm.label}</span></span>
                  <div class="stepper">
                    <button class="step-btn seg-step" data-seg="${seg.id}" data-key="${fm.key}" data-delta="-1" aria-label="減少">－</button>
                    <span class="step-val tabular">${seg[fm.key]}</span>
                    <button class="step-btn seg-step" data-seg="${seg.id}" data-key="${fm.key}" data-delta="1" aria-label="增加">＋</button>
                  </div>
                </div>
              `).join("")}
            </div>
          `).join("")}
        </div>
      `;
    }).join("");

    segBox.querySelectorAll(".seg-step").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const b = e.currentTarget;
        const seg = state.segments.find(s => s.id === b.dataset.seg);
        if (!seg) return;
        const k = b.dataset.key;
        seg[k] = Math.max(0, (Number(seg[k]) || 0) + Number(b.dataset.delta));
        state.modifiedPick = null;
        state.aiResult = null;
        saveState();
        renderAll();
      });
    });

    // 2. 熟度分布圖
    document.getElementById("ripeness-note").textContent =
      `全熟 ${counts.ripe}｜轉色 ${counts.turning}｜白果 ${counts.white}｜裂果 ${counts.cracked}`;

    // 3. 今日回報步進器（採收、冷凍、丟棄）
    const repItems = [
      { key: "pickJin",   label: "採收（斤）" },
      { key: "freezeJin", label: "冷凍（斤）" },
      { key: "wasteJin",  label: "丟棄（斤）" }
    ];
    const repBox = document.getElementById("today-log-steppers");
    repBox.innerHTML = repItems.map(it => `
      <div class="report-item">
        <span>${it.label}</span>
        <div class="stepper">
          <button class="step-btn rep-step" data-key="${it.key}" data-delta="-1">－</button>
          <input class="report-inp tabular rep-inp" data-key="${it.key}" type="number" min="0" step="0.5" value="${state.todayReport[it.key]}" />
          <button class="step-btn rep-step" data-key="${it.key}" data-delta="1">＋</button>
        </div>
      </div>
    `).join("");

    repBox.querySelectorAll(".rep-step").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const k = e.currentTarget.dataset.key;
        const d = Number(e.currentTarget.dataset.delta);
        state.todayReport[k] = Math.max(0, Math.round((state.todayReport[k] + d) * 10) / 10);
        renderInput(computeAll());
      });
    });
    repBox.querySelectorAll(".rep-inp").forEach(inp => {
      inp.addEventListener("change", (e) => {
        state.todayReport[e.target.dataset.key] = Math.max(0, parseFloat(e.target.value) || 0);
      });
    });

    // 4. Loyverse 平日／假日平均採果量
    const loyAvg = window.BerryEngine.summarizeLoyverseAvg(state.loyverseRecords);
    document.getElementById("loyverse-note").textContent =
      `平日平均 ${loyAvg.weekdayAvg} 斤｜假日平均 ${loyAvg.weekendAvg} 斤`;

    requestAnimationFrame(() => {
      window.BerryCharts.drawRipenessChart(document.getElementById("canvas-ripeness"), counts);
      window.BerryCharts.drawLoyverseAvgChart(
        document.getElementById("canvas-loyverse-avg"),
        loyAvg.weekdayAvg,
        loyAvg.weekendAvg
      );
    });
  }

  // ==================== 分頁三：本週趨勢 ====================
  function renderTrend(ctx) {
    const { result } = ctx;
    const series = window.BerryEngine.compute7DaySeries(state.segments, state.weatherData, state.paramOverrides);
    const latestLog = state.actualLogs.length ? state.actualLogs[state.actualLogs.length - 1] : null;
    const disp = window.BerryEngine.computeDisposition(result, latestLog);

    window.BerryCharts.renderDispositionDonut(document.getElementById("chart-disposition-donut"), disp);

    document.getElementById("est-actual-legend").style.display = state.actualLogs.length ? "flex" : "none";

    requestAnimationFrame(() => {
      window.BerryCharts.draw7DayTrendChart(document.getElementById("canvas-7day-trend"), series);
      window.BerryCharts.drawEstVsActualChart(
        document.getElementById("canvas-est-actual"),
        document.getElementById("est-actual-empty"),
        state.actualLogs
      );
    });
  }

  // ==================== 分頁四：AI 影子決策 ====================
  function highlightMask(text) {
    return esc(text).replace(/\[([^\]]+)\]/g, '<span class="tok-mask">[$1]</span>');
  }

  function renderAI(ctx) {
    const { result, params, displayPick } = ctx;

    // 1. 目前建議
    document.getElementById("ai-pick-banner").textContent = `今天先採 ${displayPick} 斤`;

    // 預設載入離線示範結果（並標示「離線示範」）
    if (!state.aiResult) {
      state.aiResult = window.BerryAI.generateOfflineRoles(result, state.weatherData, state.freezerStock, params);
    }

    const modeBadge = document.getElementById("ai-mode-badge");
    modeBadge.textContent = state.aiResult.isOfflineDemo ? "離線示範" : state.aiResult.modelLabel;
    modeBadge.className = `pill ${state.aiResult.isOfflineDemo ? "pill-gold" : "pill-good"}`;
    document.getElementById("ai-fallback-note").textContent = state.aiResult.fallbackNotice || "";

    // 2. 三角色卡片（財務、營運、行銷）
    const stanceCls = st => (st === "支持" ? "pill-good" : (st === "反對" ? "pill-bad" : "pill-gold"));
    const grid = document.getElementById("ai-roles-grid");
    grid.innerHTML = state.aiResult.roles.map(r => {
      const exp = Boolean(state.expandedRoles[r.role]);
      return `
        <div class="role-card ${exp ? "expanded" : ""}" data-role="${esc(r.role)}" role="button" tabindex="0">
          <div class="role-head">
            <span class="role-name">${ic(r.icon, 22)}<span>${esc(r.role)}</span></span>
            <span class="pill ${stanceCls(r.stance)}">${esc(r.stance)}</span>
          </div>
          <div class="role-reason">${esc(r.reason)}</div>
          <div class="role-detail">
            <div><span class="pill pill-good">優點</span> ${esc(r.pro)}</div>
            <div><span class="pill pill-bad">缺點</span> ${esc(r.con)}</div>
            <div><span class="pill pill-gold">風險</span> ${esc(r.risk)}</div>
          </div>
        </div>
      `;
    }).join("");

    grid.querySelectorAll(".role-card").forEach(card => {
      const toggle = () => {
        const role = card.dataset.role;
        state.expandedRoles[role] = !state.expandedRoles[role];
        card.classList.toggle("expanded", state.expandedRoles[role]);
      };
      card.addEventListener("click", toggle);
      card.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    });

    // 3. 三條風險橫條
    const risks = window.BerryAI.computeRiskBars(result, state.weatherData, state.freezerStock, params);
    window.BerryCharts.renderRiskBars(document.getElementById("ai-risk-bars"), risks);

    // 4. 去識別化對照
    const deid = window.BerryAI.buildDeidPair(result, state.weatherData, state.freezerStock, params);
    document.getElementById("deid-raw").textContent = deid.rawText;
    document.getElementById("deid-masked").innerHTML = highlightMask(deid.maskedText);

    // 5. 決策紀錄表
    const tbl = document.getElementById("table-decision-log");
    if (!state.decisionLogs.length) {
      tbl.innerHTML = `<tbody><tr><td style="text-align:center; color:var(--muted);">尚無決策紀錄</td></tr></tbody>`;
    } else {
      tbl.innerHTML = `
        <thead><tr><th>日期</th><th>動作</th><th>採收量</th></tr></thead>
        <tbody>
          ${state.decisionLogs.slice(0, 8).map(l => `
            <tr>
              <td class="tabular">${esc(formatDecisionDate(l.date))}</td>
              <td><span class="pill ${l.action === "照建議執行" || l.action === "接受建議" ? "pill-good" : "pill-gold"}">${esc(l.action)}</span></td>
              <td class="tabular">${l.pick} 斤</td>
            </tr>
          `).join("")}
        </tbody>
      `;
    }

    // 6. 新構想壓力測試
    renderIdeaSection(ctx);
  }

  function updateIdeaPreviewAndControls(ctx) {
    const inputEl = document.getElementById("idea-input");
    const leftEl = document.getElementById("idea-char-left");
    const prevEl = document.getElementById("idea-deid-preview");
    const chkEl = document.getElementById("chk-idea-confirm");
    const runBtn = document.getElementById("btn-run-idea");
    if (!inputEl || !leftEl || !prevEl || !chkEl || !runBtn) return;

    const draft = state.ideaDraft;
    leftEl.textContent = `剩餘 ${Math.max(0, 200 - draft.length)} 字`;

    const maskedIdea = window.BerryAI.maskIdeaText(draft.trim());
    const maskedContext = window.BerryAI.buildIdeaContext(
      ctx.result,
      state.weatherData,
      state.freezerStock,
      ctx.params
    );
    const fullPreview = window.BerryAI.buildIdeaPayloadText(maskedIdea, maskedContext);
    prevEl.innerHTML = highlightMask(fullPreview);

    runBtn.disabled = state.ideaLoading || !chkEl.checked || !draft.trim();
  }

  function renderIdeaSection(ctx) {
    const inputEl = document.getElementById("idea-input");
    if (inputEl && inputEl.value !== state.ideaDraft) {
      inputEl.value = state.ideaDraft;
    }
    updateIdeaPreviewAndControls(ctx);

    const resSec = document.getElementById("idea-result-section");
    const flowEl = document.getElementById("idea-flow-container");
    const badgeEl = document.getElementById("idea-mode-badge");
    const fbEl = document.getElementById("idea-fallback-note");
    const adoptBtn = document.getElementById("btn-idea-adopt");
    if (resSec && flowEl && badgeEl && fbEl && adoptBtn) {
      if (!state.ideaResult) {
        resSec.style.display = "none";
      } else {
        resSec.style.display = "block";
        const r = state.ideaResult;
        badgeEl.textContent = r.isOfflineDemo ? "離線示範" : r.modelLabel;
        badgeEl.className = `pill ${r.isOfflineDemo ? "pill-gold" : "pill-good"}`;
        fbEl.textContent = r.fallbackNotice || "";

        const iconMap = window.BerryAI.ROLE_ICON_MAP || {};
        const stanceCls = st => (st === "支持" ? "pill-good" : (st === "反對" ? "pill-bad" : "pill-gold"));

        if (r.modeType === "checklist") {
          adoptBtn.style.display = "none";
          const items = Array.isArray(r.checklist) ? r.checklist : [];
          flowEl.innerHTML = `
            <div class="idea-stage">
              <div class="card-note" style="margin-top:0; color:var(--ink);">${esc(r.checklistNotice || "離線示範僅提供檢查清單，連接 AI 後才會針對構想分析")}</div>
              <div class="idea-round1-grid">
                ${items.map(it => `
                  <div class="idea-mini-card">
                    <div class="role-head">
                      <span class="role-name" style="font-size:15px;">${ic(iconMap[it.role] || "roleOps", 20)}<span>${esc(it.role)}</span></span>
                      <span class="pill pill-gold">待確認</span>
                    </div>
                    <div class="role-reason" style="font-size:14px;">${esc(it.question)}</div>
                  </div>
                `).join("")}
              </div>
            </div>
          `;
        } else {
          adoptBtn.style.display = "inline-flex";
          const r1 = Array.isArray(r.round1) ? r.round1 : [];
          const r2 = Array.isArray(r.round2) ? r.round2 : [];
          const r3 = r.round3 || {};
          const checks = Array.isArray(r3.checks) ? r3.checks.slice(0, 3) : [];

          flowEl.innerHTML = `
            <div class="idea-stage">
              <div class="idea-stage-head">
                <span class="pill pill-soft">第一輪</span>
                <span>提出立場</span>
              </div>
              <div class="idea-round1-grid">
                ${r1.map(item => `
                  <div class="idea-mini-card">
                    <div class="role-head">
                      <span class="role-name" style="font-size:15px;">${ic(iconMap[item.role] || "roleOps", 20)}<span>${esc(item.role)}</span></span>
                      <span class="pill ${stanceCls(item.stance)}">${esc(item.stance)}</span>
                    </div>
                    <div class="role-reason" style="font-size:14px;">${esc(item.reason)}</div>
                    ${item.extraNote ? `<div class="idea-extra-note tabular">${esc(item.extraNote)}</div>` : ""}
                  </div>
                `).join("")}
              </div>
            </div>

            <div class="idea-stage">
              <div class="idea-stage-head">
                <span class="pill pill-soft">第二輪</span>
                <span>交叉質疑</span>
              </div>
              <div class="idea-dialog-list">
                ${r2.map(d => `
                  <div class="idea-dialog-item">
                    <div class="idea-dialog-route">
                      <span class="pill pill-soft">${esc(d.from)}</span>
                      <span>→</span>
                      <span class="pill pill-soft">${esc(d.to)}</span>
                    </div>
                    <div class="role-reason" style="font-size:14px;">${esc(d.text)}</div>
                  </div>
                `).join("")}
              </div>
            </div>

            <div class="idea-stage">
              <div class="idea-stage-head">
                <span class="pill pill-soft">第三輪</span>
                <span>修正方案</span>
              </div>
              <div class="idea-compare-grid">
                <div class="idea-compare-box">
                  <div style="margin-bottom:4px;"><span class="pill pill-soft">原本</span></div>
                  <div>${esc(r3.original || "")}</div>
                </div>
                <div class="idea-compare-box is-revised">
                  <div style="margin-bottom:4px;"><span class="pill pill-good">修正後</span></div>
                  <div>${esc(r3.revised || "")}</div>
                </div>
              </div>
              ${checks.length ? `
                <div>
                  <div style="font-weight:900; font-size:14px; margin-bottom:6px;">執行前要確認的事</div>
                  <ul class="idea-check-list">
                    ${checks.map(c => `<li class="pill pill-gold">${esc(c)}</li>`).join("")}
                  </ul>
                </div>
              ` : ""}
            </div>
          `;
        }
      }
    }

    // 最近 5 筆構想紀錄
    const tbl = document.getElementById("table-idea-log");
    if (!tbl) return;
    const decPill = d => (d === "採用" ? "pill-good" : (d === "放棄" ? "pill-bad" : (d === "修改" ? "pill-gold" : "pill-soft")));
    if (!state.ideaLogs.length) {
      tbl.innerHTML = `<tbody><tr><td style="text-align:center; color:var(--muted);">尚無構想紀錄</td></tr></tbody>`;
    } else {
      tbl.innerHTML = `
        <thead><tr><th>日期</th><th>構想</th><th>結果</th></tr></thead>
        <tbody>
          ${state.ideaLogs.slice(0, 5).map(it => {
            const shortIdea = it.idea.length > 20 ? `${it.idea.slice(0, 20)}…` : it.idea;
            return `
              <tr>
                <td class="tabular">${esc(formatDecisionDate(it.date))}</td>
                <td>${esc(shortIdea)}</td>
                <td><span class="pill ${decPill(it.decision)}">${esc(it.decision)}</span></td>
              </tr>
            `;
          }).join("")}
        </tbody>
      `;
    }
  }

  // ==================== 設定視窗 ====================
  function syncProviderInputs(provider) {
    const meta = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.simulation;
    document.getElementById("cfg-model-box").style.display = meta.needsModel ? "block" : "none";
    document.getElementById("cfg-key-box").style.display = meta.needsKey ? "block" : "none";
    document.getElementById("cfg-url-box").style.display = meta.needsUrl ? "block" : "none";

    const c = state.aiConfig;
    const m = document.getElementById("cfg-model");
    const k = document.getElementById("cfg-key");
    const u = document.getElementById("cfg-url");
    if (provider === "gemini") { m.value = c.geminiModel; k.value = c.geminiApiKey; }
    else if (provider === "openai") { m.value = c.openaiModel; k.value = c.openaiApiKey; }
    else if (provider === "claude") { m.value = c.claudeModel; k.value = c.claudeApiKey; }
    else if (provider === "custom_openai") { m.value = c.customModel; k.value = c.customApiKey; u.value = c.customBaseUrl; }
    else if (provider === "ollama") { m.value = c.ollamaModel; u.value = c.ollamaUrl; }
  }

  function updateZoneShareSumUI() {
    const lowEl = document.getElementById("pm-shareLow");
    const sunEl = document.getElementById("pm-shareSun");
    const shadeEl = document.getElementById("pm-shareShade");
    const sumEl = document.getElementById("zone-shares-sum");
    const errEl = document.getElementById("zone-shares-error");
    if (!lowEl || !sunEl || !shadeEl || !sumEl) return;

    const a = parseFloat(lowEl.value);
    const b = parseFloat(sunEl.value);
    const c = parseFloat(shadeEl.value);
    if (isNaN(a) || isNaN(b) || isNaN(c)) {
      sumEl.textContent = "合計 --%";
      sumEl.style.color = "var(--bad)";
      return;
    }
    const total = Math.round((a + b + c) * 10) / 10;
    const valid = a > 0 && b > 0 && c > 0 && Math.abs(total - 100) <= 0.5;
    sumEl.textContent = `合計 ${total.toFixed(1)}%`;
    sumEl.style.color = valid ? "var(--good)" : "var(--bad)";
    if (errEl && valid) {
      errEl.style.display = "none";
      errEl.textContent = "";
    }
  }

  function renderSettingsModal() {
    document.querySelectorAll("#scenario-btns [data-scenario]").forEach(btn => {
      btn.style.background = btn.dataset.scenario === state.scenarioId && state.isDemoData ? "var(--gold)" : "";
      btn.style.color = btn.dataset.scenario === state.scenarioId && state.isDemoData ? "#1b2854" : "";
    });
    document.getElementById("cfg-provider").value = state.aiConfig.provider;
    syncProviderInputs(state.aiConfig.provider);

    // 三區占比欄位（預設各 1/3 -> 畫面顯示 33.3 / 33.3 / 33.4）
    const shares = window.BerryEngine.getZoneShares(state.paramOverrides);
    const isDefaultEqual =
      Math.abs(shares.low - 1 / 3) < 1e-4 &&
      Math.abs(shares.sun - 1 / 3) < 1e-4 &&
      Math.abs(shares.shade - 1 / 3) < 1e-4;
    const lowEl = document.getElementById("pm-shareLow");
    const sunEl = document.getElementById("pm-shareSun");
    const shadeEl = document.getElementById("pm-shareShade");
    const errEl = document.getElementById("zone-shares-error");
    if (lowEl && sunEl && shadeEl) {
      lowEl.value = isDefaultEqual ? "33.3" : String(Math.round(shares.low * 1000) / 10);
      sunEl.value = isDefaultEqual ? "33.3" : String(Math.round(shares.sun * 1000) / 10);
      shadeEl.value = isDefaultEqual ? "33.4" : String(Math.round(shares.shade * 1000) / 10);
      if (errEl) {
        errEl.style.display = "none";
        errEl.textContent = "";
      }
      updateZoneShareSumUI();
    }

    const p = getActiveParams();
    const grid = document.getElementById("params-editor-grid");
    const extraFields = [
      { key: "__freezerStock", label: "冷凍庫存(斤)", val: state.freezerStock, step: 1 },
      { key: "__sellable",     label: "可售上限(斤)", val: state.sellable, step: 1 },
      { key: "__openHour",     label: "開園時間(時)", val: state.weatherCfg.openHour, step: 1 },
      { key: "__closeHour",    label: "閉園時間(時)", val: state.weatherCfg.closeHour, step: 1 },
      { key: "__rainHourMm",   label: "雨時閾值(mm)", val: state.weatherCfg.rainHourMm, step: 0.1 }
    ];

    grid.innerHTML =
      PARAM_FIELDS.map(f => `
        <div class="param-tile">
          <label for="pm-${f.key}">${f.label}</label>
          <input class="field-input tabular" id="pm-${f.key}" data-pkey="${f.key}" type="number" step="${f.step}" value="${p[f.key]}" style="min-height:38px;" />
        </div>
      `).join("") +
      extraFields.map(f => `
        <div class="param-tile">
          <label for="pm-${f.key}">${f.label}</label>
          <input class="field-input tabular" id="pm-${f.key}" data-pkey="${f.key}" type="number" step="${f.step}" value="${f.val}" style="min-height:38px;" />
        </div>
      `).join("");

    updateStorageStatusUI();
  }

  // ==================== 天氣同步（Open-Meteo） ====================
  async function syncWeather() {
    showToast("正在更新 Open-Meteo 7 日天氣…");
    const loyAvg = window.BerryEngine.summarizeLoyverseAvg(state.loyverseRecords);
    const res = await window.BerryEngine.fetchLiveWeather(
      state.weatherCfg,
      loyAvg.weekdayAvg,
      loyAvg.weekendAvg,
      state.paramOverrides
    );
    if (res.ok) {
      state.weatherData = res.weather;
      state.isDemoData = false;
      state.isOffline = false;
      state.modifiedPick = null;
      state.aiResult = null;
      renderAll();
      showToast("已更新最新 7 日天氣預報");
    } else {
      // 連線失敗改用示範情境並顯示「離線」標籤
      const sc = window.BerryData.DEMO_SCENARIOS[state.scenarioId] || window.BerryData.DEMO_SCENARIOS.A;
      state.weatherData = clone(sc);
      state.isDemoData = true;
      state.isOffline = true;
      renderAll();
      showToast("目前離線，已改用示範情境");
    }
  }

  // ==================== 分頁與事件綁定 ====================
  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll("[data-tab]").forEach(b => {
      const active = b.dataset.tab === tabId;
      b.classList.toggle("active-tab", active);
      b.classList.toggle("active", active);
    });
    document.querySelectorAll(".tab-panel").forEach(p => {
      p.classList.toggle("active", p.id === `tab-${tabId}`);
    });
    renderAll();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function recordDecision(actionName) {
    const { displayPick } = computeAll();
    const isoDate = getTodayIsoDate();
    const nowIso = new Date().toISOString();
    if (actionName === "接受建議") {
      const idx = state.decisionLogs.findIndex(x => x.date === isoDate && x.action === "接受建議");
      if (idx >= 0) {
        const updated = Object.assign({}, state.decisionLogs[idx], {
          pick: displayPick,
          created_at: nowIso
        });
        state.decisionLogs.splice(idx, 1);
        state.decisionLogs.unshift(updated);
      } else {
        state.decisionLogs.unshift({
          date: isoDate,
          action: actionName,
          pick: displayPick,
          created_at: nowIso
        });
      }
    } else {
      state.decisionLogs.unshift({
        date: isoDate,
        action: actionName,
        pick: displayPick,
        created_at: nowIso
      });
    }
    saveState();
    renderAll();
    showToast(`已紀錄：${actionName}（${displayPick} 斤）`);
  }

  function initEvents() {
    document.querySelectorAll("[data-tab]").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // 「？」說明彈窗
    document.querySelectorAll(".help-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const info = window.BerryData.HELP_TEXTS[btn.dataset.help];
        if (!info) return;
        document.getElementById("help-modal-title").textContent = info.title;
        document.getElementById("help-modal-body").textContent = info.body;
        document.getElementById("help-modal").classList.add("open");
      });
    });
    document.getElementById("btn-close-help").addEventListener("click", () => {
      document.getElementById("help-modal").classList.remove("open");
    });
    document.getElementById("help-modal").addEventListener("click", (e) => {
      if (e.target.id === "help-modal") e.target.classList.remove("open");
    });

    // 設定彈窗
    document.getElementById("btn-open-settings").addEventListener("click", () => {
      renderSettingsModal();
      document.getElementById("settings-modal").classList.add("open");
    });
    document.getElementById("btn-close-settings").addEventListener("click", () => {
      document.getElementById("settings-modal").classList.remove("open");
    });
    document.getElementById("settings-modal").addEventListener("click", (e) => {
      if (e.target.id === "settings-modal") e.target.classList.remove("open");
    });

    document.querySelectorAll("#scenario-btns [data-scenario]").forEach(btn => {
      btn.addEventListener("click", () => {
        applyScenario(btn.dataset.scenario);
        renderSettingsModal();
        showToast(`已切換：${window.BerryData.DEMO_SCENARIOS[btn.dataset.scenario].label}`);
      });
    });

    document.getElementById("btn-theme-toggle").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      applyTheme();
      saveState();
      renderAll();
    });

    document.getElementById("cfg-provider").addEventListener("change", (e) => {
      syncProviderInputs(e.target.value);
    });

    document.getElementById("btn-reset-params").addEventListener("click", () => {
      state.paramOverrides = {};
      state.weatherCfg = clone(window.BerryEngine.DEFAULT_WEATHER_CFG);
      const sc = window.BerryData.DEMO_SCENARIOS[state.scenarioId] || window.BerryData.DEMO_SCENARIOS.A;
      state.freezerStock = sc.freezerStock;
      state.sellable = sc.sellable;
      saveState();
      renderSettingsModal();
      renderAll();
      showToast("已還原預設參數");
    });

    document.querySelectorAll(".zone-share-inp").forEach(inp => {
      inp.addEventListener("input", updateZoneShareSumUI);
    });

    document.getElementById("btn-save-settings").addEventListener("click", () => {
      // 先驗證三區占比（任一區不可為 0，合計須為 100% ± 0.5%，不符則提示且不儲存）
      const lowPct = parseFloat(document.getElementById("pm-shareLow").value);
      const sunPct = parseFloat(document.getElementById("pm-shareSun").value);
      const shadePct = parseFloat(document.getElementById("pm-shareShade").value);
      const errEl = document.getElementById("zone-shares-error");
      if (isNaN(lowPct) || isNaN(sunPct) || isNaN(shadePct) || lowPct <= 0 || sunPct <= 0 || shadePct <= 0) {
        const msg = "各區占比皆須大於 0%，不可為 0";
        if (errEl) { errEl.textContent = msg; errEl.style.display = "block"; }
        showToast(msg);
        return;
      }
      const sumPct = Math.round((lowPct + sunPct + shadePct) * 10) / 10;
      if (Math.abs(sumPct - 100) > 0.5) {
        const msg = `三區占比合計須為 100%（目前 ${sumPct.toFixed(1)}%），尚未儲存`;
        if (errEl) { errEl.textContent = msg; errEl.style.display = "block"; }
        showToast(msg);
        return;
      }
      if (errEl) { errEl.style.display = "none"; errEl.textContent = ""; }

      const p = document.getElementById("cfg-provider").value;
      const m = document.getElementById("cfg-model").value.trim();
      const k = document.getElementById("cfg-key").value.trim();
      const u = document.getElementById("cfg-url").value.trim();
      state.aiConfig.provider = p;
      if (p === "gemini") { state.aiConfig.geminiModel = m || "gemini-2.5-flash"; state.aiConfig.geminiApiKey = k; }
      else if (p === "openai") { state.aiConfig.openaiModel = m || "gpt-4o-mini"; state.aiConfig.openaiApiKey = k; }
      else if (p === "claude") { state.aiConfig.claudeModel = m || "claude-sonnet-4-20250514"; state.aiConfig.claudeApiKey = k; }
      else if (p === "custom_openai") { state.aiConfig.customModel = m || "openai/gpt-4o-mini"; state.aiConfig.customApiKey = k; state.aiConfig.customBaseUrl = u || "https://openrouter.ai/api/v1"; }
      else if (p === "ollama") { state.aiConfig.ollamaModel = m || "llama3.1:8b"; state.aiConfig.ollamaUrl = u || "http://localhost:11434"; }

      // 若維持 33.3 / 33.3 / 33.4 預設均分，存入精確 1/3
      const keptDefaultEqual =
        Math.abs(lowPct - 33.3) < 1e-6 &&
        Math.abs(sunPct - 33.3) < 1e-6 &&
        Math.abs(shadePct - 33.4) < 1e-6;
      if (keptDefaultEqual) {
        state.paramOverrides.shareLow = 1 / 3;
        state.paramOverrides.shareSun = 1 / 3;
        state.paramOverrides.shareShade = 1 / 3;
      } else {
        state.paramOverrides.shareLow = Math.round(lowPct * 100) / 10000;
        state.paramOverrides.shareSun = Math.round(sunPct * 100) / 10000;
        state.paramOverrides.shareShade = Math.round(shadePct * 100) / 10000;
      }

      document.querySelectorAll("#params-editor-grid [data-pkey]").forEach(inp => {
        const key = inp.dataset.pkey;
        const val = parseFloat(inp.value);
        if (isNaN(val)) return;
        if (key === "__freezerStock") state.freezerStock = Math.max(0, val);
        else if (key === "__sellable") state.sellable = Math.max(0, val);
        else if (key === "__openHour") state.weatherCfg.openHour = Math.max(0, Math.min(23, Math.round(val)));
        else if (key === "__closeHour") state.weatherCfg.closeHour = Math.max(0, Math.min(23, Math.round(val)));
        else if (key === "__rainHourMm") state.weatherCfg.rainHourMm = Math.max(0, val);
        else state.paramOverrides[key] = val;
      });

      state.modifiedPick = null;
      state.aiResult = null;
      saveState();
      document.getElementById("settings-modal").classList.remove("open");
      renderAll();
      showToast("設定已儲存");
    });

    // 分頁一：接受 / 修改滑桿 / 詢問團購 / 更新天氣
    document.getElementById("btn-accept-pick").addEventListener("click", () => {
      state.modifyOpen = false;
      recordDecision("接受建議");
    });
    document.getElementById("btn-modify-pick").addEventListener("click", () => {
      state.modifyOpen = !state.modifyOpen;
      renderToday(computeAll());
    });
    document.getElementById("modify-pick-slider").addEventListener("input", (e) => {
      const v = Math.round(parseFloat(e.target.value) * 10) / 10;
      state.modifiedPick = v;
      document.getElementById("modify-val-label").textContent = `${v} 斤`;
      updateHeroPickDisplay(v);
    });
    document.getElementById("btn-confirm-modify").addEventListener("click", () => {
      state.modifyOpen = false;
      recordDecision("修改採收量");
    });
    document.getElementById("btn-cancel-modify").addEventListener("click", () => {
      state.modifiedPick = null;
      state.modifyOpen = false;
      renderAll();
    });
    document.getElementById("btn-ask-groupbuy").addEventListener("click", () => {
      const { result } = computeAll();
      const msg = `A 草莓園雨前鮮採釋出，預計可提供約 ${result.toSell} 斤，請問團購是否需要？`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(msg).then(
          () => showToast(`已複製團購詢問訊息（可釋出 ${result.toSell} 斤）`),
          () => showToast(`建議聯繫團購窗口（可釋出 ${result.toSell} 斤）`)
        );
      } else {
        showToast(`建議聯繫團購窗口（可釋出 ${result.toSell} 斤）`);
      }
    });
    document.getElementById("btn-sync-weather").addEventListener("click", syncWeather);

    // 分頁二：儲存今日回報 / Loyverse CSV
    document.getElementById("btn-save-today-log").addEventListener("click", () => {
      const { result } = computeAll();
      const dateStr = getTodayIsoDate();
      const entry = {
        date: dateStr,
        estPick: result.pick,
        actualPick: state.todayReport.pickJin,
        freezeJin: state.todayReport.freezeJin,
        wasteJin: state.todayReport.wasteJin
      };
      const idx = state.actualLogs.findIndex(x => x.date === dateStr);
      if (idx >= 0) state.actualLogs[idx] = entry;
      else state.actualLogs.push(entry);
      saveState();
      showToast("已儲存今日回報，可至「本週趨勢」查看");
    });

    document.getElementById("btn-upload-csv").addEventListener("click", () => {
      document.getElementById("loyverse-file-input").click();
    });
    document.getElementById("loyverse-file-input").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const res = window.BerryEngine.parseLoyverseCSV(reader.result);
        if (!res.ok) { showToast(res.error); return; }
        state.loyverseRecords = res.records;
        renderAll();
        showToast(`已匯入 ${res.records.length} 筆 Loyverse 紀錄`);
      };
      reader.readAsText(file, "UTF-8");
      e.target.value = "";
    });

    // 分頁四：AI 去識別化勾選與送出 / 照建議執行 / 我要修改
    document.getElementById("chk-deid-confirm").addEventListener("change", (e) => {
      document.getElementById("btn-run-ai").disabled = !e.target.checked;
    });

    document.getElementById("btn-run-ai").addEventListener("click", async () => {
      const btn = document.getElementById("btn-run-ai");
      btn.disabled = true;
      btn.textContent = "處理中…";
      const { result, params } = computeAll();
      const deid = window.BerryAI.buildDeidPair(result, state.weatherData, state.freezerStock, params);
      state.aiResult = await window.BerryAI.callShadowAI(state.aiConfig, deid.maskedText, {
        decisionRes: result,
        weatherData: state.weatherData,
        freezerStock: state.freezerStock,
        params
      });
      btn.innerHTML = `${ic("bot", 18)}<span>送出取得角色意見</span>`;
      btn.disabled = false;
      renderAll();
      showToast(state.aiResult.fallbackNotice || (state.aiResult.isOfflineDemo ? "已更新離線示範意見" : "已取得 AI 角色意見"));
    });

    document.getElementById("btn-exec-suggest").addEventListener("click", () => recordDecision("照建議執行"));
    document.getElementById("btn-exec-modify").addEventListener("click", () => {
      state.modifyOpen = true;
      switchTab("today");
      showToast("請用滑桿調整今日採收量");
    });

    // 分頁四：新構想壓力測試
    const ideaInput = document.getElementById("idea-input");
    const ideaChk = document.getElementById("chk-idea-confirm");
    const runIdeaBtn = document.getElementById("btn-run-idea");

    function setIdeaDraft(text) {
      state.ideaDraft = String(text || "").slice(0, 200);
      if (ideaInput.value !== state.ideaDraft) ideaInput.value = state.ideaDraft;
      ideaChk.checked = false;
      updateIdeaPreviewAndControls(computeAll());
    }

    ideaInput.addEventListener("input", (e) => {
      setIdeaDraft(e.target.value);
    });

    document.getElementById("btn-idea-sample").addEventListener("click", () => {
      setIdeaDraft(IDEA_SAMPLE_TEXT);
      showToast("已帶入糖葫蘆範例");
    });

    ideaChk.addEventListener("change", () => {
      updateIdeaPreviewAndControls(computeAll());
    });

    runIdeaBtn.addEventListener("click", async () => {
      if (state.ideaLoading) return;
      const rawIdea = state.ideaDraft.trim();
      if (!rawIdea || !ideaChk.checked) return;

      state.ideaLoading = true;
      runIdeaBtn.disabled = true;
      runIdeaBtn.textContent = "處理中…";

      try {
        const ctx = computeAll();
        const maskedIdea = window.BerryAI.maskIdeaText(rawIdea);
        const maskedContext = window.BerryAI.buildIdeaContext(
          ctx.result,
          state.weatherData,
          state.freezerStock,
          ctx.params
        );
        const res = await window.BerryAI.callIdeaTest(
          state.aiConfig,
          maskedIdea,
          maskedContext,
          rawIdea,
          ctx.params
        );
        state.ideaResult = res;

        const nowIso = new Date().toISOString();
        const ideaId = generateIdeaId();
        state.currentIdeaId = ideaId;
        state.ideaLogs.unshift({
          id: ideaId,
          date: getTodayIsoDate(),
          idea: rawIdea,
          result: res,
          mode: res.isOfflineDemo ? "離線示範" : res.modelLabel,
          decision: "待決定",
          created_at: nowIso,
          updated_at: nowIso
        });
        if (state.ideaLogs.length > 200) state.ideaLogs = state.ideaLogs.slice(0, 200);
        saveState();
        showToast(res.fallbackNotice || (res.isOfflineDemo ? "已完成離線示範壓力測試" : "已完成 AI 壓力測試"));
      } finally {
        state.ideaLoading = false;
        runIdeaBtn.innerHTML = `${ic("bot", 18)}<span>開始壓力測試</span>`;
        renderIdeaSection(computeAll());
      }
    });

    function updateCurrentIdeaDecision(decisionLabel) {
      if (!state.currentIdeaId) return false;
      const entry = state.ideaLogs.find(x => x.id === state.currentIdeaId);
      if (!entry) return false;
      entry.decision = decisionLabel;
      entry.updated_at = new Date().toISOString();
      saveState();
      return true;
    }

    document.getElementById("btn-idea-adopt").addEventListener("click", () => {
      if (!state.ideaResult || state.ideaResult.modeType === "checklist") return;
      updateCurrentIdeaDecision("採用");
      renderIdeaSection(computeAll());
      showToast("已採用修正方案並儲存紀錄");
    });

    document.getElementById("btn-idea-revise").addEventListener("click", () => {
      if (!state.ideaResult) return;
      updateCurrentIdeaDecision("修改");
      const revisedText = state.ideaResult.round3 && state.ideaResult.round3.revised
        ? state.ideaResult.round3.revised
        : state.ideaDraft;
      state.currentIdeaId = null;
      setIdeaDraft(revisedText);
      renderIdeaSection(computeAll());
      ideaInput.focus();
      showToast("已帶回修正方案，修改後可重新送出");
    });

    document.getElementById("btn-idea-drop").addEventListener("click", () => {
      if (!state.ideaResult) return;
      updateCurrentIdeaDecision("放棄");
      renderIdeaSection(computeAll());
      showToast("已標記為放棄並儲存紀錄");
    });

    window.addEventListener("resize", () => {
      clearTimeout(window.__rz);
      window.__rz = setTimeout(renderAll, 120);
    });
  }

  // 啟動
  loadState();
  hydrateStaticIcons();
  const params = new URLSearchParams(window.location.search);
  const scParam = params.get("scenario");
  if (scParam && window.BerryData.DEMO_SCENARIOS[scParam]) {
    applyScenario(scParam);
  }
  if (params.get("theme") === "dark") state.theme = "dark";
  if (params.get("theme") === "light") state.theme = "light";
  applyTheme();
  initEvents();

  const tabParam = params.get("tab");
  if (tabParam && ["today", "input", "trend", "ai"].includes(tabParam)) {
    switchTab(tabParam);
  } else {
    renderAll();
  }
  updateStorageStatusUI();
  loadStateFromBackend(scParam, params.get("theme"));
})();
