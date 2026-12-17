/* 一鍵產生「行政群組床位訊息」。只用畫面已經讀到的床位資料，不寫任何東西。
 * 格式照知識樹範本：目前床數 → 預入住個案（接著編號）→ 目前可接床位 → X/XX 起可接床位。加床不寫。 */
function bedMsg(d, actual, today) {
  const two = n => String(n).padStart(2, "0");
  const dates = s => (String(s || "").match(/\d{3}\/\d{1,2}\/\d{1,2}/g) || []).map(x => { const [y, m, dd] = x.split("/").map(Number); return `${y + 1911}-${two(m)}-${two(dd)}`; });
  const md = iso => iso.slice(5, 7) + "/" + iso.slice(8, 10);
  const nextDay = iso => new Date(Date.parse(iso + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
  const who = s => String(s || "").split(/[-－(（\n]/)[0].trim();
  const notes = [];

  const living = new Map(d.beds.filter(b => b.status === "in").map(b => [b.name, b]));
  const people = [], seen = new Set();
  d.bookings.forEach(x => {
    const name = who(x.name);
    if (!name || living.has(name)) return;          // 已經住進來的不重複算
    const bed = (String(x.info).match(/\d{3}-\d/g) || []).pop() || "";
    const all = dates(x.date);
    seen.add(name);
    people.push({ name: name, sex: (/[-－](男|女)/.exec(x.name) || [])[1] || "", bed: bed, start: all[0] || "",
      when: String(x.date || "").replace(/\b1\d\d\//g, "").trim(),
      kind: String(x.info || "").replace(/-?\d{3}-\d/g, "").replace(/^預/, "").replace(/-+$/, "").trim() });
  });
  d.beds.filter(b => (b.status === "booked" || b.status === "tbd") && !seen.has(b.name)).forEach(b => {
    const m = /(\d{1,2})\/(\d{1,2})/.exec(b.date || "");
    let start = "";
    if (m) { let y = Number(today.slice(0, 4)); start = `${y}-${two(m[1])}-${two(m[2])}`; if (Date.parse(today) - Date.parse(start) > 180 * 86400000) start = `${y + 1}-${two(m[1])}-${two(m[2])}`; }
    people.push({ name: b.name, sex: "", bed: b.id, start: start, when: m ? md(start) : "", kind: "" });
    notes.push(`${b.name}（${b.id}）只寫在床位格、右側預約清單沒有，訊息裡缺性別與服務類別`);
  });
  people.sort((a, b) => (a.start || "9999").localeCompare(b.start || "9999"));
  people.filter(p => p.start && p.start < today).forEach(p => notes.push(`${p.name} 的預入住日 ${md(p.start)} 已經過了，請確認`));

  const count = Number(actual) > 0 ? Number(actual) : living.size;
  if (!(Number(actual) > 0)) notes.push("還沒填「實際在機構人數」，先用控床表黑字人數 " + living.size + "，請照 Jubo 核對");
  const lines = [`目前住民床數 ${count} 人`, ""];
  const byBed = new Map();
  people.forEach((p, i) => {
    const line = [`${count + i + 1} ${p.name}${p.sex ? "(" + p.sex + ")" : ""}`, p.when ? "預 " + p.when : "日期未定", p.kind, p.bed].filter(Boolean).join("　");
    const key = p.bed || "無" + i;
    byBed.set(key, byBed.has(key) ? byBed.get(key) + " → " + line : line);
  });
  lines.push(...byBed.values());

  const size = room => ["", "單人房", "雙人房", "三人房", "四人房", "五人房"][d.beds.filter(b => b.room === room && !b.extra).length] || "";
  const tail = b => [b.floor, b.id, size(b.room), b.sex || ""].filter(Boolean).join(" ") + "　" + (b.floor === "3F" ? "躺床個案優先" : "可坐輪椅個案優先");
  const taken = new Set(people.map(p => p.bed));
  const free = d.beds.filter(b => b.status === "empty" && !b.extra && !taken.has(b.id));
  lines.push("", "目前可接床位：", ...(free.length ? free.map(tail) : ["無"]));
  const reserved = d.beds.filter(b => b.status === "empty" && !b.extra && taken.has(b.id));
  if (reserved.length) notes.push("空床但已有人預，沒列進可接床位：" + reserved.map(b => b.id).join("、"));
  const extra = d.beds.filter(b => b.status === "empty" && b.extra);
  if (extra.length) notes.push("加床空 " + extra.length + " 張（沒有叫人鈴），照規定不寫進訊息");
  free.filter(b => !b.sex).forEach(b => notes.push(b.id + " 是空床，但右側空床清單沒寫男女"));

  // 之後會空出來的床：有登記退住日，或預約清單寫了結束日的喘息／短照（轉自費的不會空）
  const later = [];
  d.beds.filter(b => b.status === "in" && !b.extra && !taken.has(b.id)).forEach(b => {
    let end = b.end || "";
    if (!end) d.bookings.filter(x => who(x.name) === b.name && /喘息|短照/.test(x.info) && !/自費/.test(x.info)).forEach(x => { const all = dates(x.date); if (all.length > 1) end = all[all.length - 1]; });
    if (end && nextDay(end) > today) later.push({ day: nextDay(end), b: b });
  });
  later.sort((a, b) => a.day.localeCompare(b.day));
  [...new Set(later.map(x => x.day))].forEach(day => lines.push("", md(day) + " 起可接床位：", ...later.filter(x => x.day === day).map(x => [x.b.floor, x.b.id, size(x.b.room)].join(" "))));
  return { text: lines.join("\n"), notes: notes, count: count, free: free, later: later, people: people, size: size };
}

function bedsMessage() {
  const r = bedMsg(BEDS.data, lsGet("tour_beds_actual"), today());
  const d = document.createElement("div"); d.className = "gvm";
  d.innerHTML = `<div class="card" role="dialog" aria-modal="true"><h3>群組床位訊息</h3>
    ${r.notes.length ? `<p style="font-size:13px">送出前看一下（不會出現在訊息裡）：</p><ul class="kb-ul" style="font-size:13px">${r.notes.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
    <textarea rows="16" aria-label="訊息內容" style="width:100%;box-sizing:border-box">${esc(r.text)}</textarea>
    <div class="ac"><button type="button" class="cn">關閉</button><button type="button" class="ok">複製</button></div></div>`;
  document.body.appendChild(d);
  d.querySelector(".cn").onclick = () => d.remove();
  d.querySelector(".ok").onclick = async () => {
    const t = d.querySelector("textarea");
    try { await navigator.clipboard.writeText(t.value); toast("已複製，可以貼到群組"); }
    catch (e) { t.select(); document.execCommand("copy"); toast("已複製"); }
  };
}

/* 床位總覽：可以接什麼樣的個案（性別、躺床或輪椅、房型、清單註記）＋三層平面圖 */
const BED_CARE = [["躺床、管路較多的個案優先", "3F", b => b.floor === "3F"], ["可坐輪椅、較輕症的個案優先", "2F・5F", b => b.floor !== "3F"]];

function bedsReport() {
  const r = bedMsg(BEDS.data, lsGet("tour_beds_actual"), today());
  const card = (b, when) => `<div class="rp-bed"><b>${esc(b.id)}</b><span class="rp-sex">${esc(b.sex ? (b.sex === "皆可" ? "男女皆可" : "限" + b.sex) : "性別未註明")}</span>
    <span>${esc(r.size(b.room))}${when ? "・" + esc(when) : ""}</span>${b.note ? `<span class="rp-note">${esc(b.note)}</span>` : ""}</div>`;
  const later = r.later.map(x => [x.b, x.day.slice(5).replace("-", "/") + " 起"]);
  const group = ([title, floors, match]) => {
    const now = r.free.filter(match), soon = later.filter(x => match(x[0]));
    const n = sex => now.filter(b => b.sex === sex).length;
    return `<section class="rp-group"><h4>${title}<small>${floors}　現在可接 ${now.length} 床（男 ${n("男")}、女 ${n("女")}、皆可 ${n("皆可")}）</small></h4>
      <div class="rp-grid">${now.map(b => card(b, "")).join("") || "<span>目前沒有空床</span>"}</div>
      ${soon.length ? `<h5>之後空出來</h5><div class="rp-grid">${soon.map(x => card(x[0], x[1])).join("")}</div>` : ""}</section>`;
  };
  const keep = [BEDS.floor, BEDS.filter];
  const plans = ["2F", "3F", "5F"].map(f => { BEDS.floor = f; BEDS.filter = "all"; return `<h4>${f}</h4><div class="bd-scroll">${bedsPlan(BEDS.data)}</div>`; }).join("");
  [BEDS.floor, BEDS.filter] = keep;
  const d = document.createElement("div"); d.className = "bd-rep";
  d.innerHTML = `<div class="rp-page" role="dialog" aria-modal="true" aria-label="床位總覽">
    <div class="rp-bar"><button type="button" class="btn btn-o btn-sm" data-a="close">關閉</button><button type="button" class="btn btn-g btn-sm" data-a="print">列印／存 PDF</button></div>
    <h3>床位總覽　${esc(today().replace(/-/g, "/"))}</h3>
    <p class="rp-sum">住民床數 <b>${r.count}</b>　現在可接 <b>${r.free.length}</b>　之後空出 <b>${later.length}</b>　已預約 <b>${r.people.length}</b></p>
    ${BED_CARE.map(group).join("")}
    ${r.people.length ? `<h4>已預約</h4><table class="kb-table">${r.people.map(p => `<tr><th>${esc(p.name + (p.sex ? "（" + p.sex + "）" : ""))}</th><td>${esc(p.when || "日期未定")}</td><td>${esc(p.kind)}</td><td>${esc(p.bed)}</td></tr>`).join("")}</table>` : ""}
    <div class="bd-key">${Object.keys(BED_LABEL).map(k => `<span class="bd-bed st-${k}">${BED_LABEL[k]}</span>`).join("")}</div>
    ${plans}</div>`;
  document.body.appendChild(d); document.body.classList.add("rp-open");
  const close = () => { d.remove(); document.body.classList.remove("rp-open"); };
  d.querySelector('[data-a="close"]').onclick = close;
  d.querySelector('[data-a="print"]').onclick = () => window.print();
}

if (typeof drawBeds === "function") {
  document.head.insertAdjacentHTML("beforeend", `<style>
    .bd-rep{position:fixed;inset:0;z-index:60;background:#fbf9f1;overflow:auto}.rp-open{overflow:hidden}
    .rp-page{max-width:1100px;margin:0 auto;padding:16px}.rp-bar{display:flex;justify-content:flex-end;gap:8px}
    .rp-sum b{font-size:24px;color:var(--g);margin-right:8px}
    .rp-group{border:1px solid #d9d7c8;border-radius:14px;padding:12px;margin:12px 0;background:#fff;break-inside:avoid}
    .rp-group h4{margin:0 0 8px}.rp-group h4 small{display:block;font-weight:400;font-size:13px;color:#666}.rp-group h5{margin:12px 0 6px}
    .rp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
    .rp-bed{display:flex;flex-direction:column;gap:2px;border:2px dashed var(--g);border-radius:10px;padding:8px;font-size:13px}
    .rp-bed b{font-size:20px}.rp-sex{font-weight:700}.rp-note{background:#fff3cd;border-radius:6px;padding:1px 6px}
    .bd-rep .pl-bed{pointer-events:none}.bd-rep .bd-plan{min-width:700px}
    @media print{body.rp-open>*:not(.bd-rep){display:none!important}body.rp-open{overflow:visible}.bd-rep{position:static;overflow:visible}
      .rp-bar{display:none}.bd-rep *{-webkit-print-color-adjust:exact;print-color-adjust:exact}.bd-rep .bd-plan{min-width:0;break-inside:avoid}}
  </style>`);
  const draw = drawBeds;
  drawBeds = function () {
    draw();
    const bar = document.querySelector("#v-beds .bd-top");
    if (bar && BEDS.data) bar.insertAdjacentHTML("beforeend", '<button type="button" class="btn btn-g btn-sm" onclick="bedsReport()">床位總覽</button><button type="button" class="btn btn-o btn-sm" onclick="bedsMessage()">產生群組訊息</button>');
  };
}
