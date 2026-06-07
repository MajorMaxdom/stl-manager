import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { api, toast, formatBytes, formatDate, debounce, initIcons } from '../app.js';
import { initUpload, uploadFile, generateThumbnail } from './upload.js';

let state = {
  page: 1, perPage: 24, search: '', material: '', category: '',
  activeTags: [], favoritesOnly: false,
  sortBy: 'uploaded_at', sortDir: 'desc', viewMode: 'grid',
  selectMode: false, selected: new Set(),
  collectionId: null,
};

let container = null;
let activePreview = null;
let previewTimer = null;

export async function mount(el, params = {}) {
  container = el;
  state.collectionId = params.collectionId || null;
  state.selected = new Set();
  state.selectMode = false;
  initUpload();

  const collectionLabel = state.collectionId ? await getCollectionName(state.collectionId) : null;

  el.innerHTML = `
    <div class="toolbar">
      ${collectionLabel ? `<span style="font-size:13px;font-weight:500;color:var(--accent)">${collectionLabel}</span><div class="bulk-divider"></div>` : ''}
      <input type="text" class="input toolbar-search" id="gal-search" placeholder="Suchen…" value="${state.search}">
      <select class="input" id="gal-material">
        <option value="">Alle Materialien</option>
        <option>PLA</option><option>PETG</option><option>ABS</option>
        <option>TPU</option><option>ASA</option><option>Resin</option>
      </select>
      <select class="input" id="gal-category">
        <option value="">Alle Kategorien</option>
        <option>Mechanik</option><option>Deko</option><option>Werkzeug</option>
        <option>Elektronik</option><option>Haushalt</option><option>Spielzeug</option>
      </select>
      <input type="text" class="input" id="gal-tag-input" placeholder="Tag filtern…" style="width:130px">
      <button class="btn btn-ghost btn-sm ${state.favoritesOnly ? 'active' : ''}" id="btn-favorites" title="Nur Favoriten">
        <i data-lucide="star"></i>
      </button>
      <select class="input" id="gal-sort">
        <option value="uploaded_at:desc">Neueste zuerst</option>
        <option value="uploaded_at:asc">Älteste zuerst</option>
        <option value="filename:asc">Name A–Z</option>
        <option value="filename:desc">Name Z–A</option>
        <option value="file_size_bytes:desc">Größte zuerst</option>
        <option value="volume_cm3:desc">Größtes Volumen</option>
      </select>
      <div class="toolbar-spacer"></div>
      <button class="btn btn-ghost btn-sm" id="btn-thumbs" title="Fehlende Thumbnails generieren">
        <i data-lucide="image"></i>
      </button>
      <button class="btn btn-ghost btn-sm" id="btn-select">
        <i data-lucide="square-check"></i> Auswählen
      </button>
      <input type="file" id="file-upload-btn" multiple accept=".stl" style="display:none">
      <button class="btn btn-ghost btn-sm" id="btn-upload-trigger">
        <i data-lucide="upload"></i> Hochladen
      </button>
      <div class="view-toggle">
        <button class="view-btn ${state.viewMode === 'grid' ? 'active' : ''}" id="btn-grid">
          <i data-lucide="grid-2x2"></i>
        </button>
        <button class="view-btn ${state.viewMode === 'list' ? 'active' : ''}" id="btn-list">
          <i data-lucide="list"></i>
        </button>
      </div>
    </div>
    <div id="filter-chips" class="filter-chips"></div>
    <div id="bulk-bar" style="display:none"></div>
    <div id="gallery-content"></div>
    <div class="pagination" id="gallery-pagination"></div>`;

  initIcons(el);
  bindToolbar(el);
  loadGallery();
  document.addEventListener('stl:uploaded', loadGallery);
}

export function unmount() {
  disposePreview();
  document.removeEventListener('stl:uploaded', loadGallery);
}

async function getCollectionName(id) {
  try {
    const cols = await api.get('/api/collections');
    return cols.find(c => c.id === id)?.name || 'Sammlung';
  } catch { return 'Sammlung'; }
}

