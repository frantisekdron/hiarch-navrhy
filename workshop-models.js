import {finishSheet} from './workshop-relief-v43.js?v=45.0';
import {addWorkshopModelReturn} from './workshop-lighting-v35.js?v=37.0';

// Azimuth is measured from +Z (not camera space). Each setting is fixed on
// the studio floor so that turning a maquette reveals differently lit faces.
const projectAzimuth = {wurmova:116,selska84:114,transped:84,bystrc:41,
  nebovidy:2,ivancice:25,hustopece:205,koupelni:39};

// Only model and survey roots are registered. The benches, nameplates, displays
// and the rest of the room retain their own materials in both presentations.
export function createWorkshopModels({ THREE, sun, hemisphere, renderer, requestRender, practicalFill, maquettes, projectGlass, shadeSite }) {
  const roots = new Map();
  const daylightMix={value:1};
  const decoratedOriginals = new WeakSet();
  const nativeSun = { position: sun.position.clone(), color: sun.color.clone(), bias: sun.shadow.normalBias };
  const nativeSky = hemisphere.color.clone(), nativeGround = hemisphere.groundColor.clone();
  const shadowCamera = sun.shadow.camera;
  const hallProjection = Object.fromEntries(
    ['left', 'right', 'top', 'bottom', 'near', 'far'].map(key => [key, shadowCamera[key]])
  );
  const hallBias = sun.shadow.bias;
  const lightSpaceCenter = new THREE.Vector3();
  let focusTable = null;
  let framedFinish = null, framedTable = null;
  let finish = 'plastic';
  let keyAngle = 0, daylight = true, activePreset = 'day';
  function orientKey() {
    const id=focusTable?.group.userData.projectId;
    const azimuth=(projectAzimuth[id]??101) + (daylight ? keyAngle : activePreset==='neon' ? -28 : 22);
    const a=THREE.MathUtils.degToRad(azimuth);
    const h=THREE.MathUtils.degToRad(daylight ? 32 : activePreset==='neon' ? 19 : 24);
    sun.position.set(65*Math.sin(a)*Math.cos(h),65*Math.sin(h),65*Math.cos(a)*Math.cos(h));
  }
  function setKeyAngle(angle) {
    const next=THREE.MathUtils.clamp(Number(angle)||0,-75,75);
    if(next===keyAngle)return;
    keyAngle=next;
    if(finish==='plastic' && daylight){
      orientKey();
      framedFinish=null;
      frameShadows();
      requestRender();
    }
  }

  function surfaceKind(source, mesh, project, terrain) {
    if (terrain) return 'base';
    const labelledPane = /glazing|window glass/i.test(mesh.name);
    // The entrance and service-wing panes use the same glass as the named
    // Koupelní window instances but were authored as unnamed individual meshes.
    const sharedGlass = project === 'koupelni' && source.isMeshPhysicalMaterial &&
      source.color.getHex() === 0x314853;
    if (labelledPane || sharedGlass || source.transmission > .02 ||
        (source.transparent && !source.alphaTest && !source.alphaMap && !source.map)) return 'recess';
    if (mesh.name === 'Deep interiors') return 'interior';
    return 'body';
  }

  // The cut sheets, inset faces and site base use the same unpainted stock.
  // A small value change lets recessed openings read even in diffuse light.
  const stock = { Sheet: 0xefeeea, Recess: 0xa7afb5, Base: 0xd7d5cf };

  function apply(record, plastic) {
    if (record.maquette) record.maquette.visible = plastic || record.waitingForOriginal;
    for (const part of record.parts) {
      if (record.maquette) {
        part.mesh.visible = part.visible && !plastic;
      } else {
        part.mesh.material = plastic ? part.white : part.original;
        part.mesh.castShadow = plastic ? part.whiteCasts : part.casts;
        part.mesh.receiveShadow = plastic || part.receives;
      }
    }
  }

  function mount(root, terrain = false, siteId) {
    if (!root || roots.has(root)) return;
    const id = root.userData.modelId;
    const direction = practicalFill.directions.get(id);
    const bounds = direction && !terrain ? new THREE.Box3().setFromObject(root) : null;
    const height = bounds && !bounds.isEmpty() ? new THREE.Vector2(bounds.min.y, Math.max(.15, bounds.max.y-bounds.min.y)) : null;
    const maquette = maquettes.get(id)?.clone(true);
    const record = { parts: [], materials: new Map(), maquette,
      waitingForOriginal: root.userData.assetTier === 'white' };
    function sheet(role, side) {
      const key = role + ':' + side;
      if (!record.materials.has(key)) {
        const material = new THREE.MeshStandardMaterial({
          name: 'Styren · ' + role, color: stock[role], side,
          roughness: role==='Recess' ? .172 : .59, metalness: 0,
          envMapIntensity: role==='Recess' ? .50 : .16
        });
        if (terrain) shadeSite(material,siteId);
        if (height && role !== 'Base') addWorkshopModelReturn(material, practicalFill, direction, height);
        record.materials.set(key, material);
      }
      return record.materials.get(key);
    }
    root.traverse(mesh => {
      if (!mesh.isMesh || !mesh.material) return;
      const original = mesh.material;
      const sources = Array.isArray(original) ? original : [original];
      const white = [];
      for (const source of sources) {
        const kind = surfaceKind(source, mesh, id, terrain);
        if (height && kind === 'body' && source.isMeshStandardMaterial && !source.transparent && !decoratedOriginals.has(source)) {
          addWorkshopModelReturn(source, practicalFill, direction, height);
          decoratedOriginals.add(source);
        }
        if (!maquette) white.push(sheet(terrain ? 'Base' : kind === 'body' ? 'Sheet' : 'Recess', source.side));
      }
      record.parts.push({ mesh, original, visible: mesh.visible,
        white: Array.isArray(original) ? white : white[0], casts: mesh.castShadow,
        whiteCasts: !terrain || mesh.castShadow, receives: mesh.receiveShadow });
    });
    if (maquette) {
      const span=new THREE.Box3().setFromObject(maquette);
      const shaded=new Set();
      const finishFace = source => sheet(Object.hasOwn(stock, source.name) ? source.name : 'Sheet', source.side);
      maquette.traverse(mesh => {
        if (!mesh.isMesh) return;
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(finishFace) : finishFace(mesh.material);
        if (maquettes.relief && mesh.geometry.attributes.cutUV && !shaded.has(mesh.material)) {
          finishSheet(mesh.material,maquettes.relief,daylightMix,span.min.y,span.max.y-span.min.y,id,projectGlass);
          shaded.add(mesh.material);
        }
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.projectId = id;
      });
      root.add(maquette);
    }
    roots.set(root, record);
    apply(record, finish === 'plastic');
  }

  function release(root) {
    const record = roots.get(root);
    if (!record) return;
    apply(record, false);
    // Geometry belongs to the maquette library, independently of original-model LOD.
    record.maquette?.removeFromParent();
    for (const material of record.materials.values()) material.dispose();
    roots.delete(root);
  }

  function refreshShadows() {
    sun.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
    requestRender();
  }

  // A 68-world-unit atlas is appropriate for walking across the room but its
  // individual texels are wider than some window reveals. Fit the same map to
  // the inspected object. The stationary light keeps its real incidence angle.
  function frameShadows() {
    const subject = finish === 'plastic' ? focusTable : null;
    if (!daylight || (framedFinish === finish && framedTable === subject)) return;
    framedFinish = finish;
    framedTable = subject;
    if (finish === 'original' || !focusTable) {
      Object.assign(shadowCamera, hallProjection);
      sun.shadow.bias = hallBias;
      sun.shadow.normalBias = finish === 'original' ? nativeSun.bias : 1.24*68/sun.shadow.mapSize.x;
    } else {
      const {centerX, centerZ, surfaceY, scaledSize, width, depth} = focusTable;
      // Include the full model base, even for an asymmetrical surveyed site.
      const extraX = Math.abs(centerX - focusTable.x), extraZ = Math.abs(centerZ - focusTable.z);
      const extent = Math.hypot(width/2 + extraX, depth/2 + extraZ, scaledSize.y/2);
      const radius = extent + .42;
      sun.updateWorldMatrix(true,false);
      sun.target.updateWorldMatrix(true,false);
      sun.shadow.updateMatrices(sun);
      lightSpaceCenter.set(centerX,surfaceY + scaledSize.y/2,centerZ).applyMatrix4(shadowCamera.matrixWorldInverse);
      const step = 2*radius/sun.shadow.mapSize.x;
      const x = Math.round(lightSpaceCenter.x/step)*step;
      const y = Math.round(lightSpaceCenter.y/step)*step;
      shadowCamera.left=x-radius; shadowCamera.right=x+radius;
      shadowCamera.bottom=y-radius; shadowCamera.top=y+radius;
      shadowCamera.near=Math.max(.1,-lightSpaceCenter.z-radius-4);
      shadowCamera.far=-lightSpaceCenter.z+radius+4;
      // A raking key grazes the large flat styrene sheets. Keep the receiver
      // clear of its own depth sample, including on the smaller mobile atlas.
      sun.shadow.bias=-.00022;
      sun.shadow.normalBias=step*1.76;
    }
    shadowCamera.updateProjectionMatrix();
    sun.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
  }

  function focus(table) {
    if (focusTable === table) return;
    focusTable = table;
    if (finish === 'plastic') {
      orientKey();
      frameShadows();
      requestRender();
    }
  }

  function setFinish(next) {
    if (!['plastic', 'original'].includes(next) || next === finish) return false;
    finish = next;
    for (const record of roots.values()) apply(record, finish === 'plastic');
    refreshShadows();
    return true;
  }

  // The existing room rig supplies eight fixed practicals, a cached directional
  // shadow and contact shadows beneath the exhibits. Reuse that shadow pass.
  function light(preset, contactMaterial) {
    if(activePreset!==preset)framedFinish=null;
    activePreset=preset;
    daylight=preset==='day';
    daylightMix.value=daylight?1:0;
    if (finish === 'original') {
      sun.position.copy(nativeSun.position);
      sun.color.copy(nativeSun.color);
      hemisphere.color.copy(nativeSky);
      hemisphere.groundColor.copy(nativeGround);
      frameShadows();
      return;
    }
    const day = preset === 'day';
    orientKey();
    sun.color.setHex(day ? 0xfff3df : preset==='neon' ? 0xdbe8ff : 0xd4e4ff);
    // A weak neutral side light keeps reveals legible after the skylight dims.
    sun.intensity = day ? 3.1 : preset === 'neon' ? .12 : .198;
    hemisphere.color.setHex(0xdde8f8);
    hemisphere.groundColor.setHex(0x9f927f);
    hemisphere.intensity = day ? .67 : preset === 'neon' ? .31 : .325;
    if (contactMaterial) contactMaterial.opacity = day ? .8 : .765;
    frameShadows();
  }

  return { get finish() { return finish; }, mount, release, setFinish, light, focus, setKeyAngle };
}
