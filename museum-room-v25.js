import {fetchJoinery, shadeJoinery, shadeSurvey, restoreGarden, finishAnnex} from './workshop-rays-v44.js?v=45.0';
import { createPracticalLights } from './workshop-practicals-v36.js?v=45.0';
import { installWorkshopRoom, loadWorkshopTextures } from './workshop-room.js?v=45.0';
import {
  loadMaterialFinishes, hasHallFinish, refineHallMaterial, bakedReliefStrength,
  createRoomProbe, applyFloorReflection, applyHallGlassFresnel, refineExhibitMaterials
} from './museum-materials-v29.js?v=44.0';
import { PICK_LAYER } from './museum-performance-v25.js?v=25.0';
import { addExhibitUplighting } from './museum-exhibit-lighting-v28.js?v=37.0';
import {
  DISPLAY_DENOMINATOR, EXHIBIT_SCALE, WORLD_UNITS_PER_METRE,
  placeExhibitModel
} from './museum-placement-v29.js?v=43.0';

import { consultationPrints, consultationBrands, takeDownFrames, fitSlidingDoors } from './workshop-stations-v34.js?v=36.0';
import { installWorkshopEquipment, loadEquipmentTextures } from './workshop-equipment-v34.js?v=44.0';
import { applyWorkshopSurfaces, loadWorkshopSurfaces } from './workshop-surfaces-v34.js?v=44.0';
import { createWorkshopModels } from './workshop-models.js?v=45.0';
import { loadWorkshopMaquettes } from './workshop-maquettes.js?v=45.0';
import { loadWorkshopSite } from './workshop-siteworks.js?v=39.0';

const assetDirectory = new URL('./assets/v25/', import.meta.url);
const capTop = 2.1;
// Height from the base of the cut terrain to the SketchUp survey origin.
const hustopeceDatumLift = .42 * EXHIBIT_SCALE;
const studioNames = { hiarch: 'HiARCH', hiplan: 'HiPLAN', hireal: 'HiREAL', entrance: 'HiARCH  ·  HiPLAN  ·  HiREAL' };
const lightLevels = {
  day: { sky: 0xC5B6A0, hemisphere: .78, sun: .62, environment: .68, park: 1, print: 1 },
  evening: { sky: 0x171815, hemisphere: .045, sun: 0, environment: .061, park: .018, print: .80 },
  neon: { sky: 0x101512, hemisphere: .032, sun: 0, environment: .046, park: .008, print: .70 }
};

function assetUrl(name) {
  return new URL(name, name.startsWith('assets/') ? import.meta.url : assetDirectory).href;
}