function bindToolbar(el) {
  el.querySelector('#gal-search').addEventListener('input', debounce(e => {
    state.search = e.target.value; state.page = 1; loadGallery();
  }, 300));
  el.querySelector('#gal-material').addEventListener('change', e => {
    state.material = e.target.value; state.page = 1; loadGallery();
  });
  el.querySelector('#gal-category').addEventListener('change', e => {
    state.category = e.target.value; state.page = 1; loadGallery();
  });

  const tagInput = el.querySelector('#gal-tag-input');
  tagInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const val = tagInput.value.trim();
      if (val && !state.activeTags.includes(val)) {
        state.activeTags.push(val);
        state.page = 1;
        loadGallery();
        renderFilterChips();
      }
      tagInput.value = '';
    }
  });

  el.querySelector('#btn-favorites').addEventListener('click', () => {
    state.favoritesOnly = !state.favoritesOnly;
    el.querySelector('#btn-favorites').classList.toggle('active', state.favoritesOnly);
    state.page = 1;
    loadGallery();
    renderFilterChips();
  });

  el.querySelector('#gal-sort').addEventListener('change', e => {
    const [sortBy, sortDir] = e.target.value.split(':');
    state.sortBy = sortBy; state.sortDir = sortDir; state.page = 1; loadGallery();
  });
  el.querySelector('#btn-grid').addEventListener('click', () => {
    state.viewMode = 'grid';
    el.querySelector('#btn-grid').classList.add('active');
    el.querySelector('#btn-list').classList.remove('active');
    loadGallery();
  });
  el.querySelector('#btn-list').addEventListener('click', () => {
    state.viewMode = 'list';
    el.querySelector('#btn-list').classList.add('active');
    el.querySelector('#btn-grid').classList.remove('active');
    loadGallery();
  });
  el.querySelector('#btn-upload-trigger').addEventListener('click', () => {
    el.querySelector('#file-upload-btn').click();
  });
  el.querySelector('#file-upload-btn').addEventListener('change', e => {
    [...e.target.files].filter(f => f.name.toLowerCase().endsWith('.stl')).forEach(uploadFile);
    e.target.value = '';
  });
  el.querySelector('#btn-select').addEventListener('click', () => {
    state.selectMode = !state.selectMode;
    state.selected = new Set();
    el.querySelector('#btn-select').classList.toggle('active', state.selectMode);
    loadGallery();
  });
  el.querySelector('#btn-thumbs').addEventListener('click', bulkGenerateThumbnails);
}

function renderFilterChips() {
  const el = document.getElementById('filter-chips');
  if (!el) return;
  const hasFilters = state.activeTags.length > 0 || state.favoritesOnly;
  if (!hasFilters) { el.innerHTML = ''; return; }

  el.innerHTML = [
    ...state.activeTags.map(t =>
      `<span class="filter-chip" data-tag="${t}"><i data-lucide="tag" style="width:11px;height:11px"></i>${t}<button class="chip-remove" data-tag="${t}">×</button></span>`),
    state.favoritesOnly ? `<span class="filter-chip chip-fav"><i data-lucide="star" style="width:11px;height:11px"></i>Favoriten<button class="chip-remove" data-fav="1">×</button></span>` : '',
    `<button class="btn btn-ghost btn-sm" id="btn-clear-filters" style="font-size:11px;padding:2px 8px">Alle löschen</button>`,
    !state.collectionId && (state.activeTags.length > 0 || state.material || state.category || state.favoritesOnly)
      ? `<button class="btn btn-ghost btn-sm" id="btn-save-smart" style="font-size:11px;padding:2px 8px"><i data-lucide="zap" style="width:11px;height:11px"></i>Als smarte Sammlung speichern</button>`
      : '',
  ].join('');

  initIcons(el);

  el.querySelectorAll('.chip-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.fav) {
        state.favoritesOnly = false;
        container.querySelector('#btn-favorites')?.classList.remove('active');
      } else {
        state.activeTags = state.activeTags.filter(t => t !== btn.dataset.tag);
      }
      state.page = 1;
      loadGallery();
      renderFilterChips();
    });
  });

  document.getElementById('btn-clear-filters')?.addEventListener('click', () => {
    state.activeTags = [];
    state.favoritesOnly = false;
    state.material = '';
    state.category = '';
    container.querySelector('#btn-favorites')?.classList.remove('active');
    container.querySelector('#gal-material').value = '';
    container.querySelector('#gal-category').value = '';
    state.page = 1;
    loadGallery();
    renderFilterChips();
  });

  document.getElementById('btn-save-smart')?.addEventListener('click', async () => {
    const name = prompt('Name der smarten Sammlung:');
    if (!name) return;
    const filter = {
      material: state.material || undefined,
      category: state.category || undefined,
      tags: state.activeTags.length ? [...state.activeTags] : undefined,
      favorites_only: state.favoritesOnly || undefined,
    };
    // Remove undefined keys
    Object.keys(filter).forEach(k => filter[k] === undefined && delete filter[k]);
    try {
      await api.post('/api/collections', { name, type: 'smart', filter_json: JSON.stringify(filter) });
      document.dispatchEvent(new CustomEvent('collections:changed'));
      toast(`Smarte Sammlung "${name}" gespeichert`, 'success');
    } catch (e) {
      toast(`Fehler: ${e.message}`, 'error');
    }
  });
}

