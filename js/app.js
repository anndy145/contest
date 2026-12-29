// 莓煩惱 BerryGuard — 主控制器（Overview 三主塊 / 可增減欄位 / 全園區供需 / 可收合智慧隱私檢查 / 多供應商 AI API）
(function () {
  const STORAGE_KEY = "berryguard_v4_state";
  const MOBILE_PRIMARY_TABS = ["overview", "input6", "weekly"];

  const ROLE_LABELS = {
    supply: "額外收成",
    channel: "熟果去化",
    process: "加工消耗",
    waste: "損耗報廢"
  };

  const PROVIDER_DEFAULTS = {
    simulation: { label: "內建離線推演", model: "built-in-engine", url: "", needsKey: false, needsUrl: false, needsModel: false },
    gemini: { label: "Google Gemini API", model: "gemini-2.5-flash", url: "", needsKey: true, needsUrl: false, needsModel: true },
    openai: { label: "OpenAI API", model: "gpt-4o-mini", url: "", needsKey: true, needsUrl: false, needsModel: true },
    claude: { label: "Anthropic Claude API", model: "claude-sonnet-4-20250514", url: "", needsKey: true, needsUrl: false, needsModel: true },
    custom_openai: { label: "OpenAI 相容端點", model: "openai/gpt-4o-mini", url: "https://openrouter.ai/api/v1", needsKey: true, needsUrl: true, needsModel: true },
    ollama: { label: "本機 Ollama", model: "llama3.1:8b", url: "http://localhost:11434", needsKey: false, needsUrl: true, needsModel: true }
  };

  // 預設 6 項核心熟果輸入欄位（均可自由增減）
  const DEFAULT_INPUT_FIELDS = [
    { id: "harvestJin",     label: "草莓收成數量",   unit: "台斤", role: "supply",  value: 42, step: 1,   core: true },
    { id: "bookedVisitors", label: "預約遊客量",     unit: "人",   role: "channel", value: 22, step: 1,   core: true },
    { id: "walkinVisitors", label: "現場遊客量",     unit: "人",   role: "channel", value: 16, step: 1,   core: true },
    { id: "factoryJin",     label: "給工廠的草莓量", unit: "台斤", role: "channel", value: 10, step: 1,   core: true },
    { id: "milkshakeCups",  label: "奶昔用量",       unit: "杯",   role: "process", value: 20, step: 1,   core: true },
    { id: "wasteJin",       label: "損耗",           unit: "台斤", role: "waste",   value: 6,  step: 0.5, core: true }
  ];

  const STAGE_META = {
    overview:   { phase: "before", badge: "開店前必看", title: "開店前｜今日結論", rule: "" },
    input6:     { phase: "after",  badge: "開店後作業", title: "開店後｜填入資訊（熟果處理區）", rule: "填寫今日熟果與客流數據，可依園區需求自由增減欄位" },
    weekly:     { phase: "after",  badge: "開店後分析", title: "開店後｜週報與全園區供需分析", rule: "檢視客流、熟果供給、果子腐敗耗損與本週分流結論" },
    ai:         { phase: "after",  badge: "開店後參謀", title: "開店後｜AI 建議與隱私閘道", rule: "首次或新增欄位時自動跳出隱私檢查，產出多方案優缺點與風險" },
    validation: { phase: "after",  badge: "設定與驗證", title: "設定與驗證（多款 AI API ＋ 回測）", rule: "自由切換 Gemini / OpenAI / Claude / OpenRouter / 本機 Ollama" }
  };

  const state = {
    activeTab: "overview",
    theme: "light",
    moreOpen: false,
    inputFields: clone(DEFAULT_INPUT_FIELDS),
    forecastDays: clone(window.BerryData.AUTO_FORECAST_DAYS),
    weatherSource: "內建氣象＋元旦連假",
    bossParams: clone(window.BerryData.DEFAULT_BOSS_PARAMS),
    skus: clone(window.BerryData.DEFAULT_SKUS),
    zones: clone(window.BerryData.DEFAULT_ZONES),
    loyverseRecords: clone(window.BerryData.DEFAULT_LOYVERSE_RECORDS),
    aiConfig: {
      provider: "simulation",
      geminiApiKey: "",
      geminiModel: "gemini-2.5-flash",
      openaiApiKey: "",
      openaiModel: "gpt-4o-mini",
      claudeApiKey: "",
      claudeModel: "claude-sonnet-4-20250514",
      customApiKey: "",
      customBaseUrl: "https://openrouter.ai/api/v1",
      customModel: "openai/gpt-4o-mini",
      ollamaUrl: "http://localhost:11434",
      ollamaModel: "llama3.1:8b"
    },
    // 隱私確認記憶：第一次為 null（強制展開），確認後可收合；有新欄位導致 schemaHash 變動時自動跳出重審！
    privacyConfirmedHash: null,
    privacyPanelOpen: true,
    aiFlow: {
      fuzzIndirect: false,
      deidResult: null,
      adviceResult: null
    },
    todos: [
      { id: "TD-1", text: "今日 15:00 前先通知工廠週四提前拉貨，並開快閃禮盒", done: false },
      { id: "TD-0", text: "C 區未滿 5 天安全採收期，元旦前禁止開放採果", done: true }
    ],
    ledger: clone(window.BerryData.DEFAULT_LEDGER)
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

  function hydrateStaticIcons() {
    document.querySelectorAll(".ic-slot").forEach(slot => {
      slot.innerHTML = ic(slot.dataset.icon, Number(slot.dataset.size) || 18);
    });
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2500);
  }

  function getFieldSchemaHash() {
    // 只要欄位清單（名稱／增減）改變，指紋就會改變 → 觸發 AI 隱私檢查自動跳出！
    return state.inputFields.map(f => `${f.id}:${f.label}:${f.unit}`).join("|");
  }

  function extractDaily6AndCustom() {
    const map = {};
    const customFields = [];
    let extraSupply = 0;
    let extraFactory = 0;
    let extraWaste = 0;

    state.inputFields.forEach(f => {
      const v = Math.max(0, Number(f.value) || 0);
      if (f.core) {
        map[f.id] = v;
      } else {
        customFields.push({ ...f, value: v, roleLabel: ROLE_LABELS[f.role] || f.role });
        if (f.role === "supply") extraSupply += v;
        else if (f.role === "channel" || f.role === "process") extraFactory += v;
        else if (f.role === "waste") extraWaste += v;
      }
    });

    const dailyInput = {
      harvestJin: Math.max(1, (map.harvestJin ?? 42) + extraSupply),
      bookedVisitors: map.bookedVisitors ?? 0,
      walkinVisitors: map.walkinVisitors ?? 0,
      factoryJin: (map.factoryJin ?? 0) + extraFactory,
      milkshakeCups: map.milkshakeCups ?? 0,
      wasteJin: (map.wasteJin ?? 0) + extraWaste
    };
    return { dailyInput, customFields };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        theme: state.theme,
        inputFields: state.inputFields,
        aiConfig: state.aiConfig,
        privacyConfirmedHash: state.privacyConfirmedHash,
        todos: state.todos,
        ledger: state.ledger
      }));
    } catch (_) {}
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p.theme) state.theme = p.theme;
      if (Array.isArray(p.inputFields) && p.inputFields.length) state.inputFields = p.inputFields;
      if (p.aiConfig) state.aiConfig = { ...state.aiConfig, ...p.aiConfig };
      if (typeof p.privacyConfirmedHash === "string") state.privacyConfirmedHash = p.privacyConfirmedHash;
      if (Array.isArray(p.todos)) state.todos = p.todos;
      if (Array.isArray(p.ledger)) state.ledger = p.ledger;
    } catch (_) {}
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const btn = document.getElementById("btn-theme-toggle");
    if (btn) btn.innerHTML = ic(state.theme === "dark" ? "sun" : "moon", 20);
  }

  function setMoreOpen(open) {
    state.moreOpen = open;
    document.getElementById("more-sheet").classList.toggle("open", open);
    document.getElementById("more-backdrop").classList.toggle("open", open);
  }

  function getComputed() {
    const { dailyInput, customFields } = extractDaily6AndCustom();
    const loyverseStats = window.BerryEngine.analyzeLoyverse(
      state.loyverseRecords, state.skus, state.bossParams
    );
    const evalRes = window.BerryEngine.evaluateDaily6Inputs(
      dailyInput, state.bossParams, state.zones, state.forecastDays, state.skus, loyverseStats
    );
    return { dailyInput, customFields, loyverseStats, evalRes };
  }

  // ==================== 主渲染 ====================
  function renderAll() {
    const { dailyInput, customFields, loyverseStats, evalRes } = getComputed();
    const { todaySummary, summaryLine } = evalRes;

    const meta = STAGE_META[state.activeTab];
    document.getElementById("stage-title").textContent = meta.title;
    document.getElementById("stage-badge").textContent = `${meta.badge} · ${state.weatherSource}`;

    const ruleEl = document.getElementById("stage-rule");
    if (state.activeTab === "overview") {
      ruleEl.textContent = summaryLine;
    } else if (state.activeTab === "input6") {
      ruleEl.textContent = `${todaySummary.milkshakeNote} ${todaySummary.wasteNote}`;
    } else if (state.activeTab === "weekly") {
      ruleEl.textContent = `7 日總供給 ${evalRes.plan.summary.totalSupplyJin} 斤；透過提前分流可省 ${evalRes.plan.summary.wasteReductionPct}% 果子腐敗耗損。`;
    } else {
      ruleEl.textContent = meta.rule;
    }

    const isBefore = meta.phase === "before";
    const bBefore = document.getElementById("btn-phase-before");
    const bAfter = document.getElementById("btn-phase-after");
    if (bBefore && bAfter) {
      bBefore.classList.toggle("active-tab", isBefore);
      bAfter.classList.toggle("active-tab", !isBefore);
    }

    const openTodos = state.todos.filter(t => !t.done).length;
    ["desk-todo-pip", "mob-todo-pip"].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.style.display = openTodos > 0 ? "flex" : "none";
        el.textContent = openTodos > 9 ? "!" : String(openTodos);
      }
    });

    const moreBtn = document.getElementById("btn-mobile-more");
    if (moreBtn) {
      moreBtn.classList.toggle("active", !MOBILE_PRIMARY_TABS.includes(state.activeTab));
    }

    if (state.activeTab === "overview") renderOverview(evalRes);
    else if (state.activeTab === "input6") renderInput6(evalRes, loyverseStats);
    else if (state.activeTab === "weekly") renderWeekly(evalRes, loyverseStats);
    else if (state.activeTab === "ai") renderAI(evalRes, loyverseStats, customFields, dailyInput);
    else if (state.activeTab === "validation") renderValidation(evalRes);
  }

  // ==================== TAB 1：Overview（待辦 ＋ 天氣 ＋ 總建議欄） ====================
  function renderOverview(evalRes) {
    const { plan, preOpenMetrics, upcoming4DaysBookings, criticalAlert } = evalRes;
    const m = preOpenMetrics;

    // 1. 待辦事項
    const openCnt = state.todos.filter(t => !t.done).length;
    const badge = document.getElementById("overview-todo-count");
    badge.textContent = openCnt > 0 ? `剩 ${openCnt} 項待辦` : "全部完成";
    badge.className = `pill ${openCnt > 0 ? "pill-gold" : "pill-good"}`;

    const todoBox = document.getElementById("overview-todo-list");
    todoBox.innerHTML = state.todos.map((t, i) => `
      <label class="soft-block" style="display:flex; align-items:center; gap:10px; margin-bottom:8px; cursor:pointer; font-size:15px; font-weight:700;">
        <input type="checkbox" class="ov-todo-chk" data-idx="${i}" ${t.done ? "checked" : ""} style="width:20px; height:20px; flex-shrink:0;" />
        <span style="${t.done ? "text-decoration:line-through; opacity:0.6;" : ""}">${esc(t.text)}</span>
      </label>
    `).join("");

    todoBox.querySelectorAll(".ov-todo-chk").forEach(c => {
      c.addEventListener("change", (e) => {
        state.todos[Number(e.target.dataset.idx)].done = e.target.checked;
        saveState();
        renderAll();
      });
    });

    // 2. 天氣（7 日自動查詢）
    document.getElementById("weather-strip").innerHTML = plan.dailyPlans.map(d => {
      const cls = d.rainPct >= 60 ? "is-rain" : (d.holidayTag ? "is-holiday" : "");
      const wKey = d.iconKey || window.BerryIcons.weatherKey(d.rainPct);
      const verdictHtml = d.riskLevel === "danger"
        ? `${ic("warn", 14)} 提前分流`
        : (d.riskLevel === "warn" ? `${ic("stop", 14)} 防超收` : `${ic("check", 14)} 平穩`);
      return `
        <div class="w-tile ${cls}">
          <div class="w-date tabular">${d.date}(${d.dow})</div>
          ${d.holidayTag ? `<span class="w-hol">${esc(d.holidayTag)}</span>` : `<span style="height:18px;"></span>`}
          <div class="w-icon">${ic(wKey, 30)}</div>
          <div class="w-meta tabular">雨${d.rainPct}% · ${d.tempC}°C</div>
          <div class="w-verdict" style="display:flex; align-items:center; gap:3px;">${verdictHtml}</div>
        </div>
      `;
    }).join("");

    // 3. 總建議欄：重大預警 ＋ 6 大輸出 ＋ 預約客＆假期提醒
    const vPill = document.getElementById("overview-verdict-pill");
    vPill.textContent = m.shortageLabel;
    vPill.className = `pill ${m.shortageLevel === "short" ? "pill-bad" : (m.shortageLevel === "tight" ? "pill-gold" : "pill-good")}`;

    const cBox = document.getElementById("critical-box");
    if (criticalAlert) {
      cBox.style.display = "block";
      document.getElementById("critical-title").textContent = criticalAlert.title;
      document.getElementById("critical-desc").textContent = criticalAlert.desc;
    } else {
      cBox.style.display = "none";
    }

    const shortPillCls = m.shortageLevel === "short" ? "pill-bad" : (m.shortageLevel === "tight" ? "pill-gold" : "pill-good");
    const shortIcon = m.shortageLevel === "short" ? "stop" : (m.shortageLevel === "tight" ? "warn" : "check");

    document.getElementById("preopen-outputs").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-top">
          <span>是否會不夠</span>
          <span class="pill ${shortPillCls}">${ic(shortIcon, 14)} ${m.shortageLevel === "short" ? "缺果" : (m.shortageLevel === "tight" ? "偏緊" : "充足")}</span>
        </div>
        <div class="kpi-num" style="font-size:28px; color:${m.shortageLevel === "short" ? "var(--bad)" : "var(--good)"};">${esc(m.shortageLabel)}</div>
        <div class="kpi-note">${esc(m.shortageDetail)}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span>總果量（今日可用）</span>
          <span class="pill pill-soft">${ic("lock", 13)} 鎖定 ${m.lockedJinToday} 斤</span>
        </div>
        <div class="kpi-num tabular">${m.totalFruitJin} 斤</div>
        <div class="kpi-note">已排除 C 區未滿 5 天安全採收期</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span>已經預定的果量</span>
          <span class="pill pill-gold">優先保留</span>
        </div>
        <div class="kpi-num tabular">${m.reservedFruitJin} 斤</div>
        <div class="kpi-note">預約客 ${m.bookedVisitorsToday} 人 ＋ 禮盒 ${m.reservedGiftJin} 斤</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span>可供現場遊客採收量</span>
          <span class="pill pill-good">可接 ~${m.walkinEstGuests} 人</span>
        </div>
        <div class="kpi-num tabular">${m.walkinAvailableJin} 斤</div>
        <div class="kpi-note">扣除預定果量後之現場安全額度</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span>可供做成奶昔數量</span>
          <span class="pill pill-soft">${ic("cup", 14)} 每杯 0.25 斤</span>
        </div>
        <div class="kpi-num tabular">${m.milkshakeAvailableCups} 杯</div>
        <div class="kpi-note">上限動用 ${m.milkshakePoolJin} 斤（優先用即熟果）</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span>當日價格（建議）</span>
          <span class="pill pill-gold">${ic("priceTag", 14)} 現場採果</span>
        </div>
        <div class="kpi-num tabular">$${m.todaySuggestedPrice} / 斤</div>
        <div class="kpi-note">${esc(m.priceReason)}</div>
      </div>
    `;

    document.getElementById("booking-4day-list").innerHTML = upcoming4DaysBookings.map(b => `
      <div class="reminder-item ${b.highCrowd ? "is-hot" : ""}" style="background:var(--card);">
        <div>
          <div class="tabular">${esc(b.label)} ${b.holidayTag ? `<span class="pill pill-gold" style="margin-left:4px;">${esc(b.holidayTag)}</span>` : ""}</div>
          <div style="font-size:13px; color:var(--muted);">預估採收 ${b.estJin} 斤 · 降雨 ${b.rainPct}%</div>
        </div>
        <span class="pill ${b.highCrowd ? "pill-bad" : "pill-good"}">${b.guests} 位預約</span>
      </div>
    `).join("");

    document.getElementById("holiday-reminder-list").innerHTML = window.BerryData.UPCOMING_HOLIDAYS.map(h => `
      <div class="reminder-item ${h.daysAway <= 3 ? "is-alert" : "is-hot"}" style="flex-direction:column; align-items:flex-start; gap:4px;">
        <div style="width:100%; display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <strong>${esc(h.name)}（${esc(h.dateRange)}）</strong>
          <span class="pill ${h.daysAway <= 3 ? "pill-bad" : "pill-gold"}">剩 ${h.daysAway} 天 · ${esc(h.crowdBoost)}</span>
        </div>
        <div style="font-size:13px; color:var(--ink);">${esc(h.tip)}</div>
      </div>
    `).join("");
  }

  // ==================== TAB 2：填入資訊（可自行增減欄位） ====================
  function renderInput6(evalRes, loyverseStats) {
    const grid = document.getElementById("dynamic-fields-grid");
    grid.innerHTML = state.inputFields.map((f, idx) => `
      <div class="input-tile">
        <div class="field-head-row">
          <label for="dyn-f-${idx}" style="display:flex; align-items:center; gap:6px;">
            <span>${idx + 1}. ${esc(f.label)}</span>
            <span class="unit-tag">${esc(f.unit)}${f.core ? "" : " · " + esc(ROLE_LABELS[f.role] || "")}</span>
          </label>
          ${state.inputFields.length > 1
            ? `<button class="del-field-btn" data-del-idx="${idx}" title="移除此欄位" aria-label="移除 ${esc(f.label)}">${ic("trash", 15)}</button>`
            : ""}
        </div>
        <input class="field-input tabular dyn-field-inp" data-idx="${idx}" id="dyn-f-${idx}" type="number" min="0" step="${f.step || 1}" value="${f.value}" />
      </div>
    `).join("");

    grid.querySelectorAll(".dyn-field-inp").forEach(inp => {
      inp.addEventListener("input", (e) => {
        const i = Number(e.target.dataset.idx);
        state.inputFields[i].value = Math.max(0, parseFloat(e.target.value) || 0);
      });
    });

    grid.querySelectorAll(".del-field-btn").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const i = Number(e.currentTarget.dataset.delIdx);
        const removed = state.inputFields.splice(i, 1)[0];
        state.aiFlow.deidResult = null;
        saveState();
        renderAll();
        showToast(`已移除欄位「${removed.label}」`);
      });
    });

    const ts = evalRes.todaySummary;
    document.getElementById("input6-quick-diag").innerHTML = `
      <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
        ${ic("chart", 16)}
        <span>今日遊客估採 <strong>${ts.visitorTotalJin} 斤</strong>（預約 ${ts.bookedJin} ＋現場 ${ts.walkinJin}）｜奶昔耗 <strong>${ts.milkshakeJin} 斤</strong>｜剩餘調度 <strong>${ts.todayRemainJin} 斤</strong></span>
      </div>
      <div style="margin-top:6px; color:var(--bad); display:flex; align-items:center; gap:6px;">
        ${ic("bulb", 16)}<span>${esc(ts.milkshakeNote)}</span>
      </div>
    `;

    const sel = document.getElementById("order-check-day");
    const prev = sel.value || "1";
    sel.innerHTML = evalRes.plan.dailyPlans.map((day, idx) =>
      `<option value="${idx}">${day.date}(${day.dow})${day.holidayTag ? " " + day.holidayTag : ""}｜可接上限 ${day.toBe.safeOrderCapJin} 斤</option>`
    ).join("");
    sel.value = prev < evalRes.plan.dailyPlans.length ? prev : "0";

    requestAnimationFrame(() => {
      window.BerryCharts.drawSkuContributionChart(
        document.getElementById("chart-sku-contrib"),
        loyverseStats.rankedBerrySkus
      );
    });
  }

  // ==================== TAB 3：週報分析（全園區供需關係專區 ＋ 報廢／收益／分流） ====================
  function renderWeekly(evalRes, loyverseStats) {
    const { plan } = evalRes;
    const sum = plan.summary;
    const topSku = loyverseStats.rankedBerrySkus[0];
    const botSku = loyverseStats.rankedBerrySkus[loyverseStats.rankedBerrySkus.length - 1];

    // 計算 7 日客流總人數、雨天客流流失、果子腐敗來源拆解
    const totalEstGuests = plan.dailyPlans.reduce((s, d) => s + Math.round(d.predictedWalkinJin / 0.8), 0);
    const totalBookedGuests = plan.dailyPlans.reduce((s, d) => s + (d.bookedVisitors || 18), 0);
    const totalBaseDemand = Math.round(plan.dailyPlans.reduce((s, d) => s + d.baselineDemandJin, 0) * 10) / 10;
    const rainRotJin = Math.round(Math.max(0, sum.totalAsIsWaste - sum.totalToBeWaste) * 10) / 10;

    // 1. 全園區供需關係總覽（3 塊平衡板 ＋ 逐日客流與腐損表）
    document.getElementById("weekly-sd-cards").innerHTML = `
      <div class="sd-box sd-good">
        <div class="sd-label">園區總熟果供給（7 日）</div>
        <div class="sd-val tabular">${sum.totalSupplyJin} 台斤</div>
        <div class="sd-sub">田間熟成總量 ${Math.round((sum.totalSupplyJin + sum.totalLockedJin) * 10) / 10} 斤（C 區施藥鎖定 ${sum.totalLockedJin} 斤）</div>
      </div>

      <div class="sd-box sd-warn">
        <div class="sd-label">預估客流與總需求（7 日）</div>
        <div class="sd-val tabular">${totalEstGuests + totalBookedGuests} 人 / ${totalBaseDemand} 斤</div>
        <div class="sd-sub">預約 ${totalBookedGuests} 人 ＋ 現場散客估 ${totalEstGuests} 人（雨天客流降 7 成）</div>
      </div>

      <div class="sd-box sd-bad">
        <div class="sd-label">果子爛掉與耗損追蹤</div>
        <div class="sd-val tabular">${sum.totalAsIsWaste} → ${sum.totalToBeWaste} 斤</div>
        <div class="sd-sub">雨天滯留腐損 ${rainRotJin} 斤靠提前分流救回，僅剩自然採摘損 ${sum.totalToBeWaste} 斤</div>
      </div>
    `;

    document.getElementById("table-supply-demand-detail").innerHTML = `
      <thead>
        <tr>
          <th>日期</th>
          <th class="num">預估客流(人)</th>
          <th class="num">可用供給(斤)</th>
          <th class="num">總需求(斤)</th>
          <th class="num">供需差(斤)</th>
          <th class="num">果子爛掉(原→新)</th>
          <th>供需狀態</th>
        </tr>
      </thead>
      <tbody>
        ${plan.dailyPlans.map(d => {
          const estGuests = Math.round(d.predictedWalkinJin / 0.8) + (d.bookedVisitors || 18);
          const gapSign = d.rawGapJin >= 0 ? "+" : "";
          const statePill = d.riskLevel === "danger"
            ? `<span class="pill pill-bad">雨天供過於求（易腐損）</span>`
            : (d.riskLevel === "warn" ? `<span class="pill pill-gold">客流大於供給（防缺果）</span>` : `<span class="pill pill-good">供需平衡</span>`);
          return `
            <tr class="${d.riskLevel === "danger" ? "row-bad" : ""}">
              <td class="tabular">${d.date}(${d.dow})${d.holidayTag ? " " + ic("star", 13) : ""}</td>
              <td class="num tabular">${estGuests} 人</td>
              <td class="num tabular">${d.usableSupplyJin}</td>
              <td class="num tabular">${d.baselineDemandJin}</td>
              <td class="num tabular" style="color:${d.rawGapJin > 8 ? "var(--bad)" : "var(--ink)"};">${gapSign}${d.rawGapJin}</td>
              <td class="num tabular">${d.asIs.wasteJin} → <strong>${d.toBe.wasteJin}</strong></td>
              <td>${statePill}</td>
            </tr>
          `;
        }).join("")}
      </tbody>
    `;

    // 2. 3 張經營分析 KPI
    document.getElementById("weekly-kpis").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-top">
          <span>7 天預估報廢</span>
          <span class="pill pill-good">省 ${sum.wasteReductionPct}%</span>
        </div>
        <div class="kpi-num tabular">${sum.totalToBeWaste} 斤</div>
        <div class="kpi-note">原 ${sum.totalAsIsWaste} 斤 → 少爛 ${sum.totalWasteSaved} 斤</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span>動態分配收益</span>
          <span class="pill pill-gold">+$${sum.totalRevGain.toLocaleString()}</span>
        </div>
        <div class="kpi-num tabular">$${sum.totalToBeRev.toLocaleString()}</div>
        <div class="kpi-note">可用熟果 ${sum.totalSupplyJin} 斤（鎖定 ${sum.totalLockedJin} 斤）</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-top">
          <span>最賺品項（每斤）</span>
          <span class="pill pill-bad">奶昔 $${botSku ? botSku.contribPerJin : 188}</span>
        </div>
        <div class="kpi-num" style="font-size:26px; padding:4px 0;">${esc(topSku ? topSku.name.split("（")[0] : "草莓冰淇淋")}</div>
        <div class="kpi-note">每台斤貢獻 $${topSku ? topSku.contribPerJin : 738}（最優先）</div>
      </div>
    `;

    // 3. 本週分流結論表
    document.getElementById("table-summary-alloc").innerHTML = `
      <thead>
        <tr>
          <th>日期</th>
          <th class="num">採果</th>
          <th class="num">禮盒</th>
          <th class="num">工廠</th>
          <th class="num">冰品</th>
          <th class="num">報廢</th>
        </tr>
      </thead>
      <tbody>
        ${plan.dailyPlans.map(d => `
          <tr class="${d.riskLevel === "danger" ? "row-bad" : ""}">
            <td class="tabular">${d.date}(${d.dow})${d.holidayTag ? " " + ic("star", 13) : ""}</td>
            <td class="num">${d.toBe.walkin}</td>
            <td class="num">${d.toBe.gift}${d.toBe.flashGift > 0 ? `<span style="color:var(--deep);">*</span>` : ""}</td>
            <td class="num">${d.toBe.factory}</td>
            <td class="num">${d.toBe.process}</td>
            <td class="num">${d.toBe.wasteJin}</td>
          </tr>
        `).join("")}
      </tbody>
    `;

    requestAnimationFrame(() => {
      window.BerryCharts.drawSupplyDemandWeatherChart(
        document.getElementById("chart-supply-demand"),
        plan.dailyPlans
      );
    });
  }

  // ==================== TAB 4：AI 建議（智慧收合隱私檢查 ＋ 優缺點／風險／可能問題） ====================
  function highlightMasked(text, clues) {
    let html = esc(text);
    html = html.replace(/\[([^\]]+)\]/g, '<span class="tok-mask">[$1]</span>');
    clues.forEach(c => {
      const k = esc(c.phrase);
      html = html.split(k).join(`<span class="tok-leak">${k}</span>`);
    });
    return html;
  }

  function formatRestored(text) {
    return esc(text).replace(/\{\{RESTORED:([^}]+)\}\}/g, '<span class="tok-restored">$1</span>');
  }

  function ensureDeid(evalRes, loyverseStats, customFields, dailyInput) {
    const raw = window.BerryAI.buildRawProposalContext(
      evalRes.calibratedBoss,
      evalRes.plan,
      loyverseStats,
      {
        question: "本週有大雨與元旦連假，滯留熟果該怎麼分流最省耗損？",
        constraint: `今日收成 ${dailyInput.harvestJin} 斤、奶昔 ${dailyInput.milkshakeCups} 杯、損耗 ${dailyInput.wasteJin} 斤`
      },
      customFields
    );
    state.aiFlow.deidResult = window.BerryAI.deidentifyText(
      raw, state.bossParams, state.aiFlow.fuzzIndirect
    );
  }

  function renderAI(evalRes, loyverseStats, customFields, dailyInput) {
    ensureDeid(evalRes, loyverseStats, customFields, dailyInput);
    const deid = state.aiFlow.deidResult;
    const currentHash = getFieldSchemaHash();
    const isFirstTime = state.privacyConfirmedHash === null;
    const hasNewFields = !isFirstTime && state.privacyConfirmedHash !== currentHash;
    const needsConfirm = isFirstTime || hasNewFields;

    // 若為第一次或出現新欄位，強制展開隱私檢查區塊！
    if (needsConfirm) {
      state.privacyPanelOpen = true;
    }

    const statusPill = document.getElementById("privacy-status-pill");
    if (isFirstTime) {
      statusPill.textContent = "首次使用需先確認";
      statusPill.className = "pill pill-bad";
    } else if (hasNewFields) {
      statusPill.textContent = "偵測到新欄位，請重新確認";
      statusPill.className = "pill pill-bad";
    } else {
      statusPill.textContent = "已確認（可收合）";
      statusPill.className = "pill pill-good";
    }

    const toggleBtn = document.getElementById("btn-toggle-privacy-panel");
    if (needsConfirm) {
      toggleBtn.style.display = "none";
    } else {
      toggleBtn.style.display = "inline-flex";
      toggleBtn.innerHTML = state.privacyPanelOpen
        ? `${ic("chevronUp", 16)}<span>收合隱私檢查</span>`
        : `${ic("chevronDown", 16)}<span>展開隱私檢查</span>`;
    }

    document.getElementById("privacy-collapsed-bar").style.display = (!needsConfirm && !state.privacyPanelOpen) ? "flex" : "none";
    document.getElementById("privacy-expanded-body").style.display = (needsConfirm || state.privacyPanelOpen) ? "block" : "none";
    document.getElementById("privacy-collapsed-text").textContent =
      `隱私檢查已確認（已遮蔽 ${deid.mappingTable.length} 處機密），目前無新增欄位；可安心直接問 AI`;

    const chk = document.getElementById("chk-boss-approve");
    const callBtn = document.getElementById("btn-call-ai");
    if (!needsConfirm) {
      chk.checked = true;
      callBtn.disabled = false;
    } else {
      callBtn.disabled = !chk.checked;
    }

    document.getElementById("pane-raw-context").textContent = deid.rawText;
    document.getElementById("pane-masked-context").innerHTML = highlightMasked(deid.maskedText, deid.remainingClues);

    const fuzzBtn = document.getElementById("btn-toggle-fuzz");
    fuzzBtn.innerHTML = state.aiFlow.fuzzIndirect
      ? `${ic("undo", 16)}<span>還原線索比較</span>`
      : `${ic("sparkle", 16)}<span>模糊化 ${deid.detectedClues.length} 處線索</span>`;

    const tl = document.getElementById("traffic-light-box");
    const isGreen = deid.riskLevel === "green";
    tl.style.background = isGreen ? "var(--goodbg)" : "var(--badbg)";
    tl.style.color = isGreen ? "var(--good)" : "var(--bad)";
    tl.innerHTML = `
      <strong style="display:flex; align-items:center; gap:6px;">
        ${ic(isGreen ? "dotGood" : "dotBad", 16)}
        <span>${isGreen ? "綠燈安全" : "紅燈警示"}（猜猜看測試｜已遮 ${deid.mappingTable.length} 處機密）</span>
      </strong>
      <div style="font-size:14px; margin-top:3px;">${esc(deid.attackerGuess)}</div>
    `;

    // 渲染 3 個建議（明確列出：優點、缺點、風險、可能遇到的問題）
    const sec = document.getElementById("ai-result-section");
    if (state.aiFlow.adviceResult) {
      sec.style.display = "flex";
      const adv = state.aiFlow.adviceResult;
      document.getElementById("ai-model-tag").textContent = adv.modelLabel;
      document.getElementById("ai-fallback-banner").innerHTML = adv.fallbackWarning
        ? `<div class="soft-block" style="background:var(--badbg); color:var(--bad); font-weight:900; font-size:14px;">${esc(adv.fallbackWarning)}</div>`
        : "";

      document.getElementById("ai-options-grid").innerHTML = adv.options.map(o => `
        <div class="opt-card ${o.recommended ? "rec" : ""}">
          <div style="display:flex; justify-content:space-between; gap:6px; align-items:flex-start;">
            <strong style="font-size:15px;">${esc(o.title)}</strong>
            <span class="pill ${o.recommended ? "pill-good" : "pill-soft"}">${esc(o.tag || "")}</span>
          </div>
          <div style="font-size:13.5px; margin-bottom:4px;">${formatRestored(o.restoredSummary || o.summary)}</div>

          <div class="adv-section">
            <div class="adv-section-title" style="color:var(--good);">${ic("check", 14)}<span>優點</span></div>
            <ul class="adv-list">${(o.pros || []).map(x => `<li>${formatRestored(x)}</li>`).join("")}</ul>
          </div>

          <div class="adv-section">
            <div class="adv-section-title" style="color:var(--bad);">${ic("stop", 14)}<span>缺點</span></div>
            <ul class="adv-list">${(o.cons || []).map(x => `<li>${formatRestored(x)}</li>`).join("")}</ul>
          </div>

          <div class="adv-section">
            <div class="adv-section-title" style="color:var(--ink);">${ic("warn", 14)}<span>風險評估</span></div>
            <div>${formatRestored(o.risks || "")}</div>
          </div>

          <div class="adv-section">
            <div class="adv-section-title" style="color:var(--muted);">${ic("bulb", 14)}<span>可能遇到的問題</span></div>
            <ul class="adv-list">${(o.issues || []).map(x => `<li>${formatRestored(x)}</li>`).join("")}</ul>
          </div>
        </div>
      `).join("");

      const doneCnt = adv.blindspots.filter(b => b.status).length;
      document.getElementById("blindspot-progress-tag").textContent = `${doneCnt} / ${adv.blindspots.length}`;

      const list = document.getElementById("blindspot-list");
      list.innerHTML = adv.blindspots.map((b, i) => `
        <div class="blind-row">
          <div>
            <span class="pill ${b.severity === "高" ? "pill-bad" : "pill-gold"}" style="margin-right:6px;">${esc(b.severity)}風險</span>
            <strong>${formatRestored(b.restoredTitle || b.title)}</strong>
          </div>
          <div class="blind-btns">
            <button class="choice-btn ${b.status === "todo" ? "is-todo" : ""}" data-bs="${i}" data-st="todo">待處理</button>
            <button class="choice-btn ${b.status === "accept" ? "is-accept" : ""}" data-bs="${i}" data-st="accept">接受</button>
            <button class="choice-btn ${b.status === "na" ? "is-na" : ""}" data-bs="${i}" data-st="na">略過</button>
          </div>
        </div>
      `).join("");

      list.querySelectorAll(".choice-btn").forEach(btn => {
        btn.addEventListener("click", (e) => {
          adv.blindspots[Number(e.target.dataset.bs)].status = e.target.dataset.st;
          renderAI(evalRes, loyverseStats, customFields, dailyInput);
        });
      });
    } else {
      sec.style.display = "none";
    }

    document.getElementById("table-decision-ledger").innerHTML = `
      <thead><tr><th>日期</th><th>採納方案</th><th>結果</th></tr></thead>
      <tbody>
        ${state.ledger.map(l => `
          <tr>
            <td class="tabular">${esc(l.date)}</td>
            <td>${esc(l.chosenPlan)}</td>
            <td><span class="pill pill-good">${esc(l.actualOutcome)}</span></td>
          </tr>
        `).join("")}
      </tbody>
    `;
  }

  // ==================== TAB 5：設定與驗證（多款 AI API 選項 ＋ 回測） ====================
  function syncProviderFormUI(provider) {
    const meta = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.simulation;
    document.getElementById("cfg-active-pill").textContent = meta.label;
    document.getElementById("cfg-model-wrap").style.display = meta.needsModel ? "flex" : "none";
    document.getElementById("cfg-key-wrap").style.display = meta.needsKey ? "flex" : "none";
    document.getElementById("cfg-url-wrap").style.display = meta.needsUrl ? "flex" : "none";

    const c = state.aiConfig;
    const modelInput = document.getElementById("cfg-model-name");
    const keyInput = document.getElementById("cfg-api-key");
    const urlInput = document.getElementById("cfg-base-url");

    if (provider === "gemini") {
      modelInput.value = c.geminiModel || meta.model;
      keyInput.value = c.geminiApiKey || "";
      keyInput.placeholder = "AIza...";
    } else if (provider === "openai") {
      modelInput.value = c.openaiModel || meta.model;
      keyInput.value = c.openaiApiKey || "";
      keyInput.placeholder = "sk-...";
    } else if (provider === "claude") {
      modelInput.value = c.claudeModel || meta.model;
      keyInput.value = c.claudeApiKey || "";
      keyInput.placeholder = "sk-ant-...";
    } else if (provider === "custom_openai") {
      modelInput.value = c.customModel || meta.model;
      keyInput.value = c.customApiKey || "";
      keyInput.placeholder = "OpenRouter / Groq / DeepSeek Key";
      urlInput.value = c.customBaseUrl || meta.url;
    } else if (provider === "ollama") {
      modelInput.value = c.ollamaModel || meta.model;
      urlInput.value = c.ollamaUrl || meta.url;
    }
  }

  function renderValidation(evalRes) {
    document.getElementById("cfg-ai-provider").value = state.aiConfig.provider;
    syncProviderFormUI(state.aiConfig.provider);

    const bt = window.BerryEngine.runSeasonBacktest(evalRes.calibratedBoss, state.zones, state.skus);
    document.getElementById("backtest-results").innerHTML = `
      <table>
        <thead><tr><th>28 天回測指標</th><th class="num">現行</th><th class="num">莓煩惱</th></tr></thead>
        <tbody>
          <tr class="row-good"><td>報廢率</td><td class="num">${bt.asIsWasteRatePct}%</td><td class="num">${bt.toBeWasteRatePct}% (省 ${bt.wasteReductionPct}%)</td></tr>
          <tr><td>累計報廢</td><td class="num">${bt.asIsWasteJin} 斤</td><td class="num">${bt.toBeWasteJin} 斤</td></tr>
          <tr class="row-good"><td>總邊際收益</td><td class="num">$${bt.asIsRevenue.toLocaleString()}</td><td class="num">$${bt.toBeRevenue.toLocaleString()} (+${bt.revenueLiftPct}%)</td></tr>
          <tr><td>超收攔截(20筆)</td><td class="num">無防呆</td><td class="num">${bt.overbookInterceptRatePct}%</td></tr>
        </tbody>
      </table>
    `;

    const pt = window.BerryAI.runPrivacyBenchmark(state.bossParams);
    document.getElementById("privacy-test-results").innerHTML = `
      <table>
        <thead><tr><th>10 筆隱私壓測</th><th class="num">結果</th></tr></thead>
        <tbody>
          <tr class="row-good"><td>直接個資／金額／配方殘留</td><td class="num">${pt.leakedDirect} / ${pt.totalDirect} (${pt.directResidualRatePct}%)</td></tr>
          <tr class="row-good"><td>猜猜看間接線索偵測率</td><td class="num">${pt.caughtIndirect} / ${pt.totalIndirect} (${pt.indirectCatchRatePct}%)</td></tr>
          <tr><td>高風險紅黃燈降為綠燈</td><td class="num">${pt.highRiskBefore} 筆 → ${pt.highRiskAfter} 筆</td></tr>
        </tbody>
      </table>
    `;
  }

  // ==================== 自動查新竹關西 7 日天氣 ====================
  async function syncLiveWeather() {
    showToast("正在查詢新竹關西 7 日氣象…");
    try {
      const url = "https://api.open-meteo.com/v1/forecast?latitude=24.79&longitude=121.18&daily=temperature_2m_max,precipitation_probability_max&timezone=Asia%2FTaipei&forecast_days=7";
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const data = await resp.json();
      const dows = ["日", "一", "二", "三", "四", "五", "六"];
      const holidays = { "12-31": "跨年夜", "01-01": "元旦連假", "01-02": "元旦連假", "01-03": "元旦連假" };

      state.forecastDays = data.daily.time.map((iso, i) => {
        const dt = new Date(iso + "T00:00:00");
        const mmdd = iso.slice(5);
        const dowIdx = dt.getDay();
        const rainPct = Math.round(data.daily.precipitation_probability_max[i] ?? 20);
        const tempC = Math.round(data.daily.temperature_2m_max[i] ?? 20);
        const isWeekend = dowIdx === 0 || dowIdx === 6 || mmdd === "01-01";
        return {
          date: mmdd.replace("-", "/"),
          dow: dows[dowIdx],
          isWeekend,
          holidayTag: holidays[mmdd] || "",
          rainPct,
          tempC,
          weather: rainPct >= 70 ? "大雨" : (rainPct >= 40 ? "陰雨" : "晴雲"),
          iconKey: window.BerryIcons.weatherKey(rainPct),
          bookedVisitors: isWeekend ? 46 : 16,
          confirmedGiftJin: isWeekend ? 18 : 11,
          factoryContractJin: 8
        };
      });
      state.weatherSource = "Open-Meteo 即時氣象";
      renderAll();
      showToast("已同步新竹關西最新 7 日天氣！");
    } catch (_) {
      state.weatherSource = "內建氣象＋元旦連假";
      renderAll();
      showToast("離線中，已採用新竹關西內建預報與元旦連假");
    }
  }

  // ==================== 事件綁定 ====================
  function switchTab(tabId) {
    state.activeTab = tabId;
    setMoreOpen(false);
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

  function initEvents() {
    document.querySelectorAll("[data-tab]").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.getElementById("btn-phase-before").addEventListener("click", () => switchTab("overview"));
    document.getElementById("btn-phase-after").addEventListener("click", () => {
      switchTab(state.activeTab === "overview" ? "input6" : state.activeTab);
    });

    document.getElementById("btn-mobile-more").addEventListener("click", () => setMoreOpen(!state.moreOpen));
    document.getElementById("more-backdrop").addEventListener("click", () => setMoreOpen(false));
    document.getElementById("btn-more-sync").addEventListener("click", () => { setMoreOpen(false); syncLiveWeather(); });
    document.getElementById("btn-more-theme").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      applyTheme();
      saveState();
      setMoreOpen(false);
      renderAll();
    });

    document.getElementById("btn-theme-toggle").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      applyTheme();
      saveState();
      renderAll();
    });

    document.getElementById("btn-sync-weather").addEventListener("click", syncLiveWeather);
    document.getElementById("btn-goto-input6").addEventListener("click", () => switchTab("input6"));
    document.getElementById("btn-goto-ai").addEventListener("click", () => switchTab("ai"));

    // 新增自訂欄位（會改變 schemaHash → AI 頁自動跳出隱私重審！）
    document.getElementById("btn-add-field").addEventListener("click", () => {
      const lbl = document.getElementById("new-field-label").value.trim();
      if (!lbl) { showToast("請先輸入新欄位名稱"); return; }
      const unit = document.getElementById("new-field-unit").value.trim() || "台斤";
      const role = document.getElementById("new-field-role").value;
      state.inputFields.push({
        id: `custom_${Date.now()}`,
        label: lbl,
        unit,
        role,
        value: 0,
        step: 1,
        core: false
      });
      document.getElementById("new-field-label").value = "";
      document.getElementById("chk-boss-approve").checked = false;
      saveState();
      renderAll();
      showToast(`已新增欄位「${lbl}」，下次問 AI 前會自動跳出隱私檢查`);
    });

    document.getElementById("btn-reset-fields").addEventListener("click", () => {
      state.inputFields = clone(DEFAULT_INPUT_FIELDS);
      saveState();
      renderAll();
      showToast("已還原預設 6 個欄位");
    });

    document.getElementById("btn-save-6").addEventListener("click", () => {
      saveState();
      switchTab("overview");
      showToast("已存檔並更新「開店前今日結論」與「週報供需」！");
    });

    // Loyverse CSV 匯入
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
        showToast(`已匯入 ${res.records.length} 筆 Loyverse 紀錄！`);
      };
      reader.readAsText(file, "UTF-8");
      e.target.value = "";
    });

    // 超收攔截
    document.getElementById("btn-check-order").addEventListener("click", () => {
      const { evalRes } = getComputed();
      const idx = Number(document.getElementById("order-check-day").value);
      const qty = Math.max(1, Number(document.getElementById("order-check-qty").value) || 0);
      const chk = window.BerryEngine.checkOrderInterception(evalRes.plan.dailyPlans, idx, qty);
      document.getElementById("order-check-result").innerHTML = `
        <div class="soft-block" style="background:${chk.allowed ? "var(--goodbg)" : "var(--badbg)"}; color:${chk.allowed ? "var(--good)" : "var(--bad)"}; font-weight:900; font-size:14px; display:flex; align-items:flex-start; gap:8px;">
          ${ic(chk.allowed ? "check" : "stop", 18)}
          <span>${esc(chk.message)}</span>
        </div>
      `;
    });

    // AI 隱私檢查收合／展開
    document.getElementById("btn-toggle-privacy-panel").addEventListener("click", () => {
      state.privacyPanelOpen = !state.privacyPanelOpen;
      renderAll();
    });
    document.getElementById("btn-expand-privacy").addEventListener("click", () => {
      state.privacyPanelOpen = true;
      renderAll();
    });

    document.getElementById("btn-toggle-fuzz").addEventListener("click", () => {
      state.aiFlow.fuzzIndirect = !state.aiFlow.fuzzIndirect;
      renderAll();
    });

    document.getElementById("chk-boss-approve").addEventListener("change", (e) => {
      document.getElementById("btn-call-ai").disabled = !e.target.checked;
    });

    // 送出問 AI → 記住已確認的欄位指紋，並自動收合隱私面板！
    document.getElementById("btn-call-ai").addEventListener("click", async () => {
      const btn = document.getElementById("btn-call-ai");
      btn.disabled = true;
      btn.innerHTML = `${ic("sync", 18)}<span>AI 分析與本機還原中…</span>`;

      state.privacyConfirmedHash = getFieldSchemaHash();
      state.privacyPanelOpen = false;
      saveState();

      const { dailyInput, customFields, loyverseStats, evalRes } = getComputed();
      ensureDeid(evalRes, loyverseStats, customFields, dailyInput);
      state.aiFlow.adviceResult = await window.BerryAI.callLiveAI(
        state.aiConfig, state.aiFlow.deidResult,
        { planResult: evalRes.plan, bossParams: evalRes.calibratedBoss, loyverseStats }
      );
      btn.innerHTML = `${ic("bot", 18)}<span>產出 AI 建議（含優缺點、風險與可能問題）</span>`;
      btn.disabled = false;
      renderAll();
      showToast("AI 建議已完成！隱私檢查已確認並自動收合");
    });

    document.getElementById("btn-commit-decision").addEventListener("click", () => {
      const adv = state.aiFlow.adviceResult;
      if (!adv) return;
      const left = adv.blindspots.filter(b => !b.status).length;
      if (left > 0) { showToast(`還有 ${left} 個盲點沒點完喔！`); return; }

      const todos = adv.blindspots.filter(b => b.status === "todo");
      todos.forEach((b, i) => {
        const clean = (b.restoredTitle || b.title).replace(/\{\{RESTORED:([^}]+)\}\}/g, "$1");
        state.todos.unshift({ id: `TD-${Date.now()}-${i}`, text: clean, done: false });
      });
      state.ledger.unshift({
        id: `DEC-${Date.now()}`,
        date: "12/29",
        chosenPlan: "雨前 24h 混合動態調度",
        actualOutcome: `追蹤中（${todos.length}項待辦）`,
        status: "執行中"
      });
      saveState();
      switchTab("overview");
      showToast(`已存檔！${todos.length} 項待辦已加到今日結論最上方`);
    });

    // 多供應商 AI 設定切換與儲存
    document.getElementById("cfg-ai-provider").addEventListener("change", (e) => {
      syncProviderFormUI(e.target.value);
    });

    document.getElementById("btn-save-ai-cfg").addEventListener("click", () => {
      const p = document.getElementById("cfg-ai-provider").value;
      const model = document.getElementById("cfg-model-name").value.trim();
      const key = document.getElementById("cfg-api-key").value.trim();
      const url = document.getElementById("cfg-base-url").value.trim();

      state.aiConfig.provider = p;
      if (p === "gemini") { state.aiConfig.geminiModel = model || "gemini-2.5-flash"; state.aiConfig.geminiApiKey = key; }
      else if (p === "openai") { state.aiConfig.openaiModel = model || "gpt-4o-mini"; state.aiConfig.openaiApiKey = key; }
      else if (p === "claude") { state.aiConfig.claudeModel = model || "claude-sonnet-4-20250514"; state.aiConfig.claudeApiKey = key; }
      else if (p === "custom_openai") { state.aiConfig.customModel = model || "openai/gpt-4o-mini"; state.aiConfig.customApiKey = key; state.aiConfig.customBaseUrl = url || "https://openrouter.ai/api/v1"; }
      else if (p === "ollama") { state.aiConfig.ollamaModel = model || "llama3.1:8b"; state.aiConfig.ollamaUrl = url || "http://localhost:11434"; }

      saveState();
      renderAll();
      showToast(`已切換並儲存 AI 引擎：${PROVIDER_DEFAULTS[p].label}`);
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
  if (params.get("theme") === "dark") state.theme = "dark";
  if (params.get("theme") === "light") state.theme = "light";
  applyTheme();
  initEvents();

  const initTab = params.get("tab");
  if (initTab && STAGE_META[initTab]) {
    state.activeTab = initTab;
    document.querySelectorAll("[data-tab]").forEach(b => {
      const a = b.dataset.tab === initTab;
      b.classList.toggle("active-tab", a);
      b.classList.toggle("active", a);
    });
    document.querySelectorAll(".tab-panel").forEach(p => {
      p.classList.toggle("active", p.id === `tab-${initTab}`);
    });
  }

  if (params.get("more") === "1") setMoreOpen(true);

  if (params.get("demo") === "ai_full") {
    const { dailyInput, customFields, loyverseStats, evalRes } = getComputed();
    state.aiFlow.fuzzIndirect = true;
    state.privacyConfirmedHash = getFieldSchemaHash();
    state.privacyPanelOpen = false;
    ensureDeid(evalRes, loyverseStats, customFields, dailyInput);
    state.aiFlow.adviceResult = window.BerryAI.generateSimulatedAdvice(
      evalRes.plan, evalRes.calibratedBoss, loyverseStats, state.aiFlow.deidResult
    );
    state.aiFlow.adviceResult.blindspots[0].status = "todo";
    state.aiFlow.adviceResult.blindspots[1].status = "todo";
    state.aiFlow.adviceResult.blindspots[2].status = "accept";
  }

  renderAll();
})();
