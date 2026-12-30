// 莓煩惱 BerryGuard — A 草莓園基準設定、6 觀測段樣本與四組示範情境（對應規格第 4 步）
window.BerryData = (function () {
  const FARM_INFO = {
    name: "A 草莓園",
    plants: 10000,
    weeklyYield: "70～80 斤",
    freezerCap: 50,
    staffWeekday: "1 人",
    staffWeekend: "3～4 人"
  };

  // 6 個觀測段（3 層 × 2 段，每段 5 株、共 30 株）
  // 合計：全熟 6、轉色 4、白果 5、綠果 9、裂果 1（裂果不計入 ripe）
  const DEFAULT_SEGMENTS = [
    { id: "wind1",  stratum: "低窪易積水", name: "低窪 1", ripe: 1, turning: 1, white: 1, green: 2, cracked: 1 },
    { id: "wind2",  stratum: "低窪易積水", name: "低窪 2", ripe: 1, turning: 0, white: 1, green: 1, cracked: 0 },
    { id: "sun1",   stratum: "日照充足",   name: "日照 1", ripe: 2, turning: 1, white: 1, green: 2, cracked: 0 },
    { id: "sun2",   stratum: "日照充足",   name: "日照 2", ripe: 1, turning: 1, white: 1, green: 1, cracked: 0 },
    { id: "shade1", stratum: "遮陰",       name: "遮陰 1", ripe: 0, turning: 1, white: 1, green: 2, cracked: 0 },
    { id: "shade2", stratum: "遮陰",       name: "遮陰 2", ripe: 1, turning: 0, white: 0, green: 1, cracked: 0 }
  ];

  const ZONE_META = [
    { key: "low",   shareKey: "shareLow",   label: "低窪易積水", segIds: ["wind1", "wind2"] },
    { key: "sun",   shareKey: "shareSun",   label: "日照充足",   segIds: ["sun1", "sun2"] },
    { key: "shade", shareKey: "shareShade", label: "遮陰",       segIds: ["shade1", "shade2"] }
  ];

  // 四組示範情境（共用值：rainDay: 1, freezerStock: 20）
  // 驗收：
  // A: beforeRain 49.3, pick 24.9, toSell 20,  toFreeze 4.9,  threshold 58
  // B: beforeRain 48.2, pick 11.9, toSell 0,   toFreeze 11.9, threshold 64
  // C: beforeRain 48.2, pick 15.5, toSell 0,   toFreeze 15.5, threshold 64
  // D: beforeRain 49.3, pick 12.5, toSell 7.6, toFreeze 4.9,  threshold null
  const DEMO_SCENARIOS = {
    A: {
      id: "A",
      label: "A 週三，明天大雨",
      shortLabel: "情境 A",
      todayLabel: "12/30（三）",
      startDow: 3, // 3 = 週三
      rainDay: 1,
      endDay: 4,
      rainMm: 25,
      rainProb: 0.7,
      rainHoursByDay: { 1: 5 },
      freezerStock: 20,
      sellable: 20,
      temps: [20, 18, 14, 14, 16, 17, 18],
      demand: [7, 7, 7, 25, 25, 7, 7],
      dailyRainMm: [0, 25, 2, 0, 0, 1, 0],
      dailyRainProb: [0.2, 0.7, 0.3, 0.15, 0.1, 0.2, 0.2],
      dates: ["12/30", "12/31", "01/01", "01/02", "01/03", "01/04", "01/05"],
      dows: ["三", "四", "五", "六", "日", "一", "二"]
    },
    B: {
      id: "B",
      label: "B 週五，週末有雨 50%",
      shortLabel: "情境 B",
      todayLabel: "01/01（五）",
      startDow: 5, // 5 = 週五
      rainDay: 1,
      endDay: 2,
      rainMm: 25,
      rainProb: 0.5,
      rainHoursByDay: { 1: 5, 2: 5 },
      freezerStock: 20,
      sellable: 0,
      temps: [18, 16, 16, 17, 18, 18, 19],
      demand: [7, 25, 25, 7, 7, 7, 7],
      dailyRainMm: [1, 25, 20, 2, 0, 0, 1],
      dailyRainProb: [0.25, 0.5, 0.5, 0.2, 0.15, 0.15, 0.2],
      dates: ["01/01", "01/02", "01/03", "01/04", "01/05", "01/06", "01/07"],
      dows: ["五", "六", "日", "一", "二", "三", "四"]
    },
    C: {
      id: "C",
      label: "C 週五，週末有雨 80%",
      shortLabel: "情境 C",
      todayLabel: "01/01（五）",
      startDow: 5,
      rainDay: 1,
      endDay: 2,
      rainMm: 25,
      rainProb: 0.8,
      rainHoursByDay: { 1: 5, 2: 5 },
      freezerStock: 20,
      sellable: 0,
      temps: [18, 16, 16, 17, 18, 18, 19],
      demand: [7, 25, 25, 7, 7, 7, 7],
      dailyRainMm: [1, 25, 22, 2, 0, 0, 1],
      dailyRainProb: [0.25, 0.8, 0.8, 0.2, 0.15, 0.15, 0.2],
      dates: ["01/01", "01/02", "01/03", "01/04", "01/05", "01/06", "01/07"],
      dows: ["五", "六", "日", "一", "二", "三", "四"]
    },
    D: {
      id: "D",
      label: "D 小雨",
      shortLabel: "情境 D",
      todayLabel: "12/30（三）",
      startDow: 3,
      rainDay: 1,
      endDay: 4,
      rainMm: 5,
      rainProb: 0.7,
      rainHoursByDay: { 1: 1 },
      freezerStock: 20,
      sellable: 20,
      temps: [20, 18, 14, 14, 16, 17, 18],
      demand: [7, 7, 7, 25, 25, 7, 7],
      dailyRainMm: [0, 5, 1, 0, 0, 0, 0],
      dailyRainProb: [0.2, 0.7, 0.25, 0.15, 0.1, 0.2, 0.2],
      dates: ["12/30", "12/31", "01/01", "01/02", "01/03", "01/04", "01/05"],
      dows: ["三", "四", "五", "六", "日", "一", "二"]
    }
  };

  // Loyverse 示範紀錄（用於計算平日／假日平均採果量，對齊 demand 7 / 25 斤）
  const DEFAULT_LOYVERSE_RECORDS = [
    { date: "2026-12-21", dow: "一", item: "現場採果", qty: 6.5 },
    { date: "2026-12-22", dow: "二", item: "現場採果", qty: 7.2 },
    { date: "2026-12-23", dow: "三", item: "現場採果", qty: 7.0 },
    { date: "2026-12-24", dow: "四", item: "現場採果", qty: 6.8 },
    { date: "2026-12-25", dow: "五", item: "現場採果", qty: 7.5 },
    { date: "2026-12-26", dow: "六", item: "現場採果", qty: 26.0 },
    { date: "2026-12-27", dow: "日", item: "現場採果", qty: 24.0 }
  ];

  // 各卡片「？」說明文字（平時收合，點「？」才開啟）
  const HELP_TEXTS = {
    main: {
      title: "今日採收建議怎麼算？",
      body: "依據 30 株抽樣熟果推算全園 10,000 株雨前熟果量，再依未來雨量、降雨機率、冷凍庫空間與人力上限，由決策模型算出今天建議先採的台斤數。點「修改」可用滑桿微調。"
    },
    zoneOrder: {
      title: "先採哪一區說明",
      body: "初期三區使用相同雨損率，累積回填資料後再分別校正。"
    },
    alloc: {
      title: "採收分配圖說明",
      body: "整條長度代表雨前樹上預估熟果總量（台斤），依模型拆分為「先採販售」、「先採冷凍」與「留在樹上」三段。"
    },
    gauge: {
      title: "降雨門檻怎麼看？",
      body: "指針代表目標雨日的降雨機率，紅線是模型算出的臨界門檻。超過門檻表示提前採收較划算（顯示「提前採」）；若當日雨量未達大雨門檻（12.7 毫米），則不畫門檻線並顯示「不需判斷」。"
    },
    freezer: {
      title: "冷凍庫水位說明",
      body: "冷凍庫上限為 50 斤。水位圖顯示目前庫存與今日預計放入冷凍的熟果量，避免冷凍空間爆滿。"
    },
    compare: {
      title: "採與不採比較說明",
      body: "此為依模型降雨損失參數推算之「情境估算」，比較大雨來臨時「完全不先採」與「照建議先採」的預估丟棄量，非實測保證值。"
    },
    weather3: {
      title: "未來 3 天天氣來源",
      body: "連線時由 Open-Meteo 取得未來 7 天預報（日均溫、總雨量與最高降雨機率），計算營業時間內（9:00–17:00）每小時達 0.5 毫米之降雨時數；離線時切換為示範情境。"
    },
    sample: {
      title: "30 株分層抽樣法",
      body: "全園 10,000 株分為 3 層（低窪易積水、日照充足、遮陰），每層取 2 段、每段 5 株，共 30 株。裂果只做紀錄，不計入全熟果（ripe）。"
    },
    ripeness: {
      title: "熟度分布圖",
      body: "即時統計 6 個觀測段（30 株）的五種果實顆數，連動至雨前採收模型。"
    },
    todayLog: {
      title: "今日回報紀錄",
      body: "記錄今天實際採收、冷凍與丟棄台斤數，儲存後將自動更新「本週趨勢」的去化圖與估計／實際比較圖。"
    },
    loyverse: {
      title: "Loyverse CSV 匯入",
      body: "上傳現有 Loyverse POS 匯出之 CSV 銷售報表，系統自動整理「平日平均」與「假日平均」採果台斤數，作為需求參考。"
    },
    trend7: {
      title: "7 日熟果與需求圖",
      body: "長條代表每日預計熟果（依日均溫積溫推算），折線代表預計現場採果需求，背景淡藍直條表示每日雨量（毫米）。"
    },
    donut: {
      title: "熟果去化分布",
      body: "彙整目前建議／紀錄之熟果去向：現場採果、冷凍加工、先採販售與預估丟棄台斤數。"
    },
    estActual: {
      title: "估計與實際比較",
      body: "呈現每日模型估計採收量與園主於「填寫資料」實際回報採收量之對照；無實測紀錄時保持空白，不補假數字。"
    },
    aiRoles: {
      title: "AI 影子決策四角色",
      body: "由財務、營運、行銷、法務與食安四個角度檢視同一份採收建議。點開角色卡片可看優點、缺點與風險。未填 API Key 時使用內建規則並標示「離線示範」。"
    },
    aiRisk: {
      title: "三大風險橫條",
      body: "依目前雨量、剩餘熟果、冷凍水位與人力上限，估算「雨損」、「賣不完」與「人力」三項壓力指標（0–100）。"
    },
    aiDeid: {
      title: "送出前去識別化",
      body: "呼叫外部 AI 前，於本機將園區名稱與敏感金額轉為代號或級距，並須經園主勾選同意後才送出。"
    }
  };

  return {
    FARM_INFO,
    DEFAULT_SEGMENTS,
    ZONE_META,
    DEMO_SCENARIOS,
    DEFAULT_LOYVERSE_RECORDS,
    HELP_TEXTS
  };
})();
