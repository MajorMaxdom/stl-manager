import { api, formatBytes, initIcons } from '../app.js';

export async function mount(container) {
  container.innerHTML = `<div style="padding:24px"><div class="spinner" style="margin:60px auto"></div></div>`;

  let stats;
  try {
    stats = await api.get('/api/stats');
  } catch (e) {
    container.innerHTML = `<div style="padding:24px;color:var(--danger)">Fehler: ${e.message}</div>`;
    return;
  }

  const total = stats.total_stl_files || 0;
  const maxMat = Math.max(1, ...Object.values(stats.by_material || {}));
  const maxCat = Math.max(1, ...Object.values(stats.by_category || {}));
  const maxTag = Math.max(1, ...(stats.top_tags || []).map((_, i, a) => a.length - i));

  function barChart(data, max) {
    if (!data || !Object.keys(data).length)
      return '<p style="color:var(--text-muted);font-size:12px">Keine Daten</p>';
    return Object.entries(data)
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => `
        <div class="bar-item">
          <span class="bar-label">${label}</span>
          <div class="bar-track">
            <div class="bar-fill" style="width:${Math.round(count / max * 100)}%"></div>
          </div>
          <span class="bar-count">${count}</span>
        </div>`).join('');
  }

  function tagCloud(tags) {
    if (!tags || !tags.length)
      return '<p style="color:var(--text-muted);font-size:12px">Keine Tags</p>';
    return tags.map((t, i) => {
      const size = Math.round(11 + (tags.length - i) / tags.length * 8);
      return `<span class="tag-cloud-item" style="font-size:${size}px">${t}</span>`;
    }).join('');
  }

  function recentCard(s) {
    const d = new Date(s.uploaded_at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    return `
      <a class="recent-card" href="#/stl/${s.id}">
        <img src="/api/stl/${s.id}/thumbnail" alt="${s.filename}">
        <span class="recent-name">${s.filename}</span>
        <span class="recent-date">${d}</span>
      </a>`;
  }

  container.innerHTML = `
    <div class="stats-page">
      <h1 class="page-title" style="margin-bottom:24px">Statistiken</h1>

      <div class="stats-kacheln">
        <div class="stat-kachel">
          <div class="kachel-value">${total.toLocaleString('de-DE')}</div>
          <div class="kachel-label">Dateien gesamt</div>
        </div>
        <div class="stat-kachel">
          <div class="kachel-value">${formatBytes(stats.total_size_bytes || 0)}</div>
          <div class="kachel-label">Gesamtgröße</div>
        </div>
        <div class="stat-kachel">
          <div class="kachel-value">${stats.files_without_thumbnail || 0}</div>
          <div class="kachel-label">Ohne Thumbnail</div>
        </div>
        <div class="stat-kachel">
          <div class="kachel-value">${Object.keys(stats.by_material || {}).length}</div>
          <div class="kachel-label">Materialien</div>
        </div>
      </div>

      <div class="stats-grid">
        <div class="stats-panel">
          <div class="stats-panel-title">Materialien</div>
          <div class="bar-chart">${barChart(stats.by_material, maxMat)}</div>
        </div>
        <div class="stats-panel">
          <div class="stats-panel-title">Kategorien</div>
          <div class="bar-chart">${barChart(stats.by_category, maxCat)}</div>
        </div>
      </div>

      <div class="stats-panel" style="margin-top:16px">
        <div class="stats-panel-title">Top-Tags</div>
        <div class="tag-cloud">${tagCloud(stats.top_tags)}</div>
      </div>

      ${stats.recent_uploads?.length ? `
      <div class="stats-panel" style="margin-top:16px">
        <div class="stats-panel-title">Zuletzt hinzugefügt</div>
        <div class="recent-scroll">${(stats.recent_uploads || []).map(recentCard).join('')}</div>
      </div>` : ''}
    </div>`;

  // Animate bars
  requestAnimationFrame(() => {
    container.querySelectorAll('.bar-fill').forEach(b => {
      const w = b.style.width;
      b.style.width = '0';
      requestAnimationFrame(() => { b.style.width = w; });
    });
  });

  initIcons(container);
}
