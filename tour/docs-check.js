/* 文件收取狀態（入住檢核）。清單與判斷規則；後端 Code_admin.gs 的 DOC_KEYS_ 要一致。
 * 沿用原本的 chkExam／chkContract／chkFee 三欄，其餘是新欄位。 */
(function (root) {
  const DOC_ITEMS = [
    { k: "chkExam", n: "體檢報告", opts: ["未繳", "已繳", "待補"], done: ["已繳"] },
    { k: "chkRecord", n: "病歷摘要", opts: ["未收到", "已收到"], done: ["已收到"] },
    { k: "chkId", n: "雙方雙證件", opts: ["未收到", "已收到"], done: ["已收到"] },
    { k: "chkSeal", n: "雙方印章", opts: ["未收到", "已收到"], done: ["已收到"] },
    { k: "chkDisab", n: "身障證明／重大傷病卡", opts: ["未收到", "已收到", "不適用"], done: ["已收到", "不適用"] },
    { k: "chkBank", n: "退款存摺影本", opts: ["未收到", "已收到", "不適用"], done: ["已收到", "不適用"] },
    { k: "chkContract", n: "入住合約", opts: ["未簽", "已簽"], done: ["已簽"] },
    { k: "chkFee", n: "入住費用說明", opts: ["未說明", "已說明"], done: ["已說明"] },
    { k: "chkHandover", n: "合約交接事項", opts: ["未交接", "已交接"], done: ["已交接"] }
  ];
  const REMIND_DAYS = 3;
  const missing = c => DOC_ITEMS.filter(i => !i.done.includes(String(c[i.k] || ""))).map(i => i.n);
  /** 距離預入住開始日幾天（負數＝日期已過）；沒填日期回 null */
  function daysTo(c, today) {
    const s = String(c.stayStart || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    return Math.round((Date.parse(s) - Date.parse(today)) / 864e5);
  }
  const waiting = c => c.status !== "已入住" && c.status !== "放棄" && (c.status === "已安排床位" || !!c.stayStart);
  const needRemind = (c, today) => { const d = daysTo(c, today); return waiting(c) && d !== null && d <= REMIND_DAYS && missing(c).length > 0; };
  /** 完成紀錄 {欄位:{t,by}}；存檔時由後端寫入（示範模式用下面的 stamp） */
  const logOf = c => { try { return JSON.parse(c.docLog || "{}") || {}; } catch (e) { return {}; } };
  function stamp(before, after, log, now, by) {
    const o = logOf({ docLog: log });
    for (const i of DOC_ITEMS) {
      const was = i.done.includes(String(before[i.k] || "")), is = i.done.includes(String(after[i.k] || ""));
      if (!is) delete o[i.k]; else if (!was) o[i.k] = { t: now, by };
    }
    return Object.keys(o).length ? JSON.stringify(o) : "";
  }
  /** 全部都齊時，回最後一項完成的時間；有缺、或完成在開始記錄之前就回空字串 */
  const allDoneAt = c => missing(c).length ? "" : Object.values(logOf(c)).map(x => x.t).sort().pop() || "";
  const api = { DOC_ITEMS, REMIND_DAYS, missing, daysTo, waiting, needRemind, logOf, stamp, allDoneAt };
  if (typeof module !== "undefined") module.exports = api; else Object.assign(root, { DOCS: api });
})(this);