// ── Bulk Thumbnail Generation ─────────────────────────────────────────────────
async function bulkGenerateThumbnails() {
  const btn = container.querySelector('#btn-thumbs');
  btn.disabled = true;

  try {
    // Collect all items without thumbnail across pages
    let page = 1;
    const missing = [];
    while (true) {
      const data = await api.get('/api/stl', { page, per_page: 100, sort_by: 'uploaded_at', sort_dir: 'desc', collection_id: state.collectionId || '' });
      missing.push(...data.items.filter(i => !i.thumbnail_path).map(i => i.id));
      if (page * 100 >= data.total) break;
      page++;
    }

    if (missing.length === 0) {
      toast('Alle Thumbnails bereits vorhanden', 'success');
      return;
    }

    toast(`Generiere ${missing.length} Thumbnails…`, 'warning');
    let done = 0;
    for (const id of missing) {
      await generateThumbnail(id);
      done++;
    }
    toast(`${done} Thumbnails generiert`, 'success');
    loadGallery();
  } catch (e) {
    toast(`Fehler: ${e.message}`, 'error');
  } finally {
    btn.disabled = false;
  }
}

// ── Bulk Edit Bar ─────────────────────────────────────────────────────────────
function renderBulkBar() {
  const bar = document.getElementById('bulk-bar');
  if (!state.selectMode) { bar.style.display = 'none'; return; }

  bar.style.display = 'flex';
  bar.className = 'bulk-bar';
  bar.innerHTML = `
    <span class="bulk-count">${state.selected.size} ausgewählt</span>
    <div class="bulk-divider"></div>
    <select class="input btn-sm" id="bulk-material" style="padding:4px 8px">
      <option value="">Material setzen…</option>
      <option>PLA</option><option>PETG</option><option>ABS</option>
      <option>TPU</option><option>ASA</option><option>Resin</option>
    </select>
    <select class="input btn-sm" id="bulk-category" style="padding:4px 8px">
      <option value="">Kategorie setzen…</option>
      <option>Mechanik</option><option>Deko</option><option>Werkzeug</option>
      <option>Elektronik</option><option>Haushalt</option><option>Spielzeug</option>
    </select>
    <input type="text" class="input btn-sm" id="bulk-tags" placeholder="Tags hinzufügen (kommagetrennt)" style="width:220px">
    <button class="btn btn-primary btn-sm" id="bulk-apply" ${state.selected.size === 0 ? 'disabled' : ''}>
      Anwenden
    </button>
    <button class="btn btn-ghost btn-sm" id="bulk-export" ${state.selected.size === 0 ? 'disabled' : ''} title="Als ZIP exportieren">
      <i data-lucide="archive"></i> ZIP
    </button>
    <div class="bulk-divider"></div>
    <button class="btn btn-ghost btn-sm" id="bulk-select-all">Alle</button>
    <button class="btn btn-ghost btn-sm" id="bulk-deselect">Keine</button>`;

  bar.querySelector('#bulk-apply').addEventListener('click', applyBulkEdit);
  bar.querySelector('#bulk-export').addEventListener('click', exportZip);
  bar.querySelector('#bulk-select-all').addEventListener('click', () => {
    container.querySelectorAll('.gallery-card').forEach(c => state.selected.add(c.dataset.id));
    refreshCardSelection();
    renderBulkBar();
  });
  bar.querySelector('#bulk-deselect').addEventListener('click', () => {
    state.selected.clear();
    refreshCardSelection();
    renderBulkBar();
  });
}

function refreshCardSelection() {
  container.querySelectorAll('.gallery-card').forEach(card => {
    const sel = state.selected.has(card.dataset.id);
    card.classList.toggle('selected', sel);
    const cb = card.querySelector('.card-checkbox');
    if (cb) cb.innerHTML = sel ? '<i data-lucide="check"></i>' : '';
    if (sel) initIcons(cb);
  });
}

