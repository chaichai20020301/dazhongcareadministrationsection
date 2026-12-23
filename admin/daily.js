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

  var isTask = function (i) { return i.type === 'task'; };
  var isOff = function (r) { return r && r.expected !== '' && r.count !== r.expected; };
  var val = function (i, r) { return isTask(i) ? (r.count ? '完成' : '未完成') : r.count + ' 張'; };

  /* 已經登記的顯示結果；還沒登記的（或按了「修改」）才給填。各項可以分開送出 */
  function row(i) {
    var r = rec(D.today, i.id);
    var want = isTask(i) ? '' : '<span class="muted">' + (i.expected === '' ? '應有數量未設定' : '應有 ' + i.expected + ' 張') + '</span>';
    if (r && !redo) {
      return '<div class="dk-row"><b>' + esc(i.name) + '</b><span class="dk-num' + (isOff(r) ? ' bad' : '') + '">' + val(i, r) + '</span>' +
        want + '<span class="muted">' + esc(r.by + ' ' + r.at.slice(11)) + '</span>' +
        (r.note ? '<span class="dk-note">' + esc(r.note) + '</span>' : '') + '</div>';
    }
    var old = r ? ' data-old="' + r.count + '" data-oldnote="' + esc(r.note) + '"' : '';
    var input = isTask(i)
      ? '<label><input type="radio" name="dk-' + i.id + '" value="1"' + (r && r.count ? ' checked' : '') + '> 完成</label>' +
        '<label><input type="radio" name="dk-' + i.id + '" value="0"' + (r && !r.count ? ' checked' : '') + '> 未完成</label>'
      : '<label><input class="dk-count" type="number" min="0" step="1" inputmode="numeric" value="' + (r ? r.count : '') + '" aria-label="' + esc(i.name) + '張數"> 張</label>';
    return '<div class="dk-row" data-item="' + i.id + '"' + old + '><b>' + esc(i.name) + '</b>' + input + want +
      '<input class="dk-why" maxlength="200" placeholder="' + (isTask(i) ? '沒完成的原因' : '數量不符的原因') + '" value="' + esc(r ? r.note : '') + '"></div>';
  }

  function setRow(i) {
    var kind = i.id ? '<span class="muted">' + (isTask(i) ? '任務' : '清點數量') + '</span>'
      : '<select class="s-type" aria-label="項目類型"><option value="count">清點數量</option><option value="task">任務（完成／未完成）</option></select>';
    return '<div class="dk-row" data-set="' + i.id + '"><input class="s-name" placeholder="新增項目名稱" value="' + esc(i.name) + '">' + kind +
      (i.id && isTask(i) ? '' : '<label class="s-wantbox">應有 <input class="s-want" type="number" min="0" value="' + i.expected + '"></label>') +
      (i.id ? '<label><input class="s-on" type="checkbox"' + (i.enabled ? ' checked' : '') + '> 使用中</label>' : '') +
      '<button class="ghost" data-dk="save">' + (i.id ? '儲存' : '新增') + '</button></div>';
  }

  function render() {
    var box = $('dailyBox');
    if (!D) return;
    var items = D.items.filter(function (i) { return i.enabled; });
    var todo = items.filter(function (i) { return !rec(D.today, i.id); });
    var undone = items.filter(function (i) { var r = rec(D.today, i.id); return isTask(i) && r && !r.count; });
    var form = redo || todo.length > 0;
    var state = todo.length ? '今天還有 ' + todo.length + ' 項沒登記' : undone.length ? undone.length + ' 項未完成' : '✓ 今天都確認了';
    var h = '<div class="dk-head"><h3 class="h-ftitle">今日清點與任務</h3>' +
      '<span class="dk-state ' + (todo.length || undone.length ? 'no' : 'ok') + '">' + state + '</span>' +
      (isMgr() ? '<button class="ghost" data-dk="edit">' + (editing ? '收起設定' : '設定項目') + '</button>' : '') + '</div>';
    h += items.map(row).join('');
    h += '<div class="dk-acts">' + (form ? '<button class="primary" data-dk="send">送出</button>' : '') +
      (todo.length < items.length && !redo ? '<button class="ghost" data-dk="redo">修改已登記的</button>' : '') +
      '<span id="dkMsg" class="dk-msg"></span></div>';

    // 近 7 天：漏掉的日子看得出來
    h += '<details class="dk-hist"><summary>近 7 天紀錄</summary><table><tr><th>日期</th>' + items.map(function (i) { return '<th>' + esc(i.name) + '</th>'; }).join('') + '</tr>' +
      lastDays(7).reverse().map(function (day) {
        return '<tr><td>' + md(day) + '</td>' + items.map(function (i) {
          var r = rec(day, i.id);
          if (!r) return '<td class="muted">' + (day === D.today ? '未登記' : '沒有紀錄') + '</td>';
          return '<td class="' + (isOff(r) ? 'bad' : '') + '">' + (isTask(i) ? val(i, r) : r.count) + '<small>' + esc(r.by + (r.note ? '：' + r.note : '')) + '</small></td>';
        }).join('') + '</tr>';
      }).join('') + '</table></details>';

    if (editing && isMgr()) h += '<div class="dk-set">' + D.items.concat([{ id: '', name: '', expected: '', enabled: true }]).map(setRow).join('') + '</div>';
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
      // 只送有填、而且跟原本不一樣的，別人登記的時間與姓名才不會被蓋掉
      var entries = Array.prototype.map.call(document.querySelectorAll('#dailyBox [data-item]'), function (row) {
        var el = row.querySelector('.dk-count') || row.querySelector('input[type=radio]:checked');
        return { id: row.dataset.item, count: el ? el.value : '', note: row.querySelector('.dk-why').value, row: row };
      }).filter(function (x) {
        return x.count !== '' && !(x.count === x.row.dataset.old && x.note === x.row.dataset.oldnote);
      }).map(function (x) { return { id: x.id, count: x.count, note: x.note }; });
      if (!entries.length) {
        if (redo) { redo = false; render(); } else fail({ message: '還沒有填任何一項' });
        return;
      }
      api().withSuccessHandler(function (d) { D = d; redo = false; render(); }).withFailureHandler(fail).saveDaily(entries);
    } else if (act === 'save') {
      var row = b.closest('[data-set]'), on = row.querySelector('.s-on'), want = row.querySelector('.s-want'), type = row.querySelector('.s-type');
      api().withSuccessHandler(function (d) { D = d; render(); }).withFailureHandler(fail)
        .saveDailyItem({ id: row.dataset.set, name: row.querySelector('.s-name').value,
          expected: want && !(type && type.value === 'task') ? want.value : '', enabled: on ? on.checked : true,
          type: type ? type.value : undefined });
    }
  });
  document.addEventListener('change', function (e) {   // 新增任務型項目時不用填應有數量
    if (e.target.matches('#dailyBox .s-type')) e.target.closest('[data-set]').querySelector('.s-wantbox').style.display = e.target.value === 'task' ? 'none' : '';
  });
  window.dailyLoad = load;
})();
