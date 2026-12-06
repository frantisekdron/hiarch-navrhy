import {applyExhibitSurfaceDetail} from './museum-exhibit-surfaces-v31.js?v=31.0';
import {addKoupelniShades} from './museum-koupelni-shades-v30.js';
import {makeProjectModel as makeKoupelni} from './museum-koupelni-v18.js?v=18.0';

import {loadWorkshopMaquettes} from './workshop-maquettes.js?v=39.0';

const ids = ['hustopece','transped','wurmova','bystrc','selska84','ivancice','nebovidy'];
const slots = new Map();
const active = new Set();
const errors = new Map(), detailErrors = new Map();
let preferred = null, revision = null, transferred = 0, ready, initialBatch, loadAsset, notify;
let loadingPaused = false, originalDetails = false, initialOriginal = false;

function needsInitialAsset(id,slot) {
 return !errors.has(id) && (!slot?.visible || (initialOriginal && !slot.full && !slot.preview && !detailErrors.has(id)));
}

export function getModelState() {
 const withTier = tier => ids.filter(id => slots.get(id)?.visible === tier);
 return {
  manifestRevision: revision, loadedIds: ids.filter(id => slots.get(id)?.visible),
  fullIds: withTier('full'), previewIds: withTier('preview'),
  whiteIds: withTier('white'),
  pendingIds: ids.filter(id => needsInitialAsset(id,slots.get(id))),
  errors: Object.fromEntries(errors), detailErrors: Object.fromEntries(detailErrors),
  payloadBytes: transferred
 };
}

function present(id) {
 const slot = slots.get(id);
 if (!slot) return;
 // Keep the current building on the plinth while its other representation is loading.
 if (slot.visible === 'white' && !originalDetails) return;
 const next = slot.full ? 'full' : slot.preview ? 'preview' : slot.white ? 'white' : null;
 if (next && next !== slot.visible) {
  slot.visible = next;
  notify(id);
 }
}

function nextJob() {
 const candidates = [];
 for (const [id,slot] of slots) {
  if (active.has(id) || errors.has(id) || detailErrors.has(id) || slot.full) continue;
  const initial = needsInitialAsset(id,slot);
  if (!initial && (!originalDetails || (preferred !== id && active.size))) continue;
  const tier = slot.entry.preview && !slot.previewFailed && !slot.preview ? 'preview' : 'full';
  const asset = tier === 'full' ? slot.entry : slot.entry.preview;
  candidates.push({id,slot,tier,asset});
 }
 candidates.sort((a,b) => Number(needsInitialAsset(b.id,b.slot)) - Number(needsInitialAsset(a.id,a.slot)) ||
  Number(b.id === preferred) - Number(a.id === preferred) || a.asset.bytes-b.asset.bytes);
 return candidates[0];
}

async function run(job) {
 const {id,slot,tier,asset} = job;
 let failed = false;
 try {
  slot[tier] = await loadAsset(id,asset);
  transferred += asset.bytes;
  errors.delete(id);
  detailErrors.delete(id);
  present(id);
 } catch (error) {
  failed = true;
  const message = error?.message || 'model unavailable';
  if (tier === 'preview') slot.previewFailed = true;
  else if (slot.visible) detailErrors.set(id,message);
  else errors.set(id,message);
 } finally {
  active.delete(id);
  notify(failed ? id : null);
  // Let the newly installed exhibit paint before another GLB is decoded.
  setTimeout(pump,0);
 }
}

function pump() {
 if (!loadAsset) return;
 while (!loadingPaused && active.size < 2) {
  const job = nextJob();
  if (!job) break;
  active.add(job.id);
  void run(job);
 }
 if (ready && !getModelState().pendingIds.length) {
  const done = ready;
  ready = null;
  done(getModelState());
 }
}

// Keep already requested assets, but do not start another decode while hidden.
// Priority and retry changes remain queued until the caller resumes loading.
export function setOriginalDetails(enabled) {
 if (originalDetails === enabled) return;
 originalDetails = enabled;
 if (enabled) {
  detailErrors.clear();
  for (const id of ids) present(id);
 } else initialOriginal = false;
 pump();
}

export function setModelLoadingPaused(paused) {
 loadingPaused = !!paused;
 if (!loadingPaused) pump();
}

export function prioritizeModel(id,{retry=false}={}) {
 const next = ids.includes(id) ? id : null;
 if (next === preferred && !retry) return;
 const old = preferred;
 preferred = next;
 if (retry || old !== next) { detailErrors.delete(next); if (slots.has(next)) errors.delete(next); }
 present(next);
 pump();
}

