// 在竞品情报台左侧栏最上面挂「出海 → 出海洞察」入口。侧栏会被页面反复重画，所以用观察器每次补回
(function () {
  function ensure() {
    var side = document.querySelector('aside.side');
    if (!side || side.querySelector('[data-insight]')) return;
    var first = side.querySelector('.deptHead');
    if (!first) return;
    var wrap = document.createElement('div');
    wrap.setAttribute('data-insight', '1');
    wrap.innerHTML = '<div class="navlabel" style="margin:4px 6px 4px;display:flex;align-items:center;gap:6px">出海'
      + '<span style="font-size:10px;letter-spacing:0;border-radius:999px;padding:0 6px">NEW</span></div>'
      + '<div class="item" id="insightNav" title="读懂海外买家，知乎告诉你为什么"><span class="av"><i class="lic lic-world-search"></i></span><span>出海洞察</span></div>'
      + '<div class="item" id="compareNav" title="同一把锁卖美国和越南，两地首图分别该讲什么"><span class="av"><i class="lic lic-git-compare"></i></span><span>目标市场对比</span></div>'
      + '<div class="navlabel" style="margin:10px 6px 4px">经营</div>'
      + '<div class="item" id="profitNav" title="卖一件到底赚多少，降价 / 加广告 / 换物流值不值"><span class="av"><i class="lic lic-coin"></i></span><span>单品利润测算</span></div>';
    first.parentNode.insertBefore(wrap, first);
    wrap.querySelector('#insightNav').addEventListener('click', function (e) { e.stopPropagation(); location.href = '/insight'; });
    wrap.querySelector('#compareNav').addEventListener('click', function (e) { e.stopPropagation(); location.href = '/compare'; });
    wrap.querySelector('#profitNav').addEventListener('click', function (e) { e.stopPropagation(); location.href = '/profit'; });
  }
  // 从出海洞察页点负责人进来带 ?owner=名字：侧栏画好后替他点一下（看板本身只认 ?view=）
  var wantOwner = new URLSearchParams(location.search).get('owner');
  function jumpOwner() {
    if (!wantOwner) return;
    var el = document.querySelector('#owners .item[data-o="' + wantOwner.replace(/"/g, '') + '"]');
    if (!el) return;
    wantOwner = null;
    if (!el.classList.contains('on')) setTimeout(function () { el.click(); }, 0);
  }
  new MutationObserver(function () { ensure(); jumpOwner(); }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', ensure);
})();
