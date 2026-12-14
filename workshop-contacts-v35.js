// Receiver-space ambient contact for the model and its site works. Each image
// covers exactly its own worktop and is baked after the installed yaw and offset.
export function createWorkshopContacts(THREE, tables, requestRender) {
  const folder = new URL('./assets/v35/contact/', import.meta.url);
  const loader = new THREE.TextureLoader();
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const installed = new Map();
  let strength = .34, pending = null;

  function update(table) {
    const mesh = installed.get(table);
    if (mesh) mesh.visible = !table.model.userData.loading;
  }

  function setStrength(value) {
    strength = THREE.MathUtils.clamp(value, 0, 1);
    for (const mesh of installed.values()) mesh.material.opacity = strength;
  }

  async function receive(table) {
    const id = table.group.userData.projectId;
    let map;
    try {
      map = await loader.loadAsync(new URL(id + '.webp', folder).href);
    } catch {
      // The physical lights still cast shadows when a supplementary map is unavailable.
      return;
    }
    map.colorSpace = THREE.NoColorSpace;
    map.format = THREE.RedFormat;
    map.unpackAlignment = 1;
    map.anisotropy = 4;
    const material = new THREE.MeshBasicMaterial({
      color: 0x27241f, alphaMap: map, transparent: true, opacity: strength,
      depthWrite: false, toneMapped: false
    });
    // Eight grey masks. Red-only storage is sufficient at full resolution.
    material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <alphamap_fragment>',
        'diffuseColor.a *= texture2D(alphaMap,vAlphaMapUv).r;');
    };
    material.customProgramCacheKey=()=>'workshop-contact-r8';
    const mesh = new THREE.Mesh(plane, material);
    mesh.name = 'Kontaktní stín · ' + id;
    mesh.scale.set(table.width, 1, table.depth);
    mesh.position.y = table.surfaceY + .001;
    mesh.raycast = () => {};
    table.group.add(mesh);
    installed.set(table, mesh);
    update(table);
    requestRender();
  }

  function load() {
    if (!pending) pending = Promise.all(tables.map(receive));
    return pending;
  }

  return { load, update, setStrength };
}
