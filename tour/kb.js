/* 新入住知識樹分頁。內容一律從後端「知識內容」分頁讀（登入後才拿得到），這個公開檔案裡不放任何內容。 */
const KB = { items: null, canEdit: false, view: "flow", stage: "1", edit: "", loading: false, error: "" };
const KB_VIEWS = [["flow", "流程"], ["chart", "分工與決策圖"], ["types", "入住類型"], ["fee", "費用說明"], ["who", "去哪查・找誰"], ["tpl", "範本"], ["todo", "待補"]];
const KB_ART = { 1: "visit", 2: "type", 3: "bed", 4: "exam", 5: "prep", 6: "day", 7: "check", 8: "follow" };   // 環節插圖 assets/tour/stage-*.webp
// 分工圖各列的圖示（依列名判斷；「護理行政」要排在「護理」「行政」前面）
const KB_ROLE = [["護理行政", "nurseadmin"], ["家屬", "family"], ["行政", "admin"], ["護理", "nurse"], ["主管", "manager"]];
const kbRoleIcon = lane => { const r = KB_ROLE.find(x => String(lane).startsWith(x[0])); return r ? `<img class="kb-role" src="../assets/tour/role-${r[1]}.svg" alt="">` : ""; };
const KB_FIELDS = [["chase", "要追什麼"], ["docs", "要準備的文件"], ["where", "去哪裡查"], ["watch", "注意事項與例外"]];

async function kbApi(action, data) {
  if (SCRIPT_URL) return api(action, data);
  // 預覽模式：只存在這個瀏覽器
  const db = JSON.parse(lsGet("tour_kb_mock") || "[]"), now = new Date().toISOString();
  if (action === "kb.get") return { ok: true, items: db, canEdit: isMgr() };
  (action === "kb.import" ? data.items : [data]).forEach(it => {
    const i = db.findIndex(x => x.block === it.block && x.key === it.key);
    const row = { block: it.block, key: it.key, content: it.content, time: now };
    if (i < 0) db.push(row); else if (action === "kb.save" || data.overwrite) db[i] = row;
  });
  lsSet("tour_kb_mock", JSON.stringify(db));
  return { ok: true, time: now, count: db.length };
}

async function kbLoad() {
  KB.loading = true; KB.error = ""; drawKb();
  try {
    const r = await kbApi("kb.get", {});
    if (!r.ok) throw new Error(r.error === "unknown action" ? "後端還沒更新到新版本" : r.error);
    KB.items = r.items; KB.canEdit = !!r.canEdit;
  } catch (e) { KB.error = e.message || String(e); }
  KB.loading = false; drawKb();
}

const kbItem = (block, key) => (KB.items || []).find(x => x.block === block && x.key === (key || "-"));
const kbGet = (block, key) => { const it = kbItem(block, key); return it ? it.content : null; };
const kbStages = () => (KB.items || []).filter(x => x.block === "stages").map(x => x.content).sort((a, b) => Number(a.id) - Number(b.id));
/* 文字裡有「待補」就標出來 */
const kbText = s => esc(s).replace(/待補[：:]?[^（）()。；]*/g, m => `<mark class="kb-todo">${m}</mark>`).replace(/\n/g, "<br>");
const kbList = a => a && a.length ? `<ul class="kb-ul">${a.map(x => `<li>${kbText(x)}</li>`).join("")}</ul>` : `<div class="kb-none">（無）</div>`;
const kbEditBtn = id => KB.canEdit ? `<button type="button" class="btn btn-o btn-sm kb-eb" onclick="kbEdit('${id}')">編輯</button>` : "";
const kbBtns = fn => `<div class="kb-act"><button type="button" class="btn btn-g btn-sm" onclick="${fn}">儲存</button><button type="button" class="btn btn-o btn-sm" onclick="kbEdit('')">取消</button></div>`;
const kbArea = (id, label, value, rows) => `<div class="fl w"><label>${label}</label><textarea id="${id}" rows="${rows || 4}">${esc(value)}</textarea></div>`;
const kbLines = id => $("#" + id).value.split("\n").map(x => x.trim()).filter(Boolean);

