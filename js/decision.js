// 雨前採收決策模型：對應企畫書 3.3
window.BerryDecision = (function () {
  const PARAMS = {
    plants: 10000, samplePlants: 30, berryG: 14.2, calib: 1,
    baseTemp: 3, huTurning: 60, huWhite: 120,
    rainMm: 12.7, rainHours: 3,
    rainLoss: 0.5, frozenShare: 0.3, demandDrop: 0.7, smallShare: 0.1,
    freezerCap: 50, laborCap: 40,
    pricePick: 380, priceEarly: 300, priceFrozen: 170
  };
  const clip = x => Math.max(0, Math.min(1, x));
  const sum = a => a.reduce((s, x) => s + x, 0);

  // input: { ripe, turning, white, temps[], demand[], rainDay, endDay,
  //          rainMm, rainHoursByDay{}, rainProb(0~1), freezerStock, sellable }
  // temps / demand 的第 0 格是今天；rainDay >= 1
  function decide(input, override) {
    const p = Object.assign({}, PARAMS, override || {});
    const k = p.calib * p.plants / p.samplePlants * p.berryG / 600;
    const R = input.ripe * k, T = input.turning * k, W = input.white * k;
    let h = 0;
    const HU = input.temps.map(t => (h += Math.max(0, t - p.baseTemp)));
    const ripen = x => [T * clip(x / p.huTurning), W * clip((x - p.huTurning) / (p.huWhite - p.huTurning))];
    const r = input.rainDay, e = input.endDay;
    const [tp, wp] = ripen(HU[r - 1]);
    const [te, we] = ripen(HU[e]);
    const M = Math.max(0, R + tp + wp - sum(input.demand.slice(0, r)));
    const hit = input.rainMm >= p.rainMm;
    const rho = hit ? p.rainLoss : 0;
    const newDry = (te - tp) + (we - wp);
    const newWet = (te - tp) * (1 - rho) + (we - wp);
    let dDry = 0, dWet = 0;
    for (let i = r; i <= e; i++) {
      dDry += input.demand[i];
      dWet += input.demand[i] * (((input.rainHoursByDay || {})[i] || 0) >= p.rainHours ? 1 - p.demandDrop : 1);
    }
    const small = Math.min(M * p.smallShare, p.laborCap);
    const rest = M - small;
    const keepDry = Math.max(0, dDry - newDry);
    const keepWet = Math.max(0, dWet - newWet) / (1 - rho);
    const A = Math.max(0, rest - keepDry);          // 甲：放晴也賣不完
    const C = Math.min(rest - A, keepWet);          // 丙：下雨仍有人採
    const B = rest - A - C;                         // 乙：放晴賣得完、下雨會剩
    const wetLeft = p.frozenShare * p.priceFrozen;
    const wetC = (1 - p.rainLoss) * p.pricePick + wetLeft;
    const pStar = (v, wet) => (p.pricePick - v) / (p.pricePick - wet);
    let sell = input.sellable, labor = Math.max(0, p.laborCap - small);
    const space = Math.max(0, p.freezerCap - input.freezerStock);
    const smallIn = Math.min(small, space);          // 小果先冷凍，放不下就詢問團購
    let freezer = Math.max(0, space - smallIn - (hit ? p.frozenShare * M : 0));
    let toSell = 0, toFreeze = smallIn, left = small - smallIn, threshold = null;
    [["A", A, null], ["B", B, wetLeft], ["C", C, wetC]].forEach(([, qty, wet]) => {
      [["sell", p.priceEarly], ["freeze", p.priceFrozen]].forEach(([way, v]) => {
        const room = way === "sell" ? sell : freezer;
        if (wet !== null) {
          const ps = pStar(v, wet);
          if (hit && qty > 0.05 && room > 0 && ps <= 1) threshold = threshold === null ? ps : Math.min(threshold, ps);
          if (!hit || input.rainProb < ps) return;
        }
        const x = Math.min(qty, way === "sell" ? sell : freezer, labor);
        qty -= x; labor -= x;
        if (way === "sell") { sell -= x; toSell += x; } else { freezer -= x; toFreeze += x; }
      });
      if (wet === null) left += qty;
    });
    const X = toSell + toFreeze;
    const q = x => Math.round(x * 10) / 10;
    return {
      onTree: q(R + tp + wp), beforeRain: q(M), pick: q(X), toSell: q(toSell), toFreeze: q(toFreeze),
      stay: q(M - X), rainHit: hit, threshold: threshold === null ? null : Math.round(threshold * 100),
      wasteIfNot: hit ? q(M * (p.rainLoss - p.frozenShare)) : 0,
      wasteIfPick: hit ? q((M - X) * (p.rainLoss - p.frozenShare)) : 0,
      askGroupBuy: left > 0.5, small: q(small), classA: q(A), classB: q(B), classC: q(C)
    };
  }
  return { PARAMS, decide };
})();
