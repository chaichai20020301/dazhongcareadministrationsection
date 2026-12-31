/* 床位地圖與預床、轉床、退住（寫回控床表）。資料一律登入後向後端讀，這個公開檔案裡不放任何姓名。 */
const BEDS = { data: null, floor: "2F", filter: "all", loading: false, error: "" };
const BED_LABEL = { in: "已入住", booked: "已預床", tbd: "預床・日期未定", empty: "空床" };

async function bedsLoad() {
  BEDS.loading = true; BEDS.error = ""; drawBeds();
  try {
    const r = SCRIPT_URL ? await api("beds.get", {}) : JSON.parse(lsGet("tour_beds_mock") || '{"ok":false,"error":"預覽模式沒有床位資料"}');
    if (!r.ok) throw new Error(r.error === "unknown action" ? "後端還沒更新到新版本" : r.error);
    BEDS.data = r;
  } catch (e) { BEDS.error = e.message || String(e); }
  BEDS.loading = false; drawBeds();
}

const bedMatch = b => BEDS.filter === "all" || (b.status === "empty" && !b.reserved && (BEDS.filter === "empty" || b.sex === BEDS.filter || b.sex === "皆可"));

function drawBeds() {
  const box = $("#v-beds"); if (!box) return;
  if (BEDS.loading) { box.innerHTML = '<div class="panel"><div class="load"><span class="spin d"></span> 讀取控床表…</div></div>'; return; }
  if (BEDS.error) { box.innerHTML = `<div class="panel"><div class="empty">讀取失敗：${esc(BEDS.error)}<br><br><button class="btn btn-g btn-sm" onclick="bedsLoad()">重試</button></div></div>`; return; }
  const d = BEDS.data; if (!d) return;
  const count = s => d.beds.filter(b => s.includes(b.status)).length;
  const actual = lsGet("tour_beds_actual") || "";
  const chip = (cur, v, label, fn) => `<button type="button" class="ch${cur === v ? " on" : ""}" onclick="${fn}('${v}')">${label}</button>`;
  const t = today(), due = d.beds.filter(b => b.end && b.end <= t);
  box.innerHTML = `${d.testing ? '<div class="fee-alert" role="alert"><b>測試中</b>現在讀寫的是控床表「副本」，不是正式的表</div>' : ""}
    ${due.length ? `<div class="fee-alert" role="alert"><b>退住日到了</b>${due.map(b => `<button type="button" class="ch" onclick="bedsShow('${esc(b.id)}')">${esc(b.id + " " + b.name + " " + bedsMd(b.end))}</button>`).join("")}</div>` : ""}
    <div class="panel bd-top">
      <span>住民數 <b>${count(["in"])}</b></span><span>預床 <b>${count(["booked", "tbd"])}</b></span><span>空床 <b>${count(["empty"])}</b></span>
      <label>實際在機構人數（照 Jubo 填）<input type="number" min="0" value="${esc(actual)}" onchange="bedsActual(this.value)"></label>
      <button type="button" class="btn btn-o btn-sm" onclick="bedsLoad()">重新讀取</button>
      <button type="button" class="btn btn-w btn-sm" onclick="bedsWait()">＋預約（床位未定）</button></div>
    ${actual && Number(actual) < 90 ? '<div class="fee-alert" role="alert"><b>低於 90 床</b>要主動向老闆報告</div>' : ""}
    ${d.issues.length ? `<div class="panel"><h3>控床表有 ${d.issues.length} 個地方要看一下</h3><ul class="kb-ul">${d.issues.map(x => { const m = /^(\d{3}-\d) 是空床，但右邊空床清單沒有列/.exec(x); return `<li>${esc(x)}${m ? ` <button type="button" class="btn btn-o btn-sm" onclick="bedsSex('${m[1]}')">列進清單</button>` : ""}</li>`; }).join("")}</ul></div>` : ""}
    <div class="schips">${["2F", "3F", "5F"].map(f => chip(BEDS.floor, f, f, "bedsFloor")).join("")}</div>
    <div class="schips">${[["all", "全部"], ["empty", "只看空床"], ["男", "男可入住"], ["女", "女可入住"]].map(([v, l]) => chip(BEDS.filter, v, l, "bedsFilter")).join("")}</div>
    <div class="bd-key">${Object.keys(BED_LABEL).map(k => `<span class="bd-bed st-${k}">${BED_LABEL[k]}</span>`).join("")}<span class="bd-bed st-empty extra">黃邊＝加床（沒有叫人鈴）</span><span>＊＝清單註記「不清楚個案」</span></div>
    <div class="panel bd-scroll">${bedsPlan(d)}</div>
    ${d.bookings.length ? `<div class="panel"><h3>預約排床個案</h3><table class="kb-table">${d.bookings.map((x, i) => `<tr><th>${esc(x.name)}</th><td>${esc(x.info)}</td><td>${esc(x.date)}</td><td><button type="button" class="btn btn-o btn-sm" onclick="bedsEdit(${i})">修改</button>${bedsOn(x) ? "" : ` <button type="button" class="btn btn-o btn-sm" onclick="bedsUnlist(${i})">取消</button>`}${bedsCanPay(x) ? ` <button type="button" class="btn btn-w btn-sm" onclick="bedsPaid(${i})">已轉自費</button>` : ""}</td></tr>`).join("")}</table></div>` : ""}
    ${(d.log || []).length ? `<div class="panel"><h3>最近的床位修改</h3><table class="kb-table">${d.log.map(x => `<tr><th>${esc(x.time.slice(5, 16))}</th><td>${esc(x.by)}</td><td>${esc(x.action + " " + x.bed + "　" + x.note)}</td><td>${x.undone ? "已復原" : `<button type="button" class="btn btn-o btn-sm" onclick="bedsUndo(${Number(x.row)})">復原</button>`}</td></tr>`).join("")}</table></div>` : ""}`;
}

