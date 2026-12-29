// 莓煩惱 BerryGuard — 卡通桌遊風 Canvas 圖表（五科深色、每條 2px 深藍框、直接標數字、支援淺深色）
window.BerryCharts = (function () {
  function getTheme() {
    const cs = getComputedStyle(document.documentElement);
    return {
      ink: cs.getPropertyValue("--ink").trim() || "#1b2854",
      muted: cs.getPropertyValue("--muted").trim() || "#3f4d7c",
      line: cs.getPropertyValue("--line").trim() || "#1b2854",
      soft: cs.getPropertyValue("--soft").trim() || "#f5ebd1",
      badbg: cs.getPropertyValue("--badbg").trim() || "#fbd3c4",
      red: cs.getPropertyValue("--c-red").trim() || "#e8604c",
      yellow: cs.getPropertyValue("--c-yellow").trim() || "#e0a100",
      blue: cs.getPropertyValue("--c-blue").trim() || "#3b86e0",
      brown: cs.getPropertyValue("--c-brown").trim() || "#9a5a24",
      green: cs.getPropertyValue("--c-green").trim() || "#2fa56a"
    };
  }

  function setupCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(280, rect.width || canvas.parentElement.clientWidth || 500);
    const h = Math.max(210, rect.height || canvas.parentElement.clientHeight || 250);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h, t: getTheme(), isNarrow: w < 420 };
  }

  function framedBar(ctx, x, y, w, h, fill, strokeColor) {
    if (h <= 1 || w <= 1) return;
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  }

  // 圖 1：7 日熟果供給 vs 基準需求 ＋ 降雨機率折線
  function drawSupplyDemandWeatherChart(canvas, dailyPlans) {
    const s = setupCanvas(canvas);
    if (!s || !dailyPlans.length) return;
    const { ctx, w, h, t, isNarrow } = s;

    const pad = { top: 26, right: isNarrow ? 34 : 42, bottom: 38, left: 36 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    const maxJin = Math.max(
      50,
      Math.ceil(Math.max(...dailyPlans.map(d => Math.max(d.usableSupplyJin, d.baselineDemandJin))) / 15) * 15
    );
    const colW = plotW / dailyPlans.length;
    const barW = Math.min(22, Math.max(8, (colW - 12) / 2));

    // 雨天預警底帶
    dailyPlans.forEach((d, i) => {
      if (d.riskLevel === "danger") {
        ctx.fillStyle = t.badbg;
        ctx.fillRect(pad.left + i * colW + 2, pad.top, colW - 4, plotH);
      }
    });

    // 刻度線
    ctx.strokeStyle = t.soft;
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 3; i++) {
      const y = pad.top + plotH - (i / 3) * plotH;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();

      ctx.fillStyle = t.muted;
      ctx.font = '700 12px "Noto Sans TC", sans-serif';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(Math.round((maxJin / 3) * i), pad.left - 6, y);

      ctx.fillStyle = t.blue;
      ctx.textAlign = "left";
      ctx.fillText(`${Math.round((100 / 3) * i)}%`, w - pad.right + 5, y);
    }

    // 柱子（每根等寬＋2px 深藍外框）
    dailyPlans.forEach((d, i) => {
      const cx = pad.left + i * colW + colW / 2;
      const supH = (d.usableSupplyJin / maxJin) * plotH;
      const demH = (d.baselineDemandJin / maxJin) * plotH;

      framedBar(ctx, cx - barW - 2, pad.top + plotH - supH, barW, supH, d.riskLevel === "danger" ? t.red : t.green, t.line);
      framedBar(ctx, cx + 2, pad.top + plotH - demH, barW, demH, t.yellow, t.line);

      if (!isNarrow) {
        ctx.font = '900 11px "Noto Sans TC", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillStyle = t.ink;
        ctx.fillText(Math.round(d.usableSupplyJin), cx - barW / 2 - 2, pad.top + plotH - supH - 3);
      }

      ctx.font = '900 12px "Noto Sans TC", sans-serif';
      ctx.fillStyle = d.riskLevel === "danger" ? t.red : t.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(isNarrow ? d.dow : `${d.date}`, cx, pad.top + plotH + 6);
      ctx.font = '700 11px "Noto Sans TC", sans-serif';
      ctx.fillStyle = t.muted;
      ctx.fillText(d.holidayTag ? "連假" : `(${d.dow})`, cx, pad.top + plotH + 21);
    });

    // 降雨機率折線
    ctx.strokeStyle = t.blue;
    ctx.lineWidth = 3;
    ctx.beginPath();
    dailyPlans.forEach((d, i) => {
      const cx = pad.left + i * colW + colW / 2;
      const ry = pad.top + plotH - (d.rainPct / 100) * plotH;
      if (i === 0) ctx.moveTo(cx, ry);
      else ctx.lineTo(cx, ry);
    });
    ctx.stroke();

    dailyPlans.forEach((d, i) => {
      const cx = pad.left + i * colW + colW / 2;
      const ry = pad.top + plotH - (d.rainPct / 100) * plotH;
      ctx.fillStyle = t.blue;
      ctx.beginPath();
      ctx.arc(cx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = t.line;
      ctx.lineWidth = 2;
      ctx.stroke();

      if (d.rainPct >= 60) {
        ctx.fillStyle = t.ink;
        ctx.font = '900 11px "Noto Sans TC", sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(`雨${d.rainPct}%`, cx, ry - 7);
      }
    });
  }

  // 圖 2：每台斤草莓貢獻橫向長條（加深藍 2px 框＋直接標數字）
  function drawSkuContributionChart(canvas, rankedSkus) {
    const s = setupCanvas(canvas);
    if (!s || !rankedSkus.length) return;
    const { ctx, w, h, t } = s;

    const pad = { top: 10, right: 64, bottom: 12, left: 108 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    const maxVal = Math.max(400, Math.ceil(Math.max(...rankedSkus.map(x => x.contribPerJin)) / 100) * 100);
    const rowH = plotH / rankedSkus.length;
    const barH = Math.min(24, rowH * 0.62);
    const colors = [t.green, t.green, t.blue, t.yellow, t.brown, t.red];

    rankedSkus.forEach((sku, i) => {
      const y = pad.top + i * rowH + (rowH - barH) / 2;
      const bw = Math.max(10, (sku.contribPerJin / maxVal) * plotW);

      framedBar(ctx, pad.left, y, bw, barH, colors[Math.min(i, colors.length - 1)], t.line);

      ctx.fillStyle = t.ink;
      ctx.font = '900 12.5px "Noto Sans TC", sans-serif';
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const label = sku.name.split("（")[0].slice(0, 7);
      ctx.fillText(label, pad.left - 8, y + barH / 2);

      ctx.fillStyle = t.ink;
      ctx.font = '900 12.5px "Noto Sans TC", sans-serif';
      ctx.textAlign = "left";
      ctx.fillText(`$${sku.contribPerJin}`, pad.left + bw + 8, y + barH / 2);
    });
  }

  return {
    drawSupplyDemandWeatherChart,
    drawSkuContributionChart
  };
})();
