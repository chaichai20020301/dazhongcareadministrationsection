/* 行政交班「進度追蹤」（主管）與「我的事項」（同仁回報）
 * 沿用 index.html 的 api()、ITEMS、ME、esc()、askConfirm()、hState()。
 * 權限一律由後端決定；這裡的身份只用來決定要不要顯示分頁。
 */
(function () {
  var AUTH_API = 'https://script.google.com/macros/s/AKfycbwadUVv4zkMZrE13JohVslg1LEZoMrWlUGQ8TSETNExaMLHZglE_zhEyTIs_rrDf8g8/exec';
  var ART = '../assets/handover/progress/';
  var STAGE = ['未開始', '進行中', '等回覆／卡住', '完成'];
  var KEY = ['todo', 'doing', 'wait', 'done'];
  var WAITERS = ['廠商', '主管', '家屬', '會計', '其他單位'];
  var NONE = '未指派';
  var QUIET = 2;   // 幾個工作天沒回報就標示
  var MAX = 3;     // 每張人員卡先列幾件

  var STAFF = [];              // [{name, role}]
  var P = null;                // 主管總覽資料
  var M = null;                // 我的事項資料
  var view = 'cards', filter = null, openId = null, expanded = {};
  var rep = { id: null, stage: '', waiting: '' };

  var $ = function (id) { return document.getElementById(id); };
  var role = function () { try { return localStorage.getItem('portal_role') || ''; } catch (e) { return ''; } };
  var norm = function (v) { return String(v || '').replace(/\s+/g, '').toLowerCase(); };
  function assignedTo(a, name) { var s = norm(a), n = norm(name); return !!s && !!n && s.indexOf(n) >= 0; }

  /* ---------- 日期 ---------- */
  function toDate(s) { var p = s.slice(0, 10).split('-'); return new Date(+p[0], p[1] - 1, +p[2]); }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function addDays(s, n) { var d = toDate(s); d.setDate(d.getDate() + n); return ymd(d); }
  function isWorkday(s) { var w = toDate(s).getDay(); return w !== 0 && w !== 6; }
  function monday(s) { return addDays(s, -((toDate(s).getDay() + 6) % 7)); }
  function md(s) { return s.slice(5, 10).replace('-', '/'); }
  /** 兩個日期中間（頭尾都不算）有幾個工作天 */
  function workdaysBetween(a, b) {
    var n = 0;
    for (var d = addDays(a, 1); d < b; d = addDays(d, 1)) if (isWorkday(d)) n++;
    return n;
  }
  function nextDeadline(today) {
    var d = today, n = 0;
    while (n < QUIET) { d = addDays(d, 1); if (isWorkday(d)) n++; }
    return md(d) + '（' + '日一二三四五六'.charAt(toDate(d).getDay()) + '）';
  }

  /* ---------- 事項判斷 ---------- */
  var isOpen = function (x) { return x.status !== '已完成'; };
  var stageNo = function (x) { return isOpen(x) ? Math.max(0, STAGE.indexOf(x.stage)) : 3; };
  function late(x, today) { return isOpen(x) && x.due && x.due < today ? Math.round((toDate(today) - toDate(x.due)) / 86400000) : 0; }
  function quiet(x, today) {
    var s = stageNo(x);
    if ((s !== 1 && s !== 2) || !x.reportedAt) return 0;
    var n = workdaysBetween(x.reportedAt.slice(0, 10), today);
    return n >= QUIET ? n : 0;
  }
  function doneThisWeek(x, today) { return !isOpen(x) && x.doneDate >= monday(today); }

  /** 指派欄可能填多人；認得出名單上的人就用名單上的名字 */
  function owners(x) {
    var out = [];
    String(x.assignee || '').split(/[、,，\/／;；&＆+]/).forEach(function (part) {
      part = part.trim();
      if (!part) return;
      var hit = STAFF.filter(function (s) { return assignedTo(part, s.name); });
      (hit.length ? hit.map(function (s) { return s.name; }) : [part]).forEach(function (n) {
        if (out.indexOf(n) < 0) out.push(n);
      });
    });
    return out.length ? out : [NONE];
  }

  /** 子任務只有在「負責人不同」或「自己有期限」時才單獨列出，否則併在主事項的子任務格裡 */
  function standsAlone(x, byId) {
    var p = x.parentId && byId[x.parentId];
    if (!p || !isOpen(p)) return true;
    return !!x.due || (!!x.assignee && norm(x.assignee) !== norm(p.assignee));
  }
  function visibleItems(items, today) {
    var byId = {};
    items.forEach(function (x) { byId[x.id] = x; });
    return items.filter(function (x) {
      return (isOpen(x) || doneThisWeek(x, today)) && standsAlone(x, byId);
    });
  }
  function kids(list, id) { return list.filter(function (k) { return k.parentId === id; }).slice().reverse(); }

  /* ---------- 小元件 ---------- */
  function ico(n) { return '<i class="pg-mi" style="--ico:url(' + ART + 'icon-' + n + '.webp)"></i>'; }
  function dot(s) { return '<span class="pg-dot d' + s + '" title="' + STAGE[s] + '">' + ico(KEY[s]) + '</span>'; }
  function chip(text, cls) { return '<span class="pg-chip ' + (cls || '') + '">' + text + '</span>'; }
  function dueChip(x, today) {
    if (!isOpen(x)) return chip(md(x.doneDate) + ' 完成');
    var l = late(x, today);
    if (l) return chip('⚠ 逾 ' + l + ' 天', 'late');
    if (!x.due) return chip('未設期限');
    if (x.due === today) return chip('今天到期', 'soon');
    return chip(md(x.due) + ' 到期', x.due === addDays(today, 1) ? 'soon' : '');
  }
  function quietChip(x, today) { var q = quiet(x, today); return q ? chip('⏱ ' + q + ' 天沒回報', 'quiet') : ''; }
  function blocks(list, id) {
    var k = kids(list, id);
    if (!k.length) return '';
    var n = k.filter(function (s) { return !isOpen(s); }).length;
    return '<span class="pg-blocks" aria-label="子任務完成 ' + n + '／' + k.length + '">' +
      k.map(function (s) { return '<i class="' + (isOpen(s) ? '' : 'on') + '"></i>'; }).join('') +
      '<span>' + n + '/' + k.length + '</span></span>';
  }
  function byUrgency(today) {
    return function (a, b) {
      return late(b, today) - late(a, today) || quiet(b, today) - quiet(a, today) ||
        String(a.due || '9999').localeCompare(String(b.due || '9999'));
    };
  }

  /* ================= 主管：進度追蹤 ================= */
  function match(x) {
    if (filter === null) return true;
    if (filter === 'late') return late(x, P.today) > 0;
    if (filter === 'quiet') return quiet(x, P.today) > 0;
    return stageNo(x) === filter;
  }

  function groups(list) {
    var names = [];
    list.forEach(function (x) { owners(x).forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); }); });
    return names.map(function (name) {
      var all = list.filter(function (x) { return owners(x).indexOf(name) >= 0; });
      var l = all.filter(function (x) { return late(x, P.today); }).length;
      var q = all.filter(function (x) { return quiet(x, P.today); }).length;
      var w = all.filter(function (x) { return stageNo(x) === 2; }).length;
      var level = name === NONE ? 'grey' : l ? 'red' : (q || w) ? 'amber' : 'green';
      return { name: name, all: all, show: all.filter(match), level: level,
        score: name === NONE ? -1 : l * 100 + q * 10 + w };
    }).filter(function (g) { return g.show.length; })
      .sort(function (a, b) { return b.score - a.score || a.name.localeCompare(b.name, 'zh-Hant'); });
  }

  function avatar(name, all) {
    var idx = STAFF.map(function (s) { return s.name; }).indexOf(name);
    if (idx < 0) { idx = 0; for (var i = 0; i < name.length; i++) idx += name.charCodeAt(i); }
    var n = [0, 0, 0, 0];
    all.forEach(function (x) { n[stageNo(x)]++; });
    var C = 2 * Math.PI * 29, at = 0, gap = all.length > 1 ? 3 : 0;
    var arcs = n.map(function (c, s) {
      if (!c) return '';
      var len = C * c / all.length;
      var h = '<circle cx="32" cy="32" r="29" fill="none" class="arc a' + s + '" stroke-width="5" stroke-dasharray="' +
        Math.max(0, len - gap) + ' ' + (C - len + gap) + '" stroke-dashoffset="' + (-at) +
        '" transform="rotate(-90 32 32)"><title>' + STAGE[s] + ' ' + c + ' 件</title></circle>';
      at += len;
      return h;
    }).join('');
    var face = name === NONE ? '<text x="32" y="40" text-anchor="middle" font-size="22" fill="#667A6E">？</text>'
      : '<image href="' + ART + 'avatar-0' + (idx % 8 + 1) + '.webp" x="7" y="7" width="50" height="50"/>';
    return '<svg class="pg-av" viewBox="0 0 64 64" role="img" aria-label="' + esc(name) + '">' + face + arcs + '</svg>';
  }

  function kpiHtml(list) {
    var t = P.today;
    var count = function (f) { return list.filter(f).length; };
    var alert = function (key, cls, label, n) {
      return '<button class="pg-kpi ' + cls + '" data-f="' + key + '" aria-pressed="' + (filter === key) + '"><b>' + n + '</b><span>' + label + '</span></button>';
    };
    return alert('late', 'late', '逾期<br>未完成', count(function (x) { return late(x, t); })) +
      alert('quiet', 'quiet', QUIET + ' 個工作天<br>沒回報', count(function (x) { return quiet(x, t); })) +
      '<div class="pg-stages"><img class="path" src="' + ART + 'path.webp" alt="">' +
      STAGE.map(function (s, i) {
        return '<button class="pg-stage" data-f="' + i + '" aria-pressed="' + (filter === i) + '"><img src="' + ART + 'stage-' + KEY[i] + '.webp" alt=""><b>' +
          count(function (x) { return stageNo(x) === i; }) + '</b><span>' + (i === 3 ? '本週完成' : s) + '</span></button>';
      }).join('') + '</div>';
  }

  function urgentHtml(list) {
    var t = P.today;
    return list.filter(function (x) { return late(x, t) || quiet(x, t); }).sort(byUrgency(t)).slice(0, 4).map(function (x) {
      var l = late(x, t), q = quiet(x, t), who = owners(x);
      var sub = who.join('、') + (x.waiting ? '｜等' + x.waiting : '｜' + STAGE[stageNo(x)]) + (l && q ? '｜' + q + ' 天沒回報' : '');
      var btn = who[0] === NONE ? '<button class="pg-go" data-open="' + x.id + '">指派</button>'
        : '<button class="pg-go" data-nudge="' + x.id + '"' + (x.nudgedAt ? ' disabled>已催' : '>催回報') + '</button>';
      return '<div class="pg-ucard' + (l ? '' : ' q') + '"><span class="n">' + (l ? '逾期 ' + l + ' 天' : q + ' 天沒回報') + '</span>' +
        '<button class="info" data-open="' + x.id + '"><b>' + esc(x.content) + '</b><span>' + esc(sub) + '</span></button>' + btn + '</div>';
    }).join('');
  }

  function cardsHtml(list) {
    var t = P.today, mon = monday(t);
    var LABEL = { red: '⚠ 需要處理', amber: '⏱ 要留意', green: '✓ 順利', grey: '… 待分派' };
    return groups(list).map(function (g) {
      var week = '<span class="muted">還沒有負責人</span>';
      if (g.name !== NONE) {
        week = '<span class="muted">本週回報</span>' + ['一', '二', '三', '四', '五'].map(function (d, k) {
          var day = addDays(mon, k);
          var hit = Object.keys(P.logs).some(function (id) {
            return P.logs[id].some(function (r) { return r.at.slice(0, 10) === day && norm(r.by) === norm(g.name); });
          });
          return '<b class="' + (hit ? 'hit' : '') + (day === t ? ' today' : '') + '" title="' + md(day) + (hit ? ' 有回報' : ' 沒有回報') + '">' + d + '</b>';
        }).join('');
      }
      var open = g.show.filter(function (x) { return filter === 3 || isOpen(x); }).sort(byUrgency(t));
      var shown = expanded[g.name] ? open : open.slice(0, MAX), rest = open.length - MAX;
      var done = g.all.filter(function (x) { return !isOpen(x); }).length;
      return '<section class="pg-card ' + g.level + '"><div class="head">' + avatar(g.name, g.all) +
        '<div class="who2"><b class="pname">' + esc(g.name) + '</b><span class="pg-badge">' + LABEL[g.level] + '</span><small>本週完成 ' + done + ' 件</small></div></div>' +
        '<div class="pg-week">' + week + '</div><div class="items">' +
        shown.map(function (x) {
          return '<button class="pg-item s' + stageNo(x) + (late(x, t) ? ' isl' : '') + '" data-open="' + x.id + '"><span class="t">' + esc(x.content) + '</span>' +
            '<span class="meta">' + dot(stageNo(x)) + dueChip(x, t) + quietChip(x, t) + blocks(ITEMS_P(), x.id) + '</span></button>';
        }).join('') +
        (rest > 0 ? '<button class="pg-more" data-more="' + esc(g.name) + '">' + (expanded[g.name] ? '收合' : '還有 ' + rest + ' 件') + '</button>' : '') +
        '</div></section>';
    }).join('') || '<div class="empty">' + hState('handover/state-all-clear', 140) + '沒有符合的事項</div>';
  }
  function ITEMS_P() { return P.items; }

  function timelineHtml(list) {
    var t = P.today, days = [];
    for (var d = addDays(monday(t), -7); days.length < 15; d = addDays(d, 1)) if (isWorkday(d)) days.push(d);
    var W = 100 / days.length;
    // 不在格子上的日期（週末、範圍外）靠到最近的工作天
    var from = function (s) { for (var i = 0; i < days.length; i++) if (days[i] >= s) return i; return days.length - 1; };
    var to = function (s) { for (var i = days.length - 1; i >= 0; i--) if (days[i] <= s) return i; return 0; };
    var cls = function (day, i) { return (i && toDate(day).getDay() === 1 ? 'wk ' : '') + (day === t ? 'now' : ''); };
    var h = '<div class="tr"><div class="name">事項</div><div class="lane">' + days.map(function (day, i) {
      return '<div class="dh ' + cls(day, i) + '">' + (day === t ? '今天' : md(day)) + '</div>';
    }).join('') + '</div></div>';
    groups(list).forEach(function (g) {
      h += '<div class="tr group"><div>' + esc(g.name) + '</div><div></div></div>';
      g.show.forEach(function (x) {
        var s = stageNo(x);
        var a = from(x.createdDate), endDay = !isOpen(x) ? x.doneDate : (x.due || t);
        var b = Math.max(a, to(endDay));
        var bar = '<button class="bar b' + s + '" data-open="' + x.id + '" style="left:calc(' + (a * W) + '% + 3px);width:calc(' + ((b - a + 1) * W) + '% - 6px)" title="' +
          esc(x.content) + '｜' + STAGE[s] + (x.due ? '｜期限 ' + md(x.due) : '') + '" aria-label="' + esc(x.content) + '"></button>';
        if (late(x, t)) {
          var od = x.due < days[0] ? -1 : to(x.due);
          bar += '<span class="over" style="left:' + ((od + 1) * W) + '%;width:' + (Math.max(0, to(t) - od) * W) + '%"></span>';
        }
        if (x.due && x.due >= days[0] && x.due <= days[days.length - 1]) bar += '<span class="flag" style="left:calc(' + ((to(x.due) + 1) * W) + '% - 4px)"></span>';
        (P.logs[x.id] || []).forEach(function (r) {
          var day = r.at.slice(0, 10), i = days.indexOf(day);
          if (i >= 0) bar += '<span class="rep" style="left:' + ((i + .5) * W) + '%"></span>';
        });
        h += '<div class="tr"><div class="name">' + dot(s) + '<span>' + esc(x.content) + '</span></div><div class="lane">' +
          days.map(function (day, i) { return '<i class="' + cls(day, i) + '"></i>'; }).join('') + bar + '</div></div>';
      });
    });
    return '<div class="pg-tlwrap"><div class="pg-tl">' + h + '</div></div><div class="pg-key">旗子＝期限　紅斜線＝超過期限　圓點＝有回報的那天　週六日不顯示，粗線是跨週</div>';
  }

  function boardHtml(list) {
    var t = P.today;
    return '<div class="pg-board">' + STAGE.map(function (s, i) {
      var l = list.filter(function (x) { return stageNo(x) === i && match(x); }).sort(byUrgency(t));
      return '<div class="col st' + i + '"><h5>' + dot(i) + s + '<b>' + l.length + '</b></h5>' + l.map(function (x) {
        return '<button class="kc" data-open="' + x.id + '">' + esc(x.content) + blocks(P.items, x.id) +
          '<span class="m">' + chip(esc(owners(x).join('、'))) + (isOpen(x) ? dueChip(x, t) : '') + quietChip(x, t) + '</span></button>';
      }).join('') + '</div>';
    }).join('') + '</div>';
  }

  function renderProg() {
    if (!P) return;
    var list = visibleItems(P.items, P.today);
    $('pgDate').textContent = P.today;
    $('pgKpis').innerHTML = kpiHtml(list);
    $('pgUrgent').innerHTML = view === 'cards' ? urgentHtml(list) : '';
    $('pgBody').innerHTML = view === 'time' ? timelineHtml(list) : view === 'board' ? boardHtml(list) : '<div class="pg-cards">' + cardsHtml(list) + '</div>';
    Array.prototype.forEach.call(document.querySelectorAll('#viewProg [data-v]'), function (b) {
      b.setAttribute('aria-pressed', b.dataset.v === view);
    });
    renderDrawer();
  }

  function renderDrawer() {
    var d = $('pgDrawer');
    var x = openId && P && P.items.filter(function (i) { return i.id === openId; })[0];
    if (!x) { d.classList.add('hidden'); d.innerHTML = ''; return; }
    var t = P.today, s = stageNo(x), sub = kids(P.items, x.id), logs = P.logs[x.id] || [];
    var h = '<button class="x" data-close aria-label="關閉">✕</button>' +
      chip(esc(owners(x).join('、'))) + ' ' + chip(esc(x.category)) + (x.resident ? ' ' + chip(esc(x.resident)) : '') +
      '<h4>' + esc(x.content) + '</h4>' + dueChip(x, t) + ' ' + quietChip(x, t) + (x.waiting ? ' ' + chip('在等' + esc(x.waiting), 'soon') : '') +
      (x.note ? '<div class="pg-note">備註：' + esc(x.note) + '</div>' : '') +
      '<div class="pg-steps">' + STAGE.map(function (name, i) {
        var c = i === s ? 'cur' : (s === 3 || i < s) ? 'past' : 'off';
        return '<div class="step ' + c + '">' + dot(i) + '<em>' + name + '</em></div>';
      }).join('') + '</div>';
    if (sub.length) {
      h += '<div class="pg-box"><b>子任務</b> ' + blocks(P.items, x.id) + sub.map(function (k) {
        return '<div class="subrow' + (isOpen(k) ? '' : ' ok') + '">' + dot(isOpen(k) ? 0 : 3) + esc(k.content) + '</div>';
      }).join('') + '</div>';
    }
    h += '<div class="pg-box"><b>回報歷程</b>' + (logs.length ? '<ul class="pg-log">' + logs.map(function (r) {
      return '<li><small>' + esc(md(r.at) + ' ' + r.at.slice(11) + '　' + r.by + '　' + r.stage + (r.waiting ? '（等' + r.waiting + '）' : '')) + '</small>' + esc(r.note) + '</li>';
    }).join('') + '</ul>' : '<div class="muted">還沒有任何回報</div>') + '</div>';
    if (isOpen(x)) {
      h += '<div class="pg-acts">' +
        (owners(x)[0] === NONE ? '' : '<button class="primary" data-nudge="' + x.id + '"' + (x.nudgedAt ? ' disabled>已催回報' : '>催回報') + '</button>') +
        '</div><div class="pg-box"><label>指派給<input id="pg_assignee" value="' + esc(x.assignee) + '" placeholder="點一下選人"></label>' +
        '<label>期限<input id="pg_due" type="date" value="' + esc(x.due) + '"></label>' +
        '<button class="primary" data-save="' + x.id + '">儲存</button></div>';
    }
    d.innerHTML = h;
    d.classList.remove('hidden');
  }

  function loadProg() {
    $('pgMsg').textContent = P ? '' : '載入中…';
    api().withSuccessHandler(function (d) { P = d; $('pgMsg').textContent = ''; renderProg(); })
      .withFailureHandler(function (e) { $('pgMsg').textContent = '讀取失敗：' + e.message; })
      .getProgress();
  }

  function nudge(id) {
    api().withSuccessHandler(function (d) { P = d; renderProg(); })
      .withFailureHandler(function (e) { $('pgMsg').textContent = '催回報失敗：' + e.message; })
      .nudgeProgress(id);
  }

  function saveItem(id) {
    var x = P.items.filter(function (i) { return i.id === id; })[0];
    var data = { assignee: $('pg_assignee').value.trim(), due: $('pg_due').value,
      category: x.category, resident: x.resident, priority: x.priority, content: x.content, note: x.note };
    api().withSuccessHandler(function (items) { refreshWith(items); loadProg(); })
      .withFailureHandler(function (e) { $('pgMsg').textContent = '儲存失敗：' + e.message; })
      .updateItem(id, data);
  }

  /* ================= 同仁：我的事項 ================= */
  function mineList() {
    var t = M.today;
    var byId = {};
    M.items.forEach(function (x) { byId[x.id] = x; });
    return M.items.filter(function (x) { return standsAlone(x, byId); }).sort(function (a, b) {
      return (b.nudgedAt ? 1 : 0) - (a.nudgedAt ? 1 : 0) || byUrgency(t)(a, b);
    });
  }

  function reportForm(x) {
    var sub = kids(ITEMS, x.id), logs = M.logs[x.id] || [];
    var h = '<div class="pg-report">';
    if (sub.length) {
      h += '<div class="pg-box"><b>子任務</b>' + sub.map(function (k) {
        return '<div class="subrow' + (isOpen(k) ? '' : ' ok') + '">' + dot(isOpen(k) ? 0 : 3) + esc(k.content) +
          (isOpen(k) ? '<button class="ghost" data-subdone="' + k.id + '">完成</button>' : '') + '</div>';
      }).join('') + '</div>';
    }
    h += '<div class="pg-choice">' + [1, 2, 3].map(function (i) {
      return '<button data-stage="' + STAGE[i] + '" aria-pressed="' + (rep.stage === STAGE[i]) + '"><img src="' + ART + 'stage-' + KEY[i] + '.webp" alt="">' + STAGE[i] + '</button>';
    }).join('') + '</div>';
    if (rep.stage === STAGE[2]) {
      h += '<div class="muted">在等誰</div><div class="pg-waiters">' + WAITERS.map(function (w) {
        return '<button data-wait="' + w + '" aria-pressed="' + (rep.waiting === w) + '">' + w + '</button>';
      }).join('') + '</div>';
    }
    h += '<textarea id="pg_say" rows="2" maxlength="300" placeholder="一句話說明（選填）"></textarea>' +
      '<button class="primary big" data-send="' + x.id + '">送出回報</button>';
    if (rep.stage && rep.stage !== STAGE[3]) h += '<div class="muted center">' + nextDeadline(M.today) + '下班前要再回報一次</div>';
    if (logs.length) {
      h += '<ul class="pg-log">' + logs.slice(0, 5).map(function (r) {
        return '<li><small>' + esc(md(r.at) + '　' + r.by + '　' + r.stage) + '</small>' + esc(r.note) + '</li>';
      }).join('') + '</ul>';
    }
    return h + '</div>';
  }

  function renderMine() {
    if (!M) return;
    var t = M.today, list = mineList();
    $('pgMineList').innerHTML = list.length ? list.map(function (x) {
      var s = stageNo(x), on = rep.id === x.id;
      return '<div class="pg-mine' + (late(x, t) ? ' r' : quiet(x, t) || x.nudgedAt ? ' a' : '') + '">' +
        '<button class="row1" data-pick="' + x.id + '" aria-expanded="' + on + '">' + dot(s) + '<span class="body"><b>' + esc(x.content) + '</b>' +
        '<span class="meta">' + (x.nudgedAt ? chip('主管在等你回報', 'late') : '') + chip(STAGE[s]) + dueChip(x, t) + quietChip(x, t) + blocks(ITEMS, x.id) + '</span></span>' +
        '<span class="arrow">' + (on ? '▾' : '›') + '</span></button>' + (on ? reportForm(x) : '') + '</div>';
    }).join('') : '<div class="empty">' + hState('handover/state-all-clear', 140) + '目前沒有指派給你的事項</div>';
  }

  function paintMineCount() {
    var n = M ? mineList().length : 0;
    $('navMineN').textContent = n || '';
    // 主管沒有自己的事項時不必看到這個分頁
    $('tabMine').classList.toggle('hidden', !(role() !== 'manager' || n));
  }

  function loadMine() {
    api().withSuccessHandler(function (d) { M = d; $('pgMineMsg').textContent = ''; paintMineCount(); renderMine(); })
      .withFailureHandler(function (e) { $('pgMineMsg').textContent = '讀取失敗：' + e.message; })
      .getMyProgress();
  }

  function send(id) {
    var msg = $('pgMineMsg');
    if (!rep.stage) { msg.textContent = '請先選目前的階段'; return; }
    if (rep.stage === STAGE[2] && !rep.waiting) { msg.textContent = '請選在等誰'; return; }
    var data = { stage: rep.stage, waiting: rep.waiting, note: $('pg_say').value.trim() };
    var go = function () {
      msg.textContent = '送出中…';
      api().withSuccessHandler(function (d) {
        M = d; rep = { id: null, stage: '', waiting: '' };
        msg.textContent = '已送出回報';
        paintMineCount(); renderMine();
        if (data.stage === STAGE[3]) load();
      }).withFailureHandler(function (e) { msg.textContent = '送出失敗：' + e.message; })
        .reportProgress(id, data);
    };
    var left = kids(ITEMS, id).filter(isOpen).length;
    if (data.stage === STAGE[3] && left) askConfirm('底下還有 ' + left + ' 個子任務沒完成，確定要把這筆標記完成嗎？', go);
    else go();
  }

  /* ---------- 指派欄：從人員名單點選 ---------- */
  var picker = null, target = null;
  function isAssigneeInput(el) {
    return el && el.tagName === 'INPUT' && (/^(assignee|t_assignee|s_assignee|e_assignee|q_assignee|pg_assignee)$/.test(el.id) || el.classList.contains('s_assignee'));
  }
  function paintPicker() {
    var picked = target.value.split(/[、,，]/).map(function (s) { return s.trim(); });
    picker.innerHTML = STAFF.map(function (s) {
      return '<button type="button" data-name="' + esc(s.name) + '" aria-pressed="' + (picked.indexOf(s.name) >= 0) + '">' + esc(s.name) + '</button>';
    }).join('') + '<button type="button" class="ok" data-pickdone>好了</button>';
  }
  function closePicker() { if (picker) { picker.remove(); picker = null; target = null; } }
  function openPicker(input) {
    if (!STAFF.length) return;
    closePicker();
    target = input;
    picker = document.createElement('div');
    picker.className = 'pg-picker';
    document.body.appendChild(picker);
    paintPicker();
    var r = input.getBoundingClientRect();
    picker.style.top = (r.bottom + window.scrollY + 4) + 'px';
    picker.style.left = Math.max(8, Math.min(r.left + window.scrollX, window.innerWidth - picker.offsetWidth - 8)) + 'px';
  }
  document.addEventListener('focusin', function (e) {
    if (isAssigneeInput(e.target)) openPicker(e.target);
    else if (picker && !picker.contains(e.target)) closePicker();
  });
  document.addEventListener('mousedown', function (e) {
    if (!picker) return;
    if (picker.contains(e.target)) {
      e.preventDefault();   // 保住輸入框焦點
      var b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-pickdone')) { closePicker(); return; }
      var names = target.value.split(/[、,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
      var i = names.indexOf(b.dataset.name);
      if (i < 0) names.push(b.dataset.name); else names.splice(i, 1);
      target.value = names.join('、');
      paintPicker();
    } else if (e.target !== target) closePicker();
  });

  function loadStaff() {
    fetch(AUTH_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'people.names', token: portalToken_() }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) return;
        STAFF = (j.people || []).filter(function (p) { return ['manager', 'admin', 'nurseadmin'].indexOf(p.role) >= 0; });
        renderProg();
      })
      .catch(function () { /* 讀不到名單時仍可手動打字 */ });
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-f],[data-v],[data-open],[data-nudge],[data-more],[data-close],[data-save],[data-pick],[data-stage],[data-wait],[data-send],[data-subdone]');
    if (!el || !el.closest('#viewProg,#viewMine')) return;
    var d = el.dataset;
    if (d.f !== undefined) { var f = /^\d$/.test(d.f) ? +d.f : d.f; filter = filter === f ? null : f; openId = null; renderProg(); }
    else if (d.v) { view = d.v; renderProg(); }
    else if (d.open) { openId = d.open; closePicker(); renderDrawer(); }
    else if (d.nudge) nudge(d.nudge);
    else if (d.more !== undefined) { expanded[d.more] = !expanded[d.more]; renderProg(); }
    else if (el.hasAttribute('data-close')) { openId = null; closePicker(); renderDrawer(); }
    else if (d.save) saveItem(d.save);
    else if (d.pick) {
      var x = M.items.filter(function (i) { return i.id === d.pick; })[0];
      rep = rep.id === d.pick ? { id: null, stage: '', waiting: '' }
        : { id: d.pick, stage: stageNo(x) ? x.stage : '', waiting: x.waiting || '' };
      $('pgMineMsg').textContent = '';
      renderMine();
    }
    else if (d.stage || d.wait) {
      var say = $('pg_say').value;
      if (d.stage) rep.stage = d.stage; else rep.waiting = d.wait;
      renderMine();
      $('pg_say').value = say;
    }
    else if (d.send) send(d.send);
    else if (d.subdone) {
      api().withSuccessHandler(function (items) { refreshWith(items); renderMine(); })
        .withFailureHandler(function (err) { $('pgMineMsg').textContent = '操作失敗：' + err.message; })
        .toggleDone(d.subdone, MY_NAME);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closePicker(); openId = null; if (P) renderDrawer(); }
  });

  /* ---------- 進入點 ---------- */
  window.progInit = function () {
    loadStaff();
    var mgr = role() === 'manager';
    $('tabProg').classList.toggle('hidden', !mgr);
    $('tabMine').classList.toggle('hidden', mgr);
    loadMine();
  };
  window.progShow = function (tab) {
    closePicker();
    if (tab === 'prog') loadProg();
    if (tab === 'mine') { loadMine(); load(); }
  };
})();