/* 平面圖：座標照消防簡報的樓層圖描出（只留隔間與房號，不放消防標記）。2F、3F 格局相同。 */
const PLAN_EAST = { "05": [712, 62, 126, 308], "03": [838, 62, 118, 308], "02": [956, 62, 119, 308], "01": [1075, 62, 117, 158], "06": [797, 420, 160, 258], "07": [957, 420, 167, 258] };
const PLAN_WEST = { "08": [24, 215, 206, 155], "09": [24, 420, 146, 172], "10": [170, 420, 168, 172] };
const PLAN_WEST5 = { "08": [24, 420, 133, 172], "09": [157, 420, 133, 172] };
const planArea = (x, y, w, h, label) => `<rect class="pl-area" x="${x}" y="${y}" width="${w}" height="${h}"/>${label ? `<text class="pl-lab" x="${x + w / 2}" y="${y + h / 2 + 5}">${label}</text>` : ""}`;

/* 水彩底圖（畫布 1536×1024，照「版位參考圖」畫的）。還沒有底圖的樓層用程式畫的線條版。 */
const PLAN_ART = { "2F": "floor-2F3F", "3F": "floor-2F3F", "5F": "floor-5F" };
const PLAN_S = 1536 / 1283, PLAN_Y = 52 - (1024 - 636 * PLAN_S) / 2 / PLAN_S;

/* 床位實際擺放（照各樓疏散圖上的磁鐵，使用者 12/30 確認）：房號末兩碼 → 床號 → [中心 x, 中心 y, 寬]。
   加床疏散圖上沒有磁鐵，放在房內空位。沒列到的床（新增床號）照舊排在房間下緣。寬度小的床格分兩行寫。 */