export async function loadIndustrialAssets({ THREE, mobile = false, onHallProgress }) {
  const [response, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    fetch(assetUrl('assets/v37/scene.json?v=44.0')),
    import('./assets/vendor/GLTFLoader.js'),
    import('./assets/vendor/meshopt_decoder.module.js')
  ]);
  if (!response.ok) throw new Error(`Industrial gallery manifest: HTTP ${response.status}`);
  const metadata = await response.json();
  if (metadata.revision !== 35 || metadata.hall?.rootScale !== WORLD_UNITS_PER_METRE) {
    throw new Error('Industrial gallery manifest has an unsupported scale or revision.');
  }
  const textures = new THREE.TextureLoader();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const mobileAtlas = typeof mobile === 'boolean' ? mobile : mobile.matches;
  const tier = mobileAtlas ? '-mobile' : '';
  const daylightJob = Promise.all(['day','chroma'].map(key =>
    textures.loadAsync(assetUrl('assets/v44/'+key+tier+'.webp')))).then(([tone,tint])=>{
    for(const t of [tone,tint]) {
      t.colorSpace=THREE.NoColorSpace;
      t.flipY=false;
      t.unpackAlignment=1;
    }
    tone.format=THREE.RedFormat;
    tint.format=THREE.RGFormat;
    return {tone,tint};
  }).catch(async()=>({
    tone:await textures.loadAsync(assetUrl(mobileAtlas?metadata.lightmap.mobile:metadata.lightmap.desktop))
  }));
  const shadowJob = fetchJoinery(THREE);
  const surfaceJob = loadWorkshopSurfaces(THREE, mobileAtlas);
  const [gltf, lightmap, leafShadow, finishes, catalogue, craft, surfaces, equipment, maquettes] = await Promise.all([
    loader.loadAsync(assetUrl(metadata.hall.url), onHallProgress),
    daylightJob,
    textures.loadAsync(assetUrl(metadata.foliage.url)).catch(()=>null),
    loadMaterialFinishes(THREE, mobileAtlas, metadata.hall.physicalMetres, surfaceJob),
    loader.loadAsync(assetUrl('assets/v31/nameplates.glb')),
    loadWorkshopTextures(THREE),
    surfaceJob,
    loadEquipmentTextures(THREE),
    loadWorkshopMaquettes()
  ]);
  await restoreGarden(THREE,gltf);
  const joinery=await shadowJob;
  // The leaf mask only samples .r. Avoid an RGBA allocation on every device.
  if(leafShadow){leafShadow.format=THREE.RedFormat;leafShadow.unpackAlignment=1;}
  lightmap.tone.channel = metadata.lightmap.uvChannel;
  lightmap.tone.flipY = metadata.lightmap.flipY;
  if (!lightmap.tint) lightmap.tone.colorSpace=THREE.SRGBColorSpace;
  finishes.sunTint=lightmap.tint;
  return { root: gltf.scene, catalogue: catalogue.scene, joinery, metadata, lightmap:lightmap.tone, leafShadow, loader, finishes, craft, surfaces, equipment, maquettes };
}

function named(root, name) {
  const object = root.getObjectByName(name);
  if (!object) throw new Error(`Industrial gallery GLB is missing ${name}.`);
  return object;
}

function meshMaterials(object) {
  return Array.isArray(object.material) ? object.material : [object.material];
}

function mapMaterials(mesh, transform) {
  mesh.material = Array.isArray(mesh.material) ? mesh.material.map(transform) : transform(mesh.material);
}

function prepareParkMaterials(root) {
  const park = root.getObjectByName('Environment_Park');
  const materials = new Map();
  park?.traverse(mesh => {
    if (!mesh.isMesh) return;
    mapMaterials(mesh, source => {
      if (!materials.has(source)) {
        const material = source.clone();
        material.fog = false;
        material.toneMapped = false;
        materials.set(source, {
          material, color: material.color?.clone(), emissiveIntensity: material.emissiveIntensity
        });
      }
      return materials.get(source).material;
    });
  });
  return [...materials.values()];
}

function configureEnvironment(THREE, renderer, scene) {
  if (!renderer || typeof document === 'undefined') return;
  const faces = Array.from({ length: 6 }, (_, face) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    context.fillStyle = face === 3 ? '#776461' : '#7d705f';
    context.fillRect(0, 0, 64, 64);
    context.fillStyle = '#e4d5bf';
    context.fillRect(face % 2 ? 9 : 42, 8, 13, 31);
    context.fillStyle = '#514435';
    context.fillRect(0, 53, 64, 11);
    return canvas;
  });
  const cube = new THREE.CubeTexture(faces);
  cube.colorSpace = THREE.SRGBColorSpace;
  cube.needsUpdate = true;
  let pmrem;
  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    const target = pmrem.fromCubemap(cube);
    scene.environment = target.texture;
    scene.userData.environmentRenderTarget = target;
    cube.dispose();
  } catch {
    scene.environment = cube;
  } finally {
    pmrem?.dispose();
  }
}

function textPlane(THREE, labelTexture, lines, width, height, color = '#f6e5cb') {
  const map = labelTexture(lines, { width: 768, height: Math.max(88, Math.round(768 * height / width)), color });
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
}

