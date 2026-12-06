// 公网演示版的新外壳（见 设计参考/改版方案.md）：只在回放包里加载，原系统不动。
// 1) 固定浅色内容（侧栏另由 ui-shell.css 做成深色），藏掉深浅色切换；
// 2) 页面里的 emoji 换成线性图标（icons.css）。页面会反复重画，所以用观察器盯着新加的节点，同步替换，不闪。
(function () {
  var html = document.documentElement;
  try { localStorage.setItem('board-theme', 'light'); } catch (e) {}
  html.setAttribute('data-theme', 'light');
  html.classList.add('ui2');
  if (/[?&]embed=1/.test(location.search)) html.classList.add('ui2-embed');
  // 页面自己的防闪脚本 / 切换按钮会改回深色，这里改回来
  new MutationObserver(function () {
    if (html.getAttribute('data-theme') !== 'light') html.setAttribute('data-theme', 'light');
  }).observe(html, { attributes: true, attributeFilter: ['data-theme'] });

  var MAP = {
    '🦀': 'radar-2', '🌏': 'world', '🆚': 'arrows-diff', '📦': 'package', '🔩': 'lock-square', '🎨': 'photo-star',
    '📋': 'clipboard-list', '🖌': 'brush', '🚀': 'rocket', '📈': 'chart-line', '🎯': 'target-arrow', '🔍': 'search',
    '🛰': 'satellite', '🎧': 'headset', '🤖': 'sparkles', '⚙': 'settings', '💬': 'message-2', '⚡': 'bolt',
    '📌': 'pin', '🔗': 'link', '🧭': 'compass', '📣': 'speakerphone', '⚠': 'alert-triangle', '🌱': 'plant-2',
    '📊': 'chart-bar', '🏠': 'home', '💰': 'coin', '⏳': 'hourglass', '⭐': 'star', '🌟': 'star', '📸': 'camera',
    '✂': 'scissors', '✎': 'pencil', '✅': 'circle-check', '➕': 'plus', '✨': 'sparkles', '📝': 'file-text',
    '🕐': 'clock', '📅': 'calendar', '🗓': 'calendar', '🏅': 'medal', '👤': 'user', '👁': 'eye', '👀': 'eye',
    '🥧': 'chart-pie', '🍩': 'chart-donut', '📐': 'ruler-measure', '🏁': 'flag', '🧩': 'puzzle', '🚚': 'truck',
    '👉': 'hand-finger-right', '🌙': 'moon', '☀': 'sun', '🔒': 'lock', '🔔': 'bell',
    '💳': 'credit-card', '👥': 'users', '📍': 'map-pin', '🔐': 'lock', '🔓': 'lock-open', '🔑': 'key', '🔋': 'battery-2', '🗑': 'trash'
  };
  var DOT = { '🔴': 'r', '🟢': 'g', '🟡': 'a', '⚪': 'n' };
  var keys = Object.keys(MAP).concat(Object.keys(DOT)).sort(function (a, b) { return b.length - a.length; });
  var SRC = '(' + keys.map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')\\uFE0F?';
  var RE = new RegExp(SRC, 'g'), HAS = new RegExp(SRC);
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, OPTION: 1, SELECT: 1, TITLE: 1, NOSCRIPT: 1, CANVAS: 1 };

  // 接口原样吐出来的时间戳（2026-11-25T11:05:49.463+08:00）显示成 2026-11-25 11:05
  var ISO = /(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:[+-]\d{2}:?\d{2}|Z)?/g;
  var ISO1 = new RegExp(ISO.source);

  function swap(t) {
    var p = t.parentNode;
    if (!p || p.nodeType !== 1 || SKIP[p.nodeName] || p.namespaceURI !== 'http://www.w3.org/1999/xhtml' || p.isContentEditable) return;
    var s = t.nodeValue;
    if (ISO1.test(s)) { s = s.replace(ISO, '$1 $2'); t.nodeValue = s; }
    if (!HAS.test(s)) return;
    RE.lastIndex = 0;
    var frag = document.createDocumentFragment(), last = 0, m;
    while ((m = RE.exec(s))) {
      if (m.index > last) frag.appendChild(document.createTextNode(s.slice(last, m.index)));
      var i = document.createElement('i'), k = m[1];
      if (DOT[k]) i.className = 'sdot sdot-' + DOT[k];
      else i.className = 'lic lic-' + MAP[k];
      i.setAttribute('aria-hidden', 'true');
      frag.appendChild(i);
      last = m.index + m[0].length;
    }
    if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last)));
    p.replaceChild(frag, t);
  }
  function walk(root) {
    if (root.nodeType === 3) return swap(root);
    if (root.nodeType !== 1 && root.nodeType !== 11) return;
    if (root.nodeType === 1 && (SKIP[root.nodeName] || root.namespaceURI !== 'http://www.w3.org/1999/xhtml')) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [], n;
    while ((n = w.nextNode())) if (HAS.test(n.nodeValue) || ISO1.test(n.nodeValue)) list.push(n);
    list.forEach(swap);
  }
  new MutationObserver(function (ms) {
    for (var a = 0; a < ms.length; a++) {
      var m = ms[a];
      if (m.type === 'characterData') swap(m.target);
      else for (var b = 0; b < m.addedNodes.length; b++) walk(m.addedNodes[b]);
    }
  }).observe(html, { childList: true, subtree: true, characterData: true });
  document.addEventListener('DOMContentLoaded', function () { walk(document.body); });
})();
