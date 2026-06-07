import { api, toast, formatBytes, formatDate, initIcons } from '../app.js';

export async function mount(container) {
  container.innerHTML = `
    <div class="import-layout">
      <div class="import-browser">
        <div class="page-header">
          <h1 class="page-title">Share-Import</h1>
        </div>
        <div class="browser-path-bar" id="browser-path-bar">
          <span style="color:var(--text-muted)">Pfad auswählen…</span>
        </div>
        <div class="browser-list" id="browser-list">
          <div style="padding:24px;color:var(--text-muted);font-size:13px">Lade Share-Pfade…</div>
        </div>
        <div class="browser-actions" id="browser-actions" style="display:none">
          <label class="checkbox-label">
            <input type="checkbox" id="recursive-check"> Rekursiv
          </label>
          <button class="btn btn-ghost btn-sm" id="btn-import-folder">
            <i data-lucide="folder-input"></i> Ordner importieren
          </button>
          <div class="toolbar-spacer"></div>
          <button class="btn btn-primary btn-sm" id="btn-import-selected">
            <i data-lucide="download"></i> Auswahl importieren (<span id="sel-count">0</span>)
          </button>
        </div>
      </div>
      <div class="import-log">
        <div style="font-size:11px;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:12px">Import-Log</div>
        <div id="import-log-entries">
          <div style="color:var(--text-muted);font-size:13px">Noch keine Importe.</div>
        </div>
      </div>
    </div>`;

  initIcons(container);

  const pathStack = [];
  const selectedFiles = new Set();

  async function browse(path = null) {
    const list = container.querySelector('#browser-list');
    list.innerHTML = '<div style="padding:16px;color:var(--text-muted)">Lade…</div>';
    try {
      const data = await api.get('/api/import/browse', path ? { path } : {});
      renderBrowserList(data, list);
      renderPathBar(data);
      container.querySelector('#browser-actions').style.display = path ? 'flex' : 'none';
    } catch (e) {
      list.innerHTML = `<div style="padding:16px;color:var(--danger)">Fehler: ${e.message}</div>`;
    }
  }

  function renderPathBar(data) {
    const bar = container.querySelector('#browser-path-bar');
    if (!data.path) {
      bar.innerHTML = '<span style="color:var(--text-muted)">Share-Roots</span>';
      return;
    }
    const parts = data.path.split('/').filter(Boolean);
    let accumulated = '';
    const crumbs = parts.map((part, i) => {
      accumulated += '/' + part;
      const path = accumulated;
      return `<span class="path-crumb" data-path="${path}">${part}</span>`;
    });
    bar.innerHTML = `<span class="path-crumb" data-path="null">Roots</span> / ${crumbs.join(' / ')}`;
    bar.querySelectorAll('.path-crumb').forEach(c => {
      c.addEventListener('click', () => {
        const p = c.dataset.path === 'null' ? null : c.dataset.path;
        selectedFiles.clear();
        updateSelCount();
        browse(p);
      });
    });
  }

  function renderBrowserList(data, list) {
    if (data.subdirs.length === 0 && data.stl_files.length === 0) {
      list.innerHTML = '<div style="padding:16px;color:var(--text-muted);font-size:13px">Keine Dateien gefunden.</div>';
      return;
    }

    const dirItems = data.subdirs.map(d => `
      <div class="browser-item folder" data-path="${d.path}">
        <i data-lucide="folder"></i>
        <span class="browser-item-name">${d.name || d.path}</span>
        <span class="browser-item-meta"><i data-lucide="chevron-right" style="width:12px;height:12px"></i></span>
      </div>`).join('');

    const fileItems = data.stl_files.map(f => `
      <div class="browser-item" data-path="${f.path}">
        <input type="checkbox" data-path="${f.path}" class="file-check" ${selectedFiles.has(f.path) ? 'checked' : ''}>
        <i data-lucide="box"></i>
        <span class="browser-item-name">${f.name}</span>
        <span class="browser-item-meta">${formatBytes(f.size_bytes)}</span>
      </div>`).join('');

    list.innerHTML = dirItems + fileItems;
    initIcons(list);

    list.querySelectorAll('.folder').forEach(item => {
      item.addEventListener('click', () => {
        selectedFiles.clear();
        updateSelCount();
        browse(item.dataset.path);
      });
    });

    list.querySelectorAll('.file-check').forEach(cb => {
      cb.addEventListener('change', () => {
        if (cb.checked) selectedFiles.add(cb.dataset.path);
        else selectedFiles.delete(cb.dataset.path);
        updateSelCount();
      });
    });
  }

  function updateSelCount() {
    const el = container.querySelector('#sel-count');
    if (el) el.textContent = selectedFiles.size;
  }

  container.querySelector('#btn-import-folder').addEventListener('click', async () => {
    const pathBar = container.querySelector('#browser-path-bar');
    const crumbs = pathBar.querySelectorAll('.path-crumb');
    const lastCrumb = crumbs[crumbs.length - 1];
    const currentPath = lastCrumb?.dataset.path;
    if (!currentPath || currentPath === 'null') return;

    const recursive = container.querySelector('#recursive-check').checked;
    const btn = container.querySelector('#btn-import-folder');
    btn.disabled = true;
    try {
      const result = await api.post('/api/import/folder', { source_path: currentPath, recursive });
      addLogEntry(result);
      toast(`Import: ${result.imported} importiert, ${result.skipped_duplicates} Duplikate`, 'success');
      document.dispatchEvent(new CustomEvent('stl:uploaded'));
    } catch (e) {
      toast(`Import fehlgeschlagen: ${e.message}`, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  container.querySelector('#btn-import-selected').addEventListener('click', async () => {
    if (selectedFiles.size === 0) return;
    const btn = container.querySelector('#btn-import-selected');
    btn.disabled = true;

    let imported = 0, skipped = 0, errors = [];
    for (const path of selectedFiles) {
      try {
        const filename = path.split('/').pop();
        const folder = path.substring(0, path.lastIndexOf('/'));
        let suggested_metadata = null;
        try {
          suggested_metadata = await api.get('/api/import/suggest', { filename, folder });
        } catch {}
        const result = await api.post('/api/import/file', { source_path: path, suggested_metadata });
        if (result.success) imported++;
        else if (result.skipped) skipped++;
        else errors.push({ path, error: result.error });
      } catch (e) {
        errors.push({ path, error: e.message });
      }
    }

    const summary = { imported, skipped_duplicates: skipped, errors };
    addLogEntry(summary);
    toast(`Import: ${imported} importiert, ${skipped} Duplikate`, imported > 0 ? 'success' : 'warning');
    selectedFiles.clear();
    updateSelCount();
    if (imported > 0) document.dispatchEvent(new CustomEvent('stl:uploaded'));
    btn.disabled = false;
  });

  function addLogEntry(result) {
    const log = container.querySelector('#import-log-entries');
    const first = log.querySelector('[style*="Noch keine"]');
    if (first) first.remove();

    const el = document.createElement('div');
    el.className = 'import-result';
    el.innerHTML = `
      <div class="import-result-title">${new Date().toLocaleTimeString('de-DE')}</div>
      <div class="result-row">
        <span>Importiert</span><span class="result-value success">${result.imported}</span>
      </div>
      <div class="result-row">
        <span>Duplikate</span><span class="result-value warning">${result.skipped_duplicates}</span>
      </div>
      ${result.errors.length > 0 ? `
      <div class="result-row">
        <span>Fehler</span><span class="result-value danger">${result.errors.length}</span>
      </div>` : ''}`;
    log.prepend(el);
  }

  browse(null);
}