function planPos(f) {
  const col = (x, ys) => { const o = {}; Object.keys(ys).forEach(n => o[n] = [x, ys[n], 100]); return o; };
  const at = (w, list) => { const o = {}; Object.keys(list).forEach(n => o[n] = list[n].concat(w)); return o; };
  const five = f === "5";
  return Object.assign({
    "05": col(775, { 5: 154, 3: 210, 2: 265, 1: 325 }),
    "03": col(897, f === "2" ? { 6: 104, 1: 154, 2: 210, 3: 265, 5: 325 } : f === "3" ? { 6: 142, 5: 186, 3: 232, 2: 280, 1: 328 } : { 6: 104, 5: 154, 3: 210, 2: 265, 1: 325 }),
    "02": Object.assign(col(1015, { 7: 104, 6: 145, 5: 198, 3: 253, 2: 308 }), { 1: [1137, 308, 108] }),   // L 形房，1 床在右下
    "01": col(1133, { 2: 115, 1: 165 }),
    "06": at(74, five ? { 1: [837, 497], 2: [837, 626], 6: [917, 497], 5: [917, 562], 3: [917, 626] }
                      : { 5: [837, 497], 6: [837, 626], 1: [917, 497], 2: [917, 562], 3: [917, 626] }),
    "07": at(76, { 3: [999, 497], 5: [999, 562], 6: [999, 626], 1: [1082, 497], 7: [1082, 562], 2: [1082, 626] })   // 7 是 3F 的加床
  }, five ? {
    "08": at(62, { 1: [58, 510], 2: [123, 510] }),
    "09": at(62, { 1: [191, 510], 2: [256, 510] })
  } : {
    "08": at(64, { 3: [60, 277], 2: [127, 277], 1: [194, 277], 5: [60, 337] }),
    "09": at(66, { 1: [61, 510], 2: [133, 510] }),
    "10": at(76, { 1: [213, 490], 2: [213, 546], 3: [295, 518] })
  });
}

