/* 床位地圖（只讀）。資料一律登入後向後端讀，這個公開檔案裡不放任何姓名。 */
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

const bedMatch = b => BEDS.filter === "all" || (b.status === "empty" && (BEDS.filter === "empty" || b.sex === BEDS.filter || b.sex === "皆可"));

function drawBeds() {
  const box = $("#v-beds"); if (!box) return;
  if (BEDS.loading) { box.innerHTML = '<div class="panel"><div class="load"><span class="spin d"></span> 讀取控床表…</div></div>'; return; }
  if (BEDS.error) { box.innerHTML = `<div class="panel"><div class="empty">讀取失敗：${esc(BEDS.error)}<br><br><button class="btn btn-g btn-sm" onclick="bedsLoad()">重試</button></div></div>`; return; }
  const d = BEDS.data; if (!d) return;
  const count = s => d.beds.filter(b => s.includes(b.status)).length;
  const actual = lsGet("tour_beds_actual") || "";
  const chip = (cur, v, label, fn) => `<button type="button" class="ch${cur === v ? " on" : ""}" onclick="${fn}('${v}')">${label}</button>`;
  box.innerHTML = `<div class="panel bd-top">
      <span>住民數（含預床）<b>${count(["in", "booked", "tbd"])}</b></span><span>預床 <b>${count(["booked", "tbd"])}</b></span><span>空床 <b>${count(["empty"])}</b></span>
      <label>實際在機構人數（照 Jubo 填）<input type="number" min="0" value="${esc(actual)}" onchange="bedsActual(this.value)"></label>
      <button type="button" class="btn btn-o btn-sm" onclick="bedsLoad()">重新讀取</button></div>
    ${actual && Number(actual) < 90 ? '<div class="fee-alert" role="alert"><b>低於 90 床</b>要主動向老闆報告</div>' : ""}
    ${d.issues.length ? `<div class="panel"><h3>控床表有 ${d.issues.length} 個地方要看一下</h3><ul class="kb-ul">${d.issues.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
    <div class="schips">${["2F", "3F", "5F"].map(f => chip(BEDS.floor, f, f, "bedsFloor")).join("")}</div>
    <div class="schips">${[["all", "全部"], ["empty", "只看空床"], ["男", "男可入住"], ["女", "女可入住"]].map(([v, l]) => chip(BEDS.filter, v, l, "bedsFilter")).join("")}</div>
    <div class="bd-key">${Object.keys(BED_LABEL).map(k => `<span class="bd-bed st-${k}">${BED_LABEL[k]}</span>`).join("")}<span class="bd-bed st-empty extra">黃邊＝加床（沒有叫人鈴）</span><span>＊＝清單註記「不清楚個案」</span></div>
    <div class="panel bd-scroll">${bedsPlan(d)}</div>
    ${d.bookings.length ? `<div class="panel"><h3>預約排床個案</h3><table class="kb-table">${d.bookings.map(x => `<tr><th>${esc(x.name)}</th><td>${esc(x.info)}</td><td>${esc(x.date)}</td></tr>`).join("")}</table></div>` : ""}`;
}

/* 平面圖：座標照消防簡報的樓層圖描出（只留隔間與房號，不放消防標記）。2F、3F 格局相同。 */
const PLAN_EAST = { "05": [712, 62, 126, 308], "03": [838, 62, 118, 308], "02": [956, 62, 119, 308], "01": [1075, 62, 117, 158], "06": [797, 420, 160, 258], "07": [957, 420, 167, 258] };
const PLAN_WEST = { "08": [24, 215, 206, 155], "09": [24, 420, 146, 172], "10": [170, 420, 168, 172] };
const PLAN_WEST5 = { "08": [24, 420, 133, 172], "09": [157, 420, 133, 172] };
const planArea = (x, y, w, h, label) => `<rect class="pl-area" x="${x}" y="${y}" width="${w}" height="${h}"/>${label ? `<text class="pl-lab" x="${x + w / 2}" y="${y + h / 2 + 5}">${label}</text>` : ""}`;

/* 水彩底圖（畫布 1536×1024，照「版位參考圖」畫的）。還沒有底圖的樓層用程式畫的線條版。 */
const PLAN_ART = { "2F": "floor-2F3F", "3F": "floor-2F3F", "5F": "floor-5F" };
const PLAN_S = 1536 / 1283, PLAN_Y = 52 - (1024 - 636 * PLAN_S) / 2 / PLAN_S;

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
  Object.keys(rooms).forEach(no => {
    const [x, y, w, h] = rooms[no], room = f + no, beds = d.beds.filter(b => b.room === room);
    s += `${art ? "" : `<rect class="pl-room" x="${x}" y="${y}" width="${w}" height="${h}"/>`}<text class="pl-no" x="${x + 8}" y="${y + 22}">${room}</text>`;
    const cols = beds.length * 31 > h - 36 ? 2 : 1, rows = Math.ceil(beds.length / cols), bw = (w - 10) / cols - (cols - 1) * 3;
    const top = y + h - 6 - rows * 31;   // 床靠房間下緣排，房號留在上面
    beds.forEach((b, i) => {
      const bx = x + 5 + Math.floor(i / rows) * (bw + 6), by = top + (i % rows) * 31;
      const label = b.name || (b.sex ? (b.sex === "皆可" ? "皆可" : b.sex + "床") : "空床") + (b.note ? "＊" : "");
      s += `<g class="pl-bed st-${b.status}${bedMatch(b) ? "" : " dim"}" role="button" tabindex="0" onclick="bedsShow('${esc(b.id)}')" onkeydown="if(event.key==='Enter')bedsShow('${esc(b.id)}')"><title>${esc(b.id + " " + BED_LABEL[b.status])}</title>`
        + `<rect x="${bx}" y="${by}" width="${bw}" height="28" rx="5"/>${b.extra ? `<rect class="pl-extra" x="${bx}" y="${by}" width="6" height="28"/>` : ""}`
        + `<text x="${bx + 10}" y="${by + 19}">${esc(b.no)} ${esc(label.slice(0, 4))}</text>${b.date ? `<text class="pl-date" x="${bx + bw - 3}" y="${by + 18}">${esc(b.date)}</text>` : ""}</g>`;
    });
  });
  return `<svg class="bd-plan" viewBox="14 52 1283 636" role="img" aria-label="${BEDS.floor} 床位平面圖">${s}</svg>`;
}

function bedsFloor(f) { BEDS.floor = f; drawBeds(); }
function bedsFilter(f) { BEDS.filter = f; drawBeds(); }
function bedsActual(v) { lsSet("tour_beds_actual", v); drawBeds(); }
function bedsShow(id) {
  const b = BEDS.data.beds.find(x => x.id === id);
  window.alert([`${b.id}${b.extra ? "（加床）" : ""}`, BED_LABEL[b.status], b.text, b.sex ? "可入住：" + b.sex : "", b.note].filter(Boolean).join("\n"));
}
