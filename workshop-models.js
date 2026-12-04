import {addWorkshopModelReturn,finishPlasticShader,selectedFolds} from './workshop-lighting-v35.js?v=37.0';

// Azimuth is measured from +Z (not camera space). Each setting is fixed on
// the studio floor so that turning a maquette reveals differently lit faces.
const projectAzimuth = {wurmova:29,selska84:102,transped:57,bystrc:36,
  nebovidy:85,ivancice:29,hustopece:212,koupelni:54};

// Only model and survey roots are registered. The benches, nameplates, displays
// and the rest of the room retain their own materials in both presentations.
export function createWorkshopModels({ THREE, sun, hemisphere, renderer, requestRender, practicalFill }) {
  const roots = new Map();
  const decoratedOriginals = new WeakSet();
  const showFolds=selectedFolds(THREE,requestRender);
  const stripDirection={value:new THREE.Vector3()};
  const stripStrength={value:1};
  function syncFolds(){
    const subject=finish==='plastic' ? focusTable?.model : null;
    showFolds(subject||null,roots.get(subject));
  }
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
    const h=THREE.MathUtils.degToRad(daylight ? 30 : activePreset==='neon' ? 19 : 24);
    sun.position.set(65*Math.sin(a)*Math.cos(h),65*Math.sin(h),65*Math.cos(a)*Math.cos(h));
    const back=a+Math.PI*.81;
    const spot=focusTable?.workLight;
    if(!daylight && spot)stripDirection.value.subVectors(spot.position,spot.target.position).normalize();
    else stripDirection.value.set(Math.sin(back)*.87,.49,Math.cos(back)*.87).normalize();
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

  function makePlastic(source, kind) {
    const mask = source.alphaTest > 0 || Boolean(source.alphaMap) || (source.transparent && source.map);
    const color = source.color;
    const luminance = color ? .2126*color.r + .7152*color.g + .0722*color.b : 1;
    const grey = kind === 'base' ? .71 + .11*luminance : kind === 'recess' ? .69 :
      kind === 'interior' ? .50 : .83 + .12*Math.sqrt(Math.min(1,luminance));
    // The authored tile courses, deck boards and panel seams can carry relief
    // through their existing height maps without reproducing any surface colour.
    const relief = kind === 'body' && source.bumpMap && source.bumpMap === source.map &&
      Math.abs(source.bumpScale) < .001 ? source.bumpMap : null;
    const plastic = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(grey, grey*.994, grey*.977, THREE.SRGBColorSpace),
      metalness: 0, roughness: kind==='recess' ? .52 : kind==='base' ? .94 : .64,
      envMapIntensity: kind==='base' ? .065 : .17, side: source.side,
      normalMap:kind==='body' ? source.normalMap||null : null,
      flatShading: Boolean(source.flatShading), aoMap: source.aoMap ?? null,
      aoMapIntensity: source.aoMap ? .93 : 1,
      bumpMap: relief, bumpScale: relief ? source.bumpScale * .82 : 0,
      transparent: false, depthWrite: true,
      // Retain the cut silhouette of model vegetation printed onto flat cards.
      map: mask ? source.map : null, alphaMap: mask ? source.alphaMap : null,
      alphaTest: mask ? (source.alphaTest || .22) : 0,
      polygonOffset: source.polygonOffset, polygonOffsetFactor: source.polygonOffsetFactor,
      polygonOffsetUnits: source.polygonOffsetUnits
    });
    plastic.name = 'Bílý plast · ' + (source.name || kind);
    if(plastic.normalMap && source.normalScale)plastic.normalScale.copy(source.normalScale).multiplyScalar(.65);
    finishPlasticShader(plastic,stripDirection,stripStrength,practicalFill);
    return plastic;
  }

  function apply(record, usePlastic) {
    for (const item of record.meshes) {
      item.mesh.material = usePlastic ? item.plastic : item.original;
      item.mesh.castShadow = usePlastic ? item.castsInPlastic : item.casts;
      item.mesh.receiveShadow = usePlastic || item.receives;
    }
  }

  function mount(root, terrain = false) {
    if (!root || roots.has(root)) return;
    const record = { meshes: [], materials: new Set() };
    const bySource = new Map();
    const direction = practicalFill.directions.get(root.userData.modelId);
    const bounds = direction && !terrain ? new THREE.Box3().setFromObject(root) : null;
    const height = bounds && !bounds.isEmpty() ? new THREE.Vector2(bounds.min.y,Math.max(.15,bounds.max.y-bounds.min.y)) : null;
    root.traverse(mesh => {
      if (!mesh.isMesh || !mesh.material) return;
      function convert(source) {
        if (!source) return source;
        // A source can serve both a recessed glazing batch and ordinary walls.
        const kind = surfaceKind(source, mesh, root.userData.modelId, terrain);
        const key = source.uuid + ':' + kind;
        if (!bySource.has(key)) {
          const replacement = makePlastic(source, kind);
          if (height && kind==='body') addWorkshopModelReturn(replacement,practicalFill,direction,height);
          if (height && kind==='body' && source.isMeshStandardMaterial && !source.transparent && !decoratedOriginals.has(source)) {
            addWorkshopModelReturn(source,practicalFill,direction,height);
            decoratedOriginals.add(source);
          }
          bySource.set(key, replacement);
          record.materials.add(replacement);
        }
        return bySource.get(key);
      }
      const original = mesh.material;
      record.meshes.push({
        mesh, original, plastic: Array.isArray(original) ? original.map(convert) : convert(original),
        casts: mesh.castShadow, castsInPlastic: !terrain || mesh.castShadow,
        receives: mesh.receiveShadow
      });
    });
    roots.set(root, record);
    apply(record, finish === 'plastic');
    if(focusTable?.model===root)syncFolds();
  }

  function release(root) {
    const record = roots.get(root);
    if (!record) return;
    if(focusTable?.model===root)showFolds(null);
    // The existing LOD disposer owns its original materials, textures and geometry.
    apply(record, false);
    for (const material of record.materials) material.dispose();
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
      sun.shadow.normalBias = finish === 'original' ? nativeSun.bias : .018;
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
      sun.shadow.bias=-.00017;
      sun.shadow.normalBias=Math.max(.001,step*.48);
    }
    shadowCamera.updateProjectionMatrix();
    sun.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
  }

  function focus(table) {
    if (focusTable === table) return;
    focusTable = table;
    syncFolds();
    if (finish === 'plastic') {
      orientKey();
      frameShadows();
      requestRender();
    }
  }

  function setFinish(next) {
    if (!['plastic', 'original'].includes(next) || next === finish) return false;
    finish = next;
    if(next==='original')syncFolds();
    for (const record of roots.values()) apply(record, finish === 'plastic');
    if(next==='plastic')syncFolds();
    refreshShadows();
    return true;
  }

  // The existing room rig supplies eight fixed practicals, a cached directional
  // shadow and contact shadows beneath the exhibits. Reuse that shadow pass.
  function light(preset, contactMaterial) {
    if(activePreset!==preset)framedFinish=null;
    activePreset=preset;
    daylight=preset==='day';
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
    sun.color.setHex(day ? 0xfff3df : preset==='neon' ? 0xdbe8ff : 0xffe8ca);
    // A weak neutral side light keeps reveals legible after the skylight dims.
    sun.intensity = day ? 2.86 : preset === 'neon' ? .12 : .17;
    hemisphere.color.setHex(0xdde8f8);
    hemisphere.groundColor.setHex(0x9f927f);
    hemisphere.intensity = day ? .77 : preset === 'neon' ? .31 : .39;
    stripStrength.value=day ? 1 : preset==='neon' ? .66 : .81;
    if (contactMaterial) contactMaterial.opacity = day ? .38 : .30;
    frameShadows();
  }

  return { get finish() { return finish; }, mount, release, setFinish, light, focus, setKeyAngle };
}
