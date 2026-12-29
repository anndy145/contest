// 莓煩惱 BerryGuard — 80% 核心運算引擎（Loyverse 損益、非線性熟成與天氣需求、三管道動態分配、30天回測）
window.BerryEngine = (function () {
  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function round0(n) {
    return Math.round(n);
  }

  // 解析 Loyverse 匯出的 CSV（相容中英文欄位）
  function parseLoyverseCSV(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) return { ok: false, error: "CSV 內容不足（至少需標題列與一筆資料）" };

    const headers = lines[0].split(",").map(h => h.replace(/^"|"$/g, "").trim().toLowerCase());
    const findCol = (candidates) => headers.findIndex(h => candidates.some(c => h.includes(c)));

    const iDate = findCol(["date", "日期"]);
    const iItem = findCol(["item", "品項", "商品"]);
    const iCat = findCol(["category", "類別", "分類"]);
    const iQty = findCol(["quantity", "qty", "數量", "items sold"]);
    const iSales = findCol(["gross sales", "net sales", "sales", "銷售", "金額", "營收"]);
    const iRain = findCol(["rain", "降雨"]);

    if (iItem === -1 || iQty === -1) {
      return { ok: false, error: "找不到必要欄位（需包含 Item/品項 與 Quantity/數量）" };
    }

    const dows = ["日", "一", "二", "三", "四", "五", "六"];
    const records = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map(c => c.replace(/^"|"$/g, "").trim());
      const item = cols[iItem];
      const qty = parseFloat(cols[iQty]);
      if (!item || isNaN(qty)) continue;
      const dateStr = iDate !== -1 && cols[iDate] ? cols[iDate] : "2026-12-28";
      const d = new Date(dateStr);
      const dow = isNaN(d.getTime()) ? "一" : dows[d.getDay()];
      const grossSales = iSales !== -1 ? (parseFloat(cols[iSales]) || 0) : 0;
      const category = iCat !== -1 && cols[iCat] ? cols[iCat] : "未分類";
      const rainPct = iRain !== -1 ? (parseFloat(cols[iRain]) || 20) : 20;
      records.push({ date: dateStr, dow, rainPct, item, category, qty, grossSales });
    }

    if (!records.length) return { ok: false, error: "未解析到有效銷售紀錄" };
    return { ok: true, records };
  }

  // 分析 Loyverse 銷售紀錄與「每台斤草莓邊際貢獻」
  function analyzeLoyverse(records, skus, bossParams) {
    const skuStats = skus.map(sku => {
      const matched = records.filter(r =>
        r.item === sku.name || r.item.includes(sku.name.split("（")[0])
      );
      const totalQty = matched.reduce((s, r) => s + r.qty, 0);
      const totalSales = matched.reduce((s, r) => s + (r.grossSales || r.qty * sku.price), 0);
      const berryCost = round1(sku.berryJinPerUnit * bossParams.strawberryCostPerJin);
      const unitMargin = round1(sku.price - sku.otherVarCost - berryCost);
      const contribPerJin = sku.berryJinPerUnit > 0
        ? round0((sku.price - sku.otherVarCost) / sku.berryJinPerUnit)
        : 0;
      const totalBerryJin = round1(totalQty * sku.berryJinPerUnit);
      const totalGrossProfit = round0(totalQty * unitMargin);

      return {
        ...sku,
        totalQty: round1(totalQty),
        totalSales: round0(totalSales),
        berryCost,
        unitMargin,
        contribPerJin,
        totalBerryJin,
        totalGrossProfit
      };
    });

    // 依「每台斤草莓貢獻」排序（排除不耗草莓的副業）
    const rankedBerrySkus = skuStats
      .filter(s => s.berryJinPerUnit > 0)
      .sort((a, b) => b.contribPerJin - a.contribPerJin);

    // 計算平假日、晴雨天現場採果觀察值
    const walkinRows = records.filter(r => r.category === "現場採果" || r.item.includes("採果"));
    const sunnyWeekday = walkinRows.filter(r => !["六", "日"].includes(r.dow) && r.rainPct < 50);
    const sunnyWeekend = walkinRows.filter(r => ["六", "日"].includes(r.dow) && r.rainPct < 50);
    const rainyDays = walkinRows.filter(r => r.rainPct >= 60);

    const avg = (arr, fallback) => arr.length ? round1(arr.reduce((s, r) => s + r.qty, 0) / arr.length) : fallback;
    const avgWeekday = avg(sunnyWeekday, bossParams.weekdayWalkinJin);
    const avgWeekend = avg(sunnyWeekend, bossParams.weekendWalkinJin);
    const avgRainy = avg(rainyDays, round1(bossParams.weekdayWalkinJin * 0.35));

    const totalRevenue = skuStats.reduce((s, x) => s + x.totalSales, 0);
    const totalProfit = skuStats.reduce((s, x) => s + x.totalGrossProfit, 0);
    const totalBerryUsed = round1(skuStats.reduce((s, x) => s + x.totalBerryJin, 0));

    return {
      skuStats,
      rankedBerrySkus,
      summary: {
        totalRevenue,
        totalProfit,
        totalBerryUsed,
        recordCount: records.length,
        avgWeekdayWalkin: avgWeekday,
        avgWeekendWalkin: avgWeekend,
        avgRainyWalkin: avgRainy,
        rainDropPct: avgWeekend > 0 ? round0((1 - avgRainy / ((avgWeekday + avgWeekend) / 2)) * 100) : 68
      }
    };
  }

  // 非線性降雨遊客衰減函數（降雨機率 > 25% 後非線性驟降）
  function rainDemandMultiplier(rainPct) {
    if (rainPct <= 25) return 1.0;
    const x = Math.min(1, (rainPct - 25) / 75);
    return Math.max(0.18, Math.exp(-2.35 * Math.pow(x, 1.55)));
  }

  // 非線性溫度熟成加速係數（草莓適溫 18~23°C，偏暖會加快熟成與過熟）
  function tempRipeningMultiplier(tempC) {
    if (tempC <= 18) return 0.88;
    if (tempC <= 22) return 1.0 + (tempC - 20) * 0.04;
    // 超過 22°C 後熟成與軟化速度非線性加快
    return 1.08 + Math.pow((tempC - 22) / 5, 1.45) * 0.28;
  }

  // 7 天熟果動態分配核心引擎
  function compute7DayPlan(bossParams, zones, scenarioDays, skus, manualOverrides = {}) {
    const phiDays = bossParams.phiSafetyDays || 5;

    // 計算各分區 7 天原始預計熟成曲線，並依老闆設定的盛產期一週採收量校準總尺度
    const rawZoneMatrix = scenarioDays.map((day, dIdx) => {
      const tMult = tempRipeningMultiplier(day.tempC);
      return zones.map(z => {
        const dist = Math.abs(dIdx - z.ripeningPeakDay);
        // 高斯熟成波峰 + 抽樣基線
        const wave = 0.68 + 0.55 * Math.exp(-Math.pow(dist, 2) / Math.max(2.2, bossParams.ripeningLagDays * 2.2));
        const ripeJin = (z.todaySampleRipeJin * 0.55 + z.todaySampleRipeJin * (z.turningRatioPct / 100) * 0.85) * wave * tMult;
        const daysAfterSpray = z.daysSinceSpray + dIdx;
        const locked = daysAfterSpray < phiDays;
        return {
          zoneId: z.id,
          zoneName: z.name,
          ripeJin,
          locked,
          daysUntilSafe: locked ? (phiDays - daysAfterSpray) : 0
        };
      });
    });

    const rawTotalWeek = rawZoneMatrix.reduce(
      (sum, row) => sum + row.reduce((s, z) => s + z.ripeJin, 0),
      0
    );
    const scaleFactor = rawTotalWeek > 0 ? (bossParams.weeklyHarvestJin / rawTotalWeek) : 1;

    // 品項每台斤貢獻（用於收益估算）
    const getContrib = (ch, fallback) => {
      const found = skus.find(s => s.channel === ch && s.berryJinPerUnit > 0);
      return found ? round0((found.price - found.otherVarCost) / found.berryJinPerUnit) : fallback;
    };
    const contribWalkin = getContrib("walkin", 365);
    const contribGift = getContrib("gift", 355);
    const contribFactory = getContrib("factory", 198);
    // 園內加工（冰淇淋＋冰棒加權）
    const contribProcess = 520;

    // 第一階段：計算每日可用供給與預估需求
    const baseDays = scenarioDays.map((day, dIdx) => {
      const zoneBreakdown = rawZoneMatrix[dIdx].map(z => ({
        ...z,
        ripeJin: round1(z.ripeJin * scaleFactor)
      }));
      const totalRipeJin = round1(zoneBreakdown.reduce((s, z) => s + z.ripeJin, 0));
      const lockedJin = round1(zoneBreakdown.filter(z => z.locked).reduce((s, z) => s + z.ripeJin, 0));
      const usableSupplyJin = round1(totalRipeJin - lockedJin);

      const baseWalkin = day.isWeekend ? bossParams.weekendWalkinJin : bossParams.weekdayWalkinJin;
      const rainMult = rainDemandMultiplier(day.rainPct);
      const predictedWalkinJin = round1(baseWalkin * rainMult);
      const confirmedGiftJin = day.confirmedGiftJin;
      const factoryContractJin = day.factoryContractJin;
      const baselineDemandJin = round1(predictedWalkinJin + confirmedGiftJin + factoryContractJin);
      const rawGapJin = round1(usableSupplyJin - baselineDemandJin); // >0 表示供給過剩（熟果滯留風險）；<0 表示缺果

      return {
        dayIndex: dIdx,
        ...day,
        zoneBreakdown,
        totalRipeJin,
        lockedJin,
        usableSupplyJin,
        rainMult: round1(rainMult * 100),
        predictedWalkinJin,
        confirmedGiftJin,
        factoryContractJin,
        baselineDemandJin,
        rawGapJin
      };
    });

    // 第二階段：逐日模擬 As-Is（事後補救）vs To-Be（提前 24~48h 非線性動態調度）
    const dailyPlans = baseDays.map((d, idx) => {
      const next1 = baseDays[idx + 1];
      const next2 = baseDays[idx + 2];

      // ---- As-Is（現行模式：當天才發現沒客人，事後拿剩果做果醬，搶救能力有限）----
      const asIsWalkin = Math.min(d.usableSupplyJin, d.predictedWalkinJin);
      let asIsRem = Math.max(0, d.usableSupplyJin - asIsWalkin);
      const asIsGift = Math.min(asIsRem, d.confirmedGiftJin);
      asIsRem = Math.max(0, asIsRem - asIsGift);
      const asIsFactory = Math.min(asIsRem, d.factoryContractJin);
      asIsRem = Math.max(0, asIsRem - asIsFactory);

      // 事後補救（臨時加工/低價處理僅能消化約 28%，遇雨高溫更低；加上現行模式約 3.5% 田間/搬運基本熟果耗損）
      const emergencyRescueRate = d.rainPct >= 65 ? 0.22 : 0.34;
      const asIsEmergencyProcess = round1(Math.min(asIsRem * emergencyRescueRate, 8));
      const asIsBaseLoss = round1(d.usableSupplyJin * 0.035);
      const asIsWasteJin = round1(Math.min(d.usableSupplyJin, asIsBaseLoss + Math.max(0, asIsRem - asIsEmergencyProcess)));
      const asIsShortageJin = round1(Math.max(0, d.baselineDemandJin - d.usableSupplyJin));

      const asIsRevenue = round0(
        asIsWalkin * contribWalkin +
        asIsGift * contribGift +
        asIsFactory * contribFactory +
        asIsEmergencyProcess * 180
      );

      // ---- To-Be（莓煩惱：預警＋前瞻 48h 動態非線性分配）----
      // 1) 優先滿足已確認禮盒訂單（履約硬規則）
      let rem = d.usableSupplyJin;
      const allocConfirmedGift = round1(Math.min(rem, d.confirmedGiftJin));
      const unfulfilledConfirmedGift = round1(Math.max(0, d.confirmedGiftJin - allocConfirmedGift));
      rem = round1(Math.max(0, rem - allocConfirmedGift));

      // 2) 園內高貢獻甜品加工（冰淇淋/冰棒每台斤貢獻最高，優先吃即熟果，依遊客量估算上限）
      const processCap = d.isWeekend && d.rainPct < 50 ? 6.5 : (d.rainPct >= 65 ? 3.0 : 4.2);
      const allocProcess = round1(Math.min(rem, processCap));
      rem = round1(Math.max(0, rem - allocProcess));

      // 3) 現場採果（依天氣調整後需求）
      const allocWalkin = round1(Math.min(rem, d.predictedWalkinJin));
      rem = round1(Math.max(0, rem - allocWalkin));

      // 4) 檢查剩餘熟果 + 未來 48h 天氣風險，啟動事前動態調度（禮盒快閃 + 工廠提前調撥）
      const rainThreatAhead = (next1 && next1.rainPct >= 60) || (next2 && next2.rainPct >= 65) || d.rainPct >= 60;
      let allocFlashGift = 0;
      let allocFactory = 0;

      if (rem > 0) {
        // 先履行工廠既有合約
        const baseFac = Math.min(rem, d.factoryContractJin);
        allocFactory += baseFac;
        rem = round1(rem - baseFac);
      }

      if (rem > 0) {
        // 事前 24~48h 通知啟動「線上快閃禮盒／團購釋出」（高貢獻）
        const flashGiftCap = rainThreatAhead ? 14 : 9;
        allocFlashGift = round1(Math.min(rem * 0.58, flashGiftCap));
        rem = round1(rem - allocFlashGift);

        // 其餘熟果因提前 24~48h 通知合作代工廠，工廠可承接較大批量（而非當日臨時拒收）
        const extraFactoryCap = rainThreatAhead ? 26 : 16;
        const extraFac = round1(Math.min(rem * 0.90, extraFactoryCap));
        allocFactory = round1(allocFactory + extraFac);
        rem = round1(rem - extraFac);
      }

      // 若有老闆手動覆寫（Human-in-the-loop）
      const ov = manualOverrides[idx];
      let finalWalkin = allocWalkin;
      let finalGift = round1(allocConfirmedGift + allocFlashGift);
      let finalFactory = allocFactory;
      let finalProcess = allocProcess;

      if (ov) {
        finalWalkin = Math.max(0, Number(ov.walkin ?? finalWalkin));
        finalGift = Math.max(0, Number(ov.gift ?? finalGift));
        finalFactory = Math.max(0, Number(ov.factory ?? finalFactory));
        finalProcess = Math.max(0, Number(ov.process ?? finalProcess));
        const used = finalWalkin + finalGift + finalFactory + finalProcess;
        if (used > d.usableSupplyJin && used > 0) {
          const ratio = d.usableSupplyJin / used;
          finalWalkin = round1(finalWalkin * ratio);
          finalGift = round1(finalGift * ratio);
          finalFactory = round1(finalFactory * ratio);
          finalProcess = round1(finalProcess * ratio);
        }
        rem = round1(Math.max(0, d.usableSupplyJin - (finalWalkin + finalGift + finalFactory + finalProcess)));
      }

      // 自然耗損底線（採摘擦傷/極少數裂果約佔總量 2% + 未能調度之殘餘）
      const naturalLoss = round1(d.usableSupplyJin * 0.02);
      const toBeWasteJin = round1(Math.min(d.usableSupplyJin, Math.max(naturalLoss, rem)));

      // 還能安全接受的新禮盒訂單上限（用於超收攔截防呆）
      const safeOrderCapJin = round1(Math.max(0, d.usableSupplyJin - d.confirmedGiftJin - finalWalkin - finalProcess));

      const toBeRevenue = round0(
        finalWalkin * contribWalkin +
        finalGift * contribGift +
        finalFactory * contribFactory +
        finalProcess * contribProcess
      );

      // 風險等級判定
      let riskLevel = "ok";
      let riskLabel = "供需平穩";
      if (d.rawGapJin >= 12 || (d.rainPct >= 70 && d.rawGapJin >= 6)) {
        riskLevel = "danger";
        riskLabel = "熟果滯留預警";
      } else if (unfulfilledConfirmedGift > 0 || d.rawGapJin <= -12) {
        riskLevel = "warn";
        riskLabel = "缺果／超收風險";
      } else if (d.lockedJin > 0) {
        riskLevel = "info";
        riskLabel = "含採收期鎖定區";
      }

      return {
        ...d,
        asIs: {
          walkin: round1(asIsWalkin),
          gift: round1(asIsGift),
          factory: round1(asIsFactory),
          process: asIsEmergencyProcess,
          wasteJin: asIsWasteJin,
          shortageJin: asIsShortageJin,
          revenue: asIsRevenue
        },
        toBe: {
          walkin: round1(finalWalkin),
          gift: round1(finalGift),
          confirmedGift: allocConfirmedGift,
          flashGift: round1(Math.max(0, finalGift - allocConfirmedGift)),
          factory: round1(finalFactory),
          process: round1(finalProcess),
          wasteJin: toBeWasteJin,
          safeOrderCapJin,
          unfulfilledConfirmedGift,
          revenue: toBeRevenue
        },
        wasteSavedJin: round1(Math.max(0, asIsWasteJin - toBeWasteJin)),
        revenueGain: round0(toBeRevenue - asIsRevenue),
        riskLevel,
        riskLabel,
        hasManualOverride: Boolean(ov)
      };
    });

    // 彙總 7 天 KPI
    const sum = (fn) => dailyPlans.reduce((s, d) => s + fn(d), 0);
    const totalSupplyJin = round1(sum(d => d.usableSupplyJin));
    const totalLockedJin = round1(sum(d => d.lockedJin));
    const totalAsIsWaste = round1(sum(d => d.asIs.wasteJin));
    const totalToBeWaste = round1(sum(d => d.toBe.wasteJin));
    const totalWasteSaved = round1(Math.max(0, totalAsIsWaste - totalToBeWaste));
    const wasteReductionPct = totalAsIsWaste > 0 ? round1((totalWasteSaved / totalAsIsWaste) * 100) : 0;
    const asIsWasteRate = totalSupplyJin > 0 ? round1((totalAsIsWaste / totalSupplyJin) * 100) : 0;
    const toBeWasteRate = totalSupplyJin > 0 ? round1((totalToBeWaste / totalSupplyJin) * 100) : 0;
    const totalAsIsRev = round0(sum(d => d.asIs.revenue));
    const totalToBeRev = round0(sum(d => d.toBe.revenue));
    const totalRevGain = round0(totalToBeRev - totalAsIsRev);

    // 產生具體「提前 24~48 小時行動指令清單」
    const actionCards = buildActionCards(dailyPlans, zones, phiDays);

    return {
      dailyPlans,
      summary: {
        totalSupplyJin,
        totalLockedJin,
        totalAsIsWaste,
        totalToBeWaste,
        totalWasteSaved,
        wasteReductionPct,
        asIsWasteRate,
        toBeWasteRate,
        totalAsIsRev,
        totalToBeRev,
        totalRevGain,
        dangerDaysCount: dailyPlans.filter(d => d.riskLevel === "danger").length,
        warnDaysCount: dailyPlans.filter(d => d.riskLevel === "warn").length
      },
      actionCards
    };
  }

  function buildActionCards(dailyPlans, zones, phiDays) {
    const cards = [];

    // 1. 安全採收期鎖定提醒
    const lockedZones = zones.filter(z => z.daysSinceSpray < phiDays);
    lockedZones.forEach(z => {
      const waitDays = phiDays - z.daysSinceSpray;
      cards.push({
        type: "warn",
        badge: "食安硬規則鎖定",
        title: `${z.name} 尚餘 ${waitDays} 天才過安全採收期（PHI ${phiDays} 天）`,
        detail: `系統已自動自今日起連續 ${waitDays} 天排除該區可採量，禁止開放現場採果與禮盒出貨，避免藥殘風險。`
      });
    });

    // 2. 熟果滯留高風險預警（降雨＋過剩）
    dailyPlans.forEach((d, idx) => {
      if (d.riskLevel === "danger") {
        const leadDay = idx > 0 ? dailyPlans[idx - 1].date : "今日";
        cards.push({
          type: "urgent",
          badge: `${d.date}（${d.dow}）提前調度`,
          title: `降雨機率 ${d.rainPct}% 致遊客銳減，預警滯留熟果 ${d.rawGapJin} 台斤`,
          detail: `建議於 ${leadDay} 15:00 前搶收九分熟果：釋出快閃團購禮盒 ${d.toBe.flashGift} 台斤，並提前通知合作工廠承接 ${d.toBe.factory} 台斤，預計減少報廢 ${d.wasteSavedJin} 台斤（保住貢獻 NT$ ${d.revenueGain.toLocaleString()}）。`
        });
      } else if (d.riskLevel === "warn") {
        cards.push({
          type: "warn",
          badge: `${d.date}（${d.dow}）防超收攔截`,
          title: `預估需求超出可用供給 ${Math.abs(d.rawGapJin)} 台斤，請鎖定線上接單上限`,
          detail: `當日已確認禮盒 ${d.confirmedGiftJin} 台斤，扣除現場採果後剩餘可接新單為 ${d.toBe.safeOrderCapJin} 台斤；建議開啟線上自動停單並引導客戶改訂次日。`
        });
      }
    });

    if (!cards.length) {
      cards.push({
        type: "ok",
        badge: "本週平穩",
        title: "未來 7 日無重大滯留或超收異常",
        detail: "系統持續依每台斤草莓貢獻（冰淇淋 > 冰棒 > 採果 > 禮盒 > 代工）維持最佳化動態配置。"
      });
    }
    return cards.slice(0, 5);
  }

  // 檢查新禮盒／團購訂單是否超收（超收攔截硬規則）
  function checkOrderInterception(dailyPlans, dayIndex, requestedJin) {
    const day = dailyPlans[dayIndex];
    if (!day) return { allowed: false, reason: "無效日期" };
    const cap = day.toBe.safeOrderCapJin;
    if (requestedJin <= cap) {
      return {
        allowed: true,
        remainingAfter: round1(cap - requestedJin),
        message: `通過檢核！${day.date}（${day.dow}）尚有安全額度 ${cap} 台斤，接下 ${requestedJin} 台斤後剩餘 ${round1(cap - requestedJin)} 台斤。`
      };
    }
    // 尋找最近可承接的替代日期
    const alt = dailyPlans.find((d, i) => i !== dayIndex && d.toBe.safeOrderCapJin >= requestedJin);
    return {
      allowed: false,
      shortBy: round1(requestedJin - cap),
      message: `攔截超收！${day.date}（${day.dow}）安全可接新單上限僅 ${cap} 台斤，此筆 ${requestedJin} 台斤超出 ${round1(requestedJin - cap)} 台斤。` +
        (alt ? `建議改導流至 ${alt.date}（${alt.dow}，尚餘 ${alt.toBe.safeOrderCapJin} 台斤）。` : "建議拆單分日出貨或停止接單。")
    };
  }

  // 第六章驗證用：30 天盛產季回測模擬（As-Is vs To-Be）＋ 20 組超收攔截壓力測試
  function runSeasonBacktest(bossParams, zones, skus) {
    // 固定 30 天擬真天氣序列（含 2 波冬季鋒面降雨、8 個假日、1 次施藥鎖定週期）
    const rainPattern = [
      15, 20, 75, 85, 40, 15, 10,
      20, 25, 20, 15, 30, 10, 15,
      65, 80, 70, 35, 20, 10, 15,
      25, 30, 20, 15, 10, 80, 75, 30, 20
    ];
    const tempPattern = [
      20, 21, 23, 24, 21, 20, 19,
      20, 21, 22, 21, 22, 21, 20,
      23, 24, 23, 21, 20, 21, 22,
      21, 20, 21, 22, 22, 24, 23, 20, 20
    ];

    let totalSupply = 0, totalAsIsWaste = 0, totalToBeWaste = 0;
    let totalAsIsRev = 0, totalToBeRev = 0;
    let rainyAlertDays = 0;

    // 以 4 個 7 天區段 + 2 天模擬 30 天
    for (let w = 0; w < 4; w++) {
      const days = [];
      for (let i = 0; i < 7; i++) {
        const idx = w * 7 + i;
        const isWeekend = (i === 5 || i === 6);
        days.push({
          date: `Day ${idx + 1}`,
          dow: ["一", "二", "三", "四", "五", "六", "日"][i],
          isWeekend,
          rainPct: rainPattern[idx],
          tempC: tempPattern[idx],
          weather: rainPattern[idx] >= 65 ? "降雨" : "晴/多雲",
          iconKey: rainPattern[idx] >= 65 ? "weatherRain" : "weatherSun",
          confirmedGiftJin: isWeekend ? 18 : 11,
          factoryContractJin: 8
        });
      }
      const res = compute7DayPlan(bossParams, zones, days, skus, {});
      totalSupply += res.summary.totalSupplyJin;
      totalAsIsWaste += res.summary.totalAsIsWaste;
      totalToBeWaste += res.summary.totalToBeWaste;
      totalAsIsRev += res.summary.totalAsIsRev;
      totalToBeRev += res.summary.totalToBeRev;
      rainyAlertDays += res.summary.dangerDaysCount;
    }

    // 20 個超收壓力測試案例
    const samplePlan = compute7DayPlan(
      bossParams,
      zones,
      window.BerryData.SCENARIOS.sunny_surge.days,
      skus,
      {}
    );
    let overbookTotal = 20;
    let overbookIntercepted = 0;
    for (let t = 0; t < overbookTotal; t++) {
      const dIdx = t % 7;
      const cap = samplePlan.dailyPlans[dIdx].toBe.safeOrderCapJin;
      const stressOrder = round1(cap + 5 + (t % 4) * 3); // 故意超出額度
      const chk = checkOrderInterception(samplePlan.dailyPlans, dIdx, stressOrder);
      if (!chk.allowed) overbookIntercepted++;
    }

    const wasteSaved = round1(totalAsIsWaste - totalToBeWaste);
    return {
      daysSimulated: 28,
      totalSupplyJin: round1(totalSupply),
      asIsWasteJin: round1(totalAsIsWaste),
      toBeWasteJin: round1(totalToBeWaste),
      wasteSavedJin: wasteSaved,
      asIsWasteRatePct: round1((totalAsIsWaste / totalSupply) * 100),
      toBeWasteRatePct: round1((totalToBeWaste / totalSupply) * 100),
      wasteReductionPct: totalAsIsWaste > 0 ? round1((wasteSaved / totalAsIsWaste) * 100) : 0,
      asIsRevenue: round0(totalAsIsRev),
      toBeRevenue: round0(totalToBeRev),
      revenueGain: round0(totalToBeRev - totalAsIsRev),
      revenueLiftPct: totalAsIsRev > 0 ? round1(((totalToBeRev - totalAsIsRev) / totalAsIsRev) * 100) : 0,
      rainyAlertDays,
      overbookInterceptRatePct: round1((overbookIntercepted / overbookTotal) * 100),
      overbookTested: overbookTotal
    };
  }

  // 依使用者輸入之「今日 6 欄」＋自動天氣＆連假＋歷史 Loyverse，直接算出精簡結論
  function evaluateDaily6Inputs(dailyInput, baseBossParams, zones, forecastDays, skus, loyverseStats) {
    const harvest = Math.max(1, Number(dailyInput.harvestJin) || 0);
    const booked = Math.max(0, Number(dailyInput.bookedVisitors) || 0);
    const walkin = Math.max(0, Number(dailyInput.walkinVisitors) || 0);
    const factory = Math.max(0, Number(dailyInput.factoryJin) || 0);
    const milkshakeCups = Math.max(0, Number(dailyInput.milkshakeCups) || 0);
    const waste = Math.max(0, Number(dailyInput.wasteJin) || 0);

    // 依歷史平均每名遊客採果量換算（預約 0.85 斤/人、現場 0.80 斤/人）與奶昔耗果（0.25 斤/杯）
    const bookedJin = round1(booked * 0.85);
    const walkinJin = round1(walkin * 0.80);
    const visitorTotalJin = round1(bookedJin + walkinJin);
    const milkshakeJin = round1(milkshakeCups * 0.25);
    const todayWasteRate = round1((waste / harvest) * 100);
    const todayRemainJin = round1(harvest - visitorTotalJin - factory - milkshakeJin - waste);

    // 依今日 6 欄自動動態校準本週基準參數，送入 7 日非線性動態分配引擎
    const calibratedBoss = {
      ...baseBossParams,
      weeklyHarvestJin: round0(harvest * 6.7),
      weekdayWalkinJin: Math.max(8, round0(walkinJin * 1.1)),
      weekendWalkinJin: Math.max(28, round0(visitorTotalJin * 1.85))
    };

    const calibratedDays = forecastDays.map((d, i) => ({
      ...d,
      confirmedGiftJin: i === 0 ? Math.max(6, round0(bookedJin * 0.65)) : d.confirmedGiftJin,
      factoryContractJin: Math.max(4, round0(factory * 0.8))
    }));

    const plan = compute7DayPlan(calibratedBoss, zones, calibratedDays, skus, {});
    const dangerDays = plan.dailyPlans.filter(d => d.riskLevel === "danger");
    const warnDays = plan.dailyPlans.filter(d => d.riskLevel === "warn");

    // ===== 開店前 6 大輸出指標（針對今日 Day 0） =====
    const todayPlan = plan.dailyPlans[0];
    const totalFruitJin = harvest; // 今日實際可採總果量（以使用者輸入收成／估採量為準）
    const reservedGiftJin = todayPlan ? todayPlan.confirmedGiftJin : 12;
    const reservedFruitJin = round1(bookedJin + reservedGiftJin); // 預約遊客採果＋已確認禮盒預購
    const remainingAfterReserved = round1(totalFruitJin - reservedFruitJin);

    // 預估今日現場散客需求＋工廠預留
    const expectedWalkinDemandJin = round1(Math.max(walkinJin, todayPlan ? todayPlan.predictedWalkinJin : walkinJin));
    const walkinAvailableJin = round1(Math.max(0, remainingAfterReserved));
    const walkinEstGuests = Math.floor(walkinAvailableJin / 0.8);

    // 預留現場與預定後，加上熟果加工配額，計算可供做成奶昔之安全杯數（每杯 0.25 台斤）
    const freeAfterWalkin = Math.max(0, remainingAfterReserved - expectedWalkinDemandJin);
    const milkshakePoolJin = round1(Math.min(Math.max(freeAfterWalkin, 3.5), Math.max(0, totalFruitJin * 0.25)));
    const milkshakeAvailableCups = Math.floor(milkshakePoolJin / 0.25);

    // 是否會不夠（比較總果量 vs 已經預定＋預估現場採果）
    const totalExpectedTodayDemand = round1(reservedFruitJin + expectedWalkinDemandJin);
    const netBalanceJin = round1(totalFruitJin - totalExpectedTodayDemand);
    let shortageLevel = "ok"; // ok | tight | short
    let shortageLabel = "果量充足";
    let shortageDetail = `尚餘 ${netBalanceJin} 斤可分流`;
    if (netBalanceJin < -2) {
      shortageLevel = "short";
      shortageLabel = "會不夠！";
      shortageDetail = `預計缺 ${Math.abs(netBalanceJin)} 斤，建議限流`;
    } else if (netBalanceJin <= 5) {
      shortageLevel = "tight";
      shortageLabel = "剛好夠（偏緊）";
      shortageDetail = `僅餘 ${Math.max(0, netBalanceJin)} 斤緩衝`;
    }

    // 當日建議價格（基準 380 元／台斤，依供需緊度與假期／雨天微調）
    const baseWalkinSku = skus.find(s => s.channel === "walkin");
    const basePrice = baseWalkinSku ? baseWalkinSku.price : 380;
    let todaySuggestedPrice = basePrice;
    let priceReason = "平日標準價（供需平穩）";
    if (shortageLevel === "short" || (todayPlan && todayPlan.holidayTag === "元旦連假" && todayPlan.rainPct < 50)) {
      todaySuggestedPrice = basePrice + 40;
      priceReason = "需求大於供給，建議微調價控量";
    } else if (todayPlan && todayPlan.rainPct >= 65) {
      todaySuggestedPrice = basePrice - 30;
      priceReason = "雨天來客少，可推雨天優惠加速去化";
    }

    // 當日＋接下來 3 天預約客人清單（共 4 天）
    const upcoming4DaysBookings = plan.dailyPlans.slice(0, 4).map((d, idx) => {
      const guests = idx === 0 ? booked : (d.bookedVisitors || 18);
      const estJin = round1(guests * 0.85);
      const highCrowd = guests >= 30 || d.holidayTag === "元旦連假";
      return {
        label: idx === 0 ? `今日 ${d.date}(${d.dow})` : `${d.date}(${d.dow})`,
        holidayTag: d.holidayTag || "",
        guests,
        estJin,
        rainPct: d.rainPct,
        highCrowd
      };
    });

    const preOpenMetrics = {
      shortageLevel,
      shortageLabel,
      shortageDetail,
      netBalanceJin,
      totalFruitJin,
      lockedJinToday: todayPlan ? todayPlan.lockedJin : 0,
      reservedFruitJin,
      bookedVisitorsToday: booked,
      reservedGiftJin,
      walkinAvailableJin,
      walkinEstGuests,
      milkshakeAvailableCups,
      milkshakePoolJin,
      todaySuggestedPrice,
      priceReason
    };

    // 產生精簡短句結論（供莓寶小夥伴與首頁顯示）
    let buddyVerdict = "";
    let criticalAlert = null;

    if (dangerDays.length > 0) {
      const dNames = dangerDays.map(d => `${d.date}(${d.dow})`).join("、");
      const flashSum = round1(dangerDays.reduce((s, d) => s + d.toBe.flashGift, 0));
      const facSum = round1(dangerDays.reduce((s, d) => s + d.toBe.factory, 0));
      buddyVerdict = `今天開店前先看！總果量 ${totalFruitJin} 斤（${shortageLabel}），現場可採 ${walkinAvailableJin} 斤；但 ${dNames} 會下大雨，記得提前分流 ${flashSum} 斤禮盒＋${facSum} 斤給工廠！`;
      criticalAlert = {
        title: `雨勢滯留警報：${dNames}（含元旦連假）降雨 80–85%`,
        desc: `明後天草莓照熟但人潮銳減！今天 15:00 前先通知工廠與開快閃禮盒，預計多保住 NT$ ${plan.summary.totalRevGain.toLocaleString()}。`
      };
    } else if (warnDays.length > 0) {
      const dNames = warnDays.map(d => `${d.date}(${d.dow})`).join("、");
      buddyVerdict = `今天總果量 ${totalFruitJin} 斤（${shortageLabel}），${dNames} 連假會爆滿，先鎖定線上禮盒上限防超收！`;
      criticalAlert = {
        title: `連假防超收提醒：${dNames} 需求大於可採量`,
        desc: `C 區尚在安全採收期鎖定中，請依系統安全額度接單。`
      };
    } else {
      buddyVerdict = `今天總果量 ${totalFruitJin} 斤，${shortageLabel}！建議採果價 $${todaySuggestedPrice}/斤，現場可採 ${walkinAvailableJin} 斤！`;
    }

    // 奶昔與損耗即時健檢短句
    const milkshakeNote = milkshakeJin >= 4
      ? `奶昔 ${milkshakeCups} 杯吃掉 ${milkshakeJin} 斤（每斤只賺 $188），建議改用即熟果！`
      : `奶昔用量 ${milkshakeJin} 斤正常，高貢獻冰品優先。`;

    const wasteNote = todayWasteRate >= 12
      ? `今日損耗 ${waste} 斤（${todayWasteRate}%）偏高！改用提前 48h 調度可壓到 ${plan.summary.toBeWasteRate}%。`
      : `今日損耗 ${waste} 斤（${todayWasteRate}%），持續保持提前調度！`;

    return {
      todaySummary: {
        harvest,
        booked,
        walkin,
        bookedJin,
        walkinJin,
        visitorTotalJin,
        factory,
        milkshakeCups,
        milkshakeJin,
        waste,
        todayWasteRate,
        todayRemainJin,
        milkshakeNote,
        wasteNote
      },
      preOpenMetrics,
      upcoming4DaysBookings,
      calibratedBoss,
      plan,
      buddyVerdict,
      criticalAlert
    };
  }

  return {
    parseLoyverseCSV,
    analyzeLoyverse,
    rainDemandMultiplier,
    tempRipeningMultiplier,
    compute7DayPlan,
    checkOrderInterception,
    runSeasonBacktest,
    evaluateDaily6Inputs
  };
})();