function drawKb() {
  const box = $("#v-kb"); if (!box) return;
  if (KB.loading) { box.innerHTML = '<div class="panel"><div class="load"><span class="spin d"></span> 讀取中…</div></div>'; return; }
  if (KB.error) { box.innerHTML = `<div class="panel"><div class="empty">讀取失敗：${esc(KB.error)}<br><br><button class="btn btn-g btn-sm" onclick="kbLoad()">重試</button></div></div>`; return; }
  if (!KB.items) return;
  if (!KB.items.length) {
    box.innerHTML = `<div class="panel"><div class="empty">知識樹還沒有內容。${KB.canEdit
      ? `<br>請選擇資料檔 <b>knowledge-tree-data.json</b> 匯入（只需做一次）。<br><br><input type="file" accept=".json,application/json" onchange="kbImport(this)">`
      : "<br>請主管先匯入資料。"}</div></div>`;
    return;
  }
  const nav = `<div class="schips kb-nav">${KB_VIEWS.map(([k, l]) => `<button type="button" class="ch${KB.view === k ? " on" : ""}" onclick="kbView('${k}')">${l}${k === "todo" ? `<em>${kbTodos().length}</em>` : ""}</button>`).join("")}</div>`;
  box.innerHTML = nav + ({ flow: kbFlow, chart: kbChart, types: kbTypes, fee: kbFee, who: kbWho, tpl: kbTpl, todo: kbTodo }[KB.view])()
    + (KB.canEdit && !KB.edit ? `<label class="btn btn-o btn-sm">用資料檔更新內容<input type="file" accept=".json,application/json" onchange="kbImport(this)" hidden></label>` : "");
}
function kbView(v) { KB.view = v; KB.edit = ""; drawKb(); }
function kbOpen(id) { KB.view = "flow"; KB.stage = id; KB.edit = ""; drawKb(); window.scrollTo({ top: 0 }); }
function kbEdit(id) { KB.edit = id; drawKb(); }

function kbFlow() {
  const all = kbStages(), st = all.find(x => x.id === KB.stage) || all[0];
  if (!st) return "";
  const steps = `<div class="kb-steps">${all.map(x => `<button type="button" class="kb-step${x.id === st.id ? " on" : ""}" onclick="kbOpen('${esc(x.id)}')"><b>${esc(x.id)}</b><span>${esc(x.name)}</span></button>`).join("")}</div>`;
  const eid = "stage:" + st.id;
  if (KB.edit === eid) {
    const faq = (st.faq || []).map(f => `問：${f.q}\n答：${f.a}`).join("\n\n");
    return steps + `<div class="panel"><h3>編輯：${esc(st.name)}</h3>${kbArea("kbGoal", "目標", st.goal, 2)}${kbArea("kbOwner", "負責人", st.owner, 1)}
      ${KB_FIELDS.map(([k, l]) => kbArea("kb_" + k, l + "（一行一項）", (st[k] || []).join("\n"), 6)).join("")}
      ${kbArea("kbFaq", "怎麼回答家屬（每組寫「問：」「答：」，組與組之間空一行）", faq, 10)}${kbBtns(`kbSaveStage('${esc(st.id)}')`)}</div>`;
  }
  const art = KB_ART[st.id] ? `<img class="kb-art" src="../assets/tour/stage-${st.id}-${KB_ART[st.id]}.webp" alt="">` : "";
  return steps + `<div class="panel kb-head">${art}<div>${kbEditBtn(eid)}<h3>${esc(st.id)}　${esc(st.name)}</h3><p>${kbText(st.goal)}</p><span class="tag">負責：${esc(st.owner)}</span></div></div>
    <div class="kb-grid">${KB_FIELDS.map(([k, l]) => `<div class="panel"><h3>${l}</h3>${kbList(st[k])}</div>`).join("")}</div>
    ${(st.faq || []).length ? `<div class="panel"><h3>怎麼回答家屬</h3>${st.faq.map((f, i) => `<details class="kb-faq"><summary>${esc(f.q)}</summary><p>${kbText(f.a)}</p><button type="button" class="btn btn-o btn-sm" onclick="kbCopyFaq('${esc(st.id)}',${i})">複製回答</button></details>`).join("")}</div>` : ""}`;
}

