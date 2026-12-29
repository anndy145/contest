// 莓煩惱 BerryGuard — 樣本彙總、決策呼叫、7 日趨勢、Loyverse 解析與 Open-Meteo 天氣串接
// 注意：所有核心決策公式均委派予 js/decision.js（window.BerryDecision.decide），不改寫公式
window.BerryEngine = (function () {
  const OPEN_METEO_URL =
    "https://api.open-meteo.com/v1/forecast?latitude=24.68&longitude=121.10&daily=temperature_2m_mean,precipitation_sum,precipitation_probability_max&hourly=precipitation&timezone=Asia%2FTaipei&forecast_days=7";

  const DEFAULT_WEATHER_CFG = {
    openHour: 9,
    closeHour: 17,
    rainHourMm: 0.5
  };

  function round1(x) {
    return Math.round(x * 10) / 10;
  }

  // 彙總 6 個觀測段（裂果只記錄，不計入 ripe）
  function sumSegments(segments) {
    return segments.reduce(
      (acc, s) => {
        acc.ripe += Math.max(0, Number(s.ripe) || 0);
        acc.turning += Math.max(0, Number(s.turning) || 0);
        acc.white += Math.max(0, Number(s.white) || 0);
        acc.green += Math.max(0, Number(s.green) || 0);
        acc.cracked += Math.max(0, Number(s.cracked) || 0);
        return acc;
      },
      { ripe: 0, turning: 0, white: 0, green: 0, cracked: 0 }
    );
  }

  // 呼叫不可修改之 window.BerryDecision.decide
  function runDecision(segments, weatherData, freezerStock, sellable, paramOverrides) {
    const counts = sumSegments(segments);
    const input = {
      ripe: counts.ripe,
      turning: counts.turning,
      white: counts.white,
      temps: weatherData.temps,
      demand: weatherData.demand,
      rainDay: weatherData.rainDay,
      endDay: weatherData.endDay,
      rainMm: weatherData.rainMm,
      rainHoursByDay: weatherData.rainHoursByDay,
      rainProb: weatherData.rainProb,
      freezerStock: freezerStock,
      sellable: sellable
    };
    const result = window.BerryDecision.decide(input, paramOverrides);
    return { counts, input, result };
  }

  // 推算 7 日預計熟果、採果需求與雨量毫米（供分頁三 7 日趨勢圖使用）
  function compute7DaySeries(segments, weatherData, paramOverrides) {
    const p = Object.assign({}, window.BerryDecision.PARAMS, paramOverrides || {});
    const counts = sumSegments(segments);
    const k = p.calib * p.plants / p.samplePlants * p.berryG / 600;
    const R = counts.ripe * k;
    const T = counts.turning * k;
    const W = counts.white * k;
    const clip = x => Math.max(0, Math.min(1, x));

    let cumHU = 0;
    let prevTP = 0;
    let prevWP = 0;
    const daysLen = Math.min(7, weatherData.temps.length);
    const out = [];

    for (let i = 0; i < daysLen; i++) {
      cumHU += Math.max(0, weatherData.temps[i] - p.baseTemp);
      const tp = T * clip(cumHU / p.huTurning);
      const wp = W * clip((cumHU - p.huTurning) / (p.huWhite - p.huTurning));
      const dailyRipe = i === 0 ? (R + tp + wp) : ((tp - prevTP) + (wp - prevWP));
      prevTP = tp;
      prevWP = wp;

      out.push({
        date: (weatherData.dates && weatherData.dates[i]) || `D+${i}`,
        dow: (weatherData.dows && weatherData.dows[i]) || "",
        ripeJin: round1(Math.max(0, dailyRipe)),
        demandJin: round1(weatherData.demand[i] || 7),
        rainMm: round1((weatherData.dailyRainMm && weatherData.dailyRainMm[i]) || 0),
        rainProbPct: Math.round(((weatherData.dailyRainProb && weatherData.dailyRainProb[i]) || 0) * 100),
        tempC: round1(weatherData.temps[i] || 18)
      });
    }
    return out;
  }

  // 彙整熟果去化分布（現場採果、冷凍加工、先採販售、丟棄）
  function computeDisposition(decisionRes, todayLog) {
    const walkin = round1(Math.max(0, decisionRes.stay - decisionRes.wasteIfPick));
    const frozen = round1(decisionRes.toFreeze + (todayLog ? Number(todayLog.freezeJin) || 0 : 0));
    const groupBuy = round1(decisionRes.toSell);
    const waste = round1(decisionRes.wasteIfPick + (todayLog ? Number(todayLog.wasteJin) || 0 : 0));
    return { walkin, frozen, groupBuy, waste };
  }

  // 解析 Loyverse 匯出 CSV（支援中英文欄位）
  function parseLoyverseCSV(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) return { ok: false, error: "CSV 內容不足" };

    const headers = lines[0].split(",").map(h => h.replace(/^"|"$/g, "").trim().toLowerCase());
    const findCol = (keys) => headers.findIndex(h => keys.some(k => h.includes(k)));

    const iDate = findCol(["date", "日期"]);
    const iItem = findCol(["item", "品項", "商品"]);
    const iQty = findCol(["quantity", "qty", "數量", "items sold"]);

    if (iQty === -1) return { ok: false, error: "找不到數量欄位" };

    const dows = ["日", "一", "二", "三", "四", "五", "六"];
    const records = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map(c => c.replace(/^"|"$/g, "").trim());
      const qty = parseFloat(cols[iQty]);
      if (isNaN(qty)) continue;
      const item = iItem !== -1 ? (cols[iItem] || "現場採果") : "現場採果";
      if (iItem !== -1 && !item.includes("採果") && !item.includes("草莓") && !item.toLowerCase().includes("berry")) {
        continue;
      }
      const dateStr = iDate !== -1 && cols[iDate] ? cols[iDate] : "2026-12-30";
      const dt = new Date(dateStr);
      const dow = isNaN(dt.getTime()) ? "一" : dows[dt.getDay()];
      records.push({ date: dateStr, dow, item, qty });
    }
    if (!records.length) return { ok: false, error: "未解析到採果紀錄" };
    return { ok: true, records };
  }

  // 計算平日與假日平均採果量（斤）
  function summarizeLoyverseAvg(records) {
    const byDate = {};
    records.forEach(r => {
      const key = `${r.date}|${r.dow}`;
      byDate[key] = (byDate[key] || 0) + (Number(r.qty) || 0);
    });
    const weekdayVals = [];
    const weekendVals = [];
    Object.keys(byDate).forEach(k => {
      const dow = k.split("|")[1];
      if (dow === "六" || dow === "日") weekendVals.push(byDate[k]);
      else weekdayVals.push(byDate[k]);
    });
    const avg = (arr, fallback) => arr.length ? round1(arr.reduce((s, v) => s + v, 0) / arr.length) : fallback;
    return {
      weekdayAvg: avg(weekdayVals, 7),
      weekendAvg: avg(weekendVals, 25),
      dayCount: Object.keys(byDate).length
    };
  }

  // 串接 Open-Meteo 7 日天氣預報（規格第 3 步）
  async function fetchLiveWeather(weatherCfg, weekdayDemand, weekendDemand, paramOverrides) {
    const cfg = Object.assign({}, DEFAULT_WEATHER_CFG, weatherCfg || {});
    const p = Object.assign({}, window.BerryDecision.PARAMS, paramOverrides || {});

    try {
      const resp = await fetch(OPEN_METEO_URL);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      const times = data.daily && data.daily.time;
      const temps = data.daily && data.daily.temperature_2m_mean;
      const rainSums = data.daily && data.daily.precipitation_sum;
      const rainProbsMax = data.daily && data.daily.precipitation_probability_max;
      const hTimes = data.hourly && data.hourly.time;
      const hPrecip = data.hourly && data.hourly.precipitation;

      if (!Array.isArray(times) || times.length < 4) {
        throw new Error("預報天數不足");
      }

      const dowsZh = ["日", "一", "二", "三", "四", "五", "六"];
      const n = Math.min(7, times.length);
      const dates = [];
      const dows = [];
      const dowNums = [];
      const demand = [];
      const dailyRainMm = [];
      const dailyRainProb = [];
      const cleanTemps = [];

      for (let i = 0; i < n; i++) {
        const dt = new Date(times[i] + "T00:00:00");
        const dowIdx = dt.getDay();
        dates.push(times[i].slice(5).replace("-", "/"));
        dows.push(dowsZh[dowIdx]);
        dowNums.push(dowIdx);
        demand.push(dowIdx === 0 || dowIdx === 6 ? (weekendDemand || 25) : (weekdayDemand || 7));
        dailyRainMm.push(round1(Number(rainSums[i]) || 0));
        dailyRainProb.push((Number(rainProbsMax[i]) || 0) / 100);
        cleanTemps.push(round1(Number(temps[i]) || 18));
      }

      // 計算每天營業時間（預設 9:00～17:00）雨量達 0.5 毫米的時數
      const rainHoursByDay = {};
      if (Array.isArray(hTimes) && Array.isArray(hPrecip)) {
        const dateIdxMap = {};
        for (let i = 0; i < n; i++) dateIdxMap[times[i]] = i;
        for (let j = 0; j < hTimes.length; j++) {
          const iso = hTimes[j];
          const dayKey = iso.slice(0, 10);
          const hour = parseInt(iso.slice(11, 13), 10);
          const dIdx = dateIdxMap[dayKey];
          if (dIdx !== undefined && hour >= cfg.openHour && hour <= cfg.closeHour) {
            if ((Number(hPrecip[j]) || 0) >= cfg.rainHourMm) {
              rainHoursByDay[dIdx] = (rainHoursByDay[dIdx] || 0) + 1;
            }
          }
        }
      }

      // rainDay：從明天起 3 天內，第一個雨量達 12.7 毫米的日子；沒有則設為 1
      let rainDay = 1;
      for (let i = 1; i <= Math.min(3, n - 1); i++) {
        if (dailyRainMm[i] >= p.rainMm) {
          rainDay = i;
          break;
        }
      }

      // endDay：rainDay 起（含當日）最近的星期日，不可超出 7 天預報
      let endDay = n - 1;
      for (let i = rainDay; i < n; i++) {
        if (dowNums[i] === 0) {
          endDay = i;
          break;
        }
      }

      return {
        ok: true,
        weather: {
          todayLabel: `${dates[0]}（${dows[0]}）`,
          startDow: dowNums[0],
          rainDay,
          endDay,
          rainMm: dailyRainMm[rainDay],
          rainProb: dailyRainProb[rainDay],
          rainHoursByDay,
          temps: cleanTemps,
          demand,
          dailyRainMm,
          dailyRainProb,
          dates,
          isoDates: times.slice(0, n),
          dows
        }
      };
    } catch (_) {
      return { ok: false };
    }
  }

  return {
    OPEN_METEO_URL,
    DEFAULT_WEATHER_CFG,
    sumSegments,
    runDecision,
    compute7DaySeries,
    computeDisposition,
    parseLoyverseCSV,
    summarizeLoyverseAvg,
    fetchLiveWeather
  };
})();
