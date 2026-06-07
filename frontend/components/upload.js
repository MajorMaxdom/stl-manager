import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { api, toast } from '../app.js';

export async function generateThumbnail(stlId) {
  const SIZE = 512;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE, SIZE);
    renderer.setClearColor(0x0a0b0d, 1);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1e6);

    scene.add(new THREE.AmbientLight(0xffffff, 0.4));
    const dl1 = new THREE.DirectionalLight(0xffffff, 0.8);
    dl1.position.set(1, 2, 1);
    scene.add(dl1);
    const dl2 = new THREE.DirectionalLight(0x8899aa, 0.3);
    dl2.position.set(-1, -1, -0.5);
    scene.add(dl2);

    const res = await fetch(`/api/stl/${stlId}/download`);
    if (!res.ok) return;
    const buffer = await res.arrayBuffer();

    const loader = new STLLoader();
    const geo = loader.parse(buffer);
    geo.computeBoundingBox();

    const center = new THREE.Vector3();
    geo.boundingBox.getCenter(center);
    geo.translate(-center.x, -center.y, -center.z);

    const size = new THREE.Vector3();
    geo.boundingBox.getSize(size);
    const scale = 2 / Math.max(size.x, size.y, size.z);
    geo.scale(scale, scale, scale);

    const mat = new THREE.MeshStandardMaterial({ color: 0xa0aabb });
    scene.add(new THREE.Mesh(geo, mat));

    camera.position.set(2.5, 1.8, 2.5);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return;

    const fd = new FormData();
    fd.append('file', blob, `${stlId}.png`);
    await fetch(`/api/stl/${stlId}/thumbnail`, { method: 'POST', body: fd });

    geo.dispose();
    mat.dispose();
  } catch (e) {
    console.warn('Thumbnail generation failed:', e);
  } finally {
    if (renderer) renderer.dispose();
  }
}

const queue = new Map();

function addQueueItem(file) {
  const id = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const container = document.getElementById('upload-queue');
  const el = document.createElement('div');
  el.className = 'upload-item';
  el.innerHTML = `
    <div class="upload-item-header">
      <span class="upload-filename">${file.name}</span>
      <span class="upload-status">Warten…</span>
    </div>
    <div class="upload-progress"><div class="upload-progress-bar"></div></div>`;
  container.appendChild(el);
  return {
    id,
    el,
    bar: el.querySelector('.upload-progress-bar'),
    status: el.querySelector('.upload-status'),
  };
}

export async function uploadFile(file) {
  const { id, el, bar, status } = addQueueItem(file);

  const fd = new FormData();
  fd.append('files', file);

  try {
    status.textContent = 'Hochladen…';
    const result = await api.upload('/api/stl/upload', fd, p => {
      bar.style.width = `${Math.round(p * 100)}%`;
    });

    const item = result.results?.[0];
    if (item?.duplicate) {
      bar.style.width = '100%';
      bar.classList.add('error');
      status.textContent = 'Duplikat';
      toast(`${file.name}: bereits vorhanden`, 'warning');
    } else if (item?.success) {
      bar.style.width = '100%';
      bar.classList.add('done');
      status.textContent = 'Thumbnail…';
      document.dispatchEvent(new CustomEvent('stl:uploaded', { detail: { id: item.id } }));
      await generateThumbnail(item.id);
      status.textContent = 'Fertig';
      document.dispatchEvent(new CustomEvent('stl:uploaded', { detail: { id: item.id } }));
    } else {
      throw new Error(item?.error || 'Unbekannter Fehler');
    }
  } catch (e) {
    bar.style.width = '100%';
    bar.classList.add('error');
    status.textContent = 'Fehler';
    toast(`Upload fehlgeschlagen: ${file.name}`, 'error');
  }

  setTimeout(() => { el.remove(); queue.delete(id); }, 5000);
}

export function initUpload() {
  const overlay = document.getElementById('drop-overlay');
  let dragCount = 0;

  document.addEventListener('dragenter', e => {
    if ([...e.dataTransfer.items].some(i => i.kind === 'file')) {
      dragCount++;
      overlay.classList.add('active');
      if (window.lucide) window.lucide.createIcons({ nameAttr: 'data-lucide', elements: [overlay] });
    }
  });

  document.addEventListener('dragleave', () => {
    dragCount = Math.max(0, dragCount - 1);
    if (dragCount === 0) overlay.classList.remove('active');
  });

  document.addEventListener('dragover', e => e.preventDefault());

  document.addEventListener('drop', e => {
    e.preventDefault();
    dragCount = 0;
    overlay.classList.remove('active');
    const files = [...e.dataTransfer.files].filter(f => f.name.toLowerCase().endsWith('.stl'));
    files.forEach(uploadFile);
  });
}