function addPrints(THREE, parent, pickables, anchors, artworks, scope, metres = false) {
  const scale = metres ? 1 / WORLD_UNITS_PER_METRE : 1;
  const prints = [];
  for (const anchor of anchors.filter(item => item.scope === scope)) {
    const art = artworks.find(item => item.id === anchor.id);
    if (!art?.texture) continue;
    const material = new THREE.MeshBasicMaterial({ map: art.texture });
    const print = new THREE.Mesh(new THREE.PlaneGeometry(anchor.width * scale, anchor.height * scale), material);
    print.name = art.title;
    print.position.fromArray(anchor.position).multiplyScalar(scale);
    art.mount=print.position;
    print.rotation.y = anchor.rotationY;
    if(anchor.roll)print.rotateZ(anchor.roll);
    print.userData.artworkId = anchor.id;
    parent.add(print);
    pickables.push(print);
    prints.push(print);
  }
  return prints;
}

function pickProxy(THREE, parent, material, width, height, depth, y, data) {
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  proxy.layers.set(PICK_LAYER);
  proxy.position.y = y;
  Object.assign(proxy.userData, data);
  parent.add(proxy);
  return proxy;
}

function placeModel(THREE, model, id, surfaceY) {
  // The cut edge of the surveyed Hustopeče terrain extends 0.42 source metres below zero.
  const datumY = id === 'hustopece' ? surfaceY + hustopeceDatumLift : surfaceY;
  const placement = placeExhibitModel(model, id, THREE, datumY);
  model.traverse(node => {
    node.userData.projectId = id;
    if(node.isMesh){
      const materials=Array.isArray(node.material)?node.material:[node.material];
      node.castShadow=materials.some(m=>m&&!m.transparent);
      node.receiveShadow=true;
    }
  });
  return placement;
}

function disposeModel(model, sharedTextures) {
  const resources = new Set();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    resources.add(mesh.geometry);
    for (const material of meshMaterials(mesh)) {
      resources.add(material);
      for (const value of Object.values(material)) {
        if (value?.isTexture && value !== material.envMap && !sharedTextures.has(value)) resources.add(value);
      }
    }
  });
  // A decoded tier retains its CPU data. Three can reupload it if revisited.
  for (const resource of resources) resource.dispose();
}

function ownModelMaterials(model) {
  const materials = new Set();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    for (const material of meshMaterials(mesh)) if (material.userData.galleryModelMaterial) materials.add(material);
  });
  return materials;
}

function releaseUplightInputs(model, inputs) {
  model.traverse(mesh => {
    if (mesh.isMesh) for (const material of meshMaterials(mesh)) inputs.delete(material);
  });
  for (const material of inputs) material.dispose();
}

