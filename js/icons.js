// 莓煩惱 BerryGuard — 自繪平塗迷你 SVG 圖示庫（取代所有內建表情符號，符合 2px 深藍外框風格）
window.BerryIcons = (function () {
  const S = 'stroke="#1b2854" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

  const ICONS = {
    // 導覽與通用
    chart: `<rect x="3" y="13" width="5" height="8" rx="1" fill="#3b86e0" ${S}/><rect x="10" y="8" width="5" height="13" rx="1" fill="#2fa56a" ${S}/><rect x="17" y="4" width="5" height="17" rx="1" fill="#e8604c" ${S}/>`,
    edit: `<path d="M4 20 L6 14 L16 4 L20 8 L10 18 Z" fill="#f7cf5f" ${S}/><path d="M14 6 L18 10" fill="none" ${S}/>`,
    shield: `<path d="M12 2 L20 5 V12 C20 17 16.5 20.5 12 22 C7.5 20.5 4 17 4 12 V5 Z" fill="#5fcf95" ${S}/><path d="M9 12 L11.2 14.2 L15.5 9.8" fill="none" ${S}/>`,
    flask: `<path d="M9 3 H15 M10 3 V9 L5 19 A2 2 0 0 0 6.8 21 H17.2 A2 2 0 0 0 19 19 L14 9 V3" fill="#b9dafc" ${S}/><path d="M7.2 15 H16.8 L18.4 19 A1.2 1.2 0 0 1 17.2 20.5 H6.8 A1.2 1.2 0 0 1 5.6 19 Z" fill="#4c9df0" stroke="none"/>`,
    more: `<line x1="4" y1="6" x2="20" y2="6" ${S}/><line x1="4" y1="12" x2="20" y2="12" ${S}/><line x1="4" y1="18" x2="20" y2="18" ${S}/>`,

    // 深淺色與動作
    moon: `<path d="M19 14.5 A7.5 7.5 0 0 1 9.5 5 A7.5 7.5 0 1 0 19 14.5 Z" fill="#f7cf5f" ${S}/>`,
    sun: `<circle cx="12" cy="12" r="4.5" fill="#ffc533" ${S}/><path d="M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M5.3 5.3 L7.1 7.1 M16.9 16.9 L18.7 18.7 M18.7 5.3 L16.9 7.1 M7.1 16.9 L5.3 18.7" fill="none" ${S}/>`,
    sync: `<path d="M20 11 A8 8 0 0 0 6.3 6.3 L4 8.5 M4 4 V8.5 H8.5" fill="none" ${S}/><path d="M4 13 A8 8 0 0 0 17.7 17.7 L20 15.5 M20 20 V15.5 H15.5" fill="none" ${S}/>`,
    upload: `<path d="M12 16 V5 M7.5 9.5 L12 5 L16.5 9.5" fill="none" ${S}/><path d="M4 17 V19 A2 2 0 0 0 6 21 H18 A2 2 0 0 0 20 19 V17" fill="none" ${S}/>`,
    save: `<path d="M4 5 A2 2 0 0 1 6 3 H16 L20 7 V19 A2 2 0 0 1 18 21 H6 A2 2 0 0 1 4 19 Z" fill="#4c9df0" ${S}/><rect x="7.5" y="3" width="8" height="6" fill="#fcf5e3" ${S}/><rect x="7.5" y="13" width="9" height="8" fill="#fcf5e3" ${S}/>`,
    undo: `<path d="M7 8 L3 12 L7 16 M4 12 H15 A5 5 0 0 1 15 21 H11" fill="none" ${S}/>`,

    // 天氣（完全自繪平塗）
    weatherSun: `<circle cx="12" cy="12" r="5" fill="#ffc533" ${S}/><path d="M12 2.5 V4.5 M12 19.5 V21.5 M2.5 12 H4.5 M19.5 12 H21.5 M5.2 5.2 L6.7 6.7 M17.3 17.3 L18.8 18.8 M18.8 5.2 L17.3 6.7 M6.7 17.3 L5.2 18.8" fill="none" ${S}/>`,
    weatherPartly: `<circle cx="15.5" cy="8.5" r="3.8" fill="#ffc533" ${S}/><path d="M6.5 19 H17.5 A3.5 3.5 0 0 0 17.5 12 A4.8 4.8 0 0 0 8.2 10.8 A3.8 3.8 0 0 0 6.5 19 Z" fill="#fcf5e3" ${S}/>`,
    weatherRain: `<path d="M6 15 H18 A3.5 3.5 0 0 0 18 8 A4.8 4.8 0 0 0 8.5 7 A3.6 3.6 0 0 0 6 15 Z" fill="#b9dafc" ${S}/><path d="M8 18 L6.5 21 M12.5 18 L11 21 M17 18 L15.5 21" fill="none" stroke="#3b86e0" stroke-width="2.4" stroke-linecap="round"/>`,
    weatherStorm: `<path d="M6 14 H18 A3.5 3.5 0 0 0 18 7 A4.8 4.8 0 0 0 8.5 6 A3.6 3.6 0 0 0 6 14 Z" fill="#8d8a96" ${S}/><path d="M12.5 14 L9.5 18.5 H12.5 L10.5 22 L15.5 17 H12.5 Z" fill="#f7cf5f" ${S}/>`,

    // 狀態與標籤
    check: `<circle cx="12" cy="12" r="9" fill="#5fcf95" ${S}/><path d="M8.5 12.2 L11 14.8 L16 9.5" fill="none" ${S}/>`,
    warn: `<path d="M12 3 L21.5 19.5 A1 1 0 0 1 20.6 21 H3.4 A1 1 0 0 1 2.5 19.5 Z" fill="#f7cf5f" ${S}/><line x1="12" y1="9.5" x2="12" y2="14" ${S}/><circle cx="12" cy="17.3" r="1.2" fill="#1b2854"/>`,
    stop: `<polygon points="8,3 16,3 21,8 21,16 16,21 8,21 3,16 3,8" fill="#ef5f50" ${S}/><line x1="8" y1="12" x2="16" y2="12" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>`,
    lock: `<rect x="5" y="10" width="14" height="11" rx="2" fill="#f7cf5f" ${S}/><path d="M8 10 V7 A4 4 0 0 1 16 7 V10" fill="none" ${S}/><circle cx="12" cy="15.5" r="1.5" fill="#1b2854"/>`,
    dotGood: `<circle cx="12" cy="12" r="7" fill="#2fa56a" ${S}/>`,
    dotBad: `<circle cx="12" cy="12" r="7" fill="#e8604c" ${S}/>`,
    star: `<polygon points="12,3 14.8,8.7 21,9.6 16.5,14 17.6,20.2 12,17.2 6.4,20.2 7.5,14 3,9.6 9.2,8.7" fill="#f7cf5f" ${S}/>`,

    // 模組卡片圖示
    todo: `<rect x="4" y="3" width="16" height="18" rx="2" fill="#fcf5e3" ${S}/><path d="M8 9 L9.8 10.8 L13 7.5 M8 15 L9.8 16.8 L13 13.5" fill="none" stroke="#2fa56a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><line x1="15" y1="9" x2="17.5" y2="9" ${S}/><line x1="15" y1="15" x2="17.5" y2="15" ${S}/>`,
    box: `<path d="M3 8 L12 3 L21 8 V16 L12 21 L3 16 Z" fill="#e08a4a" ${S}/><path d="M3 8 L12 13 L21 8 M12 13 V21" fill="none" ${S}/>`,
    trophy: `<path d="M7 4 H17 V10 A5 5 0 0 1 7 10 Z" fill="#ffc533" ${S}/><path d="M7 6 H4 A2 2 0 0 0 4 10 H7 M17 6 H20 A2 2 0 0 1 20 10 H17 M12 15 V19 M8.5 20 H15.5" fill="none" ${S}/>`,
    bulb: `<path d="M9 17 H15 M9.5 20 H14.5 M8.5 14 C6.5 12.5 6 10.5 6 9 A6 6 0 1 1 18 9 C18 10.5 17.5 12.5 15.5 14 L14.8 17 H9.2 Z" fill="#ffe08a" ${S}/>`,
    sparkle: `<path d="M12 2 L14.2 9.8 L22 12 L14.2 14.2 L12 22 L9.8 14.2 L2 12 L9.8 9.8 Z" fill="#f7cf5f" ${S}/>`,
    bot: `<rect x="4" y="7" width="16" height="13" rx="3" fill="#b9dafc" ${S}/><line x1="12" y1="3" x2="12" y2="7" ${S}/><circle cx="12" cy="3" r="1.5" fill="#ef5f50" ${S}/><circle cx="9" cy="13" r="1.6" fill="#1b2854"/><circle cx="15" cy="13" r="1.6" fill="#1b2854"/><line x1="9" y1="17" x2="15" y2="17" ${S}/>`,
    ledger: `<rect x="4" y="3" width="16" height="18" rx="2" fill="#fbcfa6" ${S}/><line x1="8" y1="3" x2="8" y2="21" ${S}/><line x1="11" y1="9" x2="17" y2="9" ${S}/><line x1="11" y1="14" x2="17" y2="14" ${S}/>`,
    gear: `<circle cx="12" cy="12" r="4" fill="#eddfbd" ${S}/><path d="M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M5.2 5.2 L7 7 M17 17 L18.8 18.8 M18.8 5.2 L17 7 M7 17 L5.2 18.8" fill="none" stroke="#1b2854" stroke-width="2.6" stroke-linecap="round"/>`,
    users: `<circle cx="9" cy="8.5" r="3.2" fill="#ffe08a" ${S}/><path d="M3.5 19 C3.5 15.5 6 13.8 9 13.8 C12 13.8 14.5 15.5 14.5 19 Z" fill="#4c9df0" ${S}/><circle cx="16.2" cy="9.5" r="2.5" fill="#ffb9ae" ${S}/><path d="M14.2 19 C14.6 16.5 16.2 15.2 18 15.2 C19.8 15.2 21 16.4 21 19 Z" fill="#5fcf95" ${S}/>`,
    calendar: `<rect x="3" y="5" width="18" height="16" rx="2" fill="#fcf5e3" ${S}/><rect x="3" y="5" width="18" height="5" rx="1" fill="#ef5f50" ${S}/><line x1="8" y1="3" x2="8" y2="7" ${S}/><line x1="16" y1="3" x2="16" y2="7" ${S}/><rect x="7" y="13" width="3.5" height="3.5" fill="#f7cf5f" ${S}/><rect x="13.5" y="13" width="3.5" height="3.5" fill="#5fcf95" ${S}/>`,
    priceTag: `<path d="M3 12 V5 A2 2 0 0 1 5 3 H12 L21 12 L12 21 Z" fill="#f7cf5f" ${S}/><circle cx="8" cy="8" r="1.5" fill="#1b2854"/>`,
    cup: `<path d="M6 8 H18 L16.2 20 A1.5 1.5 0 0 1 14.7 21 H9.3 A1.5 1.5 0 0 1 7.8 20 Z" fill="#ffb9ae" ${S}/><path d="M5 8 H19" fill="none" ${S}/><path d="M12 8 L14 3 L17 3" fill="none" ${S}/>`,
    report: `<rect x="4" y="3" width="16" height="18" rx="2" fill="#fcf5e3" ${S}/><rect x="7" y="12" width="2.8" height="6" fill="#3b86e0" ${S}/><rect x="10.8" y="9" width="2.8" height="9" fill="#2fa56a" ${S}/><rect x="14.6" y="6.5" width="2.8" height="11.5" fill="#e8604c" ${S}/>`,
    plus: `<line x1="12" y1="5" x2="12" y2="19" ${S}/><line x1="5" y1="12" x2="19" y2="12" ${S}/>`,
    trash: `<path d="M4 7 H20 M9 7 V4 H15 V7 M7 7 L8 20 H16 L17 7" fill="#fbd3c4" ${S}/><line x1="10.5" y1="11" x2="10.5" y2="16.5" ${S}/><line x1="13.5" y1="11" x2="13.5" y2="16.5" ${S}/>`,
    chevronDown: `<path d="M6 9 L12 15 L18 9" fill="none" ${S}/>`,
    chevronUp: `<path d="M6 15 L12 9 L18 15" fill="none" ${S}/>`
  };

  function get(name, size = 18, cls = "") {
    const body = ICONS[name] || ICONS.star;
    return `<svg class="mini-ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  }

  function weatherKey(rainPct) {
    if (rainPct >= 80) return "weatherStorm";
    if (rainPct >= 50) return "weatherRain";
    if (rainPct >= 25) return "weatherPartly";
    return "weatherSun";
  }

  return { get, weatherKey };
})();
