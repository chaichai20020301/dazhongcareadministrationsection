/* 費用試算分頁（畫面）。計算規則在 fees.js；房型與加收金額沿用試算表「費用設定」(PRICE)。 */
const FEE = { type: "自費入住", identity: "一般戶", cms: "", days: "", start: "", end: "", force: false, room: "", admit: "", from: "", to: "", leaving: false,
  items: {}, itemDays: {}, oxygenFirst: true, steamTimes: "", steamDays: "", strips: "", wound: "" };
let FEE_RESULT = null;

function feeRates() {
  const R = JSON.parse(JSON.stringify(Fees.RATES));
  if (PRICE.rooms && PRICE.rooms.length) { R.rooms = {}; PRICE.rooms.forEach(r => R.rooms[r.name] = Number(r.price) || 0); }
  (PRICE.addons || []).forEach(a => { if (a.key in R.monthly && Number(a.price) > 0) R.monthly[a.key] = Number(a.price); });
  if (Number(PRICE.daily) > 0) R.earlyDaily = Number(PRICE.daily);
  return R;
}

// 項目圖示（尿布沒有圖示）
const feeIcon = n => n ? `<img class="fee-ic" src="../assets/tour/fee-${n}.svg" alt="">` : "";
const feeIconOf = k => /^氧氣/.test(k) ? "oxygen" : /^氣墊床/.test(k) ? "airbed" : /管|造廔口|氣切/.test(k) ? "tube" : "";