async function applyBulkEdit() {
  if (state.selected.size === 0) return;
  const material = document.getElementById('bulk-material').value;
  const category = document.getElementById('bulk-category').value;
  const tagsRaw = document.getElementById('bulk-tags').value.trim();
  const newTags = tagsRaw ? tagsRaw.split(',').map(t => t.trim()).filter(Boolean) : [];

  const patch = {};
  if (material) patch.material = material;
  if (category) patch.category = category;

  const btn = document.getElementById('bulk-apply');
  btn.disabled = true;
  btn.textContent = 'Lädt…';

  let done = 0;
  for (const id of state.selected) {
    try {
      // If adding tags, fetch existing first to merge
      if (newTags.length) {
        let existing = [];
        try {
          const meta = await api.get(`/api/stl/${id}/metadata`);
          existing = meta.tags || [];
        } catch {}
        const merged = [...new Set([...existing, ...newTags])];
        await api.put(`/api/stl/${id}/metadata`, { ...patch, tags: merged });
      } else if (Object.keys(patch).length) {
        await api.put(`/api/stl/${id}/metadata`, patch);
      }
      done++;
    } catch {}
  }

  toast(`${done} Dateien aktualisiert`, 'success');
  state.selected.clear();
  state.selectMode = false;
  container.querySelector('#btn-select')?.classList.remove('active');
  loadGallery();
}

async function exportZip() {
  if (state.selected.size === 0) return;
  const ids = [...state.selected];
  try {
    const res = await fetch('/api/stl/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, include_metadata: true }),
    });
    if (!res.ok) throw new Error(await res.text());
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stl-export.zip';
    a.click();
    URL.revokeObjectURL(url);
    toast(`${ids.length} Dateien exportiert`, 'success');
  } catch (e) {
    toast(`Export fehlgeschlagen: ${e.message}`, 'error');
  }
}

// ── Gallery Load ──────────────────────────────────────────────────────────────
async function loadGallery() {
  const content = document.getElementById('gallery-content');
  const pagination = document.getElementById('gallery-pagination');
  if (!content) return;

  content.innerHTML = '<div class="empty-state"><div class="spinner"></div></div>';

  try {
    const data = await api.get('/api/stl', {
      page: state.page, per_page: state.perPage,
      search: state.search, material: state.material,
      category: state.category, sort_by: state.sortBy, sort_dir: state.sortDir,
      collection_id: state.collectionId || '',
      tag: state.activeTags,
      favorites_only: state.favoritesOnly || '',
    });
    renderFilterChips();

    if (data.items.length === 0) {
      content.innerHTML = `<div class="empty-state"><i data-lucide="box"></i><p>Keine STL-Dateien gefunden</p></div>`;
      initIcons(content);
      if (pagination) pagination.innerHTML = '';
      renderBulkBar();
      return;
    }

    if (state.viewMode === 'grid') renderGrid(content, data.items);
    else renderList(content, data.items);

    renderPagination(pagination, data);
    renderBulkBar();
    initIcons(content);
  } catch (e) {
    content.innerHTML = `<div style="padding:24px;color:var(--danger)">Fehler: ${e.message}</div>`;
  }
}

// ── Hover Preview ─────────────────────────────────────────────────────────────
function disposePreview() {
  clearTimeout(previewTimer);
  previewTimer = null;
  if (!activePreview) return;
  cancelAnimationFrame(activePreview.animId);
  try { activePreview.renderer.dispose(); } catch {}
  activePreview.popover.remove();
  activePreview = null;
}

