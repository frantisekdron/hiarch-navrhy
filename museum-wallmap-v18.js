import { mergeGeometries } from './assets/vendor/BufferGeometryUtils.js';
import { PICK_LAYER } from './museum-performance-v28.js?v=35.0';

function makeLabelBatch(THREE, labels, labelTexture) {
  const pad = 4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(...labels.map(label => label.pixels[0])) + pad * 2;
  canvas.height = labels.reduce((height, label) => height + label.pixels[1] + pad, pad);
  const context = canvas.getContext('2d');
  const geometries = [];
  let y = pad, anisotropy = 1;

  for (const { lines, size, position, color, pixels } of labels) {
    const [width, height] = pixels;
    const source = labelTexture(lines, { width, height, color });
    context.drawImage(source.image, pad, y);
    anisotropy = Math.max(anisotropy, source.anisotropy);
    source.dispose();

    const geometry = new THREE.PlaneGeometry(...size).translate(...position);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (pad + width * uv.getX(i)) / canvas.width,
        1 - (y + height * (1 - uv.getY(i))) / canvas.height);
    }
    geometries.push(geometry);
    y += height + pad;
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  const geometry = mergeGeometries(geometries);
  geometries.forEach(plane => plane.dispose());
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    toneMapped: false, forceSinglePass: true
  }));
  mesh.name = 'Atlas typography';
  mesh.renderOrder = 5;
  mesh.raycast = () => {};
  return mesh;
}

// All map points represent municipalities. Each project still has a separate
// pick target at the position used by its accessible HTML map button.
export function addWallMap({ THREE, scene, geo, projects, pickables, labelTexture }) {
  if (!THREE || !scene || !Array.isArray(projects) || typeof labelTexture !== 'function') {
    throw new TypeError('addWallMap requires THREE, scene, projects and labelTexture');
  }
  const group = new THREE.Group();
  group.name = 'HiARCH wall atlas';
  group.position.set(9.25, 3.3, 12);
  group.rotation.y = -Math.PI / 2;
  group.userData.wallMap = true;
  scene.add(group);

  const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .9, metalness: 0, ...extra });
  const panels = [];
  const tint = new THREE.Color();
  function addPanel(size, position, color) {
    const geometry = new THREE.BoxGeometry(...size).translate(...position);
    tint.set(color);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let offset = 0; offset < colors.length; offset += 3) tint.toArray(colors, offset);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    panels.push(geometry);
  }
  addPanel([7.5, 4.6, .12], [0, 0, 0], 0x343e36);
  addPanel([7.32, 4.42, .025], [0, 0, .072], 0xe9e7db);
  addPanel([3.54, 2.55, .015], [-1.83, .05, .09], 0xdce2d5);
  addPanel([.018, 3.67, .02], [-.07, -.15, .101], 0xa5aa97);

  const labels = [
    { lines: ['ATLAS MÍST'], size: [2.15, .38], position: [-2.45, 1.88, .105], color: '#35463b', pixels: [512, 96] },
    { lines: ['PROJEKTY'], size: [2.06, .36], position: [1.66, 1.88, .105], color: '#35463b', pixels: [512, 96] },
    { lines: ['BODY NA ÚROVNI OBCÍ'], size: [2.84, .25], position: [-1.82, -1.88, .105], color: '#617464', pixels: [512, 80] }
  ];
  const pins = [];
  const rowSize = [3.27, .355, .015];
  const hitGeometry = new THREE.BoxGeometry(...rowSize).translate(-.06, 0, -rowSize[2] / 2);
  const hitMaterial = new THREE.MeshBasicMaterial();
  projects.slice(0, 8).forEach((project, index) => {
    const y = 1.43 - index * .415;
    addPanel(rowSize, [1.77, y, .112], index % 2 ? 0xf0f0e7 : 0xf8f8ee);
    addPanel([.038, .29, .018], [.22, y, .127], 0xd9ad6f);
    const label = {
      lines: [project.name || project.id, project.city || ''],
      size: [2.84, .31], position: [1.83, y, .134], color: '#33443a', pixels: [768, 128]
    };
    labels.push(label);

    const hit = new THREE.Mesh(hitGeometry, hitMaterial);
    hit.name = `Wall map project: ${label.lines[0]}`;
    hit.position.set(...label.position);
    hit.userData.projectId = project.id;
    hit.layers.set(PICK_LAYER);
    group.add(hit);
    pins.push({ id: project.id, object: hit });
    if (Array.isArray(pickables)) pickables.push(hit);
  });

  const boardGeometry = mergeGeometries(panels);
  panels.forEach(panel => panel.dispose());
  const board = new THREE.Mesh(boardGeometry, material(0xffffff, { vertexColors: true }));
  board.name = 'Atlas board and project rows';
  board.castShadow = board.receiveShadow = true;
  group.add(board, makeLabelBatch(THREE, labels, labelTexture));

  const projectToMap = ([lon, lat]) => new THREE.Vector2(-1.83 + (lon - 15.55) * .64 * .72, .11 + (lat - 49.85) * .72);
  const features = geo?.type === 'FeatureCollection' ? geo.features : geo?.type === 'Feature' ? [geo] : [];
  const land = material(0xa8bba5);
  const outlineMaterial = new THREE.LineBasicMaterial({ color: 0xeef5e7, transparent: true, opacity: .85 });
  for (const feature of features) {
    const geometry = feature.geometry;
    const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
    for (const rings of polygons) {
      if (!rings?.length) continue;
      const shape = new THREE.Shape(rings[0].map(projectToMap));
      for (const hole of rings.slice(1)) shape.holes.push(new THREE.Path(hole.map(projectToMap)));
      const map = new THREE.Mesh(new THREE.ShapeGeometry(shape), land);
      map.position.z = .112;
      map.receiveShadow = true;
      group.add(map);
      for (const ring of rings) {
        const points = ring.map(point => {
          const { x, y } = projectToMap(point);
          return new THREE.Vector3(x, y, .118);
        });
        group.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), outlineMaterial));
      }
    }
  }

  const municipalities = new Map();
  for (const project of projects) {
    if (!Array.isArray(project.coordinates) || project.coordinates.length < 2) continue;
    const key = project.city || project.coordinates.join(',');
    if (!municipalities.has(key)) municipalities.set(key, projectToMap(project.coordinates));
  }
  if (municipalities.size) {
    const rings = new THREE.InstancedMesh(new THREE.RingGeometry(.029, .042, 24),
      new THREE.MeshBasicMaterial({ color: 0xf0ead9, side: THREE.DoubleSide }), municipalities.size);
    const points = new THREE.InstancedMesh(new THREE.CircleGeometry(.018, 20),
      material(0x7c967f, { emissive: 0x375b42, emissiveIntensity: .24 }), municipalities.size);
    const matrix = new THREE.Matrix4();
    let index = 0;
    for (const { x, y } of municipalities.values()) {
      rings.setMatrixAt(index, matrix.makeTranslation(x, y, .128));
      points.setMatrixAt(index, matrix.makeTranslation(x, y, .13));
      index++;
    }
    group.add(rings, points);
  }

  group.updateMatrixWorld(true);
  return { group, pins, lookFrom: [1.2, 3.6, 11], lookAt: [9.25, 3.3, 12] };
}
