// 莓煩惱 BerryGuard — 自繪平塗迷你 SVG 圖示庫（符合 2px 深藍外框風格，無內建表情符號）
window.BerryIcons = (function () {
  const S = 'stroke="#1b2854" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

  const ICONS = {
    chart: `<rect x="3" y="13" width="5" height="8" rx="1" fill="#3b86e0" ${S}/><rect x="10" y="8" width="5" height="13" rx="1" fill="#2fa56a" ${S}/><rect x="17" y="4" width="5" height="17" rx="1" fill="#e8604c" ${S}/>`,
    edit: `<path d="M4 20 L6 14 L16 4 L20 8 L10 18 Z" fill="#f7cf5f" ${S}/><path d="M14 6 L18 10" fill="none" ${S}/>`,
    trend: `<path d="M3 19 H21 M5 15 L10 10 L14 13 L20 6" fill="none" stroke="#e8604c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="10" r="2.2" fill="#f7cf5f" ${S}/><circle cx="20" cy="6" r="2.2" fill="#5fcf95" ${S}/>`,
    shield: `<path d="M12 2 L20 5 V12 C20 17 16.5 20.5 12 22 C7.5 20.5 4 17 4 12 V5 Z" fill="#5fcf95" ${S}/><path d="M9 12 L11.2 14.2 L15.5 9.8" fill="none" ${S}/>`,
    gear: `<circle cx="12" cy="12" r="4" fill="#eddfbd" ${S}/><path d="M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M5.2 5.2 L7 7 M17 17 L18.8 18.8 M18.8 5.2 L17 7 M7 17 L5.2 18.8" fill="none" stroke="#1b2854" stroke-width="2.6" stroke-linecap="round"/>`,
    moon: `<path d="M19 14.5 A7.5 7.5 0 0 1 9.5 5 A7.5 7.5 0 1 0 19 14.5 Z" fill="#f7cf5f" ${S}/>`,
    sun: `<circle cx="12" cy="12" r="4.5" fill="#ffc533" ${S}/><path d="M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M5.3 5.3 L7.1 7.1 M16.9 16.9 L18.7 18.7 M18.7 5.3 L16.9 7.1 M7.1 16.9 L5.3 18.7" fill="none" ${S}/>`,
    sync: `<path d="M20 11 A8 8 0 0 0 6.3 6.3 L4 8.5 M4 4 V8.5 H8.5" fill="none" ${S}/><path d="M4 13 A8 8 0 0 0 17.7 17.7 L20 15.5 M20 20 V15.5 H15.5" fill="none" ${S}/>`,
    upload: `<path d="M12 16 V5 M7.5 9.5 L12 5 L16.5 9.5" fill="none" ${S}/><path d="M4 17 V19 A2 2 0 0 0 6 21 H18 A2 2 0 0 0 20 19 V17" fill="none" ${S}/>`,
    camera: `<rect x="3" y="7" width="18" height="13" rx="2" fill="#eddfbd" ${S}/><path d="M8 7 L9.5 4.5 H14.5 L16 7" fill="#eddfbd" ${S}/><circle cx="12" cy="13.5" r="3.5" fill="#b9dafc" ${S}/>`,
    lineShare: `<path d="M4 11 C4 6.8 7.8 4 12 4 C16.2 4 20 6.8 20 11 C20 14.8 16.8 17.5 12.6 17.9 L9 21 V17.5 C6 16.6 4 14.1 4 11 Z" fill="#5fcf95" ${S}/><path d="M8.5 11 H15.5 M12 8.2 V13.8" fill="none" stroke="#1b2854" stroke-width="2" stroke-linecap="round"/>`,
    groupBuy: `<circle cx="9" cy="8.5" r="3.2" fill="#ffe08a" ${S}/><path d="M3.5 19 C3.5 15.5 6 13.8 9 13.8 C12 13.8 14.5 15.5 14.5 19 Z" fill="#4c9df0" ${S}/><circle cx="16.2" cy="9.5" r="2.5" fill="#ffb9ae" ${S}/><path d="M14.2 19 C14.6 16.5 16.2 15.2 18 15.2 C19.8 15.2 21 16.4 21 19 Z" fill="#5fcf95" ${S}/>`,
    check: `<circle cx="12" cy="12" r="9" fill="#5fcf95" ${S}/><path d="M8.5 12.2 L11 14.8 L16 9.5" fill="none" ${S}/>`,
    warn: `<path d="M12 3 L21.5 19.5 A1 1 0 0 1 20.6 21 H3.4 A1 1 0 0 1 2.5 19.5 Z" fill="#f7cf5f" ${S}/><line x1="12" y1="9.5" x2="12" y2="14" ${S}/><circle cx="12" cy="17.3" r="1.2" fill="#1b2854"/>`,
    stop: `<polygon points="8,3 16,3 21,8 21,16 16,21 8,21 3,16 3,8" fill="#ef5f50" ${S}/><line x1="8" y1="12" x2="16" y2="12" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>`,
    bot: `<rect x="4" y="7" width="16" height="13" rx="3" fill="#b9dafc" ${S}/><line x1="12" y1="3" x2="12" y2="7" ${S}/><circle cx="12" cy="3" r="1.5" fill="#ef5f50" ${S}/><circle cx="9" cy="13" r="1.6" fill="#1b2854"/><circle cx="15" cy="13" r="1.6" fill="#1b2854"/><line x1="9" y1="17" x2="15" y2="17" ${S}/>`,
    ledger: `<rect x="4" y="3" width="16" height="18" rx="2" fill="#fbcfa6" ${S}/><line x1="8" y1="3" x2="8" y2="21" ${S}/><line x1="11" y1="9" x2="17" y2="9" ${S}/><line x1="11" y1="14" x2="17" y2="14" ${S}/>`,

    // 天氣圖示
    weatherSun: `<circle cx="12" cy="12" r="5" fill="#ffc533" ${S}/><path d="M12 2.5 V4.5 M12 19.5 V21.5 M2.5 12 H4.5 M19.5 12 H21.5 M5.2 5.2 L6.7 6.7 M17.3 17.3 L18.8 18.8 M18.8 5.2 L17.3 6.7 M6.7 17.3 L5.2 18.8" fill="none" ${S}/>`,
    weatherPartly: `<circle cx="15.5" cy="8.5" r="3.8" fill="#ffc533" ${S}/><path d="M6.5 19 H17.5 A3.5 3.5 0 0 0 17.5 12 A4.8 4.8 0 0 0 8.2 10.8 A3.8 3.8 0 0 0 6.5 19 Z" fill="#fcf5e3" ${S}/>`,
    weatherRain: `<path d="M6 15 H18 A3.5 3.5 0 0 0 18 8 A4.8 4.8 0 0 0 8.5 7 A3.6 3.6 0 0 0 6 15 Z" fill="#b9dafc" ${S}/><path d="M8 18 L6.5 21 M12.5 18 L11 21 M17 18 L15.5 21" fill="none" stroke="#3b86e0" stroke-width="2.4" stroke-linecap="round"/>`,
    weatherStorm: `<path d="M6 14 H18 A3.5 3.5 0 0 0 18 7 A4.8 4.8 0 0 0 8.5 6 A3.6 3.6 0 0 0 6 14 Z" fill="#8d8a96" ${S}/><path d="M12.5 14 L9.5 18.5 H12.5 L10.5 22 L15.5 17 H12.5 Z" fill="#f7cf5f" ${S}/>`,

    // 5 種果實熟度自繪圖示（全熟／轉色／白果／綠果／裂果）
    fruitRipe: `<path d="M12 6 C7.5 6 5 10 6 15 C7 19.5 9.8 22 12 22 C14.2 22 17 19.5 18 15 C19 10 16.5 6 12 6 Z" fill="#d8402f" ${S}/><path d="M12 6 L9 3 L12 4.5 L15 3 Z" fill="#2fa56a" ${S}/><circle cx="10" cy="12" r="0.9" fill="#ffe08a"/><circle cx="14" cy="14" r="0.9" fill="#ffe08a"/><circle cx="11.5" cy="17" r="0.9" fill="#ffe08a"/>`,
    fruitTurning: `<path d="M12 6 C7.5 6 5 10 6 15 C7 19.5 9.8 22 12 22 C14.2 22 17 19.5 18 15 C19 10 16.5 6 12 6 Z" fill="#ffb9ae" ${S}/><path d="M7 14 C8 19 10 21 12 21 C14 21 16 19 17 14 Z" fill="#e8604c" stroke="none"/><path d="M12 6 L9 3 L12 4.5 L15 3 Z" fill="#2fa56a" ${S}/>`,
    fruitWhite: `<path d="M12 6 C7.5 6 5 10 6 15 C7 19.5 9.8 22 12 22 C14.2 22 17 19.5 18 15 C19 10 16.5 6 12 6 Z" fill="#fcf5e3" ${S}/><path d="M12 6 L9 3 L12 4.5 L15 3 Z" fill="#5fcf95" ${S}/><circle cx="10.5" cy="13" r="0.8" fill="#9a5a24"/><circle cx="14" cy="15" r="0.8" fill="#9a5a24"/>`,
    fruitGreen: `<path d="M12 6 C7.5 6 5 10 6 15 C7 19.5 9.8 22 12 22 C14.2 22 17 19.5 18 15 C19 10 16.5 6 12 6 Z" fill="#5fcf95" ${S}/><path d="M12 6 L9 3 L12 4.5 L15 3 Z" fill="#1d6b3a" ${S}/>`,
    fruitCracked: `<path d="M12 6 C7.5 6 5 10 6 15 C7 19.5 9.8 22 12 22 C14.2 22 17 19.5 18 15 C19 10 16.5 6 12 6 Z" fill="#e08a4a" ${S}/><path d="M12 8 L10 12.5 L13.5 14 L11 19" fill="none" stroke="#1b2854" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 6 L9 3 L12 4.5 L15 3 Z" fill="#2fa56a" ${S}/>`,

    // AI 三角色圖示（財務／營運／行銷）
    roleFinance: `<circle cx="12" cy="12" r="9" fill="#f7cf5f" ${S}/><path d="M12 7 V17 M9.5 9.5 C9.5 8.2 14.5 8.2 14.5 10.2 C14.5 12 9.5 12 9.5 14 C9.5 15.8 14.5 15.8 14.5 14.5" fill="none" ${S}/>`,
    roleOps: `<path d="M3 8 L12 3 L21 8 V16 L12 21 L3 16 Z" fill="#4c9df0" ${S}/><path d="M3 8 L12 13 L21 8 M12 13 V21" fill="none" ${S}/>`,
    roleMkt: `<path d="M4 13 V9 L17 5 V17 L4 13 Z" fill="#ff7d6b" ${S}/><path d="M7 14 L9 20 H12 L10.5 15" fill="#f7cf5f" ${S}/>`
  };

  function get(name, size = 18, cls = "") {
    const body = ICONS[name] || ICONS.chart;
    return `<svg class="mini-ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  }

  function weatherKey(rainMm, rainProbPct) {
    if (rainMm >= 20 || rainProbPct >= 80) return "weatherStorm";
    if (rainMm >= 5 || rainProbPct >= 50) return "weatherRain";
    if (rainProbPct >= 25) return "weatherPartly";
    return "weatherSun";
  }

  return { get, weatherKey };
})();