function prepare(scene,THREE,id) {
 const normalized = new Map();
 let meshes = 0;
 function material(source) {
  if (!source?.isMeshBasicMaterial) return source;
  if (!normalized.has(source)) normalized.set(source,new THREE.MeshStandardMaterial({
   name:source.name,color:source.color,map:source.map,transparent:source.transparent,
   opacity:source.opacity,alphaTest:source.alphaTest,side:source.side,depthWrite:source.depthWrite,roughness:.82,metalness:.02
  }));
  return normalized.get(source);
 }
 scene.traverse(object => {
  if (!object.isMesh) return;
  meshes++;
  object.material = Array.isArray(object.material) ? object.material.map(material) : material(object.material);
 });
 if (!meshes) throw new Error('empty model ' + id);
 return scene;
}

export function makeProjectModel(id,THREE,anisotropy=4) {
 if (id === 'koupelni') return addKoupelniShades(makeKoupelni(id,THREE),THREE);
 const slot = slots.get(id);
 if (!slot?.visible) {
  const group = new THREE.Group();
  group.userData = {modelId:id,loading:true,detailLevel:'pending'};
  return group;
 }
 const tier = slot.visible;
 if (tier === 'white') {
  const model = new THREE.Group();
  // Placement and practical-light framing use the same bounds as the source.
  // A Group has no draw call or raycast geometry, even with cached bounds.
  const [min,max] = slot.entry.bounds;
  model.geometry = new THREE.BufferGeometry();
  model.geometry.boundingBox = new THREE.Box3(new THREE.Vector3(...min),new THREE.Vector3(...max));
  model.userData = {modelId:id,loading:false,assetTier:tier,detailLevel:'workshop-maquette',
   geometrySource:'SketchUp model supplied by HiARCH'};
  return model;
 }
 const model = slot[tier].clone(true), materials = new Map();
 function finish(source) {
  if (!source?.isMeshStandardMaterial) return source;
  if (materials.has(source)) return materials.get(source);
  const material = source.clone();
  material.userData.galleryModelMaterial = true;
  material.envMapIntensity = material.transparent ? .68 : .48;
  if (material.transparent) material.depthWrite = false;
  materials.set(source,material);
  return material;
 }
 model.userData = {...model.userData,modelId:id,loading:false,assetTier:tier,
  detailLevel:tier === 'full' ? 'client-model' : 'gallery-preview',geometrySource:'SketchUp model supplied by HiARCH'};
 model.traverse(mesh => {
  if (!mesh.isMesh) return;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.projectId = id;
  mesh.material = Array.isArray(mesh.material) ? mesh.material.map(finish) : finish(mesh.material);
 });
 return applyExhibitSurfaceDetail(model,id,{anisotropy});
}

function validAsset(asset,id,folder) {
 const version = folder === 'preview' && (id === 'bystrc' || id === 'hustopece') ? 'v31' : 'v30';
 return asset?.url === `assets/${version}/${folder}/${id}.glb` && Number.isSafeInteger(asset.bytes) && asset.bytes > 0;
}

function validBounds(bounds) {
 return Array.isArray(bounds) && bounds.length === 2 &&
  bounds.every(point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite)) &&
  bounds[0].every((min,i) => min < bounds[1][i]);
}

export function loadClientModels(THREE,{onUpdate=()=>{},original=false}={}) {
 if (initialBatch) return initialBatch;
 initialOriginal = originalDetails = original;
 initialBatch = new Promise(resolve => { ready = resolve; });
 notify = id => onUpdate({...getModelState(),id});
 async function start() {
  try {
   const [response,maquettes] = await Promise.all([
    fetch(new URL('assets/v39/models.json',document.baseURI)),
    loadWorkshopMaquettes()
   ]);
   if (!response.ok) throw new Error('manifest unavailable');
   const manifest = await response.json();
   if (manifest.revision !== 39 || !Array.isArray(manifest.models)) throw new Error('invalid model manifest');
   revision = manifest.revision;
   let loader;
   loadAsset = async (id,asset) => {
    loader ??= Promise.all([
     import('./assets/vendor/GLTFLoader.js'),import('./assets/vendor/meshopt_decoder.module.js')
    ]).then(([{GLTFLoader},{MeshoptDecoder}]) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
    const url = new URL(asset.url,document.baseURI);
    return prepare((await (await loader).loadAsync(url.href)).scene,THREE,id);
   };
   for (const id of ids) {
    const entry = manifest.models.find(asset => asset.id === id);
    if (!validAsset(entry,id,'models')) { errors.set(id,'missing or invalid model entry'); notify(id); continue; }
    const white = maquettes.has(id) && validBounds(entry.bounds);
    slots.set(id,{entry,previewFailed:!validAsset(entry.preview,id,'preview'),
     white,visible:white?'white':null,full:null,preview:null});
   }
   notify(null);
   pump();
  } catch (error) {
   const failedIds = ids.filter(id => !slots.get(id)?.visible);
   for (const id of failedIds) errors.set(id,error.message);
   for (const id of failedIds) notify(id);
   ready?.(getModelState());
   ready = null;
  }
 }
 void start();
 return initialBatch;
}
