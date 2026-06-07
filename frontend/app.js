// ── API Client ────────────────────────────────────────────────────────────────
export const api = {
  async get(path, params = {}) {
    const url = new URL(path, window.location.origin);
    Object.entries(params).forEach(([k, v]) => {
      if (Array.isArray(v)) {
        v.forEach(item => url.searchParams.append(k, item));
      } else if (v !== null && v !== undefined && v !== '') {
        url.searchParams.set(k, v);
      }
    });
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return res.json();
  },

  async post(path, body) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw Object.assign(new Error(err.detail || `${res.status}`), { status: res.status, data: err });
    }
    if (res.status === 204) return null;
    return res.json();
  },

  async put(path, body) {
    const res = await fetch(path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return res.json();
  },

  async patch(path, body) {
    const res = await fetch(path, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return res.json();
  },

  async delete(path) {
    const res = await fetch(path, { method: 'DELETE' });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return null;
  },

  upload(path, formData, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', path);
      if (onProgress) {
        xhr.upload.addEventListener('progress', e => {
          if (e.lengthComputable) onProgress(e.loaded / e.total);
        });
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          reject(new Error(`${xhr.status}`));
        }
      };
      xhr.onerror = () => reject(new Error('Network error'));
      xhr.send(formData);
    });
  },
};

// ── Toast ─────────────────────────────────────────────────────────────────────
export function toast(msg, type = 'success') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.innerHTML = `<span class="toast-msg">${msg}</span><button class="toast-close">×</button>`;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const close = () => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 150);
  };
  el.querySelector('.toast-close').addEventListener('click', close);
  setTimeout(close, 4000);
}

// ── Utils ─────────────────────────────────────────────────────────────────────
export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i > 0 ? 1 : 0)} ${units[i]}`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function initIcons(container) {
  if (window.lucide) window.lucide.createIcons({ nameAttr: 'data-lucide', elements: container ? [container] : undefined });
}

// ── Router ────────────────────────────────────────────────────────────────────
let currentUnmount = null;

const routes = [
  { pattern: /^\/gallery$/, load: () => import('./components/gallery.js'), params: () => ({}) },
  { pattern: /^\/collection\/(.+)$/, load: () => import('./components/gallery.js'), params: m => ({ collectionId: m[1] }) },
  { pattern: /^\/stl\/(.+)$/, load: () => import('./components/viewer3d.js'), params: m => ({ id: m[1] }) },
  { pattern: /^\/import$/, load: () => import('./components/share-browser.js'), params: () => ({}) },
  { pattern: /^\/stats$/, load: () => import('./components/stats.js'), params: () => ({}) },
  { pattern: /^\/settings$/, load: () => Promise.resolve({ mount: mountSettings }), params: () => ({}) },
];

async function navigate() {
  const hash = location.hash.replace('#', '') || '/gallery';
  const outlet = document.getElementById('router-outlet');

  if (currentUnmount) { try { currentUnmount(); } catch (e) {} currentUnmount = null; }
  outlet.innerHTML = '';

  let matched = null;
  let params = {};
  for (const r of routes) {
    const m = hash.match(r.pattern);
    if (m) { matched = r; params = r.params(m); break; }
  }

  if (!matched) {
    location.hash = '#/gallery';
    return;
  }

  try {
    const mod = await matched.load();
    currentUnmount = await mod.mount(outlet, params) || null;
  } catch (e) {
    console.error('Route error:', e);
    outlet.innerHTML = `<div style="padding:24px;color:var(--danger)">Fehler beim Laden der Seite: ${e.message}</div>`;
  }

  document.querySelectorAll('.nav-link').forEach(link => {
    const route = link.dataset.route;
    link.classList.toggle('active', hash === route || hash.startsWith(route + '/'));
  });

  // Highlight active collection
  document.querySelectorAll('.collection-nav-item').forEach(item => {
    item.classList.toggle('active', hash === `#/collection/${item.dataset.id}`.replace('#', '') ||
      location.hash === `#/collection/${item.dataset.id}`);
  });

  initIcons(document.getElementById('router-outlet'));
}

