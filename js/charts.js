// 莓煩惱 BerryGuard — 全視覺化圖表模組（Canvas ＋ Inline SVG，直接標數字與單位，支援淺深色與 375px）
window.BerryCharts = (function () {
  function getTheme() {
    const cs = getComputedStyle(document.documentElement);
    return {
      ink: cs.getPropertyValue("--ink").trim() || "#1b2854",
      muted: cs.getPropertyValue("--muted").trim() || "#3f4d7c",
      line: cs.getPropertyValue("--line").trim() || "#1b2854",
      card: cs.getPropertyValue("--card").trim() || "#fcf5e3",
      soft: cs.getPropertyValue("--soft").trim() || "#f5ebd1",
      field: cs.getPropertyValue("--field").trim() || "#eddfbd",
      red: cs.getPropertyValue("--c-red").trim() || "#e8604c",
      yellow: cs.getPropertyValue("--c-yellow").trim() || "#e0a100",
      blue: cs.getPropertyValue("--c-blue").trim() || "#3b86e0",
      brown: cs.getPropertyValue("--c-brown").trim() || "#9a5a24",
      green: cs.getPropertyValue("--c-green").trim() || "#2fa56a",
      good: cs.getPropertyValue("--good").trim() || "#1d6b3a",
      bad: cs.getPropertyValue("--bad").trim() || "#8f1f16"
    };
  }

  function setupCanvas(canvas, minH) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(260, rect.width || canvas.parentElement.clientWidth || 320);
    const h = Math.max(minH || 200, rect.height || canvas.parentElement.clientHeight || 220);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h, t: getTheme(), isNarrow: w < 380 };
  }

  function framedRect(ctx, x, y, w, h, fill, stroke) {
    if (w <= 1 || h <= 1) return;
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  }

  // ===== 1. 採收分配圖（橫向堆疊長條：先採販售 / 先採冷凍 / 留在樹上） =====
  function renderAllocationStackedBar(container, res) {
    if (!container) return;
    const t = getTheme();
    const total = Math.max(0.1, res.beforeRain);
    const segs = [
      { key: "sell",   label: "先採販售", val: res.toSell,   color: t.red,   textColor: "#ffffff" },
      { key: "freeze", label: "先採冷凍", val: res.toFreeze, color: t.blue,  textColor: "#ffffff" },
      { key: "stay",   label: "留在樹上", val: res.stay,     color: t.green, textColor: "#ffffff" }
    ];

    const W = 520, H = 56;
    let curX = 2;
    const innerW = W - 4;
    let rects = "";
    segs.forEach(s => {
      const sw = (s.val / total) * innerW;
      if (sw > 1) {
        rects += `<rect x="${curX.toFixed(1)}" y="4" width="${sw.toFixed(1)}" height="48" fill="${s.color}" stroke="${t.line}" stroke-width="2"/>`;
        if (sw >= 42) {
          const fs = sw >= 62 ? 15 : 14;
          rects += `<text x="${(curX + sw / 2).toFixed(1)}" y="34" text-anchor="middle" fill="${s.textColor}" font-size="${fs}" font-weight="900" font-family="Noto Sans TC, sans-serif">${s.val} 斤</text>`;
        }
        curX += sw;
      }
    });

    const legend = segs.map(s => `
      <div class="alloc-chip">
        <span class="lg-box" style="background:${s.color};"></span>
        <span>${s.label}</span>
        <strong class="tabular">${s.val} 斤</strong>
      </div>
    `).join("");

    container.innerHTML = `
      <div class="alloc-total tabular">雨前樹上熟果總量：<strong>${res.beforeRain} 斤</strong></div>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%; height:auto; display:block;" role="img" aria-label="採收分配橫向堆疊圖">
        <rect x="2" y="4" width="${innerW}" height="48" rx="6" fill="${t.field}" stroke="${t.line}" stroke-width="2"/>
        ${rects}
      </svg>
      <div class="alloc-legend">${legend}</div>
    `;
  }

  // ===== 2. 降雨門檻圖（半圓儀表＋門檻線；threshold === null 不畫線顯示「不需判斷」） =====
  function renderRainThresholdGauge(container, rainProbPct, threshold) {
    if (!container) return;
    const t = getTheme();
    const cx = 150, cy = 138, r = 88, halfW = 11;

    const pt = (pct, rad) => {
      const ang = Math.PI * (1 - pct / 100);
      return { x: cx + rad * Math.cos(ang), y: cy - rad * Math.sin(ang) };
    };

    // 半圓最大夾角為 180°，所有子弧的 large-arc-flag 皆為 0
    const arcPath = (p1, p2, rad) => {
      const rr = rad || r;
      const a = pt(p1, rr), b = pt(p2, rr);
      return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} A ${rr} ${rr} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    };

    let zoneArcs = `<path d="${arcPath(0, 100, r)}" fill="none" stroke="${t.field}" stroke-width="${halfW * 2}" stroke-linecap="butt"/>`;
    let threshMarkup = "";
    let statusText = "不需判斷";
    let statusCls = "pill-soft";

    if (threshold !== null && threshold !== undefined) {
      zoneArcs =
        `<path d="${arcPath(0, threshold, r)}" fill="none" stroke="${t.green}" stroke-width="${halfW * 2}"/>` +
        `<path d="${arcPath(threshold, 100, r)}" fill="none" stroke="${t.red}" stroke-width="${halfW * 2}"/>`;
      const ti = pt(threshold, r - halfW - 6);
      const to = pt(threshold, r + halfW + 7);
      const tl = pt(threshold, r + halfW + 22);
      const anchor = threshold < 35 ? "end" : (threshold > 65 ? "start" : "middle");
      threshMarkup = `
        <line x1="${ti.x.toFixed(1)}" y1="${ti.y.toFixed(1)}" x2="${to.x.toFixed(1)}" y2="${to.y.toFixed(1)}" stroke="${t.line}" stroke-width="3.5" stroke-dasharray="4 3"/>
        <text x="${tl.x.toFixed(1)}" y="${(tl.y + 4).toFixed(1)}" text-anchor="${anchor}" fill="${t.ink}" font-size="14" font-weight="900">門檻 ${threshold}%</text>
      `;
      if (rainProbPct >= threshold) {
        statusText = "提前採";
        statusCls = "pill-bad";
      } else {
        statusText = "先不加採";
        statusCls = "pill-good";
      }
    }

    const tip = pt(rainProbPct, r - 14);
    const l0 = pt(0, r - halfW), r0 = pt(0, r + halfW);
    const l1 = pt(100, r - halfW), r1 = pt(100, r + halfW);

    container.innerHTML = `
      <svg viewBox="0 0 300 176" style="width:100%; max-width:310px; height:auto; display:block; margin:0 auto;" role="img" aria-label="降雨門檻儀表">
        ${zoneArcs}
        <path d="${arcPath(0, 100, r + halfW)}" fill="none" stroke="${t.line}" stroke-width="2"/>
        <path d="${arcPath(0, 100, r - halfW)}" fill="none" stroke="${t.line}" stroke-width="2"/>
        <line x1="${l0.x.toFixed(1)}" y1="${l0.y.toFixed(1)}" x2="${r0.x.toFixed(1)}" y2="${r0.y.toFixed(1)}" stroke="${t.line}" stroke-width="2"/>
        <line x1="${l1.x.toFixed(1)}" y1="${l1.y.toFixed(1)}" x2="${r1.x.toFixed(1)}" y2="${r1.y.toFixed(1)}" stroke="${t.line}" stroke-width="2"/>
        ${threshMarkup}
        <line x1="${cx}" y1="${cy}" x2="${tip.x.toFixed(1)}" y2="${tip.y.toFixed(1)}" stroke="${t.line}" stroke-width="4.5" stroke-linecap="round"/>
        <circle cx="${cx}" cy="${cy}" r="8" fill="${t.yellow}" stroke="${t.line}" stroke-width="2.5"/>
        <text x="${(cx - r).toFixed(1)}" y="158" text-anchor="middle" fill="${t.muted}" font-size="14" font-weight="900">0%</text>
        <text x="${(cx + r).toFixed(1)}" y="158" text-anchor="middle" fill="${t.muted}" font-size="14" font-weight="900">100%</text>
        <text x="${cx}" y="170" text-anchor="middle" fill="${t.ink}" font-size="22" font-weight="900">${rainProbPct}%</text>
      </svg>
      <div class="gauge-foot">
        <span class="pill ${statusCls}" style="font-size:15px; padding:4px 12px;">${statusText}</span>
        <span class="tabular" style="font-size:14px; font-weight:900; color:var(--muted);">
          ${threshold === null ? "未達大雨門檻" : `機率 ${rainProbPct}% ／ 門檻 ${threshold}%`}
        </span>
      </div>
    `;
  }

  // ===== 3. 冷凍庫水位圖（容器圖：目前庫存 ＋ 今日放入 ＋ 50 斤上限） =====
  function renderFreezerTank(container, currentStock, addFreeze, cap) {
    if (!container) return;
    const t = getTheme();
    const maxCap = Math.max(1, cap || 50);
    const curPct = Math.min(100, (currentStock / maxCap) * 100);
    const totalAfter = Math.round((currentStock + addFreeze) * 10) / 10;
    const addPct = Math.min(100 - curPct, (addFreeze / maxCap) * 100);

    const tankX = 48, tankY = 18, tankW = 104, tankH = 128;
    const curH = (curPct / 100) * tankH;
    const addH = (addPct / 100) * tankH;
    const curY = tankY + tankH - curH;
    const addY = curY - addH;

    container.innerHTML = `
      <div class="tank-layout">
        <svg viewBox="0 0 210 162" style="width:185px; height:auto; flex-shrink:0;" role="img" aria-label="冷凍庫水位圖">
          <rect x="${tankX}" y="${tankY}" width="${tankW}" height="${tankH}" rx="8" fill="${t.field}" stroke="${t.line}" stroke-width="2.5"/>
          <rect x="${tankX + 2}" y="${curY.toFixed(1)}" width="${tankW - 4}" height="${Math.max(0, curH - 2).toFixed(1)}" fill="${t.blue}" stroke="${t.line}" stroke-width="1.5"/>
          ${addH > 1 ? `<rect x="${tankX + 2}" y="${addY.toFixed(1)}" width="${tankW - 4}" height="${addH.toFixed(1)}" fill="${t.yellow}" stroke="${t.line}" stroke-width="1.5"/>` : ""}
          <line x1="${tankX - 10}" y1="${tankY}" x2="${tankX + tankW + 10}" y2="${tankY}" stroke="${t.red}" stroke-width="3" stroke-dasharray="5 3"/>
          <text x="${tankX + tankW + 14}" y="${tankY + 5}" fill="${t.bad}" font-size="14" font-weight="900">${maxCap} 斤</text>
          <text x="${tankX + tankW / 2}" y="${tankY + tankH + 16}" text-anchor="middle" fill="${t.ink}" font-size="14" font-weight="900">合計 ${totalAfter} / ${maxCap} 斤</text>
        </svg>
        <div class="tank-stats">
          <div class="tank-row"><span class="lg-box" style="background:${t.blue};"></span><span>目前庫存</span><strong class="tabular">${currentStock} 斤</strong></div>
          <div class="tank-row"><span class="lg-box" style="background:${t.yellow};"></span><span>今日放入</span><strong class="tabular">+${addFreeze} 斤</strong></div>
          <div class="tank-row"><span class="lg-box" style="background:${t.field};"></span><span>剩餘空間</span><strong class="tabular">${Math.max(0, Math.round((maxCap - totalAfter) * 10) / 10)} 斤</strong></div>
        </div>
      </div>
    `;
  }

  // ===== 4. 採與不採比較圖（兩根長條：不先採 vs 照建議採 預估丟棄斤數） =====
  function drawCompareWasteChart(canvas, wasteIfNot, wasteIfPick) {
    const s = setupCanvas(canvas, 185);
    if (!s) return;
    const { ctx, w, h, t } = s;

    const pad = { top: 30, right: 24, bottom: 38, left: 46 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;
    const maxV = Math.max(5, Math.ceil(Math.max(wasteIfNot, wasteIfPick) / 5) * 5);

    ctx.strokeStyle = t.soft;
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 2; i++) {
      const y = pad.top + plotH - (i / 2) * plotH;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.fillStyle = t.muted;
      ctx.font = '700 14px "Noto Sans TC", sans-serif';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.round((maxV / 2) * i)}斤`, pad.left - 6, y);
    }

    const items = [
      { label: "不先採", val: wasteIfNot, color: t.red },
      { label: "照建議採", val: wasteIfPick, color: t.green }
    ];
    const barW = Math.min(72, plotW * 0.28);
    items.forEach((it, idx) => {
      const cx = pad.left + plotW * (idx === 0 ? 0.3 : 0.7);
      const bh = (it.val / maxV) * plotH;
      framedRect(ctx, cx - barW / 2, pad.top + plotH - bh, barW, bh, it.color, t.line);

      ctx.fillStyle = t.ink;
      ctx.font = '900 15px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(`${it.val} 斤`, cx, pad.top + plotH - bh - 5);

      ctx.font = '900 14px "Noto Sans TC", sans-serif';
      ctx.textBaseline = "top";
      ctx.fillText(it.label, cx, pad.top + plotH + 10);
    });
  }

  // ===== 5. 熟度分布橫條圖（分頁二：五種果） =====
  function drawRipenessChart(canvas, counts) {
    const s = setupCanvas(canvas, 210);
    if (!s) return;
    const { ctx, w, h, t } = s;

    const items = [
      { label: "全熟", val: counts.ripe,    color: t.red },
      { label: "轉色", val: counts.turning, color: "#ff7d6b" },
      { label: "白果", val: counts.white,   color: t.yellow },
      { label: "綠果", val: counts.green,   color: t.green },
      { label: "裂果", val: counts.cracked, color: t.brown }
    ];
    const pad = { top: 8, right: 56, bottom: 8, left: 54 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;
    const maxV = Math.max(5, ...items.map(x => x.val));
    const rowH = plotH / items.length;
    const barH = Math.min(26, rowH * 0.64);

    items.forEach((it, i) => {
      const y = pad.top + i * rowH + (rowH - barH) / 2;
      const bw = it.val > 0 ? Math.max(10, (it.val / maxV) * plotW) : 0;
      if (bw > 0) framedRect(ctx, pad.left, y, bw, barH, it.color, t.line);

      ctx.fillStyle = t.ink;
      ctx.font = '900 14px "Noto Sans TC", sans-serif';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(it.label, pad.left - 8, y + barH / 2);

      ctx.textAlign = "left";
      ctx.fillText(`${it.val} 顆`, pad.left + bw + 8, y + barH / 2);
    });
  }

  // ===== 6. Loyverse 平日／假日平均採果量兩根長條 =====
  function drawLoyverseAvgChart(canvas, weekdayAvg, weekendAvg) {
    const s = setupCanvas(canvas, 180);
    if (!s) return;
    const { ctx, w, h, t } = s;

    const pad = { top: 28, right: 20, bottom: 36, left: 46 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;
    const maxV = Math.max(10, Math.ceil(Math.max(weekdayAvg, weekendAvg) / 10) * 10);

    const items = [
      { label: "平日平均", val: weekdayAvg, color: t.blue },
      { label: "假日平均", val: weekendAvg, color: t.yellow }
    ];
    const barW = Math.min(72, plotW * 0.28);

    ctx.strokeStyle = t.soft;
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 2; i++) {
      const y = pad.top + plotH - (i / 2) * plotH;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
      ctx.fillStyle = t.muted;
      ctx.font = '700 14px "Noto Sans TC", sans-serif';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.round((maxV / 2) * i)}斤`, pad.left - 6, y);
    }

    items.forEach((it, idx) => {
      const cx = pad.left + plotW * (idx === 0 ? 0.3 : 0.7);
      const bh = (it.val / maxV) * plotH;
      framedRect(ctx, cx - barW / 2, pad.top + plotH - bh, barW, bh, it.color, t.line);

      ctx.fillStyle = t.ink;
      ctx.font = '900 15px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(`${it.val} 斤`, cx, pad.top + plotH - bh - 5);

      ctx.font = '900 14px "Noto Sans TC", sans-serif';
      ctx.textBaseline = "top";
      ctx.fillText(it.label, cx, pad.top + plotH + 9);
    });
  }

  // ===== 7. 分頁三：7 日熟果與需求圖（背景直條雨量 mm、長條預計熟果斤、折線預計需求斤） =====
  function draw7DayTrendChart(canvas, series) {
    const s = setupCanvas(canvas, 250);
    if (!s || !series.length) return;
    const { ctx, w, h, t, isNarrow } = s;

    const pad = { top: 28, right: 54, bottom: 44, left: 46 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    const maxJin = Math.max(30, Math.ceil(Math.max(...series.map(d => Math.max(d.ripeJin, d.demandJin))) / 10) * 10);
    const maxMm = Math.max(20, Math.ceil(Math.max(...series.map(d => d.rainMm)) / 10) * 10);
    const colW = plotW / series.length;

    // 背景雨量直條
    series.forEach((d, i) => {
      if (d.rainMm > 0) {
        const rh = (d.rainMm / maxMm) * plotH;
        const bh = (d.ripeJin / maxJin) * plotH;
        ctx.fillStyle = "rgba(59, 134, 224, 0.22)";
        ctx.fillRect(pad.left + i * colW + 4, pad.top + plotH - rh, colW - 8, rh);
        if (d.rainMm >= 5) {
          const rainTopY = pad.top + plotH - rh;
          const barTopY = pad.top + plotH - bh;
          const labelY = Math.abs(rainTopY - barTopY) < 18
            ? Math.max(pad.top + 10, Math.min(rainTopY, barTopY) - 16)
            : Math.max(pad.top + 10, rainTopY - 3);
          ctx.fillStyle = t.blue;
          ctx.font = '900 14px "Noto Sans TC", sans-serif';
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText(`${d.rainMm}mm`, pad.left + i * colW + colW / 2, labelY);
        }
      }
    });

    // 水平參考線與左右軸
    ctx.strokeStyle = t.soft;
    ctx.lineWidth = 1.2;
    for (let i = 0; i <= 3; i++) {
      const y = pad.top + plotH - (i / 3) * plotH;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
      ctx.fillStyle = t.muted;
      ctx.font = '700 14px "Noto Sans TC", sans-serif';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.round((maxJin / 3) * i)}斤`, pad.left - 5, y);

      ctx.fillStyle = t.blue;
      ctx.textAlign = "left";
      ctx.fillText(`${Math.round((maxMm / 3) * i)}mm`, w - pad.right + 5, y);
    }

    // 前景預計熟果長條
    const barW = Math.min(26, colW * 0.45);
    series.forEach((d, i) => {
      const cx = pad.left + i * colW + colW / 2;
      const bh = (d.ripeJin / maxJin) * plotH;
      framedRect(ctx, cx - barW / 2, pad.top + plotH - bh, barW, bh, t.green, t.line);

      if (!isNarrow) {
        ctx.fillStyle = t.ink;
        ctx.font = '900 14px "Noto Sans TC", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(`${d.ripeJin}`, cx, pad.top + plotH - bh - 3);
      }

      ctx.fillStyle = t.ink;
      ctx.font = '900 14px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(isNarrow ? d.dow : d.date, cx, pad.top + plotH + 6);
      if (!isNarrow) {
        ctx.fillStyle = t.muted;
        ctx.font = '700 14px "Noto Sans TC", sans-serif';
        ctx.fillText(`(${d.dow})`, cx, pad.top + plotH + 23);
      }
    });

    // 預計採果需求折線
    ctx.strokeStyle = t.red;
    ctx.lineWidth = 3;
    ctx.beginPath();
    series.forEach((d, i) => {
      const cx = pad.left + i * colW + colW / 2;
      const y = pad.top + plotH - (d.demandJin / maxJin) * plotH;
      if (i === 0) ctx.moveTo(cx, y); else ctx.lineTo(cx, y);
    });
    ctx.stroke();

    series.forEach((d, i) => {
      const cx = pad.left + i * colW + colW / 2;
      const y = pad.top + plotH - (d.demandJin / maxJin) * plotH;
      ctx.fillStyle = t.yellow;
      ctx.beginPath(); ctx.arc(cx, y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = t.line; ctx.lineWidth = 2; ctx.stroke();
    });
  }

  // ===== 8. 分頁三：去化甜甜圈圖（現場採果 / 冷凍加工 / 先採販售 / 丟棄） =====
  function renderDispositionDonut(container, disp) {
    if (!container) return;
    const t = getTheme();
    const items = [
      { label: "現場採果", val: disp.walkin,   color: t.green },
      { label: "冷凍加工", val: disp.frozen,   color: t.blue },
      { label: "先採販售", val: disp.groupBuy, color: t.yellow },
      { label: "預估丟棄", val: disp.waste,    color: t.red }
    ];
    const total = items.reduce((s, x) => s + x.val, 0);
    const r = 60, cx = 82, cy = 82, circ = 2 * Math.PI * r;
    let offset = 0;
    let slices = "";
    items.forEach(it => {
      if (it.val <= 0 || total <= 0) return;
      const len = (it.val / total) * circ;
      slices += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${it.color}" stroke-width="26" stroke-dasharray="${len.toFixed(1)} ${(circ - len).toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}" transform="rotate(-90 ${cx} ${cy})"/>`;
      offset += len;
    });

    container.innerHTML = `
      <div class="donut-layout">
        <svg viewBox="0 0 164 164" style="width:160px; height:160px; flex-shrink:0;" role="img" aria-label="熟果去化甜甜圈圖">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${t.field}" stroke-width="26"/>
          ${slices}
          <circle cx="${cx}" cy="${cy}" r="73" fill="none" stroke="${t.line}" stroke-width="2"/>
          <circle cx="${cx}" cy="${cy}" r="47" fill="${t.card}" stroke="${t.line}" stroke-width="2"/>
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="${t.muted}" font-size="14" font-weight="900">總計</text>
          <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="${t.ink}" font-size="17" font-weight="900">${Math.round(total * 10) / 10} 斤</text>
        </svg>
        <div class="tank-stats">
          ${items.map(it => `
            <div class="tank-row">
              <span class="lg-box" style="background:${it.color};"></span>
              <span>${it.label}</span>
              <strong class="tabular">${it.val} 斤</strong>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  // ===== 9. 分頁三：估計與實際比較圖（無資料時顯示「尚無紀錄」，不補假數字） =====
  function drawEstVsActualChart(canvas, emptyEl, logs) {
    if (!logs || !logs.length) {
      if (canvas) canvas.style.display = "none";
      if (emptyEl) emptyEl.style.display = "flex";
      return;
    }
    if (canvas) canvas.style.display = "block";
    if (emptyEl) emptyEl.style.display = "none";

    const s = setupCanvas(canvas, 210);
    if (!s) return;
    const { ctx, w, h, t } = s;

    const recent = logs.slice(-7);
    const pad = { top: 26, right: 16, bottom: 36, left: 46 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;
    const maxV = Math.max(10, Math.ceil(Math.max(...recent.map(r => Math.max(r.estPick, r.actualPick))) / 10) * 10);
    const colW = plotW / recent.length;
    const barW = Math.min(26, (colW - 14) / 2);

    ctx.strokeStyle = t.soft;
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 2; i++) {
      const y = pad.top + plotH - (i / 2) * plotH;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
      ctx.fillStyle = t.muted;
      ctx.font = '700 14px "Noto Sans TC", sans-serif';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.round((maxV / 2) * i)}斤`, pad.left - 5, y);
    }

    recent.forEach((r, i) => {
      const cx = pad.left + i * colW + colW / 2;
      const h1 = (r.estPick / maxV) * plotH;
      const h2 = (r.actualPick / maxV) * plotH;
      framedRect(ctx, cx - barW - 2, pad.top + plotH - h1, barW, h1, t.blue, t.line);
      framedRect(ctx, cx + 2, pad.top + plotH - h2, barW, h2, t.green, t.line);

      ctx.fillStyle = t.ink;
      ctx.font = '900 14px "Noto Sans TC", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(`${r.estPick}`, cx - barW / 2 - 2, pad.top + plotH - h1 - 3);
      ctx.fillText(`${r.actualPick}`, cx + barW / 2 + 2, pad.top + plotH - h2 - 3);

      ctx.textBaseline = "top";
      const dateLabel = typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
        ? `${r.date.slice(5, 7)}/${r.date.slice(8, 10)}`
        : r.date;
      ctx.fillText(dateLabel, cx, pad.top + plotH + 8);
    });
  }

  // ===== 10. 分頁四：三條風險橫條（雨損 / 賣不完 / 人力） =====
  function renderRiskBars(container, risks) {
    if (!container) return;
    const t = getTheme();
    container.innerHTML = risks.map(r => {
      const col = r.score >= 70 ? t.red : (r.score >= 40 ? t.yellow : t.green);
      const pillCls = r.score >= 70 ? "pill-bad" : (r.score >= 40 ? "pill-gold" : "pill-good");
      return `
        <div class="risk-bar-row">
          <div class="risk-bar-head">
            <strong>${r.label}</strong>
            <span class="pill ${pillCls}">${r.level}（${r.score} 分）</span>
          </div>
          <div class="risk-track">
            <div class="risk-fill" style="width:${Math.max(4, r.score)}%; background:${col};"></div>
          </div>
        </div>
      `;
    }).join("");
  }

  return {
    renderAllocationStackedBar,
    renderRainThresholdGauge,
    renderFreezerTank,
    drawCompareWasteChart,
    drawRipenessChart,
    drawLoyverseAvgChart,
    draw7DayTrendChart,
    renderDispositionDonut,
    drawEstVsActualChart,
    renderRiskBars
  };
})();
