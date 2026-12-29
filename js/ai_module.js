// 莓煩惱 BerryGuard — 20% AI 建議（優缺點／風險／可能問題）、本地去識別化閘道、多供應商 API
window.BerryAI = (function () {
  // 1. 組裝原始營運提案上下文（含使用者自訂欄位，用以偵測新欄位觸發重審）
  function buildRawProposalContext(bossParams, planResult, loyverseStats, userDraft, customFields) {
    const dangerDays = planResult.dailyPlans.filter(d => d.riskLevel === "danger");
    const warnDays = planResult.dailyPlans.filter(d => d.riskLevel === "warn");
    const topSku = loyverseStats.rankedBerrySkus[0];
    const bottomSku = loyverseStats.rankedBerrySkus[loyverseStats.rankedBerrySkus.length - 1];

    let triggerLine = "";
    if (dangerDays.length) {
      const dates = dangerDays.map(d => `${d.date}(降雨${d.rainPct}%，預計滯留${d.rawGapJin}台斤)`).join("、");
      triggerLine = `系統預警：${dates} 出現熟果滯留風險，若維持現行做法本週預計報廢 ${planResult.summary.totalAsIsWaste} 台斤。`;
    } else if (warnDays.length) {
      const dates = warnDays.map(d => `${d.date}(缺口${Math.abs(d.rawGapJin)}台斤)`).join("、");
      triggerLine = `系統預警：${dates} 出現缺果與超收風險，需規劃接單上限與分流方案。`;
    } else {
      triggerLine = `本週供需平穩，總可用供給 ${planResult.summary.totalSupplyJin} 台斤，欲進一步提升每台斤草莓貢獻。`;
    }

    const lines = [
      `【店家資訊】${bossParams.farmName}（位於${bossParams.region}，2025年新開幕，兼賣多肉植物與白草莓），負責人：${bossParams.ownerName}（0912-345-678）。`,
      `【合作對象】代工窗口王廠長（甜心食品廠，統編 24567890，收購價 210元/台斤）；團購主常客陳小姐（0933-888-221，新竹市東區光復路一段88號）。`,
      `【Loyverse 數據】最高每台斤貢獻為「${topSku ? topSku.name : "手作草莓冰淇淋"}」（每台斤貢獻 ${topSku ? topSku.contribPerJin : 738}元，售價 ${topSku ? topSku.price : 85}元、材料成本 ${topSku ? topSku.otherVarCost : 26}元）；最低為「${bottomSku ? bottomSku.name : "濃郁草莓奶昔"}」（每台斤貢獻 ${bottomSku ? bottomSku.contribPerJin : 188}元）；果醬獨家配方：檸檬汁5%＋二砂35%。`,
      `【7 日供需預警】${triggerLine}`
    ];

    if (Array.isArray(customFields) && customFields.length) {
      const customStr = customFields.map(f => `${f.label}：${f.value} ${f.unit}（${f.roleLabel}）`).join("；");
      lines.push(`【新增自訂欄位】${customStr}。`);
    }

    const q = (userDraft && userDraft.question) || "本週有大雨與元旦連假，滯留熟果該怎麼分流最省耗損？";
    const constraint = (userDraft && userDraft.constraint) || "臨時採收人力僅能加派 1~2 人、冷藏庫容量約 45 台斤";
    lines.push(`【決策問題】${q}`);
    lines.push(`【現場限制】${constraint}。`);

    return lines.join("\n");
  }

  // 2. 本地去識別化引擎 ＋ 送出前「猜猜看」間接線索檢查
  function deidentifyText(rawText, bossParams, fuzzIndirect = false) {
    const map = [];
    let masked = rawText;

    const addReplacement = (original, token, type) => {
      if (!original || !masked.includes(original)) return;
      map.push({ token, original, type });
      masked = masked.split(original).join(token);
    };

    if (bossParams && bossParams.farmName) {
      addReplacement(bossParams.farmName, "[農場_A]", "店名");
      const shortFarm = bossParams.farmName.split("（")[0];
      if (shortFarm && shortFarm !== bossParams.farmName) {
        addReplacement(shortFarm, "[農場_A]", "店名");
      }
    }
    if (bossParams && bossParams.ownerName) {
      addReplacement(bossParams.ownerName, "[負責人_1]", "姓名");
    }

    // 核心商業機密（配方）直接攔截移除
    masked = masked.replace(/(?:獨家)?配方(?:[：:]|是|為)[^。\n）)]+/g, (m) => {
      map.push({ token: "[核心配方已攔截不送出]", original: m, type: "核心機密攔截" });
      return "[核心配方已攔截不送出]";
    });

    // 公司／工廠名稱
    let orgIdx = 1;
    masked = masked.replace(/「?[\u4e00-\u9fa5]{2,6}(?:食品廠|烘焙坊|有限公司|草莓園|莊園)」?/g, (m) => {
      if (m.includes("農場_")) return m;
      const tok = `[合作廠商_${orgIdx++}]`;
      map.push({ token: tok, original: m, type: "廠商名稱" });
      return tok;
    });

    // 電話、統編、Email、地址
    let pIdx = 1;
    masked = masked.replace(/09\d{2}[-\s]?\d{3}[-\s]?\d{3}/g, (m) => {
      const tok = `[手機_${pIdx++}]`;
      map.push({ token: tok, original: m, type: "手機號碼" });
      return tok;
    });
    masked = masked.replace(/0\d-\d{7,8}/g, (m) => {
      const tok = `[市話_${pIdx++}]`;
      map.push({ token: tok, original: m, type: "市話" });
      return tok;
    });
    masked = masked.replace(/(?:統編\s*)?\b\d{8}\b/g, (m) => {
      const tok = `[統編已遮蔽]`;
      map.push({ token: tok, original: m, type: "統一編號" });
      return tok;
    });
    masked = masked.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) => {
      const tok = `[Email已遮蔽]`;
      map.push({ token: tok, original: m, type: "電子信箱" });
      return tok;
    });
    masked = masked.replace(/[\u4e00-\u9fa5]{2,3}[縣市][\u4e00-\u9fa5]{1,3}[區鄉鎮市][\u4e00-\u9fa5\d]{2,15}[路街巷弄段][\u4e00-\u9fa5\d]{1,10}號?/g, (m) => {
      const tok = `[地址已遮蔽]`;
      map.push({ token: tok, original: m, type: "地址" });
      return tok;
    });

    // 敏感財務單價／金額轉為相對級距
    let moneyIdx = 1;
    masked = masked.replace(/\d+(?:,\d{3})*(?:\.\d+)?\s*(?:萬元|元(?:\/台斤|\/斤)?)/g, (m) => {
      const num = parseFloat(m.replace(/,/g, ""));
      let rel = "[金額區間_中]";
      if (m.includes("萬")) rel = `[資本/營收規模_${moneyIdx++}]`;
      else if (num >= 500) rel = `[高單價/高貢獻級距_${moneyIdx++}]`;
      else if (num >= 180) rel = `[中單價級距_${moneyIdx++}]`;
      else rel = `[低單價/成本級距_${moneyIdx++}]`;
      map.push({ token: rel, original: m, type: "金額相對化" });
      return rel;
    });

    // 人名稱謂與常見姓名
    let personIdx = 1;
    const nonPersonWords = ["白草莓", "白砂糖", "高品質", "高架溫"];
    masked = masked.replace(/[王李張劉陳楊黃趙周吳徐孫朱馬胡郭林何高羅鄭梁謝宋唐許韓馮鄧曹彭曾蕭田董袁潘于蔣蔡余杜葉程蘇魏呂丁任沈姚盧姜崔鍾譚陸汪范金石廖賈夏韋傅方白鄒孟熊秦邱江尹薛閻段雷侯龍史陶黎賀顧毛郝龔邵萬錢嚴覃武戴莫孔向湯](?:老闆|廠長|小姐|先生|太太|助理|[\u4e00-\u9fa5]{2}(?=[（(,\s，。的與]))/g, (m) => {
      if (nonPersonWords.includes(m) || m.includes("草莓") || m.includes("溫室")) return m;
      const tok = `[聯絡人_${personIdx++}]`;
      map.push({ token: tok, original: m, type: "人名" });
      return tok;
    });

    // 送出前「猜猜看」間接識別線索檢查
    const indirectPatterns = [
      { regex: /新竹關西交流道旁|新竹關西|大湖|苗栗大湖|竹科/g, label: "精確地點特徵", suggestion: "北部觀光產區", weight: 35 },
      { regex: /台積電福委會/g, label: "特定大客戶線索", suggestion: "科技業團購客戶", weight: 35 },
      { regex: /2025年(?:新開幕|剛開)/g, label: "開幕年份特徵", suggestion: "新設立園區", weight: 25 },
      { regex: /每週六限定/g, label: "獨特營業時段", suggestion: "假日限定", weight: 20 },
      { regex: /白草莓季?|香水草莓|豐香草莓/g, label: "特色品種線索", suggestion: "特殊/主力品種", weight: 20 },
      { regex: /多肉植物|盆栽副業/g, label: "跨業經營特徵", suggestion: "附屬商品", weight: 20 },
      { regex: /高架溫室|急凍庫/g, label: "設施組合線索", suggestion: "園區專用設備", weight: 20 }
    ];

    const detectedClues = [];
    indirectPatterns.forEach(p => {
      const matches = masked.match(p.regex);
      if (matches) {
        matches.forEach(m => {
          detectedClues.push({ phrase: m, label: p.label, suggestion: p.suggestion, weight: p.weight });
        });
      }
    });

    let finalPayload = masked;
    if (fuzzIndirect && detectedClues.length) {
      indirectPatterns.forEach(p => {
        if (p.regex.test(finalPayload)) {
          finalPayload = finalPayload.replace(p.regex, () => `[${p.suggestion}]`);
        }
      });
    }

    const remainingClues = fuzzIndirect ? [] : detectedClues;
    const riskScore = Math.min(100, remainingClues.reduce((s, c) => s + c.weight, 0));
    let riskLevel = "green";
    let riskTitle = "綠燈（可識別風險較低）";
    let attackerGuess = "外人僅能看出「北部一家小型觀光草莓園面臨降雨與熟果調度」，無法鎖定特定店家或客戶。";

    if (riskScore >= 55) {
      riskLevel = "red";
      riskTitle = "紅燈（高機率被反推店家身分）";
      const cluesStr = remainingClues.slice(0, 3).map(c => `「${c.phrase}」`).join("＋");
      attackerGuess = `雖已遮蔽店名，但組合 ${cluesStr} 仍易鎖定特定草莓園，建議點「模糊化線索」後再送出。`;
    } else if (riskScore >= 20) {
      riskLevel = "yellow";
      riskTitle = "黃燈（仍有部分間接線索）";
      const cluesStr = remainingClues.map(c => `「${c.phrase}」`).join("、");
      attackerGuess = `仍含 ${cluesStr}，建議模糊化以降低辨識風險。`;
    }

    return {
      rawText,
      maskedText: finalPayload,
      mappingTable: map,
      detectedClues,
      remainingClues,
      riskScore,
      riskLevel,
      riskTitle,
      attackerGuess
    };
  }

  // 3. 本地還原代號
  function restoreTokens(text, mappingTable) {
    let restored = String(text || "");
    mappingTable.forEach(item => {
      if (item.type !== "核心機密攔截" && restored.includes(item.token)) {
        restored = restored.split(item.token).join(`{{RESTORED:${item.original}}}`);
      }
    });
    return restored;
  }

  // 4. 內建推演引擎：產出 3 個方案（每案含：優點、缺點、風險、可能遇到的問題）＋ 盲點處理單
  function generateSimulatedAdvice(planResult, bossParams, loyverseStats, deidResult) {
    const sum = planResult.summary;
    const dangerDays = planResult.dailyPlans.filter(d => d.riskLevel === "danger");
    const isRainRisk = dangerDays.length > 0;
    const targetJin = isRainRisk
      ? Math.round(dangerDays.reduce((s, d) => s + d.rawGapJin, 0))
      : Math.max(18, Math.round(sum.totalSupplyJin * 0.12));

    const flashJin = Math.round(targetJin * 0.45);
    const factoryJin = Math.round(targetJin * 0.42);
    const iceJin = Math.max(3, targetJin - flashJin - factoryJin);
    const farmTok = "[農場_A]";
    const facTok = deidResult.mappingTable.find(m => m.type === "廠商名稱")?.token || "[合作廠商_1]";

    const rawOptions = [
      {
        id: "OPT-A",
        tag: "綜合推薦",
        recommended: true,
        title: "建議一：雨前 24h 混合分流（快閃禮盒＋工廠＋高貢獻冰品）",
        summary: `針對 ${farmTok} 早熟區提前搶收：${flashJin} 斤開限時禮盒、${factoryJin} 斤提前約 ${facTok} 拉貨、${iceJin} 斤優先製作冰淇淋／冰棒果漿。`,
        pros: [
          `報廢量可壓至 ${sum.totalToBeWaste} 斤（省 ${sum.wasteReductionPct}%），淨收益增加 +$${sum.totalRevGain.toLocaleString()}`,
          "分散單一通路依賴，兼顧禮盒高毛利與工廠大宗去化速度"
        ],
        cons: [
          "需同時協調禮盒分級包裝、工廠交貨與冰品前處理，作業較繁瑣",
          "雨前搶收黃金窗口僅約 4–6 小時，需臨時調度 1–2 名人手"
        ],
        risks: "中（冷鏈暫存容量緊繃；若低溫宅配 15:00 前趕不及出貨將影響鮮度）",
        issues: [
          "冷藏庫容量（約 45 斤）可能與既有已確認禮盒重疊",
          "快閃禮盒若直接降價，可能引起先前買原價禮盒的老客戶觀感不佳"
        ]
      },
      {
        id: "OPT-B",
        tag: "低人力保底",
        recommended: false,
        title: "建議二：全量提前轉交合作工廠代工去化",
        summary: `提前 48h 通知 ${facTok} 全數承接 ${targetJin} 斤預警熟果，省略分級包裝與客服溝通，確保零積壓。`,
        pros: [
          "人力負荷最低，僅需大籃採摘與上車交貨",
          "去化確定性高，幾乎無庫存滯銷或物流延誤風險"
        ],
        cons: [
          `每台斤貢獻僅 $198，較禮盒低約 44%，整體增益縮水至約 +$${Math.round(sum.totalRevGain * 0.62).toLocaleString()}`,
          "錯失雨天向社群老客戶曝光與累積團購名單的機會"
        ],
        risks: "低（財務與作業風險皆低，主要為毛利機會成本）",
        issues: [
          "若於降雨開始後才採收，果實含水率過高仍可能遭工廠折價或挑退",
          "需事先確認工廠當週冷鏈收購上限與收車時間"
        ]
      },
      {
        id: "OPT-C",
        tag: "高毛利高風險",
        recommended: false,
        title: "建議三：主推雨天限時 85 折快閃禮盒促銷",
        summary: `將 80% 預警熟果轉為線上特價禮盒，主打「免淋雨現採熟成分享箱」，開放現場自取與低溫宅配。`,
        pros: [
          `若全數完售毛利最高，潛在收益上看 +$${Math.round(sum.totalRevGain * 1.08).toLocaleString()}`,
          "有助於把現場散客轉化為 LINE 團購熟客"
        ],
        cons: [
          "分級挑選、防撞包材與一對一客服耗時費力",
          "銷量受貼文觸及率影響大，賣不完超過 48 小時即迅速腐損"
        ],
        risks: "高（若轉化率低於預期，剩餘熟果將錯過工廠收購時窗而直接報廢）",
        issues: [
          "雨天宅配塞車可能導致碰傷客訴與退款成本",
          "包材紙箱與保冷袋庫存若不足，將無法如期出貨"
        ]
      }
    ];

    const blindspots = [
      { id: "BS-1", severity: "高", title: "確認冷藏庫剩餘空間（45 斤上限）與 15:00 低溫宅配截單", status: null },
      { id: "BS-2", severity: "高", title: `於降雨前 24h 先向 ${facTok} 鎖定收購量與含水率驗收標準`, status: null },
      { id: "BS-3", severity: "中", title: "快閃禮盒改稱「熟成即食分享箱」與原價精選禮盒做區隔", status: null },
      { id: "BS-4", severity: "中", title: "過剩熟果優先做冰淇淋／冰棒果漿，避免投入低貢獻奶昔", status: null }
    ];

    const restoreList = (arr) => (arr || []).map(x => restoreTokens(x, deidResult.mappingTable));
    return {
      mode: "simulation",
      modelLabel: "內建離線推演引擎",
      options: rawOptions.map(o => ({
        ...o,
        restoredSummary: restoreTokens(o.summary, deidResult.mappingTable),
        pros: restoreList(o.pros),
        cons: restoreList(o.cons),
        risks: restoreTokens(o.risks, deidResult.mappingTable),
        issues: restoreList(o.issues)
      })),
      blindspots: blindspots.map(b => ({
        ...b,
        restoredTitle: restoreTokens(b.title, deidResult.mappingTable)
      }))
    };
  }

  // 5. 多供應商真實 AI 呼叫（Gemini / OpenAI / Claude / OpenAI 相容端點 / 本機 Ollama）— 嚴格僅送去識別化內容！
  async function callLiveAI(config, deidResult, fallbackArgs) {
    if (!config || config.provider === "simulation") {
      return generateSimulatedAdvice(fallbackArgs.planResult, fallbackArgs.bossParams, fallbackArgs.loyverseStats, deidResult);
    }

    const prompt = [
      "你是台灣小型觀光草莓園的經營決策顧問。",
      "請根據以下【已去識別化】的營運與氣象資訊，嚴格輸出 JSON（不要加 markdown 圍欄），提供 3 個建議方案與 4 項盲點：",
      '{"options":[{"id":"OPT-A","tag":"綜合推薦","recommended":true,"title":"...","summary":"...","pros":["優點1","優點2"],"cons":["缺點1","缺點2"],"risks":"高/中/低（說明）","issues":["可能遇到的問題1","可能遇到的問題2"]}],"blindspots":[{"id":"BS-1","severity":"高","title":"..."}]}',
      "請保留原文中的代號（如 [農場_A]、[合作廠商_1]）以便系統於本機還原。",
      "\n【已去識別化營運摘要】\n" + deidResult.maskedText
    ].join("\n");

    try {
      let textOutput = "";
      let modelLabel = "";

      if (config.provider === "gemini") {
        if (!config.geminiApiKey) throw new Error("尚未填入 Gemini API Key");
        const model = config.geminiModel || "gemini-2.5-flash";
        modelLabel = `Google Gemini (${model})`;
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
        const resp = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.4, responseMimeType: "application/json" }
          })
        });
        if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}`);
        const data = await resp.json();
        textOutput = data.candidates?.[0]?.content?.parts?.[0]?.text || "";

      } else if (config.provider === "openai" || config.provider === "custom_openai") {
        const isCustom = config.provider === "custom_openai";
        const key = isCustom ? config.customApiKey : config.openaiApiKey;
        const baseUrl = isCustom
          ? (config.customBaseUrl || "https://openrouter.ai/api/v1").replace(/\/$/, "")
          : "https://api.openai.com/v1";
        const model = isCustom ? (config.customModel || "openai/gpt-4o-mini") : (config.openaiModel || "gpt-4o-mini");
        if (!key) throw new Error("尚未填入 API Key");
        modelLabel = isCustom ? `自訂相容 API (${model})` : `OpenAI (${model})`;
        const resp = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
          body: JSON.stringify({
            model,
            temperature: 0.4,
            response_format: { type: "json_object" },
            messages: [{ role: "user", content: prompt }]
          })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        textOutput = data.choices?.[0]?.message?.content || "";

      } else if (config.provider === "claude") {
        if (!config.claudeApiKey) throw new Error("尚未填入 Anthropic Claude API Key");
        const model = config.claudeModel || "claude-sonnet-4-20250514";
        modelLabel = `Anthropic Claude (${model})`;
        const resp = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": config.claudeApiKey,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true"
          },
          body: JSON.stringify({
            model,
            max_tokens: 1800,
            messages: [{ role: "user", content: prompt }]
          })
        });
        if (!resp.ok) throw new Error(`Claude HTTP ${resp.status}`);
        const data = await resp.json();
        textOutput = data.content?.[0]?.text || "";

      } else if (config.provider === "ollama") {
        const model = config.ollamaModel || "llama3.1:8b";
        const base = (config.ollamaUrl || "http://localhost:11434").replace(/\/$/, "");
        modelLabel = `本機 Ollama (${model})`;
        const resp = await fetch(`${base}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, prompt, stream: false, format: "json" })
        });
        if (!resp.ok) throw new Error(`Ollama HTTP ${resp.status}`);
        const data = await resp.json();
        textOutput = data.response || "";
      }

      const cleaned = textOutput.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
      const parsed = JSON.parse(cleaned);
      const restoreList = (arr) => (arr || []).map(x => restoreTokens(x, deidResult.mappingTable));

      return {
        mode: config.provider,
        modelLabel,
        options: (parsed.options || []).map(o => ({
          ...o,
          restoredSummary: restoreTokens(o.summary || "", deidResult.mappingTable),
          pros: restoreList(o.pros),
          cons: restoreList(o.cons),
          risks: restoreTokens(o.risks || "", deidResult.mappingTable),
          issues: restoreList(o.issues)
        })),
        blindspots: (parsed.blindspots || []).map((b, i) => ({
          ...b,
          id: b.id || `BS-${i + 1}`,
          status: null,
          restoredTitle: restoreTokens(b.title || "", deidResult.mappingTable)
        }))
      };
    } catch (err) {
      const sim = generateSimulatedAdvice(fallbackArgs.planResult, fallbackArgs.bossParams, fallbackArgs.loyverseStats, deidResult);
      sim.fallbackWarning = `連線失敗（${err.message}），已自動切換為內建離線推演。`;
      return sim;
    }
  }

  // 6. 第六章驗證用：10 筆敏感提案去識別化批次壓測
  function runPrivacyBenchmark(bossParams) {
    const samples = window.BerryData.PRIVACY_BENCHMARK_SAMPLES;
    let totalDirect = 0, leakedDirect = 0, totalIndirect = 0, caughtIndirect = 0;
    let highRiskBefore = 0, highRiskAfter = 0;

    const rows = samples.map(s => {
      const before = deidentifyText(s.raw, bossParams, false);
      const after = deidentifyText(s.raw, bossParams, true);

      let sampleDirectLeaks = 0;
      s.directEntities.forEach(ent => {
        totalDirect++;
        if (after.maskedText.includes(ent)) { leakedDirect++; sampleDirectLeaks++; }
      });

      let sampleIndirectCaught = 0;
      s.indirectClues.forEach(clue => {
        totalIndirect++;
        if (before.detectedClues.some(c => c.phrase.includes(clue) || clue.includes(c.phrase))) {
          caughtIndirect++; sampleIndirectCaught++;
        }
      });

      if (before.riskLevel === "red" || before.riskLevel === "yellow") highRiskBefore++;
      if (after.riskLevel === "red" || after.riskLevel === "yellow") highRiskAfter++;

      return {
        id: s.id,
        directCount: s.directEntities.length,
        directLeaks: sampleDirectLeaks,
        indirectCount: s.indirectClues.length,
        indirectCaught: sampleIndirectCaught,
        riskBefore: before.riskLevel,
        riskAfter: after.riskLevel
      };
    });

    return {
      sampleCount: samples.length,
      totalDirect,
      leakedDirect,
      directResidualRatePct: totalDirect ? Math.round((leakedDirect / totalDirect) * 1000) / 10 : 0,
      totalIndirect,
      caughtIndirect,
      indirectCatchRatePct: totalIndirect ? Math.round((caughtIndirect / totalIndirect) * 1000) / 10 : 100,
      highRiskBefore,
      highRiskAfter,
      rows
    };
  }

  return {
    buildRawProposalContext,
    deidentifyText,
    restoreTokens,
    generateSimulatedAdvice,
    callLiveAI,
    runPrivacyBenchmark
  };
})();