function showPreview(card, stlId) {
  disposePreview();

  const rect = card.getBoundingClientRect();
  const W = 256, H = 192;
  const spaceRight = window.innerWidth - rect.right - 12;
  const left = spaceRight >= W ? rect.right + 8 : rect.left - W - 8;
  const top = Math.max(8, Math.min(rect.top, window.innerHeight - H - 8));

  const popover = document.createElement('div');
  popover.className = 'hover-preview';
  popover.style.cssText = `left:${left}px;top:${top}px;width:${W}px;height:${H}px`;
  document.body.appendChild(popover);

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  canvas.style.cssText = 'width:100%;height:100%;display:block';
  popover.appendChild(canvas);

  let renderer, scene, camera, mesh;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setSize(W, H);
    renderer.setClearColor(0x0b0a08, 1);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 1e6);
    scene.add(new THREE.AmbientLight(0xffffff, 0.4));
    const dl = new THREE.DirectionalLight(0xffffff, 0.8);
    dl.position.set(1, 2, 1); scene.add(dl);
    camera.position.set(3, 2, 3);
    camera.lookAt(0, 0, 0);
  } catch (e) { popover.remove(); return; }

  let angle = 0;
  const preview = { popover, renderer, animId: null };
  activePreview = preview;

  function animate() {
    if (activePreview !== preview) return;
    preview.animId = requestAnimationFrame(animate);
    angle += 0.012;
    camera.position.x = Math.cos(angle) * 3;
    camera.position.z = Math.sin(angle) * 3;
    camera.position.y = 1.8;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }
  animate();

  requestAnimationFrame(() => popover.classList.add('visible'));

  fetch(`/api/stl/${stlId}/download`)
    .then(r => r.arrayBuffer())
    .then(buf => {
      if (activePreview !== preview) return;
      const geo = new STLLoader().parse(buf);
      geo.computeBoundingBox();
      const c = new THREE.Vector3(); geo.boundingBox.getCenter(c);
      geo.translate(-c.x, -c.y, -c.z);
      const s = new THREE.Vector3(); geo.boundingBox.getSize(s);
      const scale = 2 / Math.max(s.x, s.y, s.z);
      geo.scale(scale, scale, scale);
      mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xa0aabb }));
      scene.add(mesh);
    }).catch(() => {});
}

// ── Grid Render ───────────────────────────────────────────────────────────────
function renderGrid(container, items) {
  container.innerHTML = `<div class="gallery-grid">${items.map(cardHTML).join('')}</div>`;

  container.querySelectorAll('.gallery-card').forEach(card => {
    const id = card.dataset.id;

    if (state.selectMode) {
      card.addEventListener('click', e => {
        if (e.target.closest('.card-action-btn')) return;
        if (state.selected.has(id)) state.selected.delete(id);
        else state.selected.add(id);
        card.classList.toggle('selected', state.selected.has(id));
        const cb = card.querySelector('.card-checkbox');
        cb.innerHTML = state.selected.has(id) ? '<i data-lucide="check"></i>' : '';
        if (state.selected.has(id)) initIcons(cb);
        renderBulkBar();
      });
    } else {
      // Hover preview
      card.addEventListener('mouseenter', () => {
        previewTimer = setTimeout(() => showPreview(card, id), 600);
      });
      card.addEventListener('mouseleave', () => {
        clearTimeout(previewTimer);
        disposePreview();
      });

      card.addEventListener('click', e => {
        if (e.target.closest('.card-action-btn')) return;
        disposePreview();
        location.hash = `#/stl/${id}`;
      });
    }

    card.querySelector('.star-btn')?.addEventListener('click', async e => {
      e.stopPropagation();
      const btn = e.currentTarget;
      const newVal = btn.dataset.id === id && !btn.classList.contains('active');
      btn.classList.toggle('active', newVal);
      card.dataset.favorite = newVal ? '1' : '0';
      try { await api.patch(`/api/stl/${id}/favorite`, { is_favorite: newVal }); }
      catch { btn.classList.toggle('active', !newVal); }
    });
    card.querySelector('.action-download')?.addEventListener('click', e => {
      e.stopPropagation(); downloadFile(id, card.dataset.name);
    });
    card.querySelector('.action-delete')?.addEventListener('click', e => {
      e.stopPropagation(); deleteFile(id, card.dataset.name);
    });
  });
}

function cardHTML(item) {
  const name = item.metadata_?.display_name || item.filename;
  const tags = parseTags(item.metadata_?.tags);
  const isSelected = state.selected.has(item.id);
  return `
    <div class="gallery-card${isSelected ? ' selected' : ''}" data-id="${item.id}" data-name="${item.filename}" data-favorite="${item.is_favorite ? '1' : '0'}">
      <img class="card-thumb" src="/api/stl/${item.id}/thumbnail" alt="${name}" loading="lazy">
      ${state.selectMode ? `<div class="card-checkbox">${isSelected ? '<i data-lucide="check"></i>' : ''}</div>` : ''}
      ${!state.selectMode ? `<button class="star-btn card-action-btn${item.is_favorite ? ' active' : ''}" data-id="${item.id}" title="Favorit"><i data-lucide="star"></i></button>` : ''}
      <div class="card-info">
        <div class="card-name" title="${name}">${name}</div>
        <div class="card-meta">${formatBytes(item.file_size_bytes)}${item.volume_cm3 ? ` · ${item.volume_cm3} cm³` : ''}</div>
        ${tags.length ? `<div style="margin-top:4px">${tags.slice(0, 3).map(t => `<span class="tag">${t}</span>`).join('')}</div>` : ''}
      </div>
      ${!state.selectMode ? `
      <div class="card-actions">
        <button class="card-action-btn action-download"><i data-lucide="download"></i></button>
        <button class="card-action-btn danger action-delete"><i data-lucide="trash-2"></i></button>
      </div>` : ''}
    </div>`;
}

