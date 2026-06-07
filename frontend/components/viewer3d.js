import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { api, toast, formatBytes, formatDate, initIcons } from '../app.js';
import { renderMetadataForm } from './metadata-form.js';

let renderer = null;
let animId = null;

export async function mount(container, { id }) {
  let stl;
  try {
    stl = await api.get(`/api/stl/${id}`);
  } catch (e) {
    container.innerHTML = `<div style="padding:24px;color:var(--danger)">Datei nicht gefunden.</div>`;
    return;
  }

  const name = stl.metadata_?.display_name || stl.filename;

  container.innerHTML = `
    <div class="detail-layout">
      <div class="viewer-col">
        <div class="viewer-toolbar">
          <button class="back-btn" id="viewer-back"><i data-lucide="arrow-left"></i> Zurück</button>
          <span class="viewer-title">${name}</span>
          <button class="btn btn-ghost btn-sm star-btn${stl.is_favorite ? ' active' : ''}" id="btn-star" title="Favorit">
            <i data-lucide="star"></i>
          </button>
          <button class="btn btn-ghost btn-sm" id="btn-wireframe" title="Wireframe">
            <i data-lucide="triangle"></i>
          </button>
          <button class="btn btn-ghost btn-sm" id="btn-reset" title="Kamera zurücksetzen">
            <i data-lucide="rotate-ccw"></i>
          </button>
          <button class="btn btn-ghost btn-sm" id="btn-screenshot" title="Screenshot">
            <i data-lucide="camera"></i>
          </button>
          <div class="viewer-color-pickers">
            <label class="color-swatch-wrap" title="Modell-Farbe">
              <span class="color-swatch-label">Modell</span>
              <input type="color" id="color-model" value="#c0c8d8">
            </label>
            <label class="color-swatch-wrap" title="Hintergrund">
              <span class="color-swatch-label">BG</span>
              <input type="color" id="color-bg" value="#0a0b0d">
            </label>
          </div>
        </div>
        <canvas id="viewer-canvas"></canvas>
      </div>
      <div class="meta-col" id="meta-col"></div>
    </div>`;

  initIcons(container);

  document.getElementById('viewer-back').addEventListener('click', () => history.back());

  // Star / favorite toggle
  let isFavorite = stl.is_favorite;
  const starBtn = document.getElementById('btn-star');
  starBtn.addEventListener('click', async () => {
    isFavorite = !isFavorite;
    starBtn.classList.toggle('active', isFavorite);
    try { await api.patch(`/api/stl/${id}/favorite`, { is_favorite: isFavorite }); }
    catch { isFavorite = !isFavorite; starBtn.classList.toggle('active', isFavorite); }
  });

  const metaCol = document.getElementById('meta-col');
  await renderMetadataForm(metaCol, stl);
  await renderSimilar(metaCol, id);

  const cleanupViewer = setupViewer(id, stl.filename);
  return cleanupViewer;
}

async function renderSimilar(metaCol, stlId) {
  let similar = [];
  try { similar = await api.get(`/api/stl/${stlId}/similar`); } catch { return; }
  if (!similar.length) return;

  const sec = document.createElement('div');
  sec.className = 'meta-section';
  sec.innerHTML = `
    <div class="meta-section-title">Ähnliche Modelle</div>
    <div class="similar-scroll">
      ${similar.map(s => {
        const n = s.metadata_?.display_name || s.filename;
        return `<div class="similar-card" data-id="${s.id}" title="${n}">
          <img src="/api/stl/${s.id}/thumbnail" alt="${n}">
          <span class="similar-name">${n}</span>
        </div>`;
      }).join('')}
    </div>`;
  metaCol.appendChild(sec);
  sec.querySelectorAll('.similar-card').forEach(card => {
    card.addEventListener('click', () => { location.hash = `#/stl/${card.dataset.id}`; });
  });
}

function setupViewer(stlId, filename) {
  const canvas = document.getElementById('viewer-canvas');
  if (!canvas) return;

  const viewerCol = canvas.closest('.viewer-col');
  const colW = viewerCol.clientWidth;
  const colH = viewerCol.clientHeight - viewerCol.querySelector('.viewer-toolbar').offsetHeight;

  const DEFAULT_MODEL_COLOR = '#c0c8d8';
  const DEFAULT_BG_COLOR = '#0a0b0d';

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(colW, colH);
  renderer.setClearColor(DEFAULT_BG_COLOR, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, colW / colH, 0.1, 100000);
  camera.position.set(100, 80, 100);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;

  // Improved lighting: bright ambient + key light + fill light + rim light
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const dl1 = new THREE.DirectionalLight(0xffffff, 1.1);
  dl1.position.set(1, 2, 1.5);
  scene.add(dl1);
  const dl2 = new THREE.DirectionalLight(0xaabbcc, 0.55);
  dl2.position.set(-2, 0.5, -1);
  scene.add(dl2);
  const dl3 = new THREE.DirectionalLight(0xffffff, 0.2);
  dl3.position.set(0, -1, 0.5);
  scene.add(dl3);

  const gridColor = 0x2a2d35;
  const grid = new THREE.GridHelper(200, 20, gridColor, gridColor);
  scene.add(grid);

  const mat = new THREE.MeshStandardMaterial({ color: DEFAULT_MODEL_COLOR, roughness: 0.45, metalness: 0.05 });
  let mesh = null;

  const loader = new STLLoader();
  loader.load(
    `/api/stl/${stlId}/download`,
    geo => {
      geo.computeBoundingBox();
      const box = geo.boundingBox;
      const center = new THREE.Vector3();
      box.getCenter(center);
      geo.translate(-center.x, -center.y, -center.z);

      const size = new THREE.Vector3();
      box.getSize(size);
      const maxDim = Math.max(size.x, size.y, size.z);
      const targetSize = 80;
      const scale = targetSize / maxDim;
      geo.scale(scale, scale, scale);

      const floorY = -(size.z * scale / 2);
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = -floorY;
      scene.add(mesh);

      camera.position.set(targetSize * 1.5, targetSize, targetSize * 1.5);
      camera.lookAt(0, 0, 0);
      controls.update();
    },
    null,
    err => { console.warn('STL load error:', err); }
  );

  function animate() {
    animId = requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  const resizeObserver = new ResizeObserver(() => {
    const w = viewerCol.clientWidth;
    const h = viewerCol.clientHeight - viewerCol.querySelector('.viewer-toolbar').offsetHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  resizeObserver.observe(viewerCol);

  document.getElementById('btn-wireframe').addEventListener('click', () => {
    mat.wireframe = !mat.wireframe;
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    controls.reset();
  });

  document.getElementById('btn-screenshot').addEventListener('click', () => {
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename.replace('.stl', '')}_screenshot.png`;
    a.click();
  });

  document.getElementById('color-model').addEventListener('input', e => {
    mat.color.set(e.target.value);
  });

  document.getElementById('color-bg').addEventListener('input', e => {
    renderer.setClearColor(e.target.value, 1);
  });

  return () => {
    resizeObserver.disconnect();
    if (animId) cancelAnimationFrame(animId);
    controls.dispose();
    renderer.dispose();
    renderer = null;
    animId = null;
  };
}

