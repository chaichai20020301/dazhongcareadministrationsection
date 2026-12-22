/* 行政交班「今日清點」：放在儀表板最上面。沿用 index.html 的 api()、esc()。 */
(function () {
  var D = null, editing = false, redo = false;
  var $ = function (id) { return document.getElementById(id); };
  var isMgr = function () { try { return localStorage.getItem('portal_role') === 'manager'; } catch (e) { return false; } };
  var md = function (s) { return s.slice(5, 10).replace('-', '/'); };
  function rec(date, id) { return D.records.filter(function (r) { return r.date === date && r.itemId === id; })[0]; }
  function lastDays(n) {
    var p = D.today.split('-'), out = [];
    for (var i = n - 1; i >= 0; i--) {
      var d = new Date(+p[0], p[1] - 1, p[2] - i);
      out.push(d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2));
    }
    return out;
  }

  function render() {
    var box = $('dailyBox');
    if (!D) return;
    var items = D.items.filter(function (i) { return i.enabled; });
    var todo = items.filter(function (i) { return !rec(D.today, i.id); });
    var form = redo || todo.length > 0;
    var h = '<div class="dk-head"><h3 class="h-ftitle">今日清點</h3>' +
      '<span class="dk-state ' + (todo.length ? 'no' : 'ok') + '">' + (todo.length ? '今天還沒點 ' + todo.length + ' 項' : '✓ 今天已清點') + '</span>' +
      (isMgr() ? '<button class="ghost" data-dk="edit">' + (editing ? '收起設定' : '設定項目') + '</button>' : '') + '</div>';
    h += items.map(function (i) {
      var r = rec(D.today, i.id), off = r && r.expected !== '' && r.count !== r.expected;
      var want = i.expected === '' ? '應有數量未設定' : '應有 ' + i.expected + ' 張';
      if (!form) {
        return '<div class="dk-row"><b>' + esc(i.name) + '</b><span class="dk-num' + (off ? ' bad' : '') + '">' + r.count + ' 張</span>' +
          '<span class="muted">' + want + '</span><span class="muted">' + esc(r.by + ' ' + r.at.slice(11)) + '</span>' +
          (r.note ? '<span class="dk-note">' + esc(r.note) + '</span>' : '') + '</div>';
      }
      return '<div class="dk-row" data-item="' + i.id + '" data-want="' + i.expected + '"><b>' + esc(i.name) + '</b>' +
        '<label><input class="dk-count" type="number" min="0" step="1" inputmode="numeric" value="' + (r ? r.count : '') + '" aria-label="' + esc(i.name) + '張數"> 張</label>' +
        '<span class="muted">' + want + '</span><input class="dk-why" maxlength="200" placeholder="數量不符的原因" value="' + esc(r ? r.note : '') + '"></div>';
    }).join('');
    h += '<div class="dk-acts">' + (form ? '<button class="primary" data-dk="send">送出清點</button>' : '<button class="ghost" data-dk="redo">重新清點</button>') +
      '<span id="dkMsg" class="dk-msg"></span></div>';

    // 近 7 天：漏點的日子看得出來
    h += '<details class="dk-hist"><summary>近 7 天紀錄</summary><table><tr><th>日期</th>' + items.map(function (i) { return '<th>' + esc(i.name) + '</th>'; }).join('') + '</tr>' +
      lastDays(7).reverse().map(function (day) {
        return '<tr><td>' + md(day) + '</td>' + items.map(function (i) {
          var r = rec(day, i.id);
          if (!r) return '<td class="muted">' + (day === D.today ? '未點' : '沒有紀錄') + '</td>';
          var off = r.expected !== '' && r.count !== r.expected;
          return '<td class="' + (off ? 'bad' : '') + '">' + r.count + '<small>' + esc(r.by + (r.note ? '：' + r.note : '')) + '</small></td>';
        }).join('') + '</tr>';
      }).join('') + '</table></details>';

    if (editing && isMgr()) {
      h += '<div class="dk-set">' + D.items.concat([{ id: '', name: '', expected: '', enabled: true }]).map(function (i) {
        return '<div class="dk-row" data-set="' + i.id + '"><input class="s-name" placeholder="新增項目名稱" value="' + esc(i.name) + '">' +
          '<label>應有 <input class="s-want" type="number" min="0" value="' + i.expected + '"></label>' +
          (i.id ? '<label><input class="s-on" type="checkbox"' + (i.enabled ? ' checked' : '') + '> 使用中</label>' : '') +
          '<button class="ghost" data-dk="save">' + (i.id ? '儲存' : '新增') + '</button></div>';
      }).join('') + '</div>';
    }
    box.innerHTML = h;
    box.classList.remove('hidden');
  }

  function fail(e) { var m = $('dkMsg'); if (m) m.textContent = e.message; }
  function load() {
    api().withSuccessHandler(function (d) { D = d; render(); })
      .withFailureHandler(function () { /* 後端還沒更新時不顯示這一區 */ })
      .getDaily();
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('#dailyBox [data-dk]');
    if (!b) return;
    var act = b.getAttribute('data-dk');
    if (act === 'edit') { editing = !editing; render(); }
    else if (act === 'redo') { redo = true; render(); }
    else if (act === 'send') {
      var entries = Array.prototype.map.call(document.querySelectorAll('#dailyBox [data-item]'), function (row) {
        return { id: row.dataset.item, count: row.querySelector('.dk-count').value, note: row.querySelector('.dk-why').value };
      });
      api().withSuccessHandler(function (d) { D = d; redo = false; render(); }).withFailureHandler(fail).saveDaily(entries);
    } else if (act === 'save') {
      var row = b.closest('[data-set]'), on = row.querySelector('.s-on');
      api().withSuccessHandler(function (d) { D = d; render(); }).withFailureHandler(fail)
        .saveDailyItem({ id: row.dataset.set, name: row.querySelector('.s-name').value,
          expected: row.querySelector('.s-want').value, enabled: on ? on.checked : true });
    }
  });
  window.dailyLoad = load;
})();
