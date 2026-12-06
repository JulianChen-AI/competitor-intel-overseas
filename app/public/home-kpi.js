// 首页（负责人 → 竞品详情）顶部 4 张指标卡（改版方案 P1）。只在公网演示版加载。
// 数直接读看板已经拿到的 DATA（看板脚本里的全局 let，同一页面的普通脚本能读到），不多要一次数据。
(function () {
  var INSIGHT = null;
  fetch('/api/insight').then(function (r) { return r.ok ? r.json() : null; }).then(function (list) {
    if (list && list.length) INSIGHT = { products: list.length, cards: list.reduce(function (n, p) { return n + p.cards; }, 0), zhihu: list.reduce(function (n, p) { return n + (p.zhihu || 0); }, 0) };
    draw();
  }).catch(function () {});

  // 看板的 DATA / curView 是全局 let，不挂 window，但同一页面的普通脚本能直接读；看板脚本还没跑时会抛错
  function getData() { try { return DATA; } catch (e) { return undefined; } }
  function getView() { try { return curView; } catch (e) { return undefined; } }
  function first(v) { return Array.isArray(v) ? v[0] : v; }

  // 近 7 天小类排名（没有就用大类）：数字变小 = 名次上升；变化不到 10% 算持平
  function rankMoves(asins) {
    var up = 0, down = 0, flat = 0;
    asins.forEach(function (a) {
      var s = (a.mid_series || []).filter(function (x) { return x.sub || x.bsr; });
      if (s.length < 2) return;
      var last = s[s.length - 1], t = Date.parse(last.t) - 7 * 864e5, prev = null;
      for (var i = s.length - 1; i >= 0; i--) if (Date.parse(s[i].t) <= t) { prev = s[i]; break; }
      if (!prev) return;
      var k = last.sub && prev.sub ? 'sub' : 'bsr';
      if (!last[k] || !prev[k]) return;
      var ch = (prev[k] - last[k]) / prev[k];
      if (ch > 0.1) up++; else if (ch < -0.1) down++; else flat++;
    });
    return { up: up, down: down, flat: flat };
  }

  function card(icon, label, value, sub, cls, attrs) {
    return '<div class="u2k' + (cls ? ' ' + cls : '') + '"' + (attrs || '') + '><div class="l"><i class="lic lic-' + icon + '"></i>' + label + '</div>'
      + '<div class="v">' + value + '</div><div class="s">' + sub + '</div></div>';
  }

  function draw() {
    var DATA = getData(), view = getView();
    var top = document.querySelector('.main>.topbar');
    if (!top) return;
    var box = document.getElementById('ui2Kpis');
    if (!box) { box = document.createElement('div'); box.id = 'ui2Kpis'; top.insertAdjacentElement('afterend', box); }
    var show = DATA && DATA.asins && view === 'detail';
    box.style.display = show ? '' : 'none';
    if (!show) return;
    var key = DATA.asins.length + '|' + !!INSIGHT;
    if (box.dataset.k === key) return;
    box.dataset.k = key;

    var mon = DATA.asins.filter(function (a) { return a.monitor === 'monitored'; });
    var ours = mon.filter(function (a) { return a.isOurs; }).length;
    var mv = rankMoves(mon), tot = mv.up + mv.down + mv.flat || 1;
    var adv = DATA.asins.filter(function (a) { return a.advice && first(a.advice['评注']); }).length;
    var sync = (DATA.monSyncedAt || '').slice(5, 10).replace('-', '/');
    var bar = '<span class="bar"><i style="width:' + (mv.up / tot * 100) + '%;background:var(--green)"></i><i style="width:' + (mv.flat / tot * 100) + '%;background:#d5dae5"></i><i style="width:' + (mv.down / tot * 100) + '%;background:var(--red)"></i></span>';
    var st = INSIGHT;
    box.innerHTML =
      card('radar-2', '在监控', mon.length + '<small>个 ASIN</small>', '自家 ' + ours + ' · 竞品 ' + (mon.length - ours) + (sync ? ' · 名单 ' + sync + ' 同步' : ''))
      + card('chart-line', '近 7 天类目排名', '<span class="up"><i class="lic lic-arrow-up"></i>' + mv.up + '</span><span class="sep">/</span><span class="dn"><i class="lic lic-arrow-down"></i>' + mv.down + '</span>', bar + '持平 ' + mv.flat)
      + card('sparkles', 'AI 评注', adv + '<small>条</small>', '覆盖 ' + Math.round(adv / Math.max(1, DATA.asins.length) * 100) + '% 的商品 · 产品经理视角')
      + (st ? card('world-search', '出海洞察 <b class="new">NEW</b>', st.cards + '<small>条文化落差</small>', st.products + ' 个产品 → 美国 · ' + st.zhihu + ' 条知乎依据 <i class="lic lic-chevron-right"></i>', 'dark', ' role="link" tabindex="0" onclick="location.href=\'/insight\'"')
        : card('world-search', '出海洞察', '—', '读取中…', 'dark'));
  }

  var queued = false;
  new MutationObserver(function () {
    if (queued) return; queued = true;
    requestAnimationFrame(function () { queued = false; draw(); });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