function prepareHall(THREE, root, lightmap, leafShadow, shadowDomain, finishes) {
  const baked = new Set(), furniture = new Set();
  const leafShadowStrength = { value: 0 };
  const leafShadowBounds = leafShadow && new THREE.Vector4(...shadowDomain);
  const floor = root.getObjectByName('Baked_Floor');
  if (lightmap && !floor) throw new Error('Industrial hall floor missing.');
  const variants = new Map();
  let batches = 0;

  function finish(source, kind) {
    const key = `${source.id}/${kind}`;
    if (variants.has(key)) return variants.get(key);
    const material = refineHallMaterial(THREE, source, finishes, kind);
    variants.set(key, material);
    const usesDayBake = Boolean((kind === 'baked' || kind === 'floor') && lightmap && material.isMeshStandardMaterial);
    if (usesDayBake) {
      material.lightMap = lightmap;
      baked.add(material);
    }
    if (kind === 'baked' && !usesDayBake) return material;
    const relief = bakedReliefStrength(material).toFixed(2);
    const projectedFloor = kind === 'floor' && Boolean(finishes.projectedProbe);
    const usesLeafShadow = kind === 'floor' && Boolean(leafShadowBounds);
    const glass = material.name === 'ClearGlass';
    material.customProgramCacheKey = () =>
      `industrial-v28-${kind}-${usesDayBake}-${relief}-${projectedFloor}-${usesLeafShadow}-${glass}`;
    material.onBeforeCompile = shader => {
      if(material.roughnessMap?.format===THREE.RedFormat) {
        shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
          THREE.ShaderChunk.roughnessmap_fragment.replace('texelRoughness.g','texelRoughness.r'));
      }
      if (projectedFloor) applyFloorReflection(THREE, shader, finishes.projectedProbe);
      if (glass) applyHallGlassFresnel(shader);
      if (usesDayBake) {
        // The entire 2K direct/indirect bake stays sharp. Only the two
        // low-frequency colour differences have reduced spatial density.
        if (finishes.sunTint) {
          shader.uniforms.uBounceTint = {value:finishes.sunTint};
          const chunk=THREE.ShaderChunk.lights_fragment_maps.replace(
            'vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;',`
            vec2 shift=(texture2D(uBounceTint,vLightMapUv).rg-vec2(128./255.))*.25;
            float green=lightMapTexel.r-dot(shift,vec2(.25));
            vec3 bounce=clamp(vec3(green)+vec3(shift.x,0.,shift.y),0.,1.);
            vec3 linearBounce=bounce*(bounce*(bounce*.305306011+.682171111)+.012522878);
            vec3 lightMapIrradiance=linearBounce*lightMapIntensity;`);
          shader.fragmentShader='uniform sampler2D uBounceTint;\n'+
            shader.fragmentShader.replace('#include <lights_fragment_maps>',chunk);
        }
        // Cycles baked the diffuse response with unit albedo, including its Lambert factor.
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <lights_fragment_end>', `#include <lights_fragment_end>
          #ifdef USE_LIGHTMAP
            if (lightMapIntensity > 0.0) {
              reflectedLight.directDiffuse = vec3(0.0);
              // Reorient the first, window-facing bounce around the baked geometric normal.
              // The photographed normal map now responds without erasing baked contact shade.
              vec3 v28Light = normalize((viewMatrix * vec4(.74, .56, .20, 0.0)).xyz);
              float v28Relief = clamp(dot(normal - nonPerturbedNormal, v28Light) * ${relief}, -.25, .25);
              reflectedLight.indirectDiffuse = lightMapIrradiance * material.diffuseColor * (1.0 + v28Relief);
            }
          #endif`
        );
      }
      if (usesLeafShadow) {
        shader.uniforms.uLeafShadow = { value: leafShadow };
        shader.uniforms.uLeafShadowBounds = { value: leafShadowBounds };
        shader.uniforms.uLeafShadowStrength = leafShadowStrength;
        shader.vertexShader = `varying vec2 vIndustrialFloor;
${shader.vertexShader}`.replace(
          '#include <worldpos_vertex>', `#include <worldpos_vertex>
          vIndustrialFloor = (modelMatrix * vec4(transformed, 1.0)).xz;`
        );
        shader.fragmentShader = `uniform sampler2D uLeafShadow;
          uniform vec4 uLeafShadowBounds;
          uniform float uLeafShadowStrength;
          varying vec2 vIndustrialFloor;
${shader.fragmentShader}`.replace(
          '#include <opaque_fragment>', `if (uLeafShadowStrength > 0.0) {
            vec2 span = uLeafShadowBounds.zw - uLeafShadowBounds.xy;
            vec2 shadowUv = (vIndustrialFloor - uLeafShadowBounds.xy) / span;
            shadowUv.y = 1.0 - shadowUv.y;
            outgoingLight *= 1.0 - texture2D(uLeafShadow, clamp(shadowUv, 0.0, 1.0)).r * uLeafShadowStrength;
          }
          #include <opaque_fragment>`
        );
      }
    };
    return material;
  }

  function visit(node, kind = '') {
    if (node === floor) kind = 'floor';
    else if (node.name.startsWith('Baked_') && kind !== 'floor') kind = 'baked';
    if (node.isMesh) {
      batches++;
      node.castShadow = node.receiveShadow = false;
      if (lightmap && (kind === 'baked' || kind === 'floor') && !node.geometry.hasAttribute('uv1')) {
        throw new Error(`Industrial gallery mesh ${node.name} is missing UV1.`);
      }
      const authoredBake = kind && node.geometry.hasAttribute('uv1');
      mapMaterials(node, material => authoredBake || hasHallFinish(material)
        ? finish(material, authoredBake ? kind : '') : material);
      meshMaterials(node).forEach(material => furniture.add(material));
    }
    for (const child of node.children) visit(child, kind);
  }

  visit(root);
  if (lightmap && !baked.size) throw new Error('Industrial gallery has no baked meshes with UV1.');
  root.updateWorldMatrix(true, true);
  return { baked, furniture, batches, leafShadowStrength };
}

