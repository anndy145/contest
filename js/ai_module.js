// 莓煩惱 BerryGuard — AI 影子決策（財務／營運／行銷三角色、去識別化對照、風險三橫條、嚴格 JSON 解析）
window.BerryAI = (function () {
  // 1. 建立去識別化前後對照（僅留存 A 草莓園匿名代稱，遮蔽庫存與實際單價為級距）
  function buildDeidPair(decisionRes, weatherData, freezerStock, params) {
    const rainPct = Math.round((weatherData.rainProb || 0) * 100);
    const rawText = [
      `園區：A 草莓園（全園 ${params.plants} 株）`,
      `雨前熟果：${decisionRes.beforeRain} 斤｜建議先採：${decisionRes.pick} 斤`,
      `分配：販售 ${decisionRes.toSell} 斤／冷凍 ${decisionRes.toFreeze} 斤／留樹 ${decisionRes.stay} 斤`,
      `目標雨日：雨量 ${weatherData.rainMm} 毫米、降雨機率 ${rainPct}%`,
      `冷凍庫存：${freezerStock} 斤（上限 ${params.freezerCap} 斤）`,
      `售價基準：現場 ${params.pricePick} 元／預售 ${params.priceEarly} 元／冷凍 ${params.priceFrozen} 元`
    ].join("\n");

    const freezeRatio = Math.round((freezerStock / Math.max(1, params.freezerCap)) * 100);
    const pickRatio = decisionRes.beforeRain > 0
      ? Math.round((decisionRes.pick / decisionRes.beforeRain) * 100)
      : 0;

    const maskedText = [
      `園區：[匿名農園_A]（規模：[中型觀光果園]）`,
      `雨前熟果：[熟果基準 100%]｜建議先採：[佔熟果 ${pickRatio}%]`,
      `分配：販售 ${decisionRes.toSell} 斤／冷凍 ${decisionRes.toFreeze} 斤／留樹 ${decisionRes.stay} 斤`,
      `目標雨日：雨量 ${weatherData.rainMm} 毫米、降雨機率 ${rainPct}%`,
      `冷凍庫存：[已使用 ${freezeRatio}%]（上限 [標準冷凍空間]）`,
      `售價基準：[現場 1.00x]／[預售 ${(params.priceEarly / params.pricePick).toFixed(2)}x]／[冷凍 ${(params.priceFrozen / params.pricePick).toFixed(2)}x]`
    ].join("\n");

    return { rawText, maskedText };
  }

  // 2. 計算三大風險指標（0–100）：雨損、賣不完、人力
  function computeRiskBars(decisionRes, weatherData, freezerStock, params) {
    const rainPct = Math.round((weatherData.rainProb || 0) * 100);
    const rainRisk = decisionRes.rainHit
      ? Math.min(100, Math.round(rainPct * 0.85 + (decisionRes.stay / Math.max(1, decisionRes.beforeRain)) * 30))
      : Math.min(45, Math.round(rainPct * 0.4));

    const sellRisk = decisionRes.toSell > 0
      ? Math.min(100, Math.round(25 + (decisionRes.toSell / 25) * 45 + (decisionRes.askGroupBuy ? 20 : 0)))
      : Math.min(100, Math.round(20 + ((freezerStock + decisionRes.toFreeze) / Math.max(1, params.freezerCap)) * 45));

    const laborRisk = Math.min(100, Math.round((decisionRes.pick / Math.max(1, params.laborCap)) * 100));

    const levelOf = v => (v >= 70 ? "高" : (v >= 40 ? "中" : "低"));
    return [
      { key: "rain",  label: "雨損",   score: rainRisk,  level: levelOf(rainRisk) },
      { key: "unsell", label: "賣不完", score: sellRisk,  level: levelOf(sellRisk) },
      { key: "labor", label: "人力",   score: laborRisk, level: levelOf(laborRisk) }
    ];
  }

  // 3. 離線示範三角色規則（無 API Key 或解析失敗時使用，並明確標示「離線示範」）
  function generateOfflineRoles(decisionRes, weatherData, freezerStock, params) {
    const rainPct = Math.round((weatherData.rainProb || 0) * 100);
    const afterFreeze = Math.round((freezerStock + decisionRes.toFreeze) * 10) / 10;
    const freezePct = Math.round((afterFreeze / Math.max(1, params.freezerCap)) * 100);
    const laborPct = Math.round((decisionRes.pick / Math.max(1, params.laborCap)) * 100);

    const finStance = decisionRes.rainHit && (decisionRes.threshold === null || rainPct >= decisionRes.threshold)
      ? "支持"
      : (decisionRes.rainHit ? "保留" : "支持");
    const finReason = decisionRes.rainHit
      ? (finStance === "支持" ? "雨損高於折價，先採較划算" : "降雨未過門檻，先採易少賺")
      : "只採必剩果，維持最高單價";

    const opsStance = laborPct > 80 || freezePct > 85 ? "保留" : "支持";
    const opsReason = laborPct > 80
      ? `採 ${decisionRes.pick} 斤近人力上限`
      : (freezePct > 85 ? `冷凍將達 ${freezePct}%，空間偏緊` : `一人可負擔，冷凍剩餘充足`);

    const mktStance = decisionRes.askGroupBuy
      ? "保留"
      : (decisionRes.toSell > 0 ? "支持" : "反對");
    const mktReason = decisionRes.askGroupBuy
      ? "冷凍不足，需先問團購去化"
      : (decisionRes.toSell > 0 ? `可先釋出 ${decisionRes.toSell} 斤雨前預售` : "今日無預售額度，僅做冷凍");

    return {
      isOfflineDemo: true,
      modelLabel: "離線示範",
      fallbackNotice: "",
      roles: [
        {
          role: "財務",
          icon: "roleFinance",
          stance: finStance,
          reason: finReason.slice(0, 20),
          pro: `估計丟棄可從 ${decisionRes.wasteIfNot} 斤降為 ${decisionRes.wasteIfPick} 斤。`,
          con: "提前販售與冷凍單價低於現場採果。",
          risk: "若明天未下雨，提前折價會減少毛利。"
        },
        {
          role: "營運",
          icon: "roleOps",
          stance: opsStance,
          reason: opsReason.slice(0, 20),
          pro: `採收 ${decisionRes.pick} 斤仍在 ${params.laborCap} 斤上限內。`,
          con: `冷凍放入 ${decisionRes.toFreeze} 斤後庫存達 ${afterFreeze} 斤。`,
          risk: "平日僅 1 人顧園，搶收與分裝時間緊湊。"
        },
        {
          role: "行銷",
          icon: "roleMkt",
          stance: mktStance,
          reason: mktReason.slice(0, 20),
          pro: decisionRes.toSell > 0 ? "可用雨前鮮採名義快速聯絡熟客。" : "不削價促銷，守住現場採果價格。",
          con: decisionRes.toSell > 0 ? "須在今日下午前完成取貨確認。" : "熟客雨天前沒有額外購買選項。",
          risk: decisionRes.toSell > 0 ? "若預售未賣完，隔天須全數轉冷凍。" : "剩餘熟果若連續降雨將拉高耗損。"
        }
      ]
    };
  }

  // 4. 呼叫外部／本機 AI（要求嚴格回傳 JSON 陣列，解析失敗自動回退離線示範並提示）
  async function callShadowAI(config, maskedText, fallbackArgs) {
    const offline = generateOfflineRoles(
      fallbackArgs.decisionRes,
      fallbackArgs.weatherData,
      fallbackArgs.freezerStock,
      fallbackArgs.params
    );

    if (!config || config.provider === "simulation") {
      return offline;
    }

    const prompt = [
      "你是草莓園決策審查團，請由財務、營運、行銷三個角色評估以下【已去識別化】資料。",
      '嚴格只回傳 JSON 陣列（不要加 markdown 圍欄與多餘文字）：[{"role":"財務","stance":"支持|保留|反對","reason":"20字內","pro":"一句","con":"一句","risk":"一句"}]',
      "三個 role 必須依序為：財務、營運、行銷；stance 只能是 支持、保留 或 反對；reason 不可超過 20 字。",
      "\n【去識別化資料】\n" + maskedText
    ].join("\n");

    try {
      let textOutput = "";
      let label = "";

      if (config.provider === "gemini") {
        if (!config.geminiApiKey) return offline;
        const model = config.geminiModel || "gemini-2.5-flash";
        label = `Gemini (${model})`;
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
        const resp = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.3, responseMimeType: "application/json" }
          })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        textOutput = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
      } else if (config.provider === "openai" || config.provider === "custom_openai") {
        const isCustom = config.provider === "custom_openai";
        const key = isCustom ? config.customApiKey : config.openaiApiKey;
        if (!key) return offline;
        const base = isCustom
          ? (config.customBaseUrl || "https://openrouter.ai/api/v1").replace(/\/$/, "")
          : "https://api.openai.com/v1";
        const model = isCustom ? (config.customModel || "openai/gpt-4o-mini") : (config.openaiModel || "gpt-4o-mini");
        label = isCustom ? `自訂 API (${model})` : `OpenAI (${model})`;
        const resp = await fetch(`${base}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
          body: JSON.stringify({ model, temperature: 0.3, messages: [{ role: "user", content: prompt }] })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        textOutput = data.choices?.[0]?.message?.content || "";
      } else if (config.provider === "claude") {
        if (!config.claudeApiKey) return offline;
        const model = config.claudeModel || "claude-sonnet-4-20250514";
        label = `Claude (${model})`;
        const resp = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": config.claudeApiKey,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true"
          },
          body: JSON.stringify({ model, max_tokens: 900, messages: [{ role: "user", content: prompt }] })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        textOutput = data.content?.[0]?.text || "";
      } else if (config.provider === "ollama") {
        const base = (config.ollamaUrl || "http://localhost:11434").replace(/\/$/, "");
        const model = config.ollamaModel || "llama3.1:8b";
        label = `Ollama (${model})`;
        const resp = await fetch(`${base}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, prompt, stream: false })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        textOutput = data.response || "";
      } else {
        return offline;
      }

      const cleaned = textOutput.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
      const parsed = JSON.parse(cleaned);
      if (!Array.isArray(parsed) || parsed.length < 3) {
        throw new Error("回傳格式不符");
      }

      const iconMap = { "財務": "roleFinance", "營運": "roleOps", "行銷": "roleMkt" };
      const validStances = ["支持", "保留", "反對"];
      const roles = parsed.slice(0, 3).map((r, i) => {
        const roleName = r.role || ["財務", "營運", "行銷"][i];
        return {
          role: roleName,
          icon: iconMap[roleName] || "roleOps",
          stance: validStances.includes(r.stance) ? r.stance : "保留",
          reason: String(r.reason || "").slice(0, 20),
          pro: String(r.pro || ""),
          con: String(r.con || ""),
          risk: String(r.risk || "")
        };
      });

      return { isOfflineDemo: false, modelLabel: label, fallbackNotice: "", roles };
    } catch (err) {
      offline.fallbackNotice = `AI 解析失敗（${err.message}），已改用離線示範`;
      return offline;
    }
  }

  return {
    buildDeidPair,
    computeRiskBars,
    generateOfflineRoles,
    callShadowAI
  };
})();