function kbChart() {
  const fl = kbGet("flow"), dc = kbGet("decisionChart"), all = kbStages();
  let h = "";
  if (fl) h += `<div class="panel"><h3>分工動線圖</h3><div class="kb-scroll"><table class="kb-lane"><thead><tr><th></th>${all.map(s => `<th>${esc(s.id)} ${esc(s.name)}</th>`).join("")}</tr></thead><tbody>${fl.lanes.map((l, row) => `<tr><th>${kbRoleIcon(l)}${esc(l)}</th>${all.map((s, col) => { const c = fl.cells.find(x => x[0] === col && x[1] === row); return `<td>${c ? `<button type="button" onclick="kbOpen('${esc(s.id)}')">${kbText(c[2])}</button>` : ""}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div></div>`;
  if (dc) h += `<div class="panel"><h3>體檢與入住判斷</h3><div class="kb-node start">${kbText(dc.start)}</div>
    <div class="kb-two">${dc.branches.map(b => `<div class="kb-node"><b>${esc(b.type)}</b><br>${kbText(b.check)}</div>`).join("")}</div>
    <div class="kb-node ok">合格 → ${kbText(dc.pass)}</div>
    <h4>缺件或不合格：看個案從哪裡來</h4><div class="kb-two">${dc.fail.map(f => `<div class="kb-node bad"><b>${esc(f.from)}</b><br>${kbText(f.result)}</div>`).join("")}</div>
    <div class="fee-note">${kbText(dc.note)}</div></div>
    <div class="panel"><h3>遇到特殊狀況時</h3><table class="kb-table">${dc.requests.map(r => `<tr><td>${kbText(r[0])}</td><td>${kbText(r[1])}</td></tr>`).join("")}</table></div>`;
  return h;
}

function kbTypes() {
  const t = kbGet("admissionTypes"); if (!t) return "";
  if (KB.edit === "types") return `<div class="panel"><h3>編輯：入住類型對照</h3>${kbArea("kbRows", "一行一列，欄位用「｜」分隔（" + t.columns.join("｜") + "）", t.rows.map(r => r.join("｜")).join("\n"), 12)}${kbBtns("kbSaveTypes()")}</div>`;
  return `<div class="panel">${kbEditBtn("types")}<h3>入住類型對照</h3><div class="kb-scroll"><table class="kb-table"><thead><tr>${t.columns.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${t.rows.map(r => `<tr>${r.map((c, i) => i ? `<td>${kbText(c)}</td>` : `<th>${esc(c)}</th>`).join("")}</tr>`).join("")}</tbody></table></div></div>`;
}

function kbFee() {
  const R = feeRates(), m = Fees.money, sub = (kbGet("forms") || {}).subsidyPacket;
  const row = (a, b) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`;
  return `<div class="panel"><button type="button" class="btn btn-g btn-sm kb-eb" onclick="tab('fee')">打開費用試算</button><h3>喘息、短照</h3><table class="kb-table">
      ${row("原價", m(R.respiteList) + " 元／天")}${Object.keys(R.copay).map(k => row(k + "自付額", m(R.copay[k]) + " 元／天")).join("")}
      ${Object.keys(R.quota).map(k => row("CMS " + k + "一年額度", m(R.quota[k].amount) + " 元（" + R.quota[k].days + " 天）")).join("")}
      ${row("單位數", "滿 24 小時算 1 單位；多出超過 8 小時且因就醫等不可抗力退住，才再加 1 單位")}</table></div>
    <div class="kb-grid"><div class="panel"><h3>自費房型費（每月）</h3><table class="kb-table">${Object.keys(R.rooms).map(k => row(k, m(R.rooms[k]) + " 元")).join("")}</table>
      <ul class="kb-ul"><li>未滿 30 日退住：每日 ${m(R.earlyDaily)} 元</li><li>每日＝月費 ÷ 30（四捨五入到小數第二位），× 天數後無條件捨去</li><li>退住當天不算錢；不收預收款或押金</li></ul></div>
    <div class="panel"><h3>自費加收項目</h3><table class="kb-table">${Object.keys(R.monthly).map(k => row(k, m(R.monthly[k]) + " 元／月")).join("")}${row("蒸氣化痰", R.steam + " 元／次")}${row("血糖檢測", R.glucose + " 元／張")}${row("傷口護理", "依護理計費小白單")}</table>
      <ul class="kb-ul"><li>未滿一個月：月費 ÷ 當月天數 × 使用天數，上限月費</li><li>機構製氧機第一次租用收滿一個月</li></ul></div></div>
    ${sub ? `<div class="panel"><h3>自費入住的補助申請</h3><p>${kbText(sub.deadline)}</p><h4>步驟</h4>${kbList(sub.steps)}<h4>送件內容</h4>${kbList(sub.items.map(i => i.name + "：" + i.note))}<h4>規則</h4>${kbList(sub.rules)}</div>` : ""}`;
}

function kbWho() {
  return [["whereToLook", "什麼資料去哪查"], ["whoToAsk", "遇到事情找誰"]].map(([k, title]) => {
    const a = kbGet(k) || [];
    if (KB.edit === k) return `<div class="panel"><h3>編輯：${title}</h3>${kbArea("kbPairs", "一行一筆，寫成「名稱｜說明」", a.map(x => x.name + "｜" + x.detail).join("\n"), 12)}${kbBtns(`kbSavePairs('${k}')`)}</div>`;
    return `<div class="panel">${kbEditBtn(k)}<h3>${title}</h3><table class="kb-table">${a.map(x => `<tr><th>${esc(x.name)}</th><td>${kbText(x.detail)}</td></tr>`).join("")}</table></div>`;
  }).join("");
}

/* 追問家屬、準備物品清單沿用系統原本的版本 */
function kbTplList() {
  return (kbGet("templates") || []).map(t => {
    if (t.title.startsWith("入住前準備物品清單")) return { title: t.title, body: PREP_MSG, fixed: "與個案裡「提醒家屬」同一份" };
    if (t.title.startsWith("追問家屬")) return { title: t.title, body: "", fixed: "請到個案裡按「❓ 追問家屬」，系統只會列出還沒問到的項目。" };
    return t;
  });
}
function kbTpl() {
  return kbTplList().map((t, i) => {
    if (KB.edit === "tpl:" + i) return `<div class="panel"><h3>編輯：${esc(t.title)}</h3>${kbArea("kbBody", "內容（範本裡的住民姓名請用○○○）", t.body, 16)}${kbBtns(`kbSaveTpl(${i})`)}</div>`;
    return `<div class="panel">${t.fixed ? "" : kbEditBtn("tpl:" + i)}<h3>${esc(t.title)}</h3>${t.fixed ? `<div class="fee-note">${esc(t.fixed)}</div>` : ""}${t.body ? `<pre class="kb-pre">${kbText(t.body).replace(/<br>/g, "\n")}</pre><button type="button" class="btn btn-o btn-sm" onclick="kbCopy(kbTplList()[${i}].body)">複製</button>` : ""}</div>`;
  }).join("");
}

function kbTodos() {
  const out = [];
  const walk = (v, where) => {
    if (typeof v === "string") { if (v.includes("待補") && !v.startsWith("凡")) out.push({ where, text: v }); }
    else if (v && typeof v === "object") Object.values(v).forEach(x => walk(x, where));
  };
  kbStages().forEach(s => walk(s, { label: `流程 ${s.id}　${s.name}`, go: `kbOpen('${s.id}')` }));
  [["admissionTypes", "入住類型", "types"], ["whereToLook", "去哪查・找誰", "who"], ["whoToAsk", "去哪查・找誰", "who"], ["decisionChart", "分工與決策圖", "chart"], ["templates", "範本", "tpl"]]
    .forEach(([k, label, view]) => walk(kbGet(k), { label, go: `kbView('${view}')` }));
  return out;
}
function kbTodo() {
  const a = kbTodos();
  return `<div class="panel"><h3>還沒確認的內容</h3>${a.length ? `<table class="kb-table">${a.map(x => `<tr><th><button type="button" class="kb-link" onclick="${esc(x.where.go)}">${esc(x.where.label)}</button></th><td>${kbText(x.text)}</td></tr>`).join("")}</table>` : '<div class="dempty">沒有待補項目了 ✓</div>'}</div>`;
}

function kbCopy(text) { navigator.clipboard.writeText(text).then(() => toast("已複製"), () => window.prompt("請手動複製：", text)); }
function kbCopyFaq(id, i) { kbCopy(kbStages().find(s => s.id === id).faq[i].a); }

async function kbSave(block, key, content) {
  const it = kbItem(block, key);
  try {
    const r = await kbApi("kb.save", { block, key: key || "-", content, baseTime: it && it.time, by: lsGet("tour_who") || "主管" });
    if (!r.ok) return toast("儲存失敗：" + r.error);
    it.content = content; it.time = r.time; KB.edit = ""; drawKb(); toast("已儲存");
  } catch (e) { toast("儲存失敗：" + (e.message || e)); }
}
function kbSaveStage(id) {
  const st = Object.assign({}, kbGet("stages", id), { goal: $("#kbGoal").value.trim(), owner: $("#kbOwner").value.trim() });
  KB_FIELDS.forEach(([k]) => st[k] = kbLines("kb_" + k));
  const faq = [];
  for (const block of $("#kbFaq").value.split(/\n\s*\n/)) {
    if (!block.trim()) continue;
    const m = /^\s*問[：:]\s*([^\n]+)\n\s*答[：:]\s*([\s\S]+)$/.exec(block);
    if (!m) return toast("「怎麼回答家屬」每一組都要有「問：」和「答：」兩行");
    faq.push({ q: m[1].trim(), a: m[2].trim() });
  }
  st.faq = faq; kbSave("stages", id, st);
}
function kbSaveTypes() {
  const t = kbGet("admissionTypes"), rows = kbLines("kbRows").map(l => l.split("｜"));
  if (rows.some(r => r.length !== t.columns.length)) return toast(`每一行要有 ${t.columns.length} 欄（用「｜」分隔）`);
  kbSave("admissionTypes", "-", { columns: t.columns, rows });
}
function kbSavePairs(k) {
  const a = kbLines("kbPairs").map(l => { const i = l.indexOf("｜"); return i < 0 ? { name: l, detail: "" } : { name: l.slice(0, i), detail: l.slice(i + 1) }; });
  kbSave(k, "-", a);
}
function kbSaveTpl(i) {
  const a = (kbGet("templates") || []).slice();
  a[i] = { title: a[i].title, body: $("#kbBody").value };
  kbSave("templates", "-", a);
}

const KB_NAMES = { admissionTypes: "入住類型", whereToLook: "去哪查", whoToAsk: "找誰", templates: "範本", forms: "表單", flow: "分工動線圖", decisionChart: "體檢與入住判斷" };
const kbName = it => it.block === "stages" ? `流程 ${it.key}　${it.content.name}` : KB_NAMES[it.block] || it.block;

async function kbImport(input) {
  const file = input.files && input.files[0]; if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!d.stages) throw new Error("這不是知識樹的資料檔");
    const items = d.stages.map(s => ({ block: "stages", key: String(s.id), content: s }));
    ["admissionTypes", "whereToLook", "whoToAsk", "templates", "forms", "flow", "decisionChart"].forEach(k => { if (d[k]) items.push({ block: k, key: "-", content: d[k] }); });
    // 已經有內容時：只更新跟檔案不一樣的區塊，先列出來讓主管確認
    const update = !!(KB.items && KB.items.length);
    const changed = update ? items.filter(it => JSON.stringify(kbGet(it.block, it.key)) !== JSON.stringify(it.content)) : items;
    if (!changed.length) return toast("內容跟資料檔一樣，不用更新");
    if (update && !window.confirm(`以下 ${changed.length} 個區塊會換成資料檔的內容（你在畫面上改過的字也會被蓋掉）：\n\n${changed.map(kbName).join("\n")}\n\n要更新嗎？`)) return;
    const r = await kbApi("kb.import", { items: changed, overwrite: update, by: lsGet("tour_who") || "主管" });
    if (!r.ok) throw new Error(r.error);
    toast(update ? `已更新 ${changed.length} 個區塊` : "匯入完成"); kbLoad();
  } catch (e) { toast("匯入失敗：" + (e.message || e)); }
  finally { input.value = ""; }
}