function drawFee() {
  const box = $("#v-fee"); if (!box) return;
  const R = feeRates();
  if (!FEE.admit) { FEE.admit = today(); FEE.to = Fees.monthEndOf(FEE.admit); }
  if (!(FEE.room in R.rooms)) FEE.room = Object.keys(R.rooms)[0];
  const chip = (k, v, label) => `<button type="button" class="ch${FEE[k] === v ? " on" : ""}" onclick="feeSet('${k}','${v}')">${label || v}</button>`;
  const f = (k, label, type, extra) => `<div class="fl"><label>${label}</label><input type="${type || "number"}" ${type ? "" : 'min="0" inputmode="numeric"'} value="${esc(String(FEE[k]))}" onchange="feeSet('${k}',this.value)" ${extra || ""}></div>`;

  let form = `<div class="schips">${["喘息", "短照", "自費入住"].map(v => chip("type", v)).join("")}</div>`;
  if (FEE.type !== "自費入住") {
    const u = Fees.respiteUnits(FEE.start, FEE.end, FEE.force);
    if (u) FEE.days = u.units;
    form += `<h4>福利身份</h4><div class="schips">${Object.keys(R.copay).map(v => chip("identity", v)).join("")}</div>
      <h4>CMS 失能等級（選填）</h4><div class="schips">${Object.keys(R.quota).map(v => chip("cms", v)).join("")}${chip("cms", "", "不確定")}</div>
      <div class="fgrid">${f("start", "進住時間", "datetime-local")}${f("end", "退住時間", "datetime-local")}</div>
      <label class="ck"><input type="checkbox" ${FEE.force ? "checked" : ""} onchange="feeSet('force',this.checked)"><span>因就醫等不可抗力退住</span></label>
      ${u ? `<div class="fee-note">共 ${u.full} 個滿 24 小時，多出 ${Math.floor(u.restMinutes / 60)} 小時 ${u.restMinutes % 60} 分${u.extra ? "，超過 8 小時且不可抗力，加 1 單位" : "，不另計"} → <b>${u.units} 單位</b></div>` : ""}
      <div class="fgrid">${f("days", u ? "單位數（依上面時間算出）" : "單位數（或填上面的時間自動算）", "", u ? "readonly" : "")}</div>
      ${R.quota[FEE.cms] && Number(FEE.days) > R.quota[FEE.cms].days ? `<div class="fee-alert"><b>超過可用天數</b>一年最多 ${R.quota[FEE.cms].days} 天，這次多了 ${Math.floor(Number(FEE.days)) - R.quota[FEE.cms].days} 天</div>` : ""}`;
  } else {
    form += `<h4>房型</h4><div class="schips">${Object.keys(R.rooms).map(v => chip("room", v, `${esc(v)} <em>${Fees.money(R.rooms[v])}</em>`)).join("")}</div>
      <div class="fgrid">${f("admit", "入住日", "date")}${f("to", FEE.leaving ? "退住日（當天不算錢）" : "算到哪一天", "date")}${f("from", "從哪天開始算（空白＝入住日）", "date")}</div>
      <label class="ck"><input type="checkbox" ${FEE.leaving ? "checked" : ""} onchange="feeSet('leaving',this.checked)"><span>這次是退住結算</span></label>
      <h4>管路與設備</h4><div class="cks">${Object.keys(R.monthly).map(k => `<label class="ck"><input type="checkbox" value="${esc(k)}" ${FEE.items[k] ? "checked" : ""} onchange="feeItem(this)"><span>${feeIcon(feeIconOf(k))}${esc(k)} <i>${Fees.money(R.monthly[k])}</i></span></label>`).join("")}</div>`;
    const on = Object.keys(FEE.items).filter(k => FEE.items[k]);
    if (on.length) form += `<div class="fgrid">${on.map(k => `<div class="fl"><label>${esc(k)}使用天數（空白＝整段）</label><input type="number" min="0" inputmode="numeric" data-k="${esc(k)}" value="${esc(String(FEE.itemDays[k] || ""))}" onchange="feeDays(this)"></div>`).join("")}</div>`;
    if (FEE.items["氧氣（機構提供）"]) form += `<label class="ck"><input type="checkbox" ${FEE.oxygenFirst ? "checked" : ""} onchange="feeSet('oxygenFirst',this.checked)"><span>製氧機是第一次租用</span></label>`;
    form += `<h4>其他</h4><div class="fgrid">${f("steamTimes", feeIcon("steam") + "蒸氣化痰：每天幾次")}${f("steamDays", "蒸氣化痰天數（空白＝整段）")}${f("strips", feeIcon("glucose") + "血糖試紙：幾張")}${f("wound", feeIcon("wound") + "傷口護理金額（照小白單）")}</div>`;
  }

  FEE_RESULT = FEE.type !== "自費入住" ? Fees.respite(FEE, R)
    : Fees.selfPay(Object.assign({}, FEE, { items: Object.keys(FEE.items).filter(k => FEE.items[k]).map(k => ({ key: k, days: FEE.itemDays[k] })) }), R);
  const r = FEE_RESULT;
  const out = !r.ok ? `<div class="dempty">${esc(r.error)}</div>`
    : `${r.notes.filter(n => n.startsWith("⚠")).map(n => `<div class="fee-alert" role="alert"><b>超過可用天數</b>${esc(n.replace(/^⚠\s*/, ""))}</div>`).join("")}<ul class="fee-lines">${r.lines.map(l => `<li><div><b>${esc(l.name)}</b><small>${esc(l.formula)}</small></div><span>${Fees.money(l.fee)}</span></li>`).join("")}</ul>
       <div class="fee-total"><span>合計</span><b>${Fees.money(r.total)} 元</b></div>
       ${r.notes.filter(n => !n.startsWith("⚠")).map(n => `<div class="fee-note">${esc(n)}</div>`).join("")}
       <button type="button" class="btn btn-g" onclick="feeCopy()">複製給家屬的 LINE 文字</button>`;

  box.innerHTML = `<div class="fee-wrap"><div class="panel fee-form">${form}</div><div class="panel fee-out">${out}</div></div>`;
}

function feeSet(k, v) {
  if ((k === "start" || k === "end") && !v) FEE.days = "";
  FEE[k] = v;
  if (k === "admit" && v) { FEE.to = Fees.monthEndOf(v); FEE.from = ""; }
  drawFee();
}
function feeItem(el) {
  const k = el.value; FEE.items[k] = el.checked;
  // 同一種設備「機構提供／自備」只能選一個
  const m = /^(.+)（(機構提供|自備)）$/.exec(k);
  if (m && el.checked) FEE.items[m[1] + (m[2] === "自備" ? "（機構提供）" : "（自備）")] = false;
  drawFee();
}
function feeDays(el) { FEE.itemDays[el.dataset.k] = el.value; drawFee(); }
function feeCopy() {
  const text = Fees.lineText(FEE_RESULT, FEE.type === "自費入住" ? `自費入住・${FEE.room}` : FEE.type);
  navigator.clipboard.writeText(text).then(() => toast("已複製，可貼到 LINE"), () => window.prompt("請手動複製：", text));
}
