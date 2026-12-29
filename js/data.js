// 莓煩惱 BerryGuard — 預設資料集、系統自動天氣＆假期行事曆、今日 6 欄輸入
window.BerryData = (function () {
  // 使用者唯一需要手動輸入的 6 個欄位（今日現場回報）
  const DEFAULT_DAILY_INPUT = {
    harvestJin: 42,      // 1. 草莓收成數量（台斤）
    bookedVisitors: 22,  // 2. 預約遊客量（人，歷史平均 0.85 台斤/人）
    walkinVisitors: 16,  // 3. 現場遊客量（人，歷史平均 0.80 台斤/人）
    factoryJin: 10,      // 4. 給工廠的草莓量（台斤）
    milkshakeCups: 20,   // 5. 奶昔用量（杯，0.25 台斤/杯 = 5 台斤）
    wasteJin: 6          // 6. 損耗（台斤）
  };

  // 系統自動查詢：新竹關西未來 7 日天氣 ＋ 臺灣 2026/2027 元旦連假行事曆（含每日預約客數，唯讀固定）
  const AUTO_FORECAST_DAYS = [
    { date: "12/30", dow: "三", isWeekend: false, holidayTag: "",        rainPct: 20, tempC: 21, weather: "多雲", iconKey: "weatherPartly", bookedVisitors: 22, confirmedGiftJin: 12, factoryContractJin: 8 },
    { date: "12/31", dow: "四", isWeekend: false, holidayTag: "跨年夜",  rainPct: 80, tempC: 23, weather: "大雨", iconKey: "weatherRain",   bookedVisitors: 14, confirmedGiftJin: 10, factoryContractJin: 8 },
    { date: "01/01", dow: "五", isWeekend: true,  holidayTag: "元旦連假", rainPct: 85, tempC: 24, weather: "豪雨", iconKey: "weatherStorm",  bookedVisitors: 32, confirmedGiftJin: 16, factoryContractJin: 10 },
    { date: "01/02", dow: "六", isWeekend: true,  holidayTag: "元旦連假", rainPct: 30, tempC: 22, weather: "多雲", iconKey: "weatherPartly", bookedVisitors: 54, confirmedGiftJin: 20, factoryContractJin: 8 },
    { date: "01/03", dow: "日", isWeekend: true,  holidayTag: "元旦連假", rainPct: 15, tempC: 21, weather: "晴朗", iconKey: "weatherSun",    bookedVisitors: 48, confirmedGiftJin: 18, factoryContractJin: 8 },
    { date: "01/04", dow: "一", isWeekend: false, holidayTag: "",        rainPct: 20, tempC: 20, weather: "晴雲", iconKey: "weatherPartly", bookedVisitors: 12, confirmedGiftJin: 10, factoryContractJin: 8 },
    { date: "01/05", dow: "二", isWeekend: false, holidayTag: "",        rainPct: 25, tempC: 21, weather: "多雲", iconKey: "weatherPartly", bookedVisitors: 15, confirmedGiftJin: 11, factoryContractJin: 8 }
  ];

  // 系統自動查詢：接下來會遇到的臺灣重要假期（高人潮提醒）
  const UPCOMING_HOLIDAYS = [
    { name: "跨年夜", dateRange: "12/31（四）", daysAway: 1, crowdBoost: "1.4 倍", tip: "下午起可能有出遊潮，但預報大雨請先備室內動線與禮盒" },
    { name: "元旦 3 天連假", dateRange: "01/01（五）– 01/03（日）", daysAway: 2, crowdBoost: "2.4 倍", tip: "01/02、01/03 放晴預計爆滿！提前鎖定線上禮盒上限防超收" },
    { name: "農曆春節前採購週", dateRange: "01/23（六）– 01/27（三）", daysAway: 24, crowdBoost: "2.0 倍", tip: "禮盒送禮需求將大增，建議預留 A、D 區大果" }
  ];

  const DEFAULT_BOSS_PARAMS = {
    farmName: "夢莓莊園（匿名代稱）",
    region: "新竹關西",
    ownerName: "林老闆",
    weeklyHarvestJin: 280,
    weekdayWalkinJin: 20,
    weekendWalkinJin: 64,
    weeklyWasteJin: 38,
    splitWalkinPct: 55,
    splitGiftPct: 25,
    splitFactoryPct: 20,
    zoneCount: 4,
    ripeningLagDays: 2,
    phiSafetyDays: 5,
    strawberryCostPerJin: 140
  };

  // Loyverse POS 對應品項主檔（計算每台斤草莓邊際貢獻）
  const DEFAULT_SKUS = [
    { id: "SKU-01", name: "現場採果（每台斤）", channel: "walkin", loyverseCategory: "現場採果", price: 380, otherVarCost: 15, berryJinPerUnit: 1.0, acceptsOverripe: false },
    { id: "SKU-02", name: "精選草莓禮盒（1台斤）", channel: "gift", loyverseCategory: "禮盒預購", price: 450, otherVarCost: 95, berryJinPerUnit: 1.0, acceptsOverripe: false },
    { id: "SKU-03", name: "工廠代工鮮果（每台斤）", channel: "factory", loyverseCategory: "工廠代工", price: 210, otherVarCost: 12, berryJinPerUnit: 1.0, acceptsOverripe: true },
    { id: "SKU-04", name: "手作草莓冰淇淋（1份）", channel: "process", loyverseCategory: "園內甜品", price: 85, otherVarCost: 26, berryJinPerUnit: 0.08, acceptsOverripe: true },
    { id: "SKU-05", name: "鮮果草莓冰棒（1支）", channel: "process", loyverseCategory: "園內甜品", price: 55, otherVarCost: 11, berryJinPerUnit: 0.09, acceptsOverripe: true },
    { id: "SKU-06", name: "濃郁草莓奶昔（1杯）", channel: "process", loyverseCategory: "園內甜品", price: 95, otherVarCost: 48, berryJinPerUnit: 0.25, acceptsOverripe: true },
    { id: "SKU-07", name: "觀葉植物（副業）", channel: "other", loyverseCategory: "植物副業", price: 250, otherVarCost: 120, berryJinPerUnit: 0, acceptsOverripe: false }
  ];

  // 內建 14 日 Loyverse 歷史銷售紀錄
  const DEFAULT_LOYVERSE_RECORDS = [
    { date: "2026-12-16", dow: "三", rainPct: 20, item: "現場採果（每台斤）", category: "現場採果", qty: 18, grossSales: 6840 },
    { date: "2026-12-16", dow: "三", rainPct: 20, item: "精選草莓禮盒（1台斤）", category: "禮盒預購", qty: 10, grossSales: 4500 },
    { date: "2026-12-16", dow: "三", rainPct: 20, item: "手作草莓冰淇淋（1份）", category: "園內甜品", qty: 24, grossSales: 2040 },
    { date: "2026-12-16", dow: "三", rainPct: 20, item: "濃郁草莓奶昔（1杯）", category: "園內甜品", qty: 16, grossSales: 1520 },
    { date: "2026-12-17", dow: "四", rainPct: 75, item: "現場採果（每台斤）", category: "現場採果", qty: 5, grossSales: 1900 },
    { date: "2026-12-17", dow: "四", rainPct: 75, item: "精選草莓禮盒（1台斤）", category: "禮盒預購", qty: 8, grossSales: 3600 },
    { date: "2026-12-17", dow: "四", rainPct: 75, item: "工廠代工鮮果（每台斤）", category: "工廠代工", qty: 14, grossSales: 2940 },
    { date: "2026-12-17", dow: "四", rainPct: 75, item: "鮮果草莓冰棒（1支）", category: "園內甜品", qty: 9, grossSales: 495 },
    { date: "2026-12-19", dow: "六", rainPct: 10, item: "現場採果（每台斤）", category: "現場採果", qty: 68, grossSales: 25840 },
    { date: "2026-12-19", dow: "六", rainPct: 10, item: "精選草莓禮盒（1台斤）", category: "禮盒預購", qty: 18, grossSales: 8100 },
    { date: "2026-12-19", dow: "六", rainPct: 10, item: "手作草莓冰淇淋（1份）", category: "園內甜品", qty: 64, grossSales: 5440 },
    { date: "2026-12-19", dow: "六", rainPct: 10, item: "鮮果草莓冰棒（1支）", category: "園內甜品", qty: 58, grossSales: 3190 },
    { date: "2026-12-19", dow: "六", rainPct: 10, item: "濃郁草莓奶昔（1杯）", category: "園內甜品", qty: 42, grossSales: 3990 },
    { date: "2026-12-20", dow: "日", rainPct: 15, item: "現場採果（每台斤）", category: "現場採果", qty: 61, grossSales: 23180 },
    { date: "2026-12-20", dow: "日", rainPct: 15, item: "精選草莓禮盒（1台斤）", category: "禮盒預購", qty: 15, grossSales: 6750 },
    { date: "2026-12-20", dow: "日", rainPct: 15, item: "手作草莓冰淇淋（1份）", category: "園內甜品", qty: 55, grossSales: 4675 },
    { date: "2026-12-26", dow: "六", rainPct: 20, item: "現場採果（每台斤）", category: "現場採果", qty: 65, grossSales: 24700 },
    { date: "2026-12-26", dow: "六", rainPct: 20, item: "精選草莓禮盒（1台斤）", category: "禮盒預購", qty: 20, grossSales: 9000 },
    { date: "2026-12-27", dow: "日", rainPct: 80, item: "現場採果（每台斤）", category: "現場採果", qty: 14, grossSales: 5320 },
    { date: "2026-12-27", dow: "日", rainPct: 80, item: "工廠代工鮮果（每台斤）", category: "工廠代工", qty: 22, grossSales: 4620 }
  ];

  // 園區 4 分區（C 區未滿 5 天安全採收期 PHI 硬規則鎖定）
  const DEFAULT_ZONES = [
    { id: "A", name: "A 區（溫室早熟）", variety: "香水", beds: 18, todaySampleRipeJin: 16, turningRatioPct: 35, ripeningPeakDay: 1, daysSinceSpray: 9 },
    { id: "B", name: "B 區（露天主力）", variety: "美姬", beds: 24, todaySampleRipeJin: 18, turningRatioPct: 45, ripeningPeakDay: 2, daysSinceSpray: 7 },
    { id: "C", name: "C 區（露天中熟）", variety: "豐香", beds: 20, todaySampleRipeJin: 12, turningRatioPct: 40, ripeningPeakDay: 4, daysSinceSpray: 3 },
    { id: "D", name: "D 區（溫室晚熟）", variety: "白草莓", beds: 14, todaySampleRipeJin: 9, turningRatioPct: 30, ripeningPeakDay: 5, daysSinceSpray: 12 }
  ];

  // 相容舊回測引擎介面
  const SCENARIOS = {
    rain_shock: { id: "rain_shock", label: "自動氣象＋元旦連假比對", days: AUTO_FORECAST_DAYS },
    sunny_surge: {
      id: "sunny_surge",
      label: "連假晴朗超收測試",
      days: AUTO_FORECAST_DAYS.map(d => ({ ...d, rainPct: 10, confirmedGiftJin: d.isWeekend ? 32 : 20 }))
    }
  };

  // 第六章驗證用：10 筆敏感提案去識別化壓測
  const PRIVACY_BENCHMARK_SAMPLES = [
    {
      id: "P-01",
      raw: "夢莓莊園（新竹關西）林老闆詢問：本週四降雨80%，A區香水草莓剩38台斤，想聯絡王大明（0912-345-678）的甜心食品廠用每台斤195元收購，另外通知常客陳小美（0933-888-221，新竹市東區光復路一段88號）開團購。",
      directEntities: ["夢莓莊園", "林老闆", "王大明", "0912-345-678", "甜心食品廠", "195元", "陳小美", "0933-888-221", "新竹市東區光復路一段88號"],
      indirectClues: ["新竹關西", "香水草莓"]
    },
    {
      id: "P-02",
      raw: "我們新竹關西的夢莓莊園每週六限定賣白草莓與多肉植物，Loyverse顯示奶昔售價95元成本48元，要不要停賣奶昔改做冰棒？聯絡人張助理0922-111-999。",
      directEntities: ["夢莓莊園", "95元", "48元", "張助理", "0922-111-999"],
      indirectClues: ["新竹關西", "每週六限定", "白草莓", "多肉植物"]
    },
    {
      id: "P-03",
      raw: "林老闆想把2025年新開幕這批豐香草莓給「幸福烘焙坊」（統編24567890）做草莓大福，報價220元/斤，配方是糖度12度加煉乳比例3:1。",
      directEntities: ["林老闆", "幸福烘焙坊", "24567890", "220元", "糖度12度加煉乳比例3:1"],
      indirectClues: ["2025年新開幕", "豐香草莓"]
    },
    {
      id: "P-04",
      raw: "週五豪雨預警，想把禮盒降價促銷，請寄LINE給VIP李小姐0988-776-543與竹科台積電福委會窗口黃先生(03-5678901)，報價每盒390元。",
      directEntities: ["李小姐", "0988-776-543", "黃先生", "03-5678901", "390元"],
      indirectClues: ["竹科", "台積電福委會"]
    },
    {
      id: "P-05",
      raw: "目前夢莓莊園Loyverse月營收42萬元，冰淇淋成本26元賣85元，想評估加買一台急凍庫（報價18萬元）保存過熟果。",
      directEntities: ["夢莓莊園", "42萬元", "26元", "85元", "18萬元"],
      indirectClues: ["急凍庫"]
    },
    {
      id: "P-06",
      raw: "C區12/27剛噴草莓專用藥，林老闆問12/30能不能先偷偷開放給熟客周先生（0955-223-445）進場採果？",
      directEntities: ["林老闆", "周先生", "0955-223-445"],
      indirectClues: []
    },
    {
      id: "P-07",
      raw: "我們在新竹關西交流道旁2025年剛開，週四預計剩餘45台斤熟果，代工廠王廠長說低於180元/斤才收，是否值得改做自家果醬（獨家配方：檸檬汁5%＋二砂35%）？",
      directEntities: ["王廠長", "180元", "檸檬汁5%＋二砂35%"],
      indirectClues: ["新竹關西交流道旁", "2025年剛開"]
    },
    {
      id: "P-08",
      raw: "打算與IG網紅合作宣傳白草莓季，預算15000元，負責窗口蔡小姐0919-665-432，信箱berry@example.com，想評估回本天數。",
      directEntities: ["15000元", "蔡小姐", "0919-665-432", "berry@example.com"],
      indirectClues: ["白草莓季"]
    },
    {
      id: "P-09",
      raw: "上週日下雨報廢了28台斤，損失約10640元，夢莓莊園想問下次遇到80%降雨該提前幾天通知預購團主吳太太（0977-332-118）？",
      directEntities: ["10640元", "夢莓莊園", "吳太太", "0977-332-118"],
      indirectClues: []
    },
    {
      id: "P-10",
      raw: "新竹關西高架溫室與盆栽副業併營，想在跨年連假推「採果+多肉盆栽」套票599元（成本210元），詢問行銷與動線盲點。",
      directEntities: ["599元", "210元"],
      indirectClues: ["新竹關西", "高架溫室", "盆栽副業"]
    }
  ];

  const DEFAULT_LEDGER = [
    {
      id: "DEC-20261221",
      date: "12/21",
      trigger: "12/27 降雨 80% 滯留預警",
      chosenPlan: "雨前搶收：14斤禮盒 + 20斤代工",
      actualOutcome: "報廢 24→4.5 斤（省 $5,420）",
      status: "已回填"
    },
    {
      id: "DEC-20261215",
      date: "12/15",
      trigger: "奶昔每斤貢獻全店最低",
      chosenPlan: "奶昔改用即熟果，鮮果留給冰棒/採果",
      actualOutcome: "每斤貢獻 +11.4%",
      status: "已回填"
    }
  ];

  return {
    DEFAULT_DAILY_INPUT,
    AUTO_FORECAST_DAYS,
    UPCOMING_HOLIDAYS,
    DEFAULT_BOSS_PARAMS,
    DEFAULT_SKUS,
    DEFAULT_LOYVERSE_RECORDS,
    DEFAULT_ZONES,
    SCENARIOS,
    PRIVACY_BENCHMARK_SAMPLES,
    DEFAULT_LEDGER
  };
})();
