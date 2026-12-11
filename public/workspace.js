(() => {
  const nav = document.getElementById('workspaceNav');
  const status = document.getElementById('workspaceStatus');
  const tiles = document.getElementById('workspaceTiles');
  const metrics = document.getElementById('workspaceMetrics');
  const logout = document.getElementById('workspaceLogout');
  const themeToggle = document.getElementById('workspaceThemeToggle');
  const THEME_KEY = 'hope_erp_theme';
  let generation = 0;

  function getCurrentTheme() {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') return attr;
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch (_) {}
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function syncThemeToggle(theme) {
    if (!themeToggle) return;
    themeToggle.textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';
    themeToggle.setAttribute('aria-pressed', String(theme === 'dark'));
  }

  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (_) {}
    syncThemeToggle(theme);
  }

  syncThemeToggle(getCurrentTheme());

  themeToggle?.addEventListener('click', () => {
    setTheme(getCurrentTheme() === 'dark' ? 'light' : 'dark');
  });

  function notify(message) {
    status.textContent = message;
  }
  async function read(url) {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.message || 'Unable to load workspace.'), { status: response.status, payload: data });
    return data;
  }
  function link(item) {
    const anchor = document.createElement('a'); anchor.href = item.href; anchor.textContent = item.label;
    if (window.location.pathname === item.href || window.location.pathname.startsWith(item.href + '/')) anchor.setAttribute('aria-current', 'page');
    return anchor;
  }
  async function refresh() {
    const version = ++generation;
    notify('Loading workspace...'); nav.replaceChildren(); tiles?.replaceChildren(); metrics?.replaceChildren();
    document.getElementById('workspaceName').textContent = ''; document.getElementById('workspaceRole').textContent = '';
    try {
      const data = await read('/api/navigation'); if (version !== generation) return;
      window.hopePermissions?.sync?.(data);
      document.dispatchEvent(new CustomEvent('hope:permissions-updated', {
        detail: {
          rights: Array.isArray(data.rightCodes) ? data.rightCodes : [],
          role: data.user?.role ?? data.role ?? 'user',
        },
      }));
      if (data.user) {
        document.getElementById('workspaceName').textContent = data.user.name || data.user.username || '';
        document.getElementById('workspaceRole').textContent = data.user.role || '';
      }
      nav.append(link({ href: '/workspace', label: 'Main page' }));
      for (const item of data.items) { nav.append(link(item)); tiles?.append(link(item)); }
      notify(data.restricted ? 'No modules are assigned. Contact an administrator for access.' : 'Your authorized workspace is ready.');
      const allowedPath = window.location.pathname === '/workspace'
        || data.items.some((item) => window.location.pathname === item.href || window.location.pathname.startsWith(item.href + '/'));
      if (window.location.pathname.startsWith('/workspace/') && !allowedPath) notify('Access to this section is no longer available.');
      if (metrics) {
        try {
          const result = await read('/api/dashboard/metrics'); if (version !== generation) return;
          for (const [key, value] of Object.entries(result.metrics || {})) {
            const card = document.createElement('article');
            const label = document.createElement('h3'); label.textContent = key;
            const figure = document.createElement('p'); figure.textContent = typeof value === 'string' && /^-?\d+$/.test(value) ? new Intl.NumberFormat().format(BigInt(value)) : String(value);
            card.append(label, figure); metrics.append(card);
          }
        } catch (error) {
          if (error.status === 401 || error.status === 403) { window.location.assign('/login?terminated=1'); return; }
          const note = document.createElement('p'); note.textContent = error.message; metrics.append(note);
        }
      }
    } catch (error) {
      if (version !== generation) return;
      nav.replaceChildren(); tiles?.replaceChildren(); metrics?.replaceChildren();
      if (error.status === 401 || error.status === 403) { window.location.assign('/login?terminated=1'); return; }
      notify(error instanceof TypeError ? 'Check your connection and refresh the workspace.' : error.message);
    }
  }
  logout.addEventListener('click', async () => {
    if (logout.disabled) return; logout.disabled = true;
    try {
      const response = await fetch('/api/v1/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!response.ok) throw new Error('Sign out failed.');
      window.location.assign('/');
    } catch { notify('Unable to sign out. Try again.'); }
    finally { logout.disabled = false; }
  });
  window.addEventListener('focus', () => { void refresh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  for (const event of ['products:changed', 'customers:changed', 'permissions:refresh']) document.addEventListener(event, () => { void refresh(); });
  void refresh();
})();