function bedsPlan(d) {
  const f = BEDS.floor[0], five = f === "5";
  const rooms = Object.assign({}, PLAN_EAST, five ? PLAN_WEST5 : PLAN_WEST);
  let s = `<rect class="pl-hall" x="24" y="370" width="1100" height="50"/><rect class="pl-hall" x="1124" y="220" width="68" height="300"/>`
    + planArea(230, 215, 108, 155, "樓梯・廁所") + planArea(338, 215, 374, 222, "") + `<text class="pl-lab pl-big" x="520" y="340">護理站</text>`
    + planArea(560, 220, 76, 84, "準備室") + planArea(636, 220, 76, 84, "配膳室") + planArea(1192, 70, 95, 195, "大浴室")
    + planArea(548, 440, 162, 80, "電梯") + planArea(548, 520, 162, 158, "樓梯") + planArea(710, 600, 87, 78, "被褥室") + planArea(1124, 520, 68, 158, "樓梯")
    + (five ? planArea(24, 215, 206, 155, "廚房") + planArea(290, 420, 58, 172, "倉庫") + planArea(710, 520, 87, 80, "準備室") : "");
  const art = PLAN_ART[BEDS.floor];
  if (art) {   // 有底圖：底圖取代色塊，只留各區名稱
    s = `<image href="../assets/tour/${art}.webp" x="14" y="${PLAN_Y}" width="1283" height="${1024 / PLAN_S}"/>`
      + [[298, 362, "廁所・樓梯"], [540, 350, "護理站"], [598, 298, "準備室"], [674, 298, "配膳室"], [1240, 255, "大浴室"], [629, 512, "電梯"], [629, 665, "樓梯"], [753, 668, "被褥室"], [1158, 665, "樓梯"]]
        .concat(five ? [[127, 345, "廚房"], [319, 588, "倉庫"], [753, 594, "準備室"]] : [])
        .map(([x, y, t]) => `<text class="pl-lab" x="${x}" y="${y}">${t}</text>`).join("");
  }
  // 02 房是 L 形（延伸到 01 房下面），底圖畫成長方形：剪一塊 02 房的地板補上，再畫外牆
  if (art) s += `<svg x="1069" y="221" width="122" height="148" viewBox="975 250 80 100" preserveAspectRatio="none"><image href="../assets/tour/${art}.webp" x="14" y="${PLAN_Y}" width="1283" height="${1024 / PLAN_S}"/></svg>`
    + `<path class="pl-wall" d="M1074 219H1191V369H1067"/>`;
  Object.keys(rooms).forEach(no => {
    const [x, y, w, h] = rooms[no], room = f + no, beds = d.beds.filter(b => b.room === room);
    s += `${art ? "" : `<rect class="pl-room" x="${x}" y="${y}" width="${w}" height="${h}"/>`}<text class="pl-no" x="${x + 8}" y="${y + 22}">${room}</text>`;
    const pos = planPos(f)[no] || {}, rest = beds.filter(b => !pos[b.no]);
    const cols = rest.length * 31 > h - 36 ? 2 : 1, rows = Math.ceil(rest.length / cols), rw = (w - 10) / cols - (cols - 1) * 3;
    const top = y + h - 6 - rows * 31;
    beds.forEach(b => {
      let bx, by, bw, bh = 28;
      if (pos[b.no]) {
        bw = pos[b.no][2]; if (bw < 90) bh = 44;
        bx = pos[b.no][0] - bw / 2; by = pos[b.no][1] - bh / 2;
      } else {
        const i = rest.indexOf(b); bw = rw;
        bx = x + 5 + Math.floor(i / rows) * (bw + 6); by = top + (i % rows) * 31;
      }
      const label = b.name || (b.reserved ? "預 " + b.reserved : "") || (b.sex ? (b.sex === "皆可" ? "皆可" : b.sex + "床") : "空床") + (b.note ? "＊" : "");
      const text = bh > 28
        ? `<text x="${bx + 5}" y="${by + 17}">${esc(b.no)}</text><text x="${bx + 5}" y="${by + 36}">${esc(label.slice(0, 4))}</text>`
        : `<text x="${bx + (b.id.endsWith("02-1") ? 5 : 10)}" y="${by + 19}">${esc(b.id.endsWith("02-1") ? b.id : b.no)} ${esc(label.slice(0, 4))}</text>`;
      s += `<g class="pl-bed st-${b.status}${bedMatch(b) ? "" : " dim"}" role="button" tabindex="0" onclick="bedsShow('${esc(b.id)}')" onkeydown="if(event.key==='Enter')bedsShow('${esc(b.id)}')"><title>${esc(b.id + " " + BED_LABEL[b.status])}</title>`
        + `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="5"/>${b.extra ? `<rect class="pl-extra" x="${bx}" y="${by}" width="6" height="${bh}"/>` : ""}`
        + `${text}${b.date ? `<text class="pl-date" x="${bx + bw - 3}" y="${by + (bh > 28 ? 14 : 18)}">${esc(b.date)}</text>` : ""}</g>`;
    });
  });
  return `<svg class="bd-plan" viewBox="14 52 1283 636" role="img" aria-label="${BEDS.floor} 床位平面圖">${s}</svg>`;
}

function bedsFloor(f) { BEDS.floor = f; drawBeds(); }
function bedsFilter(f) { BEDS.filter = f; drawBeds(); }
function bedsActual(v) { lsSet("tour_beds_actual", v); drawBeds(); }
const bedsMd = s => Number(s.slice(5, 7)) + "/" + Number(s.slice(8, 10));

