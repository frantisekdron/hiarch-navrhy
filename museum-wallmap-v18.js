import { mergeGeometries } from './assets/vendor/BufferGeometryUtils.js';
import { PICK_LAYER } from './museum-performance-v28.js?v=35.0';

const atlasImage = new URL('./assets/v41/atlas-mist.webp', import.meta.url);
const atlasOrder = ['wurmova', 'selska84', 'transped', 'bystrc', 'nebovidy', 'ivancice', 'hustopece', 'koupelni'];
const printWidth = 7.32, printHeight = 4.42;
const printDepth = .103;
const pixelsPerUnit = 300;

// The rectangles are shared with the authored print layout, in pixels.
function cardRect(index) {
  return [876 + index % 2 * 641, 353 + Math.floor(index / 2) * 228, 610, 196];
}

function makeBacking(THREE) {
  const parts = [
    {size:[7.50, 4.60, .12], z:0, color:0x343d33},
    {size:[7.43, 4.53, .028], z:.068, color:0x9b7b45},
    {size:[7.35, 4.45, .020], z:.089, color:0xd9c298}
  ].map(({size, z, color}) => {
    const part = new THREE.BoxGeometry(...size).translate(0, 0, z);
    const tint = new THREE.Color(color);
    const colors = new Float32Array(part.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return part;
  });
  const backing = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .74, metalness: .17
  }));
  parts.forEach(part => part.dispose());
  backing.name = 'Atlas backing and brass edge';
  backing.castShadow = backing.receiveShadow = true;
  return backing;
}

function fallbackPrint(THREE, projects) {
  const canvas = document.createElement('canvas');
  canvas.width = printWidth * pixelsPerUnit;
  canvas.height = printHeight * pixelsPerUnit;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f1eadb';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#344235';
  ctx.fillRect(53, 53, canvas.width - 106, 197);
  ctx.fillStyle = '#f9f4e8';
  ctx.font = 'bold 113px sans-serif';
  ctx.fillText('ATLAS MÍST', 95, 188);
  for (const project of projects) {
    const index = atlasOrder.indexOf(project.id);
    if (index < 0) continue;
    const [x, y, width, height] = cardRect(index);
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = '#232e26';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(project.name || project.id, x + 24, y + 75, width - 48);
    ctx.font = '27px sans-serif';
    ctx.fillText(project.city || '', x + 24, y + 153);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export function addWallMap({ THREE, scene, projects, pickables, requestRender = () => {} }) {
  if (!THREE || !scene || !Array.isArray(projects)) {
    throw new TypeError('addWallMap requires THREE, scene and projects');
  }
  const group = new THREE.Group();
  group.name = 'HiARCH wall atlas';
  group.position.set(9.25, 3.3, 12);
  group.rotation.y = -Math.PI / 2;
  group.userData.wallMap = true;
  scene.add(group);

  const cover = new THREE.Mesh(new THREE.PlaneGeometry(printWidth, printHeight),
    new THREE.MeshBasicMaterial({ color:0xf1eadb, toneMapped:false }));
  cover.name = 'Atlas míst · photographic print';
  cover.position.z = printDepth;
  group.add(makeBacking(THREE), cover);

  function installPrint(map) {
    cover.material.map = map;
    cover.material.needsUpdate = true;
    requestRender();
  }
  cover.material.color.setHex(0xffffff);
  // One decoded image covers the map, typesetting and all eight photographs.
  new THREE.TextureLoader().load(atlasImage.href, map => {
    // The full-size interactive atlas opens separately. Preserve the authored
    // coordinates of the hit areas while keeping the wall print at reading size.
    const paper=document.createElement('canvas');
    paper.width=1464;paper.height=884;
    const context=paper.getContext('2d');
    if(context){
      context.imageSmoothingQuality='high';
      context.drawImage(map.image,0,0,paper.width,paper.height);
      map.image=paper;
    }
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    installPrint(map);
  }, undefined, () => installPrint(fallbackPrint(THREE, projects)));

  const pins = [];
  const hitMaterial = new THREE.MeshBasicMaterial();
  for (const project of projects) {
    const index = atlasOrder.indexOf(project.id);
    if (index < 0) continue;
    const [x, y, width, height] = cardRect(index);
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(width / pixelsPerUnit, height / pixelsPerUnit, .012), hitMaterial
    );
    hit.name = 'Wall map project: ' + (project.name || project.id);
    hit.position.set((x + width / 2) / pixelsPerUnit - printWidth / 2,
      printHeight / 2 - (y + height / 2) / pixelsPerUnit, printDepth + .014);
    hit.userData.projectId = project.id;
    hit.layers.set(PICK_LAYER);
    group.add(hit);
    pins.push({ id:project.id, object:hit });
    if (Array.isArray(pickables)) pickables.push(hit);
  }

  group.updateMatrixWorld(true);
  return { group, pins, lookFrom:[1.2, 3.6, 11], lookAt:[9.25, 3.3, 12] };
}
