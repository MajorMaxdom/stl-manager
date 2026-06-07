/* Thumbnail Web Worker — Three.js UMD + inline STL parser + OffscreenCanvas */
importScripts('https://cdn.jsdelivr.net/npm/three@0.168.0/build/three.min.js');

function parseSTL(buffer) {
  if (!(buffer instanceof ArrayBuffer)) {
    const enc = new TextEncoder();
    buffer = enc.encode(buffer).buffer;
  }

  const isBinary = (function() {
    const dv = new DataView(buffer);
    if (buffer.byteLength < 84) return false;
    const faces = dv.getUint32(80, true);
    return buffer.byteLength === 80 + 4 + faces * 50;
  })();

  const geo = new THREE.BufferGeometry();

  if (isBinary) {
    const dv = new DataView(buffer);
    const faces = dv.getUint32(80, true);
    const verts = new Float32Array(faces * 9);
    const norms = new Float32Array(faces * 9);

    for (let i = 0; i < faces; i++) {
      const base = 84 + i * 50;
      const nx = dv.getFloat32(base,      true);
      const ny = dv.getFloat32(base +  4, true);
      const nz = dv.getFloat32(base +  8, true);
      for (let j = 0; j < 3; j++) {
        const vo = base + 12 + j * 12;
        const vi = i * 9 + j * 3;
        verts[vi]     = dv.getFloat32(vo,     true);
        verts[vi + 1] = dv.getFloat32(vo + 4, true);
        verts[vi + 2] = dv.getFloat32(vo + 8, true);
        norms[vi] = nx; norms[vi + 1] = ny; norms[vi + 2] = nz;
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setAttribute('normal',   new THREE.BufferAttribute(norms, 3));
  } else {
    const text = new TextDecoder().decode(buffer);
    const verts = [];
    const norms = [];
    const faceRe = /facet normal\s+([\d.eE+\-]+)\s+([\d.eE+\-]+)\s+([\d.eE+\-]+)[\s\S]*?vertex\s+([\d.eE+\-]+)\s+([\d.eE+\-]+)\s+([\d.eE+\-]+)\s+vertex\s+([\d.eE+\-]+)\s+([\d.eE+\-]+)\s+([\d.eE+\-]+)\s+vertex\s+([\d.eE+\-]+)\s+([\d.eE+\-]+)\s+([\d.eE+\-]+)/g;
    let m;
    while ((m = faceRe.exec(text)) !== null) {
      const nx = +m[1], ny = +m[2], nz = +m[3];
      for (let i = 0; i < 3; i++) {
        verts.push(+m[4 + i*3], +m[5 + i*3], +m[6 + i*3]);
        norms.push(nx, ny, nz);
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    geo.setAttribute('normal',   new THREE.BufferAttribute(new Float32Array(norms), 3));
  }

  return geo;
}

const SIZE = 512;

self.onmessage = async function(e) {
  const { stlId, arrayBuffer } = e.data;
  try {
    const canvas = new OffscreenCanvas(SIZE, SIZE);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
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

    const geo = parseSTL(arrayBuffer);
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

    const blob = await canvas.convertToBlob({ type: 'image/png' });
    self.postMessage({ stlId, blob });

    renderer.dispose();
    geo.dispose();
    mat.dispose();
  } catch (err) {
    self.postMessage({ stlId, error: true, message: err.message });
  }
};