/* 右側清單的一筆：名字、有沒有寫在床位格上、填回表單用的值 */
const bedsWho = x => String(x.name || "").split(/[-－(（\n]/)[0].trim();
const bedsOn = x => BEDS.data.beds.some(b => b.name === bedsWho(x));
const bedsCanPay = x => /→.*自費/.test(x.info) && BEDS.data.beds.some(b => b.name === bedsWho(x) && b.status === "in");
/* 可帶入預床的參訪個案：還沒入住、沒放棄、也還不在床位或清單上。已安排床位的排最前面，預入住床號是這張床的更優先 */
function bedsCases(bedId) {
  const used = new Set(BEDS.data.beds.map(b => b.name).concat(BEDS.data.bookings.map(bedsWho)));
  const rank = r => (bedId && String(r.bedNo || "").trim() === bedId ? 100 : 0) + OPEN_ST.indexOf(r.status);
  return ROWS.filter(r => r.elderName && OPEN_ST.includes(r.status) && !used.has(String(r.elderName).trim())).sort((a, b) => rank(b) - rank(a));
}
function bedsFromCase(r) {
  const kind = /^(喘息|短照|自費)/.exec(r.serviceType || "");
  return { name: String(r.elderName).trim(), sex: r.gender || "", kind: kind ? kind[1] : "", start: r.stayStart || "", end: r.stayEnd || "" };
}

/* 排到床之後，對應的參訪個案改成「已安排床位」：有從個案帶入就用那一筆，否則只認姓名唯一相符的 */
function bedsLink(name, picked) {
  if (picked && String(picked.elderName).trim() === name) return picked;
  const same = ROWS.filter(r => OPEN_ST.includes(r.status) && String(r.elderName || "").trim() === name);
  return same.length === 1 ? same[0] : null;
}
async function bedsMarkCase(c, bedId) {
  try {
    const r = await api("save", { fields: { id: c.id, status: "已安排床位", bedNo: bedId }, by: me() });
    if (!r.ok) throw new Error(r.error);
    const i = ROWS.findIndex(x => x.id === c.id);
    if (i >= 0) ROWS[i] = r.row;
    draw(); toast(`參訪個案已改成「已安排床位」、床號 ${bedId}`);
  } catch (e) { window.alert(`床位已寫入控床表，但參訪個案「${c.elderName}」沒有更新：${e.message || e}\n請到個案裡手動改狀態和床號。`); }
}

function bedsFill(x) {
  const info = String(x.info || ""), two = /→.*自費/.test(info), short = /喘息/.test(info) ? "喘息" : /短照/.test(info) ? "短照" : "";
  const iso = s => (s.match(/\d{3}\/\d{1,2}\/\d{1,2}/g) || []).map(t => { const [y, m, d] = t.split("/"); return `${+y + 1911}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`; });
  const [a, b] = String(x.date || "").split("→").map(iso);
  return { name: bedsWho(x), sex: (/[-－](男|女)/.exec(x.name) || [])[1] || "", kind: short ? short + (two ? "轉自費" : "") : "自費",
    start: a[0] || "", end: a[1] || "", start2: (b || [])[0] || "", end2: (b || [])[1] || "" };
}

function bedsWait() {
  const d = document.createElement("div"); d.className = "gvm";
  d.innerHTML = '<div class="card"></div>';
  document.body.appendChild(d);
  d.onclick = e => { if (e.target === d || e.target.classList.contains("cn")) d.remove(); };
  bedsForm(d, { id: "", status: "none", name: "" }, "<h3>預約（床位未定）</h3><p class=\"bd-info\">只寫在右側「預約排床個案」，之後點空床按「預床」就能排進去。</p>", "book", "預約");
}

/* 清單上的「修改」：人在床位格上就開那張床，否則只改清單 */
function bedsEdit(i) {
  const name = bedsWho(BEDS.data.bookings[i]), bed = BEDS.data.beds.find(b => b.name === name);
  if (bed) { bedsShow(bed.id); const x = document.querySelector('.gvm [data-k="edit"]'); if (x) x.click(); return; }
  const d = document.createElement("div"); d.className = "gvm";
  d.innerHTML = '<div class="card"></div>';
  document.body.appendChild(d);
  d.onclick = e => { if (e.target === d || e.target.classList.contains("cn")) d.remove(); };
  bedsForm(d, { id: "", status: "none", name: name }, `<h3>修改預約・${esc(name)}</h3>`, "edit", "修改");
}

async function bedsPaid(i) {
  const name = bedsWho(BEDS.data.bookings[i]);
  if (!window.confirm(`「${name}」已經轉成自費了嗎？會從右側預約清單拿掉，床位格名字底下的小字備註也一起清掉。（可以在下方復原）`)) return;
  try {
    const r = await api("beds.op", { type: "paid", bed: "", name: name });
    if (!r.ok) throw new Error(r.error);
    toast("已寫入控床表"); bedsLoad();
  } catch (e) { window.alert("沒有成功：" + (e.message || e)); }
}

async function bedsUnlist(i) {
  const name = bedsWho(BEDS.data.bookings[i]);
  if (!window.confirm(`要把「${name}」從預約清單拿掉嗎？（可以在下方復原）`)) return;
  try {
    const r = await api("beds.op", { type: "unlist", bed: "", name: name });
    if (!r.ok) throw new Error(r.error);
    toast("已寫入控床表"); bedsLoad();
  } catch (e) { window.alert("沒有成功：" + (e.message || e)); }
}

/* 控床表「有空床、清單沒列」的提醒按鈕：直接跳到選男女 */
function bedsSex(id) { bedsShow(id); const x = document.querySelector('.gvm [data-k="sex"]'); if (x) x.click(); }

/* 點床位：先看資料與可做的動作，選了動作再填表 */
function bedsShow(id) {
  const b = BEDS.data.beds.find(x => x.id === id);
  const acts = b.status === "empty" ? [["book", "預床"], ["sex", b.sex ? "改男女床／註記" : "列進空床清單"]]
    : [b.status === "in" ? null : ["checkin", "轉為已入住"], ["move", "轉床／換房"], b.status === "in" ? ["checkout", "退住"] : ["cancel", "取消預床"], ["setEnd", "登記退住日"], ["book", "預下一位"]].filter(Boolean);
  if (b.status === "booked" || b.status === "tbd" || (b.status === "in" && BEDS.data.bookings.some(x => bedsWho(x) === b.name))) acts.unshift(["edit", "修改預約"]);
  const d = document.createElement("div"); d.className = "gvm";
  const head = `<h3>${esc(b.id)}${b.extra ? "（加床，沒有叫人鈴）" : ""}・${BED_LABEL[b.status]}</h3>
    <p class="bd-info">${esc([b.text, b.sex ? "可入住：" + b.sex : "", b.note, b.end ? "退住日：" + b.end : ""].filter(Boolean).join("\n") || "目前沒有人")}</p>`;
  d.innerHTML = `<div class="card" role="dialog" aria-modal="true">${head}<div class="rs">${acts.map(([k, l]) => `<button type="button" data-k="${k}">${l}</button>`).join("")}</div><div class="ac"><button type="button" class="cn">關閉</button></div></div>`;
  document.body.appendChild(d);
  d.onclick = e => { if (e.target === d || e.target.classList.contains("cn")) d.remove(); };
  d.querySelectorAll("[data-k]").forEach(x => x.onclick = () => bedsForm(d, b, head, x.dataset.k, x.textContent));
}

function bedsForm(d, b, head, type, label) {
  const field = (t, html) => `<label class="bd-f"><span>${t}</span>${html}</label>`;
  const select = (name, list, first) => `<select name="${name}">${first ? `<option value="">${first}</option>` : ""}${list.map(x => `<option>${x}</option>`).join("")}</select>`;
  const sexFree = field("空出來的 " + esc(b.id) + " 之後收", select("sexFree", ["男", "女", "皆可"], "請選擇"));
  let body = "";
  const waiting = type === "book" && b.id ? BEDS.data.bookings.filter(x => !bedsOn(x)) : [];
  const cases = type === "book" ? bedsCases(b.id) : [];
  if (type === "book" || type === "edit") body = (type === "book" && b.status !== "empty" && b.id ? "<p>這張床現在有人住，只會寫在右側「預約排床個案」。</p>" : "")
    + (cases.length ? field("從參訪個案帶入（新個案不用選）", `<select name="fromCase"><option value="">請選擇</option>${cases.map((r, i) => `<option value="${i}">${esc([r.elderName, r.status, r.bedNo ? "床 " + r.bedNo : "", r.stayStart ? bedsMd(r.stayStart) + " 入住" : r.expectedStay || ""].filter(Boolean).join("・"))}</option>`).join("")}</select>`).replace("bd-f", "bd-f wide") : "")
    + (waiting.length ? field("從預約清單帶入（新個案不用選）", `<select name="from"><option value="">請選擇</option>${waiting.map((x, i) => `<option value="${i}">${esc(x.name + "　" + x.info)}</option>`).join("")}</select>`).replace("bd-f", "bd-f wide") : "")
    + field("姓名（必填）", '<input name="name" maxlength="20" autocomplete="off">')
    + field("性別", select("sex", ["男", "女"], "不填"))
    + field("服務類別", select("kind", ["自費", "喘息", "短照", "喘息轉自費", "短照轉自費"], "請選擇"))
    + field("預入住日（未定就空著）", '<input name="start" type="date">')
    + field("退住日（知道才填）", '<input name="end" type="date">')
    + field("轉自費日（未定就空著）", '<input name="start2" type="date" data-second>')
    + field("自費退住日（知道才填）", '<input name="end2" type="date" data-second>');
  else if (type === "move") {
    const free = BEDS.data.beds.filter(x => x.status === "empty");
    body = field("轉到哪張空床", `<select name="to"><option value="">請選擇</option>${free.map(x => `<option value="${esc(x.id)}">${esc(x.id + (x.sex ? "（" + x.sex + "）" : "") + (x.extra ? " 加床" : ""))}</option>`).join("")}</select>`) + sexFree;
  } else if (type === "checkout" || type === "cancel") body = sexFree + `<p>會清掉 ${esc(b.id)} 的名字，右側預約清單裡的「${esc(b.name)}」也一起拿掉。按錯可以在下方「最近的床位修改」復原。</p>`;
  else if (type === "sex") body = field("這張空床收", select("sexFree", ["男", "女", "皆可"], "請選擇"))
    + `<label class="bd-ck"><input type="checkbox" name="mark"${b.extra || /不清楚/.test(b.note || "") ? " checked" : ""}${b.extra ? " disabled" : ""}> 標記「不清楚個案」${b.extra ? "（加床一定要標）" : ""}</label>`;
  else if (type === "setEnd") body = field("退住日（清空＝取消）", `<input name="end" type="date" value="${esc(b.end || "")}">`);
  else body = `<p>${esc(b.name)} 改成黑字（已入住）。喘息／短照轉自費的小字備註會保留到按「已轉自費」。</p>`;
  // 修改預約：把清單上的資料帶進表單
  const row = type === "edit" ? BEDS.data.bookings.find(x => bedsWho(x) === b.name) : null;
  if (type === "edit" && !row) body = "<p>右側預約清單沒有這位，日期和服務類別請重新填。</p>" + body;
  if (type === "book" && b.id) body += `<p class="bd-info">找得到這位的參訪個案時，會一併改成「已安排床位」、床號 ${esc(b.id)}。</p>`;
  const warn = '<p class="bd-warn" role="note">加床（沒有叫人鈴）：只收不清楚或看不到的個案</p>';
  if ((type === "book" || type === "edit") && b.extra) body = warn + body;
  if (type === "move") body += warn.replace('role="note"', 'role="note" hidden');
  const card = d.querySelector(".card");
  card.innerHTML = `${head}<form>${body}<div class="bd-err" role="alert"></div><div class="ac"><button type="button" class="cn">取消</button><button type="submit" class="ok${type === "checkout" || type === "cancel" ? " warn" : ""}">確定${label}</button></div></form>`;
  const form = card.querySelector("form"), err = card.querySelector(".bd-err"), ok = card.querySelector(".ok");
  if (form.kind) {   // 選「轉自費」才出現第二段日期，第一段的名稱跟著換
    const relabel = () => {
      const k = form.kind.value, two = /轉自費$/.test(k), short = k.replace("轉自費", ""), name = x => x.closest("label").querySelector("span");
      name(form.start).textContent = two ? short + "入住日（未定就空著）" : "預入住日（未定就空著）";
      name(form.end).textContent = two ? short + "結束日（知道才填）" : "退住日（知道才填）";
      form.querySelectorAll("[data-second]").forEach(x => { x.closest("label").hidden = !two; if (!two) x.value = ""; });
    };
    form.kind.onchange = relabel; relabel();
    const fill = v => {
      const put = () => ["name", "sex", "kind", "start", "end", "start2", "end2"].forEach(k => { form[k].value = v[k] || ""; });
      put(); relabel(); put();
    };
    if (form.from) form.from.onchange = () => { if (form.fromCase) form.fromCase.value = ""; fill(form.from.value === "" ? {} : bedsFill(waiting[form.from.value])); };
    if (form.fromCase) form.fromCase.onchange = () => { if (form.from) form.from.value = ""; fill(form.fromCase.value === "" ? {} : bedsFromCase(cases[form.fromCase.value])); };
  }
  if (type === "edit") {
    const v = row ? bedsFill(row) : { name: b.name, kind: "" };
    if (b.end) { const k = /轉自費$/.test(v.kind) ? "end2" : "end"; v[k] = v[k] || b.end; }
    const put = () => ["name", "sex", "kind", "start", "end", "start2", "end2"].forEach(k => { form[k].value = v[k] || ""; });
    put(); form.kind.onchange(); put();
  }
  if (type === "move") form.to.onchange = () => {   // 轉去加床時才提醒
    const to = BEDS.data.beds.find(x => x.id === form.to.value);
    form.querySelector(".bd-warn").hidden = !(to && to.extra);
  };
  if (type === "sex") form.sexFree.value = b.sex || "";
  form.onsubmit = async e => {
    e.preventDefault();
    const data = Object.assign(Object.fromEntries(new FormData(form)), { type: type, bed: b.id, expect: b.text }, type === "edit" ? { old: b.name } : {}, type === "sex" ? { unclear: form.mark.checked ? "1" : "0" } : {});
    const need = type === "book" || type === "edit" ? (!data.name.trim() ? "請填姓名" : !data.kind ? "請選服務類別" : "")
      : type === "move" && !data.to ? "請選要轉去的床" : ("sexFree" in data && !data.sexFree ? (type === "sex" ? "請選男、女或皆可" : "請選空出來的床之後收男或女") : "");
    if (need) { err.textContent = need; return; }
    ok.disabled = true; err.textContent = "寫入中…";
    try {
      const r = await api("beds.op", data);
      if (!r.ok) throw new Error(r.error);
      d.remove(); toast("已寫入控床表");
      if (type === "book" && b.id) {
        const c = bedsLink(data.name.trim(), form.fromCase && form.fromCase.value !== "" ? cases[form.fromCase.value] : null);
        if (c) await bedsMarkCase(c, b.id);
      }
      if (r.warnings && r.warnings.length) window.alert(r.warnings.join("\n"));
      bedsLoad();
    } catch (x) { ok.disabled = false; err.textContent = "沒有成功：" + (x.message || x) + "（請先重新讀取確認有沒有寫進去）"; }
  };
}

async function bedsUndo(row) {
  const x = BEDS.data.log.find(l => l.row === row);
  if (!window.confirm(`要復原「${x.action} ${x.bed}　${x.note}」嗎？`)) return;
  try {
    const r = await api("beds.undo", { row: row });
    if (!r.ok) throw new Error(r.error);
    toast("已復原"); bedsLoad();
  } catch (e) { window.alert("沒有復原：" + (e.message || e)); }
}
