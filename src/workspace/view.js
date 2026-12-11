const themeInitScript = `<script>(function(){try{var k="hope_erp_theme";var s=localStorage.getItem(k);var d=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches;var t=s||(d?"dark":"light");document.documentElement.setAttribute("data-theme",t);}catch(e){}})();</script>`;
const opening = `<div class="ws-layout"><aside class="ws-sidebar"><a class="ws-brand" href="/workspace">HOPE, INC. ERP</a><nav id="workspaceNav" aria-label="Workspace modules"></nav><button id="workspaceLogout" type="button">Sign out</button></aside><div class="ws-main"><header class="ws-header"><strong id="workspaceName"></strong><div class="ws-header-meta"><span id="workspaceRole"></span><button id="workspaceThemeToggle" class="ws-theme-toggle" type="button" aria-label="Toggle color theme">Dark Mode</button></div></header><p id="workspaceStatus" role="status" tabindex="-1">Loading workspace…</p>`;
const closing = '</div></div>';
function decorate(html, extraAssets = '') {
  return html
    .replace('</head>', `${themeInitScript}${extraAssets}<link rel="stylesheet" href="/workspace.css"><script src="/permissions.js" defer></script><script src="/workspace.js" defer></script></head>`)
    .replace('<body>', '<body>' + opening)
    .replace('</body>', closing + '</body>');
}
function page(title = 'Main page', dashboard = false) {
  const isAudit = title === 'Audit Log';
  const bodyContent = dashboard
    ? '<section id="workspaceMetrics" aria-label="Dashboard metrics"></section><h2>Modules</h2><section id="workspaceTiles" class="ws-tiles"></section>'
    : isAudit
      ? '<div id="auditLogMount"></div>'
      : '<p>This section is not yet available.</p>';
  const extraAssets = isAudit
    ? '<link rel="stylesheet" href="/audit-log.css"><script src="/audit-log.js" defer></script>'
    : '';
  return decorate(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>HOPE ERP Workspace</title></head><body><main><h1>${title}</h1>${bodyContent}</main></body></html>`,
    extraAssets
  );
}
module.exports = { decorate, page };