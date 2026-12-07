/* 費用試算規則（只做計算，不碰畫面）。
 * 規則來源：新入住知識樹需求書第 8 節與 0.6 補充定案。
 * 改規則後請跑測試：node --test "(2)參訪預約系統/tests/"
 */
(function (root) {
  "use strict";

  const RATES = {
    rooms: { "單人房": 40000, "2 人房": 38000, "3 人房": 35000, "4 人房": 32000, "5 人房": 29000 },
    monthly: {
      "鼻胃管": 2000, "導尿管": 2000, "氣切": 2400, "人工造廔口": 3000,
      "尿布（機構提供）": 3000, "尿布（自備）": 1000,
      "氧氣（機構提供）": 3900, "氧氣（自備）": 1500,
      "氣墊床（機構提供）": 1500, "氣墊床（自備）": 500
    },
    earlyDaily: 1850, steam: 5, glucose: 25,
    respiteList: 2310,
    copay: { "一般戶": 369, "中低收入戶": 115, "低收入戶": 0 },
    quota: { "2～6 級": { amount: 32340, days: 14 }, "7～8 級": { amount: 48510, days: 21 } }
  };
  const OXY = "氧氣（機構提供）";

  const money = n => Number(n).toLocaleString("en-US");
  const parse = s => {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(s || ""));
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  };
  const iso = d => d.toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
  const countDays = (a, b) => Math.round((b - a) / 864e5) + 1;   // 起訖兩天都算
  const monthLen = d => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const monthEnd = d => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  const md = d => (d.getUTCMonth() + 1) + "/" + d.getUTCDate();

  /* 每日金額＝round(月費÷除數, 2)；費用＝floor(每日×天數)。用「分」做整數運算，避免小數誤差。 */
  function prorate(monthly, divisor, days) {
    const cents = Math.round(monthly * 100 / divisor);
    return { daily: cents / 100, fee: Math.floor(cents * days / 100) };
  }

  /* 房型費：一律除以 30，不設上限（31 天的月份會超過月費） */
  function roomFee(monthly, days) { return prorate(monthly, 30, days); }

  /* 加收項目：除以當月實際天數，上限月費；用滿整個月就是月費 */
  function surchargeFee(monthly, daysInMonth, days) {
    if (days >= daysInMonth) return { daily: null, fee: monthly, full: true };
    const p = prorate(monthly, daysInMonth, days);
    return { daily: p.daily, fee: Math.min(p.fee, monthly), full: false };
  }

  /* 依月份切段 */
  function segments(from, to) {
    const out = [];
    for (let a = from; a <= to; ) {
      const e = monthEnd(a), b = e < to ? e : to;
      out.push({ from: a, to: b, days: countDays(a, b), len: monthLen(a) });
      a = addDays(b, 1);
    }
    return out;
  }

  /* 同一天的下個月（遇到沒有那一天的月份，取月底） */
  function nextMonthSameDay(d) {
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last)));
  }

  /* 喘息單位數：滿 24 小時算 1 單位；多出的時數要「超過 8 小時」且「因就醫等不可抗力退住」才再加 1 單位
   * start、end 格式：2026-12-24T11:00 */
  function respiteUnits(start, end, force) {
    const t = s => /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(String(s || "")) ? Date.parse(String(s).slice(0, 16) + ":00Z") : NaN;
    const mins = (t(end) - t(start)) / 6e4;
    if (!(mins > 0)) return null;
    const full = Math.floor(mins / 1440), rest = mins - full * 1440, extra = !!force && rest > 480;
    return { units: full + (extra ? 1 : 0), full, restMinutes: rest, extra };
  }

  /* 喘息／短照 */
  function respite(o, rates) {
    const R = rates || RATES, days = Math.floor(Number(o.days) || 0);
    if (days < 1) return { ok: false, error: "請填單位數，或填進住與退住時間（滿 24 小時才算 1 單位）" };
    const per = R.copay[o.identity];
    if (per == null) return { ok: false, error: "請選福利身份" };
    const total = per * days, q = R.quota[o.cms] || null, notes = [];
    if (q) {
      notes.push(`CMS ${o.cms}一年額度 ${money(q.amount)} 元（可用 ${q.days} 天）；已用多少、何時起算要問照管中心`);
      if (days > q.days) notes.push(`⚠ 填的天數超過一年可用的 ${q.days} 天，超過的部分要改用自費入住`);
    }
    notes.push("管路、製氧機、氣墊床已含在照護費中不另收；抽痰管、奶粉等耗材由家屬自付");
    return {
      ok: true, total,
      lines: [{ name: `${o.type || "喘息"}自付額（${o.identity}）`, formula: `${money(per)} 元 × ${days} 單位（原價每天 ${money(R.respiteList)} 元）`, fee: total }],
      notes
    };
  }

  /* 自費入住
   * o = { room, admit, from?, to, leaving, items:[{key, days?}], oxygenFirst, steamTimes, steamDays?, strips, wound } */
  function selfPay(o, rates) {
    const R = rates || RATES;
    const admit = parse(o.admit), to = parse(o.to), from = parse(o.from) || admit;
    if (!admit || !to || !from) return { ok: false, error: "請填入住日與算到哪一天" };
    if (from < admit || to < from) return { ok: false, error: "日期順序不對" };
    const room = R.rooms[o.room];
    if (!room) return { ok: false, error: "請選房型" };

    // 退住那天不算錢：計費只算到前一天
    const end = o.leaving ? addDays(to, -1) : to;
    const segs = segments(from, end), period = Math.max(0, countDays(from, end)), lines = [], notes = [];
    if (o.leaving) notes.push(`退住日 ${md(to)} 不計費`);
    const add = (name, formula, fee) => lines.push({ name, formula, fee: Math.floor(fee) });
    const label = s => segs.length > 1 ? `${s.from.getUTCMonth() + 1} 月 ` : "";

    // 房型費
    const early = !!o.leaving && countDays(admit, end) < 30;   // 以實際計費天數判斷
    if (early) {
      if (period > 0)       add("房型費（未滿 30 日退住）", `${money(R.earlyDaily)} × ${period} 天`, R.earlyDaily * period);
    } else {
      segs.forEach(s => {
        const p = roomFee(room, s.days);
        add(`${label(s)}房型費（${o.room}）`, `${money(room)} ÷ 30 ＝ ${p.daily}，× ${s.days} 天（${md(s.from)}～${md(s.to)}）`, p.fee);
      });
    }

    // 按月的加收項目
    (period > 0 ? o.items || [] : []).forEach(it => {
      const m = R.monthly[it.key];
      if (m == null) return;
      const own = Math.floor(Number(it.days) || 0);
      if (own > 0 && segs.length > 1) notes.push(`「${it.key}」的使用天數只在同一個月內試算時有作用，這次依整段期間計算`);
      let list = segs.map(s => ({ s, days: own > 0 && segs.length === 1 ? Math.min(own, s.days) : s.days }));

      if (it.key === OXY && o.oxygenFirst) {
        // 第一次租用：從開始用的那天起一個月，一律收滿月費
        const first = addDays(nextMonthSameDay(from), -1);
        add("氧氣（機構提供）首次租用", `第一次租用收滿一個月（${md(from)}～${md(first)}），中間停用也一樣`, m);
        const rest = own > 0 && segs.length === 1 ? null : (end > first ? segments(addDays(first, 1), end) : []);
        list = (rest || []).map(s => ({ s, days: s.days }));
      }
      list.forEach(({ s, days }) => {
        const r = surchargeFee(m, s.len, days);
        const ml = list.length > 1 || segs.length > 1 ? `${s.from.getUTCMonth() + 1} 月 ` : "";
        add(ml + it.key, r.full ? `整個月 ${money(m)}` : `${money(m)} ÷ ${s.len} ＝ ${r.daily}，× ${days} 天`, r.fee);
      });
    });

    const times = Number(o.steamTimes) || 0;
    if (times > 0 && (period > 0 || Number(o.steamDays) > 0)) {
      const d = Math.floor(Number(o.steamDays) || 0) || period;
      add("蒸氣化痰", `${R.steam} 元 × 每天 ${times} 次 × ${d} 天`, R.steam * times * d);
    }
    const strips = Math.floor(Number(o.strips) || 0);
    if (strips > 0) add("血糖檢測", `${R.glucose} 元 × ${strips} 張`, R.glucose * strips);
    const wound = Math.floor(Number(o.wound) || 0);
    if (wound > 0) add("傷口護理", "依護理計費小白單", wound);

    notes.push("入住不收預收款或押金");
    if (o.leaving && !early) notes.push("入住已滿 30 日，房型費依房型計算");
    return { ok: true, total: lines.reduce((a, l) => a + l.fee, 0), lines, notes, days: period, early };
  }

  /* 給家屬的 LINE 文字 */
  function lineText(result, title) {
    if (!result || !result.ok) return "";
    return [`【費用試算】${title || ""}`.trim(), ""]
      .concat(result.lines.map(l => `・${l.name}：${money(l.fee)} 元\n　${l.formula}`))
      .concat(["", `合計：${money(result.total)} 元`, "", "※ 此為初步試算，並非正式報價，實際費用以機構評估後為準。"])
      .join("\n");
  }

  const api = { RATES, respiteUnits, respite, selfPay, roomFee, surchargeFee, lineText, money, monthEndOf: s => { const d = parse(s); return d ? iso(monthEnd(d)) : ""; } };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Fees = api;
})(typeof window !== "undefined" ? window : this);
