import { api, toast, formatBytes, formatDate, initIcons, loadCollectionsSidebar } from '../app.js';

export async function renderMetadataForm(container, stl) {
  const meta = stl.metadata_ || {};
  const tags = Array.isArray(meta.tags) ? meta.tags : (meta.tags ? JSON.parse(meta.tags) : []);

  let dirty = false;
  let currentTags = [...tags];

  function getFormData() {
    return {
      display_name: container.querySelector('#meta-display-name').value.trim() || null,
      description: container.querySelector('#meta-description').value.trim() || null,
      category: container.querySelector('#meta-category').value || null,
      material: container.querySelector('#meta-material').value || null,
      color: container.querySelector('#meta-color').value.trim() || null,
      layer_height_mm: parseFloat(container.querySelector('#meta-layer-height').value) || null,
      infill_percent: parseInt(container.querySelector('#meta-infill').value) || null,
      supports_needed: container.querySelector('#meta-supports').checked,
      estimated_print_time_min: parseInt(container.querySelector('#meta-print-time').value) || null,
      estimated_weight_g: parseFloat(container.querySelector('#meta-weight').value) || null,
      estimated_filament_m: parseFloat(container.querySelector('#meta-filament').value) || null,
      notes: container.querySelector('#meta-notes').value.trim() || null,
      tags: currentTags,
    };
  }

  container.innerHTML = `
    <div class="meta-section">
      <div class="meta-section-title">Datei-Info</div>
      <div class="info-row"><span class="info-label">Dreiecke</span><span class="info-value">${stl.triangle_count?.toLocaleString() ?? '—'}</span></div>
      <div class="info-row"><span class="info-label">Volumen</span><span class="info-value">${stl.volume_cm3 != null ? stl.volume_cm3 + ' cm³' : '—'}</span></div>
      <div class="info-row"><span class="info-label">Bounding Box</span><span class="info-value">
        ${stl.bbox_x_mm != null ? `${stl.bbox_x_mm} × ${stl.bbox_y_mm} × ${stl.bbox_z_mm} mm` : '—'}</span></div>
      <div class="info-row"><span class="info-label">Dateigröße</span><span class="info-value">${formatBytes(stl.file_size_bytes)}</span></div>
      <div class="info-row"><span class="info-label">Hochgeladen</span><span class="info-value">${formatDate(stl.uploaded_at)}</span></div>
      <div class="info-row"><span class="info-label">SHA-256</span><span class="info-value mono" style="font-size:10px;word-break:break-all">${stl.sha256_hash}</span></div>
    </div>

    <div class="meta-section" style="flex:1;overflow-y:auto">
      <div class="meta-section-title">Metadaten</div>

      <div class="form-group">
        <label class="form-label" for="meta-display-name">Anzeigename</label>
        <input type="text" id="meta-display-name" class="form-control input" value="${meta.display_name || ''}">
      </div>
      <div class="form-group">
        <label class="form-label" for="meta-description">Beschreibung</label>
        <textarea id="meta-description" class="form-control">${meta.description || ''}</textarea>
      </div>
      <div class="form-group">
        <label class="form-label">Tags</label>
        <div class="tag-input-wrap" id="tag-input-wrap">
          ${currentTags.map(t => tagChipHTML(t)).join('')}
          <input type="text" class="tag-input-field" id="tag-input" placeholder="Tag eingeben, Enter drücken">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="meta-category">Kategorie</label>
          <select id="meta-category" class="form-control">
            <option value="">—</option>
            ${['Mechanik','Deko','Werkzeug','Elektronik','Haushalt','Spielzeug'].map(c =>
              `<option ${meta.category === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="meta-material">Material</label>
          <select id="meta-material" class="form-control">
            <option value="">—</option>
            ${['PLA','PETG','ABS','TPU','ASA','Resin'].map(m =>
              `<option ${meta.material === m ? 'selected' : ''}>${m}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="meta-color">Farbe</label>
          <input type="text" id="meta-color" class="form-control input" value="${meta.color || ''}">
        </div>
        <div class="form-group">
          <label class="form-label" for="meta-layer-height">Layer-Höhe (mm)</label>
          <input type="number" id="meta-layer-height" class="form-control input" value="${meta.layer_height_mm || ''}" step="0.05" min="0">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="meta-infill">Infill (%)</label>
          <input type="number" id="meta-infill" class="form-control input" value="${meta.infill_percent || ''}" min="0" max="100">
        </div>
        <div class="form-group" style="display:flex;align-items:flex-end;padding-bottom:4px">
          <label class="checkbox-label">
            <input type="checkbox" id="meta-supports" ${meta.supports_needed ? 'checked' : ''}>
            Supports nötig
          </label>
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label" for="meta-print-time">Druckzeit (min)</label>
          <input type="number" id="meta-print-time" class="form-control input" value="${meta.estimated_print_time_min || ''}" min="0">
        </div>
        <div class="form-group">
          <label class="form-label" for="meta-weight">Gewicht (g)</label>
          <input type="number" id="meta-weight" class="form-control input" value="${meta.estimated_weight_g || ''}" step="0.1" min="0">
        </div>
      </div>
      <div class="form-group">
        <label class="form-label" for="meta-filament">Filament (m)</label>
        <input type="number" id="meta-filament" class="form-control input" value="${meta.estimated_filament_m || ''}" step="0.1" min="0" style="width:50%">
      </div>
      <div class="form-group">
        <label class="form-label" for="meta-notes">Notizen</label>
        <textarea id="meta-notes" class="form-control">${meta.notes || ''}</textarea>
      </div>
    </div>

    <div class="save-bar" id="save-bar" style="display:none">
      <button class="btn btn-ghost btn-sm" id="btn-discard">Verwerfen</button>
      <button class="btn btn-primary btn-sm" id="btn-save">Speichern</button>
    </div>

    <div class="meta-section">
      <div id="collections-section-container"></div>
    </div>`;

  initIcons(container);

  // Tag input
  const tagInput = container.querySelector('#tag-input');
  const tagWrap = container.querySelector('#tag-input-wrap');

  tagInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = tagInput.value.trim();
      if (val && !currentTags.includes(val)) {
        currentTags.push(val);
        tagInput.insertAdjacentHTML('beforebegin', tagChipHTML(val));
        initIcons(tagWrap);
        bindTagRemove(tagWrap);
        markDirty();
      }
      tagInput.value = '';
    }
    if (e.key === 'Backspace' && !tagInput.value && currentTags.length) {
      const last = currentTags.pop();
      tagWrap.querySelector(`.tag-removable[data-tag="${CSS.escape(last)}"]`)?.remove();
      markDirty();
    }
  });

  function bindTagRemove(wrap) {
    wrap.querySelectorAll('.tag-remove').forEach(btn => {
      btn.onclick = () => {
        const tag = btn.closest('.tag-removable').dataset.tag;
        currentTags = currentTags.filter(t => t !== tag);
        btn.closest('.tag-removable').remove();
        markDirty();
      };
    });
  }
  bindTagRemove(tagWrap);

  // Dirty tracking
  function markDirty() {
    if (!dirty) {
      dirty = true;
      container.querySelector('#save-bar').style.display = 'flex';
    }
  }

  container.querySelectorAll('input:not(#tag-input), select, textarea').forEach(el => {
    el.addEventListener('change', markDirty);
    el.addEventListener('input', markDirty);
  });

  container.querySelector('#btn-discard').addEventListener('click', async () => {
    dirty = false;
    await renderMetadataForm(container, stl);
  });

  container.querySelector('#btn-save').addEventListener('click', async () => {
    const data = getFormData();
    try {
      if (meta.id) {
        await api.patch(`/api/stl/${stl.id}/metadata`, data);
      } else {
        await api.put(`/api/stl/${stl.id}/metadata`, data);
      }
      toast('Metadaten gespeichert', 'success');
      dirty = false;
      container.querySelector('#save-bar').style.display = 'none';
      // Refresh local meta ref
      Object.assign(meta, data);
    } catch (e) {
      toast(`Speichern fehlgeschlagen: ${e.message}`, 'error');
    }
  });

  // Collections
  await renderCollectionSection(container.querySelector('#collections-section-container'), stl.id);
}

