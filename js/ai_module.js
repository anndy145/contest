// 莓煩惱 BerryGuard — 20% AI 影子參謀、本地去識別化閘道、送出前「猜猜看」洩漏檢查、雙模式 AI 呼叫
window.BerryAI = (function () {
  // 1. 根據 80% 引擎結果自動組裝「原始營運提案上下文」（含真實店名、數字與機密，用來展示去識別化價值）
  function buildRawProposalContext(bossParams, planResult, loyverseStats, userDraft) {
    const dangerDays = planResult.dailyPlans.filter(d => d.riskLevel === "danger");
    const warnDays = planResult.dailyPlans.filter(d => d.riskLevel === "warn");
    const topSku = loyverseStats.rankedBerrySkus[0];
    const bottomSku = loyverseStats.rankedBerrySkus[loyverseStats.rankedBerrySkus.length - 1];

    let triggerLine = "";
    if (dangerDays.length) {
      const dates = dangerDays.map(d => `${d.date}(降雨${d.rainPct}%，預計滯留${d.rawGapJin}台斤)`).join("、");
      triggerLine = `系統預警：${dates} 出現高度熟果滯留風險，若維持現行做法預計本週報廢 ${planResult.summary.totalAsIsWaste} 台斤。`;
    } else if (warnDays.length) {
      const dates = warnDays.map(d => `${d.date}(缺口${Math.abs(d.rawGapJin)}台斤)`).join("、");
      triggerLine = `系統預警：${dates} 出現缺果與超收風險，需規劃接單上限與分流方案。`;
    } else {
      triggerLine = `本週供需平穩，總可用供給 ${planResult.summary.totalSupplyJin} 台斤，欲評估進一步提升每台斤草莓貢獻。`;
    }

    const customQuestion = (userDraft && userDraft.question && userDraft.question.trim())
      ? userDraft.question.trim()
      : "針對本週降雨預警與滯留熟果，我該優先推「雨前搶收快閃禮盒」、提高「合作工廠代工鮮果」，還是轉做「園內冰品／草莓奶昔」？請評估各方案風險與忽略的盲點。";

    const goal = (userDraft && userDraft.goal) || "降低熟果報廢優先，同時守住毛利";
    const constraint = (userDraft && userDraft.constraint) || "臨時採收人力僅能加派 1~2 人、冷藏庫容量約 45 台斤";

    const rawText = [
      `【店家資訊】${bossParams.farmName}（位於${bossParams.region}，2025年新開幕，兼賣多肉植物與白草莓），負責人：${bossParams.ownerName}（0912-345-678）。`,
      `【合作對象】代工窗口王廠長（甜心食品廠，統編 24567890，收購價 210元/台斤）；團購主常客陳小姐（0933-888-221，新竹市東區光復路一段88號）。`,
      `【Loyverse 營運數據】最高每台斤貢獻為「${topSku ? topSku.name : "手作草莓冰淇淋"}」（每台斤貢獻 ${topSku ? topSku.contribPerJin : 738}元，售價 ${topSku ? topSku.price : 85}元、材料成本 ${topSku ? topSku.otherVarCost : 26}元）；最低為「${bottomSku ? bottomSku.name : "濃郁草莓奶昔"}」（每台斤貢獻 ${bottomSku ? bottomSku.contribPerJin : 188}元）；果醬獨家配方：檸檬汁5%＋二砂35%。`,
      `【7 日供需預警】${triggerLine}`,
      `【老闆提問】${customQuestion}`,
      `【決策目標與限制】目標：${goal}；現場限制：${constraint}。`
    ].join("\n");

    return rawText;
  }

  // 2. 本地去識別化引擎（規則字典 + Regex + 金額相對化 + 配方攔截）
  function deidentifyText(rawText, bossParams, fuzzIndirect = false) {
    const map = []; // { token, original, type }
    let masked = rawText;

    const addReplacement = (original, token, type) => {
      if (!original || !masked.includes(original)) return;
      map.push({ token, original, type });
      masked = masked.split(original).join(token);
    };

    // (A) 企業主檔字典遮蔽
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

    // (B) 核心商業機密（配方）直接攔截移除
    masked = masked.replace(/(?:獨家)?配方(?:[：:]|是|為)[^。\n）)]+/g, (m) => {
      map.push({ token: "[核心配方已攔截不送出]", original: m, type: "核心機密攔截" });
      return "[核心配方已攔截不送出]";
    });

    // (C) 公司／工廠名稱
    let orgIdx = 1;
    masked = masked.replace(/「?[\u4e00-\u9fa5]{2,6}(?:食品廠|烘焙坊|有限公司|草莓園|莊園)」?/g, (m) => {
      if (m.includes("農場_")) return m;
      const tok = `[合作廠商_${orgIdx++}]`;
      map.push({ token: tok, original: m, type: "廠商名稱" });
      return tok;
    });

    // (D) 電話、統編、Email、地址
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

    // (E) 敏感財務單價／金額轉為相對級距（須先於人名處理，避免「萬元」被誤判）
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

    // (F) 人名稱謂與常見姓名（排除「白草莓」等作物名詞）
    let personIdx = 1;
    const nonPersonWords = ["白草莓", "白砂糖", "高品質", "高架溫"];
    masked = masked.replace(/[王李張劉陳楊黃趙周吳徐孫朱馬胡郭林何高羅鄭梁謝宋唐許韓馮鄧曹彭曾蕭田董袁潘于蔣蔡余杜葉程蘇魏呂丁任沈姚盧姜崔鍾譚陸汪范金石廖賈夏韋傅方白鄒孟熊秦邱江尹薛閻段雷侯龍史陶黎賀顧毛郝龔邵萬錢嚴覃武戴莫孔向湯](?:老闆|廠長|小姐|先生|太太|助理|[\u4e00-\u9fa5]{2}(?=[（(,\s，。的與]))/g, (m) => {
      if (nonPersonWords.includes(m) || m.includes("草莓") || m.includes("溫室")) return m;
      const tok = `[聯絡人_${personIdx++}]`;
      map.push({ token: tok, original: m, type: "人名" });
      return tok;
    });

    // 3. 送出前「猜猜看」間接識別線索檢查（Adversarial Leak Scanner）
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
          detectedClues.push({
            phrase: m,
            label: p.label,
            suggestion: p.suggestion,
            weight: p.weight
          });
        });
      }
    });

    // 若使用者啟用「一鍵模糊化改寫」
    let finalPayload = masked;
    const fuzzedList = [];
    if (fuzzIndirect && detectedClues.length) {
      indirectPatterns.forEach(p => {
        if (p.regex.test(finalPayload)) {
          finalPayload = finalPayload.replace(p.regex, (m) => {
            fuzzedList.push({ original: m, replaced: `[${p.suggestion}]` });
            return `[${p.suggestion}]`;
          });
        }
      });
    }

    // 計算「猜猜看」風險分數與紅黃綠燈
    const remainingClues = fuzzIndirect ? [] : detectedClues;
    const riskScore = Math.min(100, remainingClues.reduce((s, c) => s + c.weight, 0));
    let riskLevel = "green";
    let riskTitle = "綠燈（可識別風險較低）";
    let attackerGuess = "外人僅能看出「台灣北部一家小型觀光草莓園面臨降雨與熟果調度問題」，無法鎖定特定店家或客戶。";

    if (riskScore >= 55) {
      riskLevel = "red";
      riskTitle = "紅燈（高機率被反推店家身分！）";
      const cluesStr = remainingClues.slice(0, 3).map(c => `「${c.phrase}」`).join("＋");
      attackerGuess = `本地對抗模型推測：雖然已遮蔽店名，但組合 ${cluesStr} 等線索，在 IG／Google 地圖搜尋極易鎖定為該區域特定新開幕草莓園！建議點擊「一鍵模糊化改寫」。`;
    } else if (riskScore >= 20) {
      riskLevel = "yellow";
      riskTitle = "黃燈（存在部分間接線索）";
      const cluesStr = remainingClues.map(c => `「${c.phrase}」`).join("、");
      attackerGuess = `本地對抗模型推測：文本仍含 ${cluesStr}，若搭配產季特徵可能縮小至 3~5 家園區，建議模糊化後再送出。`;
    }

    return {
      rawText,
      maskedText: finalPayload,
      mappingTable: map,
      detectedClues,
      remainingClues,
      fuzzedList,
      riskScore,
      riskLevel,
      riskTitle,
      attackerGuess
    };
  }

  // 4. 將外部 AI 回傳結果的代號於「本地還原」
  function restoreTokens(text, mappingTable) {
    let restored = text;
    mappingTable.forEach(item => {
      if (item.type !== "核心機密攔截" && restored.includes(item.token)) {
        restored = restored.split(item.token).join(`{{RESTORED:${item.original}}}`);
      }
    });
    return restored;
  }

  // 5. 內建高擬真「AI 影子參謀」動態推演（模擬模式，完全根據 80% 引擎數據產出）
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

    const options = isRainRisk ? [
      {
        id: "OPT-A",
        tag: "綜合推薦",
        recommended: true,
        title: "方案 A：雨前 24h 混合動態調度（快閃禮盒＋工廠分流＋高貢獻冰品）",
        summary: `於降雨前一日 15:00 前針對 ${farmTok} 早熟區搶收九分熟果，其中 ${flashJin} 台斤釋出「限時預購禮盒」、${factoryJin} 台斤提前預約 ${facTok} 收購、${iceJin} 台斤優先製作每台斤貢獻最高的手作冰淇淋與冰棒。`,
        estWaste: `${sum.totalToBeWaste} 台斤（降幅 ${sum.wasteReductionPct}%）`,
        estNetGain: `+NT$ ${sum.totalRevGain.toLocaleString()}`,
        laborLoad: "中（需提前 1 日加派 1~2 人搶收 3 小時）",
        riskRating: "低～中"
      },
      {
        id: "OPT-B",
        tag: "低勞力保底",
        recommended: false,
        title: "方案 B：全量轉交合作代工廠保底去化",
        summary: `將 ${targetJin} 台斤預警熟果直接提前 48h 通知 ${facTok} 全數拉貨，免除禮盒分級包裝與宅配溝通人力，但每台斤邊際貢獻較禮盒低約 44%。`,
        estWaste: `${Math.round(sum.totalToBeWaste * 1.15 * 10) / 10} 台斤`,
        estNetGain: `+NT$ ${Math.round(sum.totalRevGain * 0.62).toLocaleString()}`,
        laborLoad: "低（僅需大籃採摘與上車）",
        riskRating: "低"
      },
      {
        id: "OPT-C",
        tag: "高毛利高風險",
        recommended: false,
        title: "方案 C：主推雨天快閃團購禮盒 85 折促銷",
        summary: `將 80% 滯留果轉為線上特價禮盒並開放自取／低溫宅配，毛利最高，但若預購轉化不如預期或低溫配送塞車，剩餘果實將於 48 小時內急劇腐損。`,
        estWaste: `${Math.round(sum.totalToBeWaste * 1.7 * 10) / 10} 台斤（視銷況波動）`,
        estNetGain: `+NT$ ${Math.round(sum.totalRevGain * 1.08).toLocaleString()}（波動大）`,
        laborLoad: "高（分級挑選、包材組裝、客服回覆）",
        riskRating: "中高"
      }
    ] : [
      {
        id: "OPT-A",
        tag: "綜合推薦",
        recommended: true,
        title: "方案 A：安全採收期鎖定＋分流引導（保住口碑與最高邊際貢獻）",
        summary: `嚴格鎖定 ${farmTok} 尚未滿 ${bossParams.phiSafetyDays} 天安全期之分區，將線上禮盒接單鎖定於系統計算之安全上限，超額需求自動引導至次日或推園內高貢獻冰品套組。`,
        estWaste: `${sum.totalToBeWaste} 台斤`,
        estNetGain: `+NT$ ${Math.max(3200, sum.totalRevGain).toLocaleString()}`,
        laborLoad: "中（需現場控管進場人數）",
        riskRating: "低"
      },
      {
        id: "OPT-B",
        tag: "保守方案",
        recommended: false,
        title: "方案 B：暫停週末禮盒預購，全數保留現場採果",
        summary: `避免現場遊客無果可採的負評風險，但可能錯失高單價老客戶預購需求。`,
        estWaste: `${sum.totalToBeWaste} 台斤`,
        estNetGain: `+NT$ ${Math.max(1800, Math.round(sum.totalRevGain * 0.7)).toLocaleString()}`,
        laborLoad: "低",
        riskRating: "低"
      },
      {
        id: "OPT-C",
        tag: "擴張方案",
        recommended: false,
        title: "方案 C：啟動鄰近友園調貨補足團購缺口",
        summary: `維持禮盒接單不中斷，但需嚴格控管友園農藥檢驗紀錄與果品甜度一致性，避免傷害 ${farmTok} 品牌信任。`,
        estWaste: `${sum.totalToBeWaste} 台斤`,
        estNetGain: `+NT$ ${Math.max(4100, Math.round(sum.totalRevGain * 1.15)).toLocaleString()}`,
        laborLoad: "高（跨園品管與運費）",
        riskRating: "高"
      }
    ];

    const riskMatrix = [
      { dim: "冷鏈與鮮度風險", level: isRainRisk ? "高" : "中", note: "九分熟草莓於 23°C 以上室溫逾 24 小時即軟化出水，必須確認冷藏庫剩餘空間足以暫存搶收果。" },
      { dim: "採收與包裝人力", level: "中", note: "雨前搶收黃金窗口僅約 4~6 小時，若僅靠平時人力容易來不及同時完成採摘與禮盒分級。" },
      { dim: "通路衝突與客訴", level: "低", note: "快閃禮盒特價不可低於既有老客預購價過多，建議以「即食熟果分享盒」區隔品級以免影響原價禮盒觀感。" },
      { dim: "食安與採收期合規", level: "高（硬規則）", note: `系統已強制鎖定未滿 ${bossParams.phiSafetyDays} 天安全採收期分區，任何情況皆不得提前採摘補缺口。` }
    ];

    const blindspots = [
      {
        id: "BS-1",
        severity: "高",
        title: "冷藏庫空間與低溫宅配 15:00 截單限制",
        detail: `若於降雨前搶收 ${flashJin + factoryJin} 台斤，需確認現有冷藏空間（約 45 台斤）是否已預扣已確認訂單，且黑貓低溫宅配當日收件截止前須完成包裝。`,
        status: null
      },
      {
        id: "BS-2",
        severity: "高",
        title: `${facTok} 提前通知時限與糖度／水傷驗收標準`,
        detail: "工廠代工雖可消化即熟果，但若遇雨後採收含水率過高仍可能被折價或退貨，須於降雨前 24 小時先鎖定收購量與採摘標準。",
        status: null
      },
      {
        id: "BS-3",
        severity: "中",
        title: "快閃促銷定價與原價禮盒老客戶觀感區隔",
        detail: "直接將原禮盒打折易造成剛買原價的客戶不滿；建議命名為「雨前現採熟成分享箱（免洗即食）」做規格區隔。",
        status: null
      },
      {
        id: "BS-4",
        severity: "中",
        title: "切勿將過剩果實優先投入每台斤貢獻最低之奶昔",
        detail: "依 Loyverse 損益分析，奶昔每杯耗果量高且每台斤貢獻遠低於冰淇淋與冰棒，過熟果應優先轉做冰淇淋果漿冷凍保存。",
        status: null
      }
    ];

    // 本地還原示範文字
    const restoredOptions = options.map(o => ({
      ...o,
      restoredSummary: restoreTokens(o.summary, deidResult.mappingTable)
    }));
    const restoredBlindspots = blindspots.map(b => ({
      ...b,
      restoredTitle: restoreTokens(b.title, deidResult.mappingTable),
      restoredDetail: restoreTokens(b.detail, deidResult.mappingTable)
    }));

    return {
      mode: "simulation",
      modelLabel: "內建決策推演引擎（離線示範模式）",
      options: restoredOptions,
      riskMatrix,
      blindspots: restoredBlindspots,
      rawResponsePreview: JSON.stringify({ payloadSentToCloud: deidResult.maskedText, optionsCount: 3 }, null, 2)
    };
  }

  // 6. 真實外部 AI 呼叫（Gemini API 或 本機 Ollama）— 只送去識別化後內容！
  async function callLiveAI(config, deidResult, fallbackArgs) {
    const prompt = [
      "你是台灣小型觀光草莓園的經營決策風險顧問（AI 影子參謀）。",
      "請根據以下【已去識別化】的營運與天氣預警資訊，嚴格輸出 JSON（不要加 markdown 圍欄），格式如下：",
      '{"options":[{"id":"OPT-A","tag":"綜合推薦","recommended":true,"title":"...","summary":"...","estWaste":"...","estNetGain":"...","laborLoad":"...","riskRating":"低"}],"riskMatrix":[{"dim":"...","level":"高/中/低","note":"..."}],"blindspots":[{"id":"BS-1","severity":"高","title":"...","detail":"..."}]}',
      "請提供 3 個比較方案、4 項風險評估、4 項老闆容易忽略的盲點（盲點要具體可執行），並保留原文中的代號（如 [農場_A]、[合作廠商_1]）以便系統在本地還原。",
      "\n【已去識別化營運摘要】\n" + deidResult.maskedText
    ].join("\n");

    try {
      let textOutput = "";
      let modelLabel = "";

      if (config.provider === "gemini" && config.geminiApiKey) {
        const model = config.geminiModel || "gemini-2.5-flash";
        modelLabel = `Google Gemini API (${model})`;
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
      } else if (config.provider === "ollama" && config.ollamaUrl) {
        const model = config.ollamaModel || "llama3.1:8b";
        modelLabel = `本機 Ollama (${model})`;
        const resp = await fetch(`${config.ollamaUrl.replace(/\/$/, "")}/api/generate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, prompt, stream: false, format: "json" })
        });
        if (!resp.ok) throw new Error(`Ollama HTTP ${resp.status}`);
        const data = await resp.json();
        textOutput = data.response || "";
      } else {
        return generateSimulatedAdvice(fallbackArgs.planResult, fallbackArgs.bossParams, fallbackArgs.loyverseStats, deidResult);
      }

      const cleaned = textOutput.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
      const parsed = JSON.parse(cleaned);

      return {
        mode: config.provider,
        modelLabel,
        options: (parsed.options || []).map(o => ({
          ...o,
          restoredSummary: restoreTokens(o.summary || "", deidResult.mappingTable)
        })),
        riskMatrix: parsed.riskMatrix || [],
        blindspots: (parsed.blindspots || []).map((b, i) => ({
          ...b,
          id: b.id || `BS-${i + 1}`,
          status: null,
          restoredTitle: restoreTokens(b.title || "", deidResult.mappingTable),
          restoredDetail: restoreTokens(b.detail || "", deidResult.mappingTable)
        })),
        rawResponsePreview: cleaned
      };
    } catch (err) {
      const sim = generateSimulatedAdvice(fallbackArgs.planResult, fallbackArgs.bossParams, fallbackArgs.loyverseStats, deidResult);
      sim.fallbackWarning = `真實 API 連線失敗（${err.message}），已自動切換為內建決策推演引擎以維持展示不中斷。`;
      return sim;
    }
  }

  // 7. 第六章驗證用：10 筆隱私去識別化與「猜猜看」批次壓力測試
  function runPrivacyBenchmark(bossParams) {
    const samples = window.BerryData.PRIVACY_BENCHMARK_SAMPLES;
    let totalDirect = 0;
    let leakedDirect = 0;
    let totalIndirect = 0;
    let caughtIndirect = 0;
    let highRiskBefore = 0;
    let highRiskAfter = 0;

    const rows = samples.map(s => {
      const before = deidentifyText(s.raw, bossParams, false);
      const after = deidentifyText(s.raw, bossParams, true);

      let sampleDirectLeaks = 0;
      s.directEntities.forEach(ent => {
        totalDirect++;
        if (after.maskedText.includes(ent)) {
          leakedDirect++;
          sampleDirectLeaks++;
        }
      });

      let sampleIndirectCaught = 0;
      s.indirectClues.forEach(clue => {
        totalIndirect++;
        const wasDetected = before.detectedClues.some(c => c.phrase.includes(clue) || clue.includes(c.phrase));
        if (wasDetected) {
          caughtIndirect++;
          sampleIndirectCaught++;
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
        riskAfter: after.riskLevel,
        maskedPreview: after.maskedText.slice(0, 68) + "…"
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