// ── List Render ───────────────────────────────────────────────────────────────
function renderList(container, items) {
  const rows = items.map(item => {
    const name = item.metadata_?.display_name || item.filename;
    const tags = parseTags(item.metadata_?.tags);
    return `
      <tr class="list-row" data-id="${item.id}" data-name="${item.filename}" style="cursor:pointer">
        <td><img class="list-thumb" src="/api/stl/${item.id}/thumbnail" alt=""></td>
        <td>${name}</td>
        <td>${tags.slice(0, 3).map(t => `<span class="tag">${t}</span>`).join('') || '—'}</td>
        <td>${item.metadata_?.material || '—'}</td>
        <td class="mono">${formatBytes(item.file_size_bytes)}</td>
        <td class="mono">${item.volume_cm3 ? item.volume_cm3 + ' cm³' : '—'}</td>
        <td>${formatDate(item.uploaded_at)}</td>
        <td>
          <button class="btn btn-ghost btn-sm action-download" data-id="${item.id}" data-name="${item.filename}"><i data-lucide="download"></i></button>
          <button class="btn btn-danger btn-sm action-delete" data-id="${item.id}" data-name="${item.filename}"><i data-lucide="trash-2"></i></button>
        </td>
      </tr>`;
  }).join('');

  container.innerHTML = `
    <div class="gallery-list">
      <table>
        <thead><tr>
          <th>Thumb</th><th>Name</th><th>Tags</th><th>Material</th>
          <th>Größe</th><th>Volumen</th><th>Datum</th><th>Aktionen</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;

  container.querySelectorAll('.list-row').forEach(row => {
    row.addEventListener('click', e => {
      if (e.target.closest('button')) return;
      location.hash = `#/stl/${row.dataset.id}`;
    });
  });
  container.querySelectorAll('.action-download').forEach(btn =>
    btn.addEventListener('click', e => { e.stopPropagation(); downloadFile(btn.dataset.id, btn.dataset.name); }));
  container.querySelectorAll('.action-delete').forEach(btn =>
    btn.addEventListener('click', e => { e.stopPropagation(); deleteFile(btn.dataset.id, btn.dataset.name); }));
}

// ── Pagination ────────────────────────────────────────────────────────────────
function renderPagination(el, data) {
  const totalPages = Math.ceil(data.total / data.per_page);
  if (totalPages <= 1) { el.innerHTML = ''; return; }
  el.innerHTML = `
    <button class="btn btn-ghost btn-sm" id="pg-prev" ${state.page <= 1 ? 'disabled' : ''}><i data-lucide="chevron-left"></i></button>
    <span>Seite ${state.page} / ${totalPages} · ${data.total} Dateien</span>
    <button class="btn btn-ghost btn-sm" id="pg-next" ${state.page >= totalPages ? 'disabled' : ''}><i data-lucide="chevron-right"></i></button>`;
  initIcons(el);
  el.querySelector('#pg-prev')?.addEventListener('click', () => { state.page--; loadGallery(); });
  el.querySelector('#pg-next')?.addEventListener('click', () => { state.page++; loadGallery(); });
}

// ── Actions ───────────────────────────────────────────────────────────────────
function downloadFile(id, name) {
  const a = document.createElement('a');
  a.href = `/api/stl/${id}/download`;
  a.download = name;
  a.click();
}

async function deleteFile(id, name) {
  if (!confirm(`"${name}" wirklich löschen?`)) return;
  try {
    await api.delete(`/api/stl/${id}`);
    toast(`"${name}" gelöscht`, 'success');
    document.dispatchEvent(new CustomEvent('stl:deleted'));
    loadGallery();
  } catch (e) {
    toast(`Löschen fehlgeschlagen: ${e.message}`, 'error');
  }
}

function parseTags(tagsStr) {
  if (Array.isArray(tagsStr)) return tagsStr;
  if (!tagsStr) return [];
  try { return JSON.parse(tagsStr); } catch { return []; }
}