function glowMaterials(THREE, object) {
  const materials = new Set();
  const clones = new Map();
  object.traverse(mesh => {
    if (!mesh.isMesh) return;
    mapMaterials(mesh, source => {
      if (clones.has(source)) return clones.get(source);
      const material = source.emissive ? source.clone() : new THREE.MeshStandardMaterial({ color: 0x35291d, roughness: .48 });
      clones.set(source, material);
      materials.add(material);
      return material;
    });
  });
  return materials;
}

function setGlow(materials, tint, amount) {
  for (const material of materials) {
    material.emissive.copy(tint);
    material.emissiveIntensity = amount;
  }
}

export function buildGalleryRoom({
  THREE, renderer, projects, makeProjectModel, labelTexture, artworks = [],
  requestRender = () => {}, industrialAssets
}) {
  const { root, catalogue, metadata, lightmap, leafShadow, finishes } = industrialAssets;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(lightLevels.day.sky);
  scene.fog = new THREE.Fog(lightLevels.day.sky, 47, 110);
  root.scale.setScalar(WORLD_UNITS_PER_METRE);
  root.name = 'Industrial gallery · Blender';

  scene.add(root);

  const doors = metadata.doors.map(record => {
    const door = named(root, record.name);
    door.userData.doorSide = record.side;
    door.userData.slideDistance = record.travelMetres;
    return door;
  });
  const pickables = [], plinthGlows = [];
  const proxyMaterial = new THREE.MeshBasicMaterial();
  const tables = projects.map(project => {
    const id=project.id;
    const authored = metadata.tables.find(item => item.id === id);
    if (!authored || !(authored.width>0 && authored.depth>0) ||
        Math.abs(authored.displayScale - 1/DISPLAY_DENOMINATOR)>1e-7) {
      throw new Error('Invalid exhibition placement: '+id);
    }
    const {x,z,width,depth,dx=0,dz=0,yaw=0,surfaceY=capTop}=authored;
    const frame=new THREE.Group();
    frame.position.set(dx,0,dz);
    frame.rotation.y=yaw;

    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.userData.projectId = id;
    group.add(frame);
    scene.add(group);
    pickProxy(THREE, group, proxyMaterial, width, surfaceY, depth, surfaceY / 2, { projectId: id });
    const linked = /^https?:\/\/(?:[^/]+\.)?hiarch\.cz(?:\/|$)/i.test(project.source || '');
    const nameplate = named(catalogue, 'Nameplate_' + id);
    // Geometry is authored in metres around the plinth centre. Its four faces
    // share one atlas and one draw call, including the engraved studio link.
    nameplate.position.set(0, 0, 0);
    nameplate.scale.setScalar(WORLD_UNITS_PER_METRE);
    if (linked) nameplate.userData.linkedStudio = 'hiarch';
    nameplate.material.map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    group.add(nameplate);

    const model = makeProjectModel(id, THREE);
    refineExhibitMaterials(model, id, finishes);
    const placement = placeModel(THREE, model, id, surfaceY);
    frame.add(model);
    pickables.push(group);
    plinthGlows.push(glowMaterials(THREE, named(root, authored.glow || `Glow_Plinth_${id}`)));
    return { x, z, centerX:x+dx, centerZ:z+dz, surfaceY, yaw, frame, group, model, nameplate, featured: id === 'koupelni', hotspots: [], width, depth, ...placement };
  });

  const benches = metadata.benches.map(record => {
    const object = new THREE.Group();
    object.position.set(record.x, 0, record.z);
    object.userData.seatId = record.id;
    const height=record.pickHeight;
    pickProxy(THREE, object, proxyMaterial, record.halfWidth * 2, height, record.halfDepth * 2, height / 2, object.userData);
    pickables.push(object);
    scene.add(object);
    return { ...record, object };
  });

  takeDownFrames(THREE,root,metadata.artworks);
  const prints = addPrints(THREE, scene, pickables, consultationPrints(metadata.artworks), artworks, 'hall');
  for (const brand of consultationBrands(metadata.brands)) {
    const caption = textPlane(THREE, labelTexture, [studioNames[brand.id]], brand.width * .90, brand.height * .79);
    caption.position.fromArray(brand.position);
    caption.rotation.y = brand.rotationY;
    if (brand.id !== 'entrance') {
      caption.userData.companyId = brand.id;
      pickables.push(caption);
    }
    scene.add(caption);
  }

  installWorkshopRoom({ THREE, scene, root, tables, artAnchors: metadata.artworks,
    drawingMap: artworks.find(a=>a.id==='floor-5np')?.texture, craft: industrialAssets.craft });
  installWorkshopEquipment({THREE,scene,craft:industrialAssets.craft,textures:industrialAssets.equipment});
  named(root, 'Glow_Fixtures').visible=false;
  const parkMaterials = prepareParkMaterials(root);
  // Capture only the static shell before applying any of the final PBR materials.
  finishes.projectedProbe = createRoomProbe(THREE, renderer, scene, root, finishes);
  if (!finishes.projectedProbe) configureEnvironment(THREE, renderer, scene);
  const hall = prepareHall(THREE, root, lightmap, leafShadow, metadata.foliage.domain, finishes);
  applyWorkshopSurfaces(THREE, root, industrialAssets.surfaces);
  fitSlidingDoors(THREE,doors);
  const hemisphere = new THREE.HemisphereLight(0xFFF0D6, 0x9A7762);
  const sun = new THREE.DirectionalLight(0xFFE0B4);
  // Match the sun used in the Cycles atlas. Only movable exhibit LODs need a shadow map.
  // It is reused across camera movement. The floor and walls already carry baked shadows.
  sun.position.set(48,36.48,18.24);
  sun.castShadow=true;
  const side=industrialAssets.finishes.mobile?768:1536;
  sun.shadow.mapSize.set(side,side);
  Object.assign(sun.shadow.camera,{left:-34,right:34,top:28,bottom:-28,near:12,far:110});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.045;sun.shadow.bias=-.00031;sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
  const structuralCasters=[];
  for(const name of ['Hall_IronBlack','Hall_SteelEdge','Hall_BrushedNickel']){
    root.getObjectByName(name)?.traverse(node=>{if(node.isMesh){node.castShadow=name!=='Hall_BrushedNickel';if(node.castShadow)structuralCasters.push(node);node.receiveShadow=true}});
  }
  let shadowRefresh;
  function refreshDayShadows(){
    clearTimeout(shadowRefresh);
    shadowRefresh=setTimeout(()=>{practicals.refresh();sun.shadow.needsUpdate=true;renderer.shadowMap.needsUpdate=true;requestRender()},160);
  }
  scene.add(hemisphere, sun);

  const practicals=createPracticalLights(THREE,scene,renderer,tables,metadata,industrialAssets.finishes.mobile);
  const contacts = shadeJoinery(THREE,scene,industrialAssets.joinery,tables);
  finishAnnex(THREE,scene);
  scene.userData.fixedExhibitLights=practicals.positions;
  scene.userData.staticArchitecture = { batches: hall.batches };
  scene.userData.entranceDesign = 'workshop-steel-sliding-doors-v32';
  scene.userData.roomFinish = hall.baked.size ? 'blender-uv1-day-lightmap-pbr-v28' : 'blender-pbr-v28';

  const inputs = tables.map(table => ownModelMaterials(table.model));
  const uplighting = addExhibitUplighting({ THREE, tables });
  tables.forEach((table, index) => releaseUplightInputs(table.model, inputs[index]));

  const workshop = createWorkshopModels({ THREE, sun, hemisphere, renderer, requestRender, practicalFill: practicals.fill,
    maquettes: industrialAssets.maquettes,
    shadeSite:(material,id)=>shadeSurvey(material,industrialAssets.joinery,id),
    projectGlass: finishes.projectedProbe && (shader=>applyFloorReflection(THREE,shader,finishes.projectedProbe)) });
  tables.forEach(table => workshop.mount(table.model));
  let currentLighting = {};

  const sourceSiteMaps = new Map();
  function restoreSiteSources(load) {
    load().then(requestRender).catch(error => console.warn('Workshop site textures unavailable:', error));
  }

  function setModelFinish(value) {
    if (workshop.setFinish(value)) {
      setLighting(currentLighting);
      if (value === 'original') sourceSiteMaps.forEach(restoreSiteSources);
    }
    return workshop.finish;
  }

  const baseEnvironment = new WeakMap();
  let preset = 'day', environmentLevel = lightLevels.day.environment;
  const contactLevel = {opacity: .34};
  let neonStrength = 0;
  const amber = new THREE.Color(0xFFE1AD), tint = new THREE.Color();

  function updateEnvironment(material) {
    if (!material?.isMeshStandardMaterial) return;
    if (!baseEnvironment.has(material)) baseEnvironment.set(material, material.envMapIntensity);
    material.envMapIntensity = baseEnvironment.get(material) * environmentLevel;
  }

  function updateModelEnvironment(model) {
    model.traverse(mesh => {
      if (mesh.isMesh) meshMaterials(mesh).forEach(updateEnvironment);
    });
  }

  function setUplightCount(state) {
    const illuminated = neonStrength > 0 ? plinthGlows.filter(materials => materials.size).length : 0;
    scene.userData.allExhibitLighting = { ...state, count: illuminated, total: tables.length };
  }

  function setLighting({ preset: mode = 'day', color = '#a9dcc6', intensity = 1 } = {}) {
    preset = Object.hasOwn(lightLevels, mode) ? mode : 'day';
    currentLighting = { preset, color, intensity };
    const level = lightLevels[preset], day = preset === 'day', neon = preset === 'neon';
    hall.leafShadowStrength.value = day ? .18 : 0;
    if(industrialAssets.joinery)industrialAssets.joinery.daylight.value=day?1:0;
    const amount = THREE.MathUtils.clamp(Number(intensity) || 0, 0, 1.5);
    scene.background.setHex(level.sky);
    scene.fog.color.copy(scene.background);
    for (const { material, color: originalColor, emissiveIntensity } of parkMaterials) {
      if (originalColor) material.color.copy(originalColor).multiplyScalar(level.park);
      if (Number.isFinite(emissiveIntensity)) material.emissiveIntensity = emissiveIntensity * level.park;
    }
    hemisphere.intensity = level.hemisphere;
    sun.intensity = level.sun;
    environmentLevel = level.environment;
    hall.furniture.forEach(updateEnvironment);
    for (const table of tables) {
      updateModelEnvironment(table.model);
      if (table.approach) updateModelEnvironment(table.approach);
    }
    for (const material of hall.baked) material.lightMapIntensity = day ? (metadata.lightmap.gain ?? 1) : 0;
    prints.forEach(print => print.material.color.setScalar(level.print));
    tint.set(neon ? color : amber);
    if (neon) {
      const hsl = tint.getHSL({});
      tint.setHSL(hsl.h, Math.max(.78, hsl.s), .49);
    }
    neonStrength = (day ? 0 : neon ? 1.65 : .36) * amount;
    plinthGlows.forEach(materials => setGlow(materials, tint, neonStrength));
    setUplightCount(uplighting.setLighting({ preset, color, intensity: amount }));
    contactLevel.opacity = day ? .25 : .16;
    // The large roof shadows are already baked into the room. The studio
    // key on the white maquettes should describe their own small relief.
    for(const caster of structuralCasters)caster.castShadow=workshop.finish==='original';
    sun.castShadow=day;
    practicals.update(preset,tint,amount,color);
    workshop.light(preset,contactLevel);
    contacts.strength.value=contactLevel.opacity;
    practicals.refresh();
    requestRender();
  }

  const siteJobs = new Map();
  function loadSiteWorks(kind) {
    if (siteJobs.has(kind)) return siteJobs.get(kind);
    const quay = kind === 'quay';
    const asset = quay ? 'bystrc-quay' : 'streets';
    const ids = quay ? ['bystrc'] : ['hustopece', 'transped'];
    // Source metres, centred on the building. Keep site works out of its orbit bounds.
    const job = loadWorkshopSite(industrialAssets.loader, assetUrl, asset, THREE).then(({ scene: site, loadSourceMaps }) => {
      if (loadSourceMaps) {
        sourceSiteMaps.set(kind, loadSourceMaps);
        if (workshop.finish === 'original') restoreSiteSources(loadSourceMaps);
      }
      const parts = ids.map(id => named(site, 'site_' + id));
      ids.forEach((id, index) => {
        const table = tables.find(item => item.group.userData.projectId === id);
        const mount = new THREE.Group();
        mount.position.y = table.surfaceY;
        if (id === 'hustopece') {
          mount.position.set(table.model.position.x, table.surfaceY + hustopeceDatumLift, table.model.position.z);
        }
        mount.scale.setScalar(EXHIBIT_SCALE);
        mount.add(parts[index]);
        mount.visible = !table.model.userData.loading;
        mount.traverse(object => {
          object.raycast = () => {};
          if ((id === 'hustopece' || quay) && object.isMesh) object.receiveShadow = true;
        });
        table.frame.add(mount);
        table.approach = mount;
        workshop.mount(mount, true, id);
        updateModelEnvironment(mount);
      });
      practicals.refresh();
      requestRender();
      return ids;
    }).catch(error => {
      siteJobs.delete(kind);
      throw error;
    });
    siteJobs.set(kind, job);
    return job;
  }

  function replaceModel(id, tier) {
    const table = tables.find(item => item.group.userData.projectId === id);
    if (!table || table.featured || table.model.userData.assetTier === tier) return false;
    const model = makeProjectModel(id, THREE);
    refineExhibitMaterials(model, id, finishes);
    if (model.userData.loading) return false;
    const previous = table.model, inputs = ownModelMaterials(model);
    Object.assign(table, placeModel(THREE, model, id, table.surfaceY), { model });
    table.frame.remove(previous);
    table.frame.add(model);
    setUplightCount(uplighting.replaceTable(table));
    releaseUplightInputs(model, inputs);
    workshop.mount(model);
    updateModelEnvironment(model);
    contacts.update(table);
    refreshDayShadows();
    if (table.approach) {
      table.approach.visible = true;
      if (id === 'hustopece') {
        table.approach.position.x = model.position.x;
        table.approach.position.z = model.position.z;
      }
    }
    workshop.release(previous);
    disposeModel(previous, finishes.textures);
    requestRender();
    return true;
  }

  setLighting();
  refreshDayShadows();
  return { scene, tables, benches, pickables, doors, replaceModel, setLighting, setModelFinish, focusModelShadows(table){workshop.focus(table);practicals.focus(table)}, updateLampShadow:practicals.viewpoint, setKeyAngle: workshop.setKeyAngle, get modelFinish() { return workshop.finish; }, loadSiteWorks };
}
