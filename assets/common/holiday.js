/* 節日裝飾（登入畫面與各內頁共用）：節日前 7 天自動換圖，過後換回原樣。
   新增節日：圖放在 assets/holiday/代號_building|corner-bl|corner-br.webp，日期加進 days、代號加進 ready。
   預覽：網址後面加 ?holiday=代號（例 ?holiday=dongzhi） */
(function(){
  var base = document.currentScript.src.replace(/common\/holiday\.js.*$/, 'holiday/');
  function run(){
    var ready = ['dongzhi', 'xmas', 'cny', 'mother', 'nurse', 'midautumn', 'countdown', 'newyear', 'spring', 'father', 'national', 'chongyang', 'lantern', 'dragonboat'];
    var days = {
      dongzhi:  ['2026-12-22','2027-12-22','2028-12-21','2029-12-21','2030-12-22'],
      xmas:     ['2026-12-25','2027-12-25','2028-12-25','2029-12-25','2030-12-25'],
      cny:      ['2027-02-06','2028-01-26','2029-02-13','2030-02-03'],
      mother:   ['2027-05-09','2028-05-14','2029-05-13','2030-05-12'],
      nurse:    ['2027-05-12','2028-05-12','2029-05-12','2030-05-12'],
      midautumn:['2027-09-15','2028-10-03','2029-09-22','2030-09-12'],
      chongyang:['2027-10-08','2028-10-26','2029-10-16','2030-10-05'],
      countdown:['2026-12-31','2027-12-31','2028-12-31','2029-12-31','2030-12-31'],
      newyear:  ['2027-01-01','2028-01-01','2029-01-01','2030-01-01'],
      spring:   ['2027-04-05','2028-04-04','2029-04-04','2030-04-05'],
      father:   ['2027-08-08','2028-08-08','2029-08-08','2030-08-08'],
      national: ['2026-10-10','2027-10-10','2028-10-10','2029-10-10','2030-10-10'],
      lantern:  ['2027-02-20','2028-02-09','2029-02-27','2030-02-17'],
      dragonboat:['2027-06-09','2028-05-28','2029-06-16','2030-06-05']
    };
    var after = { cny: 4, newyear: 2 };   // 春節放到初五
    var now = new Date();
    var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    var pick = new URLSearchParams(location.search).get('holiday'), best = Infinity;
    if (!pick) Object.keys(days).forEach(function(key){
      days[key].forEach(function(d){
        var diff = (Date.parse(d) - today) / 86400000;   // 距離節日幾天
        // 同時落在兩個節日時，取先到的那個
        if (diff <= 7 && diff >= -(after[key] || 0) && diff < best) { best = diff; pick = key; }
      });
    });
    if (ready.indexOf(pick) < 0) return;   // 平常日子什麼都不動

    function swap(img, part){
      var orig = img.getAttribute('src');
      img.onerror = function(){ img.onerror = null; if (orig) img.src = orig; else img.style.display = 'none'; };
      img.src = base + pick + '_' + part + '.webp';
    }
    var style = document.createElement('style');
    style.textContent =
      '.gate.holiday .page-leaf{width:clamp(115px,18vw,230px);opacity:1}' +
      '.holiday-corner{position:fixed;bottom:0;width:clamp(80px,12vw,180px);height:auto;pointer-events:none;z-index:-1}' +
      '.holiday-corner.bl{left:0}.holiday-corner.br{right:0}' +
      '@media print{.holiday-corner{display:none!important}}';
    document.head.appendChild(style);

    var gate = document.getElementById('gate');
    if (gate && gate.querySelector('.gate-scene img')) {
      gate.classList.add('holiday');
      swap(gate.querySelector('.gate-scene img'), 'building');
    }
    // 頁面原本就有角落葉片：直接換圖
    var leaves = document.querySelectorAll('.page-leaf, .v-page-leaf');
    [].forEach.call(leaves, function(img){
      swap(img, img.classList.contains('bl') ? 'corner-bl' : 'corner-br');
    });
    // 沒有角落葉片：補上兩個，放在內容後面，不擋按鈕和文字
    if (!leaves.length) {
      document.body.style.isolation = 'isolate';
      ['bl', 'br'].forEach(function(side){
        var img = document.createElement('img');
        img.alt = ''; img.className = 'holiday-corner ' + side;
        swap(img, 'corner-' + side);
        document.body.appendChild(img);
      });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
