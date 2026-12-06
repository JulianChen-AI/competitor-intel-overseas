(function () {
  if (window.top !== window) return;
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.createElement('div');
    b.textContent = '演示版 · 数据已脱敏 · 只读';
    // Wayfind 的墨色铭牌：方角、墨底、琥珀字（颜色取自 tokens.css，取不到时用同值兜底）
    b.style.cssText = 'position:fixed;right:12px;bottom:10px;z-index:2147483647;padding:3px 10px;' +
      'font:500 11px/1.5 ui-monospace,"SF Mono",Menlo,Consolas,"PingFang SC",monospace;' +
      'color:var(--color-accent-2,oklch(81% 0.16 82));background:var(--color-ink,oklch(16% 0.014 262));pointer-events:none;';
    document.body.appendChild(b);
  });
})();
