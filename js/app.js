// 莓煩惱 BerryGuard — 開店前結論 ＋ 開店後填入資訊／週報分析／AI 參謀
(function () {
  const STORAGE_KEY = "berryguard_v3_state";
  const MOBILE_PRIMARY_TABS = ["overview", "input6", "weekly"];

  const STAGE_META = {
    overview: {
      phase: "before",
      badge: "開店前必看",
      title: "開店前｜今日結論",
      rule: "先看待辦、果量夠不夠、預約客與假期，決定今天怎麼接待與定價"
    },
    input6: {
      phase: "after",
      badge: "開店後作業",
      title: "開店後｜填入資訊",
      rule: "打烊後只要填收成、遊客、工廠、奶昔與損耗 6 欄，其餘系統算"
    },
    weekly: {
      phase: "after",
      badge: "開店後分析",
      title: "開店後｜週報與分流分析",
      rule: "檢視 7 日預估報廢、動態分配收益、最賺品項與本週分流結論"
    },
    ai: {
      phase: "after",
      badge: "開店後參謀",
      title: "開店後｜AI 影子參謀與隱私閘道",
      rule: "先在本機遮蔽店名與個資，確認安全再問 AI 風險與盲點"
    },
    validation: {
      phase: "after",
      badge: "系統驗證",
      title: "系統驗證與設定",
      rule: "28 天產季回測 ＋ 10 筆敏感提案去識別化實測"
    }
  };

  const state = {
    activeTab: "overview",
    theme: "light",
    moreOpen: false,
    dailyInput: clone(window.BerryData.DEFAULT_DAILY_INPUT),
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
      ollamaUrl: "http://localhost:11434",
      ollamaModel: "llama3.1:8b"
    },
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

  function ic(name, size) {
    return window.BerryIcons.get(name, size || 18);
  }

  function hydrateStaticIcons() {
    document.querySelectorAll(".ic-slot").forEach(slot => {
      const name = slot.dataset.icon;
      const size = Number(slot.dataset.size) || 18;
      slot.innerHTML = ic(name, size);
    });
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2400);
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        theme: state.theme,
        dailyInput: state.dailyInput,
        aiConfig: state.aiConfig,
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
      if (p.dailyInput) state.dailyInput = { ...state.dailyInput, ...p.dailyInput };
      if (p.aiConfig) state.aiConfig = { ...state.aiConfig, ...p.aiConfig };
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
    const loyverseStats = window.BerryEngine.analyzeLoyverse(
      state.loyverseRecords, state.skus, state.bossParams
    );
    const evalRes = window.BerryEngine.evaluateDaily6Inputs(
      state.dailyInput, state.bossParams, state.zones, state.forecastDays, state.skus, loyverseStats
    );
    return { loyverseStats, evalRes };
  }

  // ==================== 主渲染 ====================
  function renderAll() {
    const { loyverseStats, evalRes } = getComputed();
    const { todaySummary, buddyVerdict } = evalRes;

    const meta = STAGE_META[state.activeTab];
    document.getElementById("stage-title").textContent = meta.title;
    document.getElementById("stage-rule").textContent = meta.rule;
    document.getElementById("stage-badge").textContent = `${meta.badge} · ${state.weatherSource}`;

    // 頂部「開店前／開店後」快速切換高亮
    const isBefore = meta.phase === "before";
    const bBefore = document.getElementById("btn-phase-before");
    const bAfter = document.getElementById("btn-phase-after");
    if (bBefore && bAfter) {
      bBefore.classList.toggle("active-tab", isBefore);
      bAfter.classList.toggle("active-tab", !isBefore);
    }

    const speechEl = document.getElementById("buddy-speech");
    if (state.activeTab === "overview") {
      speechEl.textContent = buddyVerdict;
    } else if (state.activeTab === "input6") {
      speechEl.textContent = `${todaySummary.milkshakeNote} ${todaySummary.wasteNote}`;
    } else if (state.activeTab === "weekly") {
      speechEl.textContent = `這週提前分流可省 ${evalRes.plan.summary.wasteReductionPct}% 報廢、多賺 $${evalRes.plan.summary.totalRevGain.toLocaleString()}，記得把熟果優先做高貢獻冰品！`;
    } else if (state.activeTab === "ai") {
      speechEl.textContent = "左邊是原資料、右邊是遮蔽後！先按「模糊化線索」變綠燈，再安心送出問 AI。";
    } else {
      speechEl.textContent = "這裡幫你跑好 28 天回測與 10 筆隱私壓測，直接截圖就能放進計劃書第六章！";
    }

    // 待辦紅點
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
    else if (state.activeTab === "ai") renderAI(evalRes, loyverseStats);
    else if (state.activeTab === "validation") renderValidation(evalRes);
  }

  // ==================== TAB 1：今日結論（開店前必看） ====================
  function renderOverview(evalRes) {
    const { plan, preOpenMetrics, upcoming4DaysBookings, criticalAlert } = evalRes;
    const m = preOpenMetrics;

    // 1. 置頂今日待辦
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

    // 2. 重大提示
    const cBox = document.getElementById("critical-box");
    if (criticalAlert) {
      cBox.style.display = "block";
      document.getElementById("critical-title").textContent = criticalAlert.title;
      document.getElementById("critical-desc").textContent = criticalAlert.desc;
    } else {
      cBox.style.display = "none";
    }

    // 3. 開店前 6 大輸出板子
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

    // 4. 當日＋未來 3 天預約客人提醒
    document.getElementById("booking-4day-list").innerHTML = upcoming4DaysBookings.map(b => `
      <div class="reminder-item ${b.highCrowd ? "is-hot" : ""}">
        <div>
          <div class="tabular">${esc(b.label)} ${b.holidayTag ? `<span class="pill pill-gold" style="margin-left:4px;">${esc(b.holidayTag)}</span>` : ""}</div>
          <div style="font-size:13px; color:var(--muted);">預估採收 ${b.estJin} 斤 · 降雨 ${b.rainPct}%</div>
        </div>
        <div style="text-align:right;">
          <span class="pill ${b.highCrowd ? "pill-bad" : "pill-good"}">${b.guests} 位預約</span>
        </div>
      </div>
    `).join("");

    // 5. 接下來假期提醒
    document.getElementById("holiday-reminder-list").innerHTML = window.BerryData.UPCOMING_HOLIDAYS.map(h => `
      <div class="reminder-item ${h.daysAway <= 3 ? "is-alert" : "is-hot"}" style="flex-direction:column; align-items:flex-start; gap:4px;">
        <div style="width:100%; display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <strong>${esc(h.name)}（${esc(h.dateRange)}）</strong>
          <span class="pill ${h.daysAway <= 3 ? "pill-bad" : "pill-gold"}">剩 ${h.daysAway} 天 · 人潮 ${esc(h.crowdBoost)}</span>
        </div>
        <div style="font-size:13px; color:var(--ink);">${esc(h.tip)}</div>
      </div>
    `).join("");

    // 6. 唯讀 7 日天氣卡片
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
  }

  // ==================== TAB 2：填入資訊（開店後） ====================
  function renderInput6(evalRes, loyverseStats) {
    const d = state.dailyInput;
    document.getElementById("in-harvest").value = d.harvestJin;
    document.getElementById("in-booked").value = d.bookedVisitors;
    document.getElementById("in-walkin").value = d.walkinVisitors;
    document.getElementById("in-factory").value = d.factoryJin;
    document.getElementById("in-milkshake").value = d.milkshakeCups;
    document.getElementById("in-waste").value = d.wasteJin;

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

  // ==================== TAB 3：週報分析（開店後：報廢／收益／最賺品項／分流結論） ====================
  function renderWeekly(evalRes, loyverseStats) {
    const { plan } = evalRes;
    const sum = plan.summary;
    const topSku = loyverseStats.rankedBerrySkus[0];
    const botSku = loyverseStats.rankedBerrySkus[loyverseStats.rankedBerrySkus.length - 1];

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

  // ==================== TAB 4：AI 參謀 ====================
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

  function ensureDeid(evalRes, loyverseStats) {
    const raw = window.BerryAI.buildRawProposalContext(
      evalRes.calibratedBoss,
      evalRes.plan,
      loyverseStats,
      {
        question: "本週有大雨與元旦連假，滯留熟果該怎麼分流最省耗損？",
        goal: "降低報廢優先，同時守住毛利",
        constraint: `今日收成 ${state.dailyInput.harvestJin} 斤、奶昔 ${state.dailyInput.milkshakeCups} 杯、損耗 ${state.dailyInput.wasteJin} 斤`
      }
    );
    state.aiFlow.deidResult = window.BerryAI.deidentifyText(
      raw, state.bossParams, state.aiFlow.fuzzIndirect
    );
  }

  function renderAI(evalRes, loyverseStats) {
    if (!state.aiFlow.deidResult) ensureDeid(evalRes, loyverseStats);
    const deid = state.aiFlow.deidResult;

    document.getElementById("pane-raw-context").textContent = deid.rawText;
    document.getElementById("pane-masked-context").innerHTML = highlightMasked(
      deid.maskedText, deid.remainingClues
    );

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

    const sec = document.getElementById("ai-result-section");
    if (state.aiFlow.adviceResult) {
      sec.style.display = "flex";
      const adv = state.aiFlow.adviceResult;
      document.getElementById("ai-model-tag").textContent = adv.mode === "simulation" ? "離線推演" : adv.modelLabel;

      document.getElementById("ai-options-grid").innerHTML = adv.options.map(o => `
        <div class="opt-card ${o.recommended ? "rec" : ""}">
          <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
            <strong style="font-size:15px;">${esc(o.title.split("（")[0])}</strong>
            <span class="pill ${o.recommended ? "pill-good" : "pill-soft"}">${esc(o.tag || "")}</span>
          </div>
          <div style="font-size:14px;">${formatRestored(o.restoredSummary || o.summary)}</div>
          <div style="font-size:13px; font-weight:900; margin-top:auto;">
            報廢：${esc(o.estWaste)} ｜ 收益：${esc(o.estNetGain)}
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
          renderAI(evalRes, loyverseStats);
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

  // ==================== TAB 5：驗證與設定 ====================
  function renderValidation(evalRes) {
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

    document.getElementById("cfg-ai-provider").value = state.aiConfig.provider;
    document.getElementById("cfg-gemini-key").value = state.aiConfig.geminiApiKey;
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
      state.aiFlow.deidResult = null;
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

    // 開店前 / 開店後 快速切換
    document.getElementById("btn-phase-before").addEventListener("click", () => switchTab("overview"));
    document.getElementById("btn-phase-after").addEventListener("click", () => {
      switchTab(state.activeTab === "overview" ? "input6" : state.activeTab);
    });

    // 手機「更多」抽屜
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
    document.getElementById("btn-goto-ai").addEventListener("click", () => {
      state.aiFlow.deidResult = null;
      switchTab("ai");
    });

    document.getElementById("btn-save-6").addEventListener("click", () => {
      state.dailyInput = {
        harvestJin: Math.max(1, Number(document.getElementById("in-harvest").value) || 0),
        bookedVisitors: Math.max(0, Number(document.getElementById("in-booked").value) || 0),
        walkinVisitors: Math.max(0, Number(document.getElementById("in-walkin").value) || 0),
        factoryJin: Math.max(0, Number(document.getElementById("in-factory").value) || 0),
        milkshakeCups: Math.max(0, Number(document.getElementById("in-milkshake").value) || 0),
        wasteJin: Math.max(0, Number(document.getElementById("in-waste").value) || 0)
      };
      state.aiFlow.deidResult = null;
      saveState();
      switchTab("overview");
      showToast("已存檔並更新「開店前今日結論」與「週報分析」！");
    });

    document.getElementById("btn-reset-6").addEventListener("click", () => {
      state.dailyInput = clone(window.BerryData.DEFAULT_DAILY_INPUT);
      saveState();
      renderAll();
      showToast("已還原範例數值");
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
        showToast(`已匯入 ${res.records.length} 筆 Loyverse 紀錄！`);
      };
      reader.readAsText(file, "UTF-8");
      e.target.value = "";
    });

    document.getElementById("btn-check-order").addEventListener("click", () => {
      const { evalRes } = getComputed();
      const idx = Number(document.getElementById("order-check-day").value);
      const qty = Math.max(1, Number(document.getElementById("order-check-qty").value) || 0);
      const chk = window.BerryEngine.checkOrderInterception(evalRes.plan.dailyPlans, idx, qty);
      const box = document.getElementById("order-check-result");
      box.innerHTML = `
        <div class="soft-block" style="background:${chk.allowed ? "var(--goodbg)" : "var(--badbg)"}; color:${chk.allowed ? "var(--good)" : "var(--bad)"}; font-weight:900; font-size:14px; display:flex; align-items:flex-start; gap:8px;">
          ${ic(chk.allowed ? "check" : "stop", 18)}
          <span>${esc(chk.message)}</span>
        </div>
      `;
    });

    document.getElementById("btn-toggle-fuzz").addEventListener("click", () => {
      const { loyverseStats, evalRes } = getComputed();
      state.aiFlow.fuzzIndirect = !state.aiFlow.fuzzIndirect;
      ensureDeid(evalRes, loyverseStats);
      renderAI(evalRes, loyverseStats);
    });

    document.getElementById("chk-boss-approve").addEventListener("change", (e) => {
      document.getElementById("btn-call-ai").disabled = !e.target.checked;
    });

    document.getElementById("btn-call-ai").addEventListener("click", async () => {
      const btn = document.getElementById("btn-call-ai");
      btn.disabled = true;
      btn.innerHTML = `${ic("sync", 18)}<span>AI 分析與本機還原中…</span>`;
      const { loyverseStats, evalRes } = getComputed();
      if (!state.aiFlow.deidResult) ensureDeid(evalRes, loyverseStats);
      state.aiFlow.adviceResult = await window.BerryAI.callLiveAI(
        state.aiConfig, state.aiFlow.deidResult,
        { planResult: evalRes.plan, bossParams: evalRes.calibratedBoss, loyverseStats }
      );
      btn.innerHTML = `${ic("bot", 18)}<span>送出問 AI 風險與方案</span>`;
      btn.disabled = false;
      renderAI(evalRes, loyverseStats);
      showToast("AI 回覆已完成，代號已於本機還原！");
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

    document.getElementById("btn-save-ai-cfg").addEventListener("click", () => {
      state.aiConfig.provider = document.getElementById("cfg-ai-provider").value;
      state.aiConfig.geminiApiKey = document.getElementById("cfg-gemini-key").value.trim();
      saveState();
      renderAll();
      showToast("設定已儲存，驗證數據已更新！");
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
    const { loyverseStats, evalRes } = getComputed();
    state.aiFlow.fuzzIndirect = true;
    ensureDeid(evalRes, loyverseStats);
    state.aiFlow.adviceResult = window.BerryAI.generateSimulatedAdvice(
      evalRes.plan, evalRes.calibratedBoss, loyverseStats, state.aiFlow.deidResult
    );
    state.aiFlow.adviceResult.blindspots[0].status = "todo";
    state.aiFlow.adviceResult.blindspots[1].status = "todo";
    state.aiFlow.adviceResult.blindspots[2].status = "accept";
    document.getElementById("chk-boss-approve").checked = true;
    document.getElementById("btn-call-ai").disabled = false;
  }

  renderAll();
})();