async function mountSettings(container) {
  const data = await api.get('/api/config/share-paths').catch(() => []);
  container.innerHTML = `
    <div class="settings-content">
      <h1 class="page-title" style="margin-bottom:24px">Einstellungen</h1>
      <div class="settings-section">
        <div class="settings-section-title">Share-Pfade</div>
        ${data.length === 0
          ? '<p style="color:var(--text-muted);font-size:13px">Keine Share-Pfade konfiguriert. Setze SHARE_PATHS in der .env-Datei.</p>'
          : data.map(p => `
            <div class="share-path-item">
              <span class="share-path-label">${p.path}</span>
              <span class="share-path-status ${p.exists ? 'ok' : 'missing'}">${p.exists ? '✓ erreichbar' : '✗ nicht gefunden'}</span>
            </div>`).join('')}
      </div>
      <div class="settings-section">
        <div class="settings-section-title">Info</div>
        <p style="color:var(--text-secondary);font-size:13px;line-height:1.8">
          Konfiguration erfolgt über Umgebungsvariablen in der <code style="background:var(--bg-elevated);padding:1px 4px;border-radius:2px">.env</code>-Datei.<br>
          API-Dokumentation: <a href="/docs" style="color:var(--accent)">/docs</a>
        </p>
      </div>
    </div>`;
  initIcons(container);
}

// ── Stats ─────────────────────────────────────────────────────────────────────
async function loadStats() {
  try {
    const stats = await api.get('/api/stats');
    document.getElementById('stat-files').textContent = stats.total_stl_files;
    document.getElementById('stat-size').textContent = formatBytes(stats.total_size_bytes);
  } catch (e) {}
}

// ── Collections Sidebar ───────────────────────────────────────────────────────
export async function loadCollectionsSidebar() {
  const nav = document.getElementById('collections-nav');
  if (!nav) return;
  try {
    const cols = await api.get('/api/collections');
    nav.innerHTML = cols.map(c => `
      <div class="collection-nav-item" data-id="${c.id}">
        <span class="collection-nav-name">${c.name}</span>
        <span class="collection-nav-count">${c.item_count}</span>
        <button class="collection-nav-delete" data-id="${c.id}" title="Löschen">×</button>
      </div>`).join('');

    nav.querySelectorAll('.collection-nav-item').forEach(item => {
      item.addEventListener('click', e => {
        if (e.target.closest('.collection-nav-delete')) return;
        location.hash = `#/collection/${item.dataset.id}`;
      });
    });

    nav.querySelectorAll('.collection-nav-delete').forEach(btn => {
      btn.addEventListener('click', async e => {
        e.stopPropagation();
        if (!confirm(`Sammlung löschen?`)) return;
        await api.delete(`/api/collections/${btn.dataset.id}`);
        loadCollectionsSidebar();
        if (location.hash.includes(btn.dataset.id)) location.hash = '#/gallery';
      });
    });
  } catch (e) {}
}

function initCollectionsSidebar() {
  const btn = document.getElementById('btn-new-collection');
  const form = document.getElementById('new-collection-form');
  const input = document.getElementById('new-collection-input');

  btn.addEventListener('click', () => {
    form.style.display = form.style.display === 'none' ? 'block' : 'none';
    if (form.style.display !== 'none') input.focus();
  });

  input.addEventListener('keydown', async e => {
    if (e.key === 'Enter') {
      const name = input.value.trim();
      if (!name) return;
      await api.post('/api/collections', { name });
      input.value = '';
      form.style.display = 'none';
      loadCollectionsSidebar();
    }
    if (e.key === 'Escape') {
      form.style.display = 'none';
      input.value = '';
    }
  });
}

// ── Init ──────────────────────────────────────────────────────────────────────
window.addEventListener('hashchange', navigate);
document.addEventListener('DOMContentLoaded', () => {
  navigate();
  loadStats();
  loadCollectionsSidebar();
  initCollectionsSidebar();
  initIcons(document.getElementById('sidebar'));
});

document.addEventListener('stl:uploaded', () => loadStats());
document.addEventListener('stl:deleted', () => loadStats());
document.addEventListener('collections:changed', () => loadCollectionsSidebar());
