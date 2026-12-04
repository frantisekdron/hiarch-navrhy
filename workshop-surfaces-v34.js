// The architectural shell is in world half-metres; the daylight bake stays on UV1.
const surfaceDirectory = new URL('./assets/v34/surfaces/', import.meta.url);

export async function loadWorkshopSurfaces(THREE, mobile) {
  const loader = new THREE.TextureLoader();
  async function load(name, tiled, data = false) {
    try {
      const map = await loader.loadAsync(new URL(name + (tiled && mobile ? '-mobile' : '') + '.webp', surfaceDirectory).href);
      map.name = name;
      map.flipY = false;
      map.colorSpace = data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      if (tiled) map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.anisotropy = mobile ? 2 : 6;
      return map;
    } catch {
      return null;
    }
  }
  const [brick, floor, wear, clearedWall] = await Promise.all([
    load('lime-brick', true), load('ground-concrete', true), load('floor-wear', false, true),
    new THREE.ImageLoader().loadAsync(new URL('cleared-pinwall.webp', surfaceDirectory).href).catch(()=>null)
  ]);
  return { brick, floor, wear, clearedWall };
}

function alignToMetres(THREE, mesh, widthMetres, heightMetres, flat) {
  const position = mesh.geometry.getAttribute('position');
  const normal = mesh.geometry.getAttribute('normal');
  const values = new Float32Array(position.count * 2);
  const vertex = new THREE.Vector3(), face = new THREE.Vector3();
  const normals = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    face.fromBufferAttribute(normal, i).applyNormalMatrix(normals);
    const horizontal = flat || Math.abs(face.y) > .7;
    let across = vertex.x, vertical = horizontal ? vertex.z : -vertex.y;
    if (!horizontal) {
      across = Math.abs(face.z) >= Math.abs(face.x)
        ? vertex.x * Math.sign(face.z) : -vertex.z * Math.sign(face.x);
    }
    values[i * 2] = across / (2 * widthMetres);
    values[i * 2 + 1] = vertical / (2 * heightMetres);
  }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(values, 2));
}

// The photographed relief maps are shared by multiple GLB finishes. Copy their
// transforms for the new metric UV0 without touching the salon or the atlas.
function alignDataMaps(material) {
  for (const key of ['normalMap', 'roughnessMap']) {
    if (!material[key]) continue;
    const map = material[key].clone();
    map.repeat.set(1, 1);
    map.offset.set(0, 0);
    map.updateMatrix();
    material[key] = map;
  }
}

function addSurfaceLayer(material, kind, fragment, uniforms = {}) {
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => previousKey + '|model-shop-34-' + kind;
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vWorkshopMetres;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nvWorkshopMetres = (modelMatrix * vec4(transformed, 1.0)).xyz * .5;'
    );
    const sampler = uniforms.uWear ? 'uniform sampler2D uWear;\n' : '';
    shader.fragmentShader = 'varying vec3 vWorkshopMetres;\n' + sampler + shader.fragmentShader.replace(
      '#include <map_fragment>', '#include <map_fragment>\n' + fragment
    );
  };
  material.needsUpdate = true;
}

const paintedBase = `
  // Washable lower wall paint has a brushed, irregular edge at 1.32 metres.
  float edge = 1.32 + .0022 * sin((vWorkshopMetres.x + vWorkshopMetres.z) * 11.4);
  float transition = max(.0035, fwidth(vWorkshopMetres.y));
  float kick = 1.0 - smoothstep(edge - transition, edge + transition, vWorkshopMetres.y);
  float toe = 1.0 - smoothstep(.035, .20, vWorkshopMetres.y);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(.50, .57, .51), kick);
  diffuseColor.rgb *= 1.0 - toe * .13;
`;

const floorMarks = `
  vec2 floorUv = (vWorkshopMetres.xz + vec2(8.0, 15.0)) / vec2(16.0, 30.0);
  vec3 wear = texture2D(uWear, floorUv).rgb;
  diffuseColor.rgb *= 1.0 - .61 * wear.r;
  diffuseColor.rgb += vec3(.18, .17, .14) * wear.g;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.77, .81, .81), wear.b);
`;

function restoreWallBounce(root, patch) {
  const atlas = root.getObjectByName('Baked_Brick')?.material.lightMap;
  if (!patch || !atlas?.image) return;
  // Only the UV1 footprint of the four dismantled picture frames and the three
  // signs. Feathered transparent margins preserve the columns and window shadows.
  const canvas = document.createElement('canvas');
  canvas.width = atlas.image.width;
  canvas.height = atlas.image.height;
  const context = canvas.getContext('2d');
  if (!context) return;
  const scale = canvas.width / 2048;
  context.drawImage(atlas.image, 0, 0);
  context.drawImage(patch, 513*scale, 938*scale, patch.width*scale, patch.height*scale);
  atlas.image = canvas;
  atlas.needsUpdate = true;
}

export function applyWorkshopSurfaces(THREE, root, maps = {}) {
  restoreWallBounce(root, maps.clearedWall);
  const seen = new Set();
  root.updateWorldMatrix(true, true);
  root.traverse(mesh => {
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const material = mesh.material;
    const brick = /^(Baked_Brick|Baked_FrontBrick|Hall_ReclaimedBrick)$/.test(mesh.name);
    const floor = mesh.name === 'Baked_Floor';
    if ((brick && maps.brick) || (floor && maps.floor))
      alignToMetres(THREE, mesh, brick ? 1.40 : 2.15, brick ? 1.04 : 2.15, floor);
    if (seen.has(material)) return;
    if (brick) {
      if (maps.brick) {
        material.map = maps.brick;
        alignDataMaps(material);
      }
      material.color.set(maps.brick ? 0xffffff : 0xd0cfc2);
      material.roughness = 1;
      material.normalScale.setScalar(.56);
      material.envMapIntensity = .35;
      addSurfaceLayer(material, 'wall', paintedBase);
    } else if (floor) {
      if (maps.floor) {
        material.map = maps.floor;
        alignDataMaps(material);
      }
      material.color.setHex(0xffffff);
      material.roughnessMap = null;
      material.metalnessMap = null;
      material.metalness = 0;
      material.roughness = .96;
      material.envMapIntensity = .24;
      material.normalScale.setScalar(.31);
      if (maps.wear) addSurfaceLayer(material, 'floor', floorMarks, { uWear: {value: maps.wear} });
    } else if (mesh.name === 'Baked_Roof') {
      // Aged boards stay visible between the steel trusses even in oblique light.
      addSurfaceLayer(material, 'roof', `
        float grain = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.105,.111,.101) + grain * vec3(.74,.73,.68), .70);
      `);
      material.roughness = .95;
      material.envMapIntensity = .40;
    } else if (/^Hall_(IronBlack|SteelEdge)$/.test(mesh.name)) {
      material.color.setHex(mesh.name === 'Hall_IronBlack' ? 0x495251 : 0x595f59);
      material.metalness = .26;
      material.roughness = .71;
      material.envMapIntensity = .46;
      if (material.isMeshPhysicalMaterial) material.anisotropy = .08;
    } else return;
    seen.add(material);
    material.needsUpdate = true;
  });
}