async function renderCollectionSection(el, stlId) {
  if (!el) return;
  let collections = [], memberIds = [];
  try {
    [collections, memberIds] = await Promise.all([
      api.get('/api/collections'),
      api.get('/api/collections').then(cols =>
        Promise.all(cols.map(c =>
          api.get(`/api/collections/${c.id}/stl-ids`)
            .then(ids => ids.includes(stlId) ? c.id : null)
        ))
      ).then(results => results.filter(Boolean)),
    ]);
  } catch {}

  function render() {
    const memberSet = new Set(memberIds);
    el.innerHTML = `
      <div class="meta-section-title">Sammlungen</div>
      ${collections.length === 0
        ? '<p style="font-size:12px;color:var(--text-muted)">Noch keine Sammlungen erstellt.</p>'
        : collections.map(c => `
          <div style="display:flex;align-items:center;justify-content:space-between;padding:4px 0">
            <span style="font-size:13px;color:var(--text-primary)">${c.name}</span>
            <button class="btn btn-ghost btn-sm col-toggle" data-id="${c.id}" data-member="${memberSet.has(c.id) ? '1' : '0'}"
              style="padding:3px 8px;font-size:11px">
              ${memberSet.has(c.id) ? '− Entfernen' : '+ Hinzufügen'}
            </button>
          </div>`).join('')}`;

    el.querySelectorAll('.col-toggle').forEach(btn => {
      btn.addEventListener('click', async () => {
        const colId = btn.dataset.id;
        const isMember = btn.dataset.member === '1';
        try {
          if (isMember) {
            await api.delete(`/api/collections/${colId}/items/${stlId}`);
            memberIds = memberIds.filter(id => id !== colId);
          } else {
            await api.post(`/api/collections/${colId}/items`, { stl_id: stlId });
            memberIds.push(colId);
          }
          loadCollectionsSidebar();
          render();
        } catch (e) {
          toast(`Fehler: ${e.message}`, 'error');
        }
      });
    });
  }
  render();
}

function tagChipHTML(tag) {
  return `<span class="tag tag-removable" data-tag="${tag}">${tag}<button class="tag-remove" type="button">×</button></span>`;
}
