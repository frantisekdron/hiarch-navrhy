import {showCompany} from './workshop-company-v37.js?v=43.0';
import { detailLabel, detailPhoto, modelDetailView } from './workshop-details-v33.js?v=43.0';
import { workshopObstacles, hallFurnitureObstacles } from './workshop-room.js?v=44.0';
import {exhibitView,exhibitOrbitFitDistance,DISPLAY_SCALE_LABEL,KOUPLENI_MODEL_NOTE} from './museum-placement-v29.js?v=43.0';
import {loadIndustrialAssets} from './museum-room-v25.js?v=44.0';
import {PICK_LAYER,reachableHit,galleryPixelRatio,galleryFieldOfView} from './museum-performance-v28.js?v=35.0';
import {createGallerySpace,createFloorNavigation,floorBox,orbitDistance} from './museum-space-v29.js?v=39.1';
import {createStaticWindowGlazing} from './museum-window-life-v16.js?v=39.0';

import * as THREE from './assets/vendor/three.module.min.js';
import {makeProjectModel,loadClientModels,prioritizeModel,setModelLoadingPaused,setOriginalDetails} from './museum-models-v22.js?v=44.0';
import {buildGalleryRoom} from './museum-room-v25.js?v=44.0';
import {addWallMap} from './museum-wallmap-v18.js?v=44.0';
import {OrbitControls} from './assets/vendor/OrbitControls.js';
import {bindGalleryTouch} from './museum-touch-v25.js?v=25.0';
import {findPath} from './fd-pathfinding-v8.js?v=39.0';
import {bindMovePad} from './museum-input-v8.js?v=11.0';

const $=id=>document.getElementById(id);
const shell=$('museum'),host=$('museumCanvas'),status=$('museumStatus');
const reduced=matchMedia('(prefers-reduced-motion:reduce)'),mobile=matchMedia('(max-width:650px), (pointer:coarse) and (max-height:520px)');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let industrialAssets=null,roomAtmosphere=null,space=null,layout=null;
let projects=[],renderer=null,scene=null,camera=null,selected=-1,entered=false,walking=false,visible=true;
let cameraTarget=new THREE.Vector3(),cameraFrame=0,movementFrame=0,renderFrame=0,frameCount=0;
let yaw=0,pitch=-.05,gesture=null,lastMove=0;
let controls=null,doors=[],doorProgress=0,activeNote=null,completeEntry=null;
let mapMode=false,wallMap=null,lightRig=null,lastProject=null,artworks=[],benches=[],seatMode=null;
let loadPlinthContact=null,galleryMapLight=null,installModel=null;const mapColors=new Map();
let sceneObstacles=[],floorNavigation=null;
let windowGlazing=null,windowLayouts={};
let galleryReady=false;
const completed = { hall:0, models:0, sources:0, interior:0, surroundings:0, frame:0 };
function loadProgress(part, fraction) {
 if (shell.dataset.renderer==='html') return;
 completed[part]=Math.max(completed[part],Math.min(1,fraction));
 const amount=Math.floor(42*completed.hall+32*completed.models+7*completed.sources+
   9*completed.interior+6*completed.surroundings+4*completed.frame);
 if ($('galleryProgress').hasAttribute('value') && $('galleryProgress').value===amount) return;
 $('galleryProgress').value=amount;
 $('galleryLoadingValue').textContent=amount+' %';
 const label=completed.interior?'Připravuji první pohled':completed.hall===1&&completed.models<1?'Načítám modely staveb':'Připravuji dílnu';
 if ($('galleryLoadingStep').textContent!==label) $('galleryLoadingStep').textContent=label;
}
let visitStarted=false,contextLost=false;
const limitedDevice=(navigator.deviceMemory>0&&navigator.deviceMemory<=4)||(navigator.hardwareConcurrency>0&&navigator.hardwareConcurrency<=4)||!!navigator.connection?.saveData;
let lightWasChosen=false;
let modelFinish = new URLSearchParams(location.search).get('material') === 'puvodni' ? 'original' : 'plastic';
const lighting={preset:'day',color:'#a9dcc6',intensity:1};
const noteContent={facade:{title:'Průčelí a členění',copy:'Světlou hlavní hmotu člení tmavé svislé pásy a pravidelný rytmus oken. Podobu modelu porovnáte se skutečnými fotografiemi v detailu.'},conversion:{title:'Nové využití objektu',copy:'Rekonstrukce bývalé administrativní budovy na polyfunkční dům. Projekt propojuje bydlení s kancelářskými prostory a službami v přízemí.'},hiarch:{title:'HiARCH',copy:'Projekt je součástí portfolia ateliéru HiARCH.'}};
const keys=new Set(),tables=[],pickables=[];
const walkSpeed=2.7, runMultiplier=2;
let shiftHeld=false;
function clearMovementKeys(){keys.clear();shiftHeld=false}
let touchController=null, touchMode='select', touchRadius=0, pinchRadius=0;
const desktopOffset=new THREE.Vector3();
const orbitDirection=new THREE.Vector3(), orbitUp=new THREE.Vector3(0,1,0);
let finishFlight=null,canonicalOrbitView=null;
let detailProject=null;
const requestedAngle=Number(new URLSearchParams(location.search).get('uhel'));
let keyAngle=Number.isFinite(requestedAngle)?Math.max(-75,Math.min(75,Math.round(requestedAngle/5)*5)):0;
function updateKeyControl() {
 const active=modelFinish==='plastic' && lighting.preset==='day';
 $('keyAngleControl').hidden=!active;
 $('keyAngle').value=String(keyAngle);
 $('keyAngleValue').value=keyAngle+'°';
 roomAtmosphere?.setKeyAngle(keyAngle);
}
let padController=null,navSide=0,navForward=0,route=null,routeOnArrival=null;
let hitRoots=[],hoverRoots=[];
const tableBounds=new WeakMap();
let modelStatusSuffix='',statusMessage='';
let nearbyModel=null;
function updateExhibitDetail(){
 if(!entered)return;
 let wanted=null;
 if(!mapMode&&!seatMode){
   if(!walking)wanted=projects[selected]?.id||null;
   else if(!navigator.connection?.saveData){
     // A wider release radius avoids repeated switches on the edge of a display.
     let nearest=Infinity;
     for(const table of tables){
       const id=table.group.userData.projectId;
       if(id!=='hustopece'&&id!=='bystrc')continue;
       const dx=Math.max(0,Math.abs(camera.position.x-table.x)-table.width/2),dz=Math.max(0,Math.abs(camera.position.z-table.z)-table.depth/2),d2=dx*dx+dz*dz;
       const limit=id===nearbyModel?4.25:3.15;
       if(d2<limit*limit&&d2<nearest){nearest=d2;wanted=id}
     }
   }
 }
 nearbyModel=wanted;
 prioritizeModel(wanted);
}
const say=text=>{statusMessage=text;status.textContent=text+modelStatusSuffix};
const clockEase=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const thumb=p=>p.thumbnail||`assets/v4/thumbs/${p.id}.webp`;
function render(force=false){
 if(renderFrame){cancelAnimationFrame(renderFrame);renderFrame=0}
 if(!renderer||!camera||contextLost||(!force&&(!visible||document.hidden||document.querySelector('dialog[open]'))))return;
 loadNearbyBook();
 if(visitStarted)updatePrints();
 updateExhibitDetail();
 roomAtmosphere?.updateLampShadow(camera);
 // Keep the worktop and the model sharp, including close-ups. The standard
 // antialiased buffer avoids retaining multisampled HDR and depth targets.
 renderer.render(scene,camera);
 if(!frameCount)shell.dataset.firstFrameMs=performance.now().toFixed(1);
 shell.dataset.frames=String(++frameCount);
 shell.dataset.drawCalls=String(renderer.info.render.calls);
 shell.dataset.triangles=String(renderer.info.render.triangles);
 shell.dataset.pixelRatio=renderer.getPixelRatio().toFixed(2);
 shell.dataset.routeActive=String(!!route);shell.dataset.seated=seatMode||'';
 shell.dataset.cameraY=camera.position.y.toFixed(3);shell.dataset.lookYaw=yaw.toFixed(4);
 shell.dataset.lookPitch=pitch.toFixed(4);shell.dataset.cameraZ=camera.position.z.toFixed(2);shell.dataset.cameraX=camera.position.x.toFixed(2);
 shell.dataset.cameraAngle=Math.atan2(camera.position.x-cameraTarget.x,camera.position.z-cameraTarget.z).toFixed(3);
}
function scheduleRender(){if(!renderer||renderFrame)return;renderFrame=requestAnimationFrame(()=>{renderFrame=0;render()})}
function stopFrames(){cancelAnimationFrame(cameraFrame);cancelAnimationFrame(movementFrame);cameraFrame=0;movementFrame=0;clearMovementKeys();route=null;routeOnArrival=null;finishFlight=null;touchController?.reset();padController?.reset();lastMove=0;if(completeEntry){const finish=completeEntry;completeEntry=null;finish()}}
function doorPose(){shell.dataset.doorProgress=doorProgress.toFixed(3);doors.forEach(d=>{const side=d.userData.doorSide===-1||d.userData.doorSide==='left'?-1:1;d.rotation.y=0;d.position.x=(d.userData.closedX??side*3.75)+side*doorProgress*(d.userData.slideDistance??3.6)})}
function syncControls(){
 if(!controls)return;
 controls.target.copy(cameraTarget);
 const orbiting=selected>=0&&!walking&&!mapMode&&!seatMode;
 controls.enabled=orbiting;
 controls.minPolarAngle=orbiting?.22:0;
 // Street-level views stop above the model base. The rising street at
 // Hustopeče needs a little extra elevation to clear the terrain section.
 controls.maxPolarAngle=orbiting?Math.PI/2-(tables[selected].group.userData.projectId==='hustopece'?.115:.008):Math.PI;
 const freeView=mapMode||walking||seatMode;
 controls.minDistance=freeView?.5:.22;
 controls.maxDistance=freeView?40:Math.max(3,(tables[selected]?.focusRadius||.5)*7);
 controls.update();
}
function flyTo(position,target,duration=850,onComplete=null,resolveFinalView=null){
 if(!camera)return;stopFrames();touchRadius=0;if(controls)controls.enabled=false;const startP=camera.position.clone(),startT=cameraTarget.clone(),endP=new THREE.Vector3(...position),endT=new THREE.Vector3(...target),doorStart=doorProgress;let began=null,completed=false;
 const apply=t=>{
   const finalView=t===1?resolveFinalView?.():null;
   if(finalView){endP.copy(finalView.position);endT.copy(finalView.target)}
   camera.position.lerpVectors(startP,endP,t);cameraTarget.lerpVectors(startT,endT,t);camera.lookAt(cameraTarget);if(entered){doorProgress=doorStart+(1-doorStart)*t;doorPose()}render();if(t===1){if(walking||seatMode){const direction=cameraTarget.clone().sub(camera.position).normalize();yaw=Math.atan2(-direction.x,-direction.z);pitch=Math.asin(THREE.MathUtils.clamp(direction.y,-1,1))}syncControls();if(!completed){completed=true;onComplete?.()}}
 };
 if(reduced.matches||duration===0){apply(1);return}
 finishFlight=()=>apply(1);
 const step=now=>{if(began===null)began=now;const t=Math.min(1,(now-began)/duration);if(t<1){apply(clockEase(t));cameraFrame=requestAnimationFrame(step)}else{cameraFrame=0;finishFlight=null;apply(1)}};cameraFrame=requestAnimationFrame(step);
}
function requestSiteWorks(kind,required=false){
 const state=kind==='quay'?'quayStatus':'streetStatus';
 if(!roomAtmosphere || ['loading','ready'].includes(shell.dataset[state]))return;
 shell.dataset[state]='loading';
 return roomAtmosphere.loadSiteWorks(kind).then(()=>{
   shell.dataset[state]='ready';
 }).catch(error=>{shell.dataset[state]='unavailable';if(required)throw error});
}
function startVisitAssets(){
 if(visitStarted||!camera||contextLost)return;
 visitStarted=true;
}
const printLoader=new THREE.ImageLoader();
function updatePrints(){
 // Only the drawing on the desks is visible across the entire hall.
 for(const art of artworks){
   if(art.requested || (art.id!=='floor-5np' && (!art.mount || camera.position.distanceToSquared(art.mount)>196)))continue;
   art.requested=true;
   printLoader.load(art.preview||art.image,image=>{
     art.previewReady=true;
     // WebGL2 texture storage has a fixed size after the first upload.
     art.texture.dispose();
     art.texture.image=image;art.texture.needsUpdate=true;scheduleRender();
   },undefined,()=>{art.previewFailed=true;});
 }

}
function markEntered(){
 startVisitAssets();
 entered=true;shell.classList.add('entered');
 host.setAttribute('role','group');host.setAttribute('aria-label','Modelářská dílna. Vyberte stůl kliknutím nebo použijte nástěnnou mapu.');host.removeAttribute('aria-disabled');
 if(shell.dataset.entryComplete!=='false')document.body.classList.remove('gallery-at-entry');
}
function overview(){setWalking(false);selected=-1;activeNote=null;$('selectedExhibit').hidden=true;updateSelection();markEntered();flyTo([0,4.3,space.depth-1.2],layout.entryLookAt);say('Pohled do dílny. Klikněte na model, nebo na volnou podlahu pro přechod.')}
const entryStation=new URLSearchParams(location.search).get('misto');
const benchVisit=entryStation==='ponk', pendantVisit=entryStation==='svitidla', atlasVisit=entryStation==='atlas';
function lampView(){
 return mobile.matches ? {eye:[-4.95,3.2,27.6],at:[-2.95,4.06,22.55]} :
   {eye:[-4.8,3.2,27.3],at:[-2.0,4.35,21.65]};
}
function visitLamps(){
 if(!galleryReady||!camera)return;
 const view=lampView();
 const panel=document.querySelector('.lighting-control');
 panel.open=false;
 selected=-1;detailProject=null;setWalking(true,true);
 flyTo(view.eye,view.at,reduced.matches?0:650);
}

function entryPoint(){
 if(pendantVisit)return lampView().eye;
 if(benchVisit)return [-8.15,3.2,14.85];
 return [0,3.2,layout.entrance.doorPlaneZ-1.5];
}
function entryAim(){
 if(pendantVisit)return lampView().at;
 if(benchVisit)return [-14.48,3.02,11.25];
 return [0,3.0,layout.entrance.doorPlaneZ-9.5];
}
let resumeEntryAnimation=null;
let pauseEntryAnimation=null;
function enterGallery(){
 if(!galleryReady||entered||!camera||!tables.length)return;
 stopFrames();
 shell.dataset.entryComplete='false';
 selected=-1;activeNote=null;mapMode=false;seatMode=null;
 markEntered();
 controls.enabled=false;
 if(!lightWasChosen&&lighting.preset!=='day'){lighting.preset='day';applyLighting()}
 updateSelection();
 $('selectedExhibit').hidden=true;
 $('navigationMode').textContent='Vstup do dílny';
 say('Dveře se otevírají. Vstupujete do dílny.');

 const from=camera.position.clone();
 const end=new THREE.Vector3(...entryPoint()),target=new THREE.Vector3(...entryAim());
 const startDirection=cameraTarget.clone().sub(from).normalize();
 const endDirection=target.clone().sub(end).normalize();
 const poster=$('entrancePoster');
 const shortVisit=reduced.matches;
 const directLink=benchVisit||pendantVisit||atlasVisit;
 const handoff=210, opening=shortVisit?850:1350;
 const walkStart=handoff+(shortVisit?660:700), crossing=shortVisit?2850:4050;
 let elapsed=0,previousFrame=null,move=0;
 function setEntryLens(){
   const width=host.clientWidth,height=host.clientHeight;
   const walkLens=galleryFieldOfView(width,height,true);
   const openingLens=shortVisit?walkLens:galleryFieldOfView(width,height,false);
   const fov=THREE.MathUtils.lerp(openingLens,walkLens,move);
   if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix()}
 }
 function pose(progress){
   move=progress;
   camera.position.lerpVectors(from,end,progress);
   cameraTarget.lerpVectors(startDirection,endDirection,progress).normalize()
     .multiplyScalar(8).add(camera.position);
   camera.lookAt(cameraTarget);
   setEntryLens();
 }
 completeEntry=()=>{
   resumeEntryAnimation=null;
   pauseEntryAnimation=null;
   poster.hidden=true;
   doorProgress=1;doorPose();pose(1);
   // Free walking takes over the final pose without asking the navigation
   // system to pick a new start position or start a second camera flight.
   setTravelMode(true);
   yaw=Math.atan2(-endDirection.x,-endDirection.z);
   pitch=Math.asin(endDirection.y);
   shell.dataset.entryComplete='true';
   document.body.classList.remove('gallery-entering','gallery-at-entry');
   updateSelection();
   syncControls();
   if(shell.contains(document.activeElement)||document.activeElement===document.body)host.focus({preventScroll:true});
   say($('walkHelp').textContent);
   renderer.shadowMap.needsUpdate=true;
   render();
 };
 const finish=()=>{
   const callback=completeEntry;
   completeEntry=null;
   callback?.();
 };
 if(directLink){finish();return}
 pose(0);
 poster.classList.add('entrance-dissolve');
 const canAnimate=()=>visible&&!document.hidden&&!contextLost&&!document.querySelector('dialog[open]');
 function step(now){
   cameraFrame=0;
   if(!canAnimate()){previousFrame=null;return}
   // Keep tab switches and expensive frames from skipping the threshold.
   if(previousFrame!==null)elapsed+=Math.min(48,now-previousFrame);
   previousFrame=now;
   if(elapsed>=walkStart+crossing){finish();return}
   if(elapsed>=handoff)poster.hidden=true;
   doorProgress=THREE.MathUtils.smoothstep(elapsed,handoff,handoff+opening);
   doorPose();
   pose(THREE.MathUtils.smoothstep(elapsed,walkStart,walkStart+crossing));
   render();
   cameraFrame=requestAnimationFrame(step);
 }
 resumeEntryAnimation=()=>{if(!cameraFrame&&canAnimate())cameraFrame=requestAnimationFrame(step)};
 pauseEntryAnimation=()=>{cancelAnimationFrame(cameraFrame);cameraFrame=0;previousFrame=null};
 resumeEntryAnimation();
}
function focusProject(id,scroll=false,move=true,duration=900){
 if(!galleryReady||contextLost)return;
 const i=projects.findIndex(p=>p.id===id);if(i<0)return;
 if(completeEntry)stopFrames();
 if(!lightWasChosen&&lighting.preset!=='day'){lighting.preset='day';applyLighting()}
 if(id==='bystrc')requestSiteWorks('quay');
 if(shell.dataset.streetStatus==='unavailable')requestSiteWorks('streets');
 detailProject=null;
 prioritizeModel(id,{retry:true});mapMode=false;seatMode=null;lastProject=id;activeNote=null;selected=i;shell.dataset.selectedProject=id;markEntered();setWalking(false);const p=projects[i],t=tables[i];
 $('selectedExhibit').hidden=false;$('selectedLocation').textContent=[p.city,p.year].filter(Boolean).join(' · ');$('selectedName').textContent=p.name;$('selectedScale').textContent=p.id==='koupelni'?KOUPLENI_MODEL_NOTE:`Měřítko ${DISPLAY_SCALE_LABEL} · podle dodaného modelu`;
 updateSelection();
 if(t&&move){
   const fov=galleryFieldOfView(host.clientWidth,host.clientHeight,false);
   if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();shell.dataset.fov=String(fov)}
   const aspect=camera.aspect,isMobile=mobile.matches,view=exhibitView(t,camera,THREE,isMobile,tables);
   flyTo(view.position.toArray(),view.target.toArray(),duration,()=>{
     canonicalOrbitView={table:t,position:camera.position.clone(),target:cameraTarget.clone()};
   },()=>camera.aspect!==aspect||camera.fov!==fov||mobile.matches!==isMobile?exhibitView(t,camera,THREE,mobile.matches,tables):null);
 }
 if(scroll||(move&&shell.getBoundingClientRect().top < -host.clientHeight*.17)){
   shell.scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});
 }
 document.querySelector('.project-picker').open=false;say(`Model ${i+1} z ${projects.length}: ${p.name}. Tahem do stran můžete model obejít.`);
}
function setDetailView(instant=false){
 const table=tables[selected], id=projects[selected]?.id;
 if(!table || !detailLabel(id) || walking || mapMode || seatMode)return;
 if(detailProject===id){focusProject(id,false,true,instant?0:560);return}
 detailProject=id;
 activeNote=null;
 canonicalOrbitView=null;
 prioritizeModel(id,{retry:true});
 const capture=()=>modelDetailView(THREE,table,camera);
 const view=capture(), aspect=camera.aspect, fov=camera.fov;
 flyTo(view.position.toArray(),view.target.toArray(),instant?0:620,()=>{
   canonicalOrbitView={table,position:camera.position.clone(),target:cameraTarget.clone()};
 },()=>camera.aspect!==aspect||camera.fov!==fov?capture():null);
 updateSelection();
 say(detailLabel(id)+'. Tažením můžete detail obejít.');
}
function updateSelection(){syncMapLighting();$('walkPad').hidden=!entered||!walking||mapMode||!!seatMode;$('orbitToolbar').hidden=mobile.matches||!entered||walking||mapMode||!!seatMode||selected<0;$('projectPager').hidden=!entered||selected<0||mapMode||!!seatMode;$('walkToggle').hidden=walking&&selected<0;$('pagerName').textContent=selected>=0?projects[selected]?.name:'Vybrat projekt';$('pagerDetail').disabled=selected<0;shell.dataset.mode=mapMode?'map':seatMode?'seated':walking?'walk':selected>=0?'orbit':'entry';shell.dataset.selectedProject=selected>=0?(projects[selected]?.id||''):'';
 const orbiting=shell.dataset.mode==='orbit', id=projects[selected]?.id;
 if(!orbiting)detailProject=null;
 const closeUp=Boolean(orbiting && id===detailProject);
 shell.dataset.framing=closeUp?'detail':'whole';
 if(orbiting){
   const image=String(closeUp?detailPhoto(id):1).padStart(2,'0');
   const thumbUrl='assets/v23/portfolio/'+id+'/'+image+'-sm.webp';
   if($('selectedImage').getAttribute('src')!==thumbUrl)$('selectedImage').src=thumbUrl;
   $('pagerScale').textContent=closeUp?'Fotografie detailu ↗':'Fotografie a projekt ↗';
 }
 const detailButton=$('modelDetailView');
 detailButton.hidden=!orbiting;
 detailButton.setAttribute('aria-pressed',String(closeUp));
 $('detailAction').textContent=closeUp?'Celý model':'Detail 3D';
 $('detailSubject').textContent=detailLabel(id)||'';
 roomAtmosphere?.focusModelShadows?.(orbiting ? tables[selected] : null);
 syncProjectLinks();
 $('walkHelp').textContent=walking&&selected<0?(mobile.matches?'Projděte si dílnu. Šipkami se pohybujte, tahem do stran se rozhlížejte. Klepnutím vyberte stavbu.':'Projděte si dílnu. Šipky nebo WASD pro chůzi · podržte Shift pro běh · tažením se rozhlédnete.'):
 mobile.matches?(seatMode?'Tahem do stran se rozhlédněte. Svisle posouváte stránku.':walking?'Šipkou uděláte krok. Tahem do stran se rozhlédnete.':'Svisle posouváte stránku · do stran otáčíte model · dvěma prsty přibližujete.'):(seatMode?'Tažením nebo šipkami se rozhlédněte · tlačítkem Vstát pokračujete':walking?'Šipky / WASD pro chůzi · Shift pro běh · tažením se rozhlédnete.':selected>=0&&!mapMode&&!seatMode?'Tažením otáčejte model. Šipky ← → otáčejí, + / − přibližují.':'Klikněte na projekt a prohlédněte si model.');
 if($('navigationMode'))$('navigationMode').textContent=mapMode?'Atlas míst':seatMode?'Pohled z lavičky':walking?'Chůze dílnou':selected>=0?'Obcházení modelu':'Vstup do dílny';
 $('tourPosition').textContent=selected<0?'PŘEHLED DÍLNY':`STŮL ${selected+1} / ${projects.length}`;
 document.querySelectorAll('[data-focus]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.focus===projects[selected]?.id)));
 if(camera){
   const fov=galleryFieldOfView(host.clientWidth,host.clientHeight,walking);
   if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();shell.dataset.fov=String(fov)}
 }
 updateHotspots();updateWallMap();scheduleRender();
}
function clearFloor(x,z){return floorNavigation.clear(x,z)}
function walkPosition(x,z){return clearFloor(x,z)?[x,z]:null}
function setTravelMode(value){
 walking=value;seatMode=null;mapMode=false;activeNote=null;shell.classList.toggle('walking',value);$('walkPad').hidden=!entered||!value;$('walkToggle').setAttribute('aria-pressed',String(value));$('walkToggle').innerHTML=value?'Prohlédnout model <span>↗</span>':'Procházet dílnu <span>↗</span>';if(controls)controls.enabled=!value&&selected>=0;
 clearMovementKeys();cancelAnimationFrame(movementFrame);movementFrame=0;lastMove=0;
}
function setWalking(value,keepPosition=false){
 setTravelMode(value);
 if(value){markEntered();$('selectedExhibit').hidden=true;let pos=keepPosition?walkPosition(camera.position.x,camera.position.z):null;const direction=cameraTarget.clone().sub(camera.position);yaw=keepPosition?Math.atan2(-direction.x,-direction.z):0;pitch=keepPosition?Math.asin(THREE.MathUtils.clamp(direction.clone().normalize().y,-.7,.7)):-.05;const x=pos?pos[0]:entryPoint()[0],z=pos?pos[1]:entryPoint()[2];flyTo([x,3.2,z],[x-Math.sin(yaw)*Math.cos(pitch)*8,3.2+Math.sin(pitch)*8,z-Math.cos(yaw)*Math.cos(pitch)*8],keepPosition?0:600);say('Pohyb: šipky nebo palcový ovladač. Rozhlížení: tažením. Klikněte na model, obraz nebo volnou podlahu.');host.focus({preventScroll:true})}
 updateSelection();
}
function orbitAction(action){
 if(!camera||selected<0||walking||mapMode||seatMode)return;
 if(action==='reset'){focusProject(projects[selected].id);return}
 const offset=camera.position.clone().sub(cameraTarget),distance=offset.length();
 if(action==='left'||action==='right')offset.applyAxisAngle(new THREE.Vector3(0,1,0),action==='left'?-.26:.26);
 if(action==='near'||action==='far')offset.multiplyScalar(action==='near'?.78:1.28);
 const min=controls?.minDistance??2.5,max=controls?.maxDistance??6;
 const radius=THREE.MathUtils.clamp(offset.length(),min,max);
 offset.normalize();offset.multiplyScalar(orbitDistance(tables[selected],cameraTarget,offset,radius));
 const next=cameraTarget.clone().add(offset);
 flyTo(next.toArray(),cameraTarget.toArray(),reduced.matches?0:260);
}
function ensureMovement(){if(!movementFrame&&walking){if(!shell.classList.contains('walk-guidance-used'))shell.classList.add('walk-guidance-used');movementFrame=requestAnimationFrame(moveLoop)}}
function moveLoop(now){
 movementFrame=0;
 if(!walking||!visible||document.hidden||document.querySelector('dialog[open]')){lastMove=0;return}
 const dt=lastMove?Math.min(.035,(now-lastMove)/1000):.016;lastMove=now;
 if(keys.has('turnLeft'))yaw+=dt*1.35;if(keys.has('turnRight'))yaw-=dt*1.35;
 const forward=Number(keys.has('forward'))-Number(keys.has('back'));
 const strafe=Number(keys.has('right'))-Number(keys.has('left'));
 const stride=shiftHeld && (forward||strafe) ? runMultiplier : 1;
 const f=navForward+forward*stride, side=navSide+strafe*stride;
 if(f||side){
   route=null;cancelAnimationFrame(cameraFrame);cameraFrame=0;finishFlight=null;
   const step=walkSpeed*dt/Math.max(1,Math.hypot(f,side)/stride);
   const b=space.navigationBounds(),pos=camera.position;
   const nx=THREE.MathUtils.clamp(pos.x+(-Math.sin(yaw)*f+Math.cos(yaw)*side)*step,b[0],b[2]);
   const nz=THREE.MathUtils.clamp(pos.z+(-Math.cos(yaw)*f-Math.sin(yaw)*side)*step,b[1],b[3]);
   if(nx!==pos.x && floorReach(pos.x,pos.z,nx,pos.z))pos.x=nx;
   if(nz!==pos.z && floorReach(pos.x,pos.z,pos.x,nz))pos.z=nz;
 }
 if(route){
   let distance=3.5*dt;
   while(route.length&&distance>0){
     const [x,z]=route[0],pos=camera.position;
     const dx=x-pos.x,dz=z-pos.z,length=Math.hypot(dx,dz);
     if(length<=distance){
       pos.x=x;pos.z=z;distance-=length;route.shift();
     }else{
       pos.x+=dx/length*distance;pos.z+=dz/length*distance;distance=0;
     }
   }
   if(!route.length){
     const arrive=routeOnArrival;
     route=null;routeOnArrival=null;
     if(arrive){arrive();return}
   }
 }
 camera.position.y=3.2;lookFromWalk();render();
 if(keys.size||navForward||navSide||route)ensureMovement();else lastMove=0;
}
function floorReach(ax,az,bx,bz){return floorNavigation.reach(ax,az,bx,bz)}
function walkTo(x,z,onArrival=null){
 if(!walking)setWalking(true,true);
 stopFrames();
 const result=findPath({reach:floorReach},[camera.position.x,camera.position.z],[x,z],{
   cell:.25,bounds:space.navigationBounds(),snap:.25,maxChecks:40000
 });
 const end=result.points.at(-1);
 routeOnArrival=end[0]===x&&end[1]===z?onArrival:null;
 route=result.points.length>1?result.points.slice(1):null;
 shell.dataset.routePoints=String(route?.length||0);
 if(!route)return;
 say(result.complete?'Přecházíte na vybrané místo. Šipkou nebo tažením můžete změnit směr.':'K tomuto místu není volný průchod. Přesun k nejbližšímu volnému místu.');
 ensureMovement();
}
function lookFromWalk(){cameraTarget.set(camera.position.x-Math.sin(yaw)*Math.cos(pitch)*8,camera.position.y+Math.sin(pitch)*8,camera.position.z-Math.cos(yaw)*Math.cos(pitch)*8);camera.lookAt(cameraTarget)}
function startStep(key){if(!walking)setWalking(true,true);keys.add(key);ensureMovement()}
function openCompany(id){suspendNavigation();showCompany(id)}
function projectPageUrl(id){
 const path='projekty/'+encodeURIComponent(id)+'.html';
 const query=new URLSearchParams();
 if(lightWasChosen && lighting.preset!=='day')query.set('svetlo',lighting.preset==='evening'?'noc':'neon');
 if(modelFinish==='original')query.set('material','puvodni');
 if(detailProject===id){
   query.set('pohled','detail');
   query.set('snimek',String(detailPhoto(id)));
 }
 if(keyAngle)query.set('uhel',String(keyAngle));
 return query.size?path+'?'+query:path;
}
function openProject(id){
 if(!projects.some(project=>project.id===id))return;
 suspendNavigation();
 const url=new URL(projectPageUrl(id),location.href);
 if(selected>=0 && projects[selected].id===id && !walking && !mapMode){
   url.searchParams.set('z','dilna');
   // The model's own link always gives the composed view. Back restores this orbit.
   const resume=new URL(location.pathname,location.origin);
   resume.searchParams.set('projekt',id);
   for(const [key,value] of url.searchParams){
     if(!['z','snimek'].includes(key))resume.searchParams.set(key,value);
   }
   try{
     sessionStorage.setItem('hiarch:view:'+id,JSON.stringify({
       eye:camera.position.toArray(),aim:cameraTarget.toArray(),aspect:camera.aspect,
       detail:detailProject===id,color:lighting.color,intensity:lighting.intensity
     }));
     resume.searchParams.set('navrat','1');
   }catch{}
   history.replaceState(history.state,'',resume);
 }
 location.assign(url.href);
}
function returnView(id,query){
 if(query.get('navrat')!=='1')return;
 try{
   const saved=JSON.parse(sessionStorage.getItem('hiarch:view:'+id));
   if(!saved || saved.detail!==(query.get('pohled')==='detail'))return;
   if(/^#[a-f0-9]{6}$/i.test(saved.color) && saved.intensity>=0 && saved.intensity<=1.5){
     lighting.color=saved.color;
     lighting.intensity=Number(saved.intensity);
     $('ledIntensity').value=Math.round(lighting.intensity*100);
     applyLighting();
   }
   if(Math.abs(camera.aspect-saved.aspect)>.12)return;
   if(![saved.eye,saved.aim].every(v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<100)))return;
   if(cameraTarget.distanceTo(new THREE.Vector3(...saved.aim))>.1)return;
   canonicalOrbitView=null;
   flyTo(saved.eye,saved.aim,0);
 }catch{}
}
function setModelFinish(value){
 if(value!=='original' && value!=='plastic')return;
 modelFinish=value;
 setOriginalDetails(value==='original');
 roomAtmosphere?.setModelFinish(value);
 if(windowGlazing)windowGlazing.mesh.visible=value==='original';
 shell.dataset.modelFinish=value;
 updateKeyControl();
 shell.dataset.lightingProfile=value==='plastic'?'workshop-side-light':'original';
 for(const button of document.querySelectorAll('button[data-model-finish]')){
   button.setAttribute('aria-pressed',String(button.dataset.modelFinish===value));
 }
 syncProjectLinks();
 scheduleRender();
}
function syncProjectLinks(){
 for(const card of document.querySelectorAll('[data-project-card]')){
   card.querySelector('.project-card-link').href=projectPageUrl(card.dataset.projectCard);
 }
}
function buildInterface(){
 $('pickerCount').textContent=String(projects.length);
 $('exhibitPicker').innerHTML=projects.map((p,i)=>`<button type="button" data-focus="${esc(p.id)}"><img src="${esc(thumb(p))}" alt="" loading="lazy"><span><b>${esc(p.name)}</b><small>${esc(p.city)}</small></span><span class="picker-index">${String(i+1).padStart(2,'0')}</span></button>`).join('');
 syncProjectLinks();
}
function textureText(lines,{width=1024,height=256,color='#e1efd9',glow=false}={}){
 const c=document.createElement('canvas');c.width=width;c.height=height;const x=c.getContext('2d');x.clearRect(0,0,width,height);x.textAlign='center';x.textBaseline='middle';
 lines.forEach((line,i)=>{let size=height/(lines.length===1?1.7:3.5);x.font=`500 ${size}px "Space Grotesk", sans-serif`;while(size>8&&x.measureText(line).width>width*.92){size-=2;x.font=`500 ${size}px "Space Grotesk", sans-serif`}x.fillStyle=color;if(glow){x.shadowColor=color;x.shadowBlur=height*.065}x.fillText(line,width/2,height*(i+.5)/lines.length);if(glow){x.shadowBlur=0;x.fillText(line,width/2,height*(i+.5)/lines.length)}});
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=renderer.capabilities.getMaxAnisotropy()>2?2:1;return t;
}
function mat(color,extra={}){return new THREE.MeshStandardMaterial({color,roughness:.85,metalness:.03,...extra})}
function box(w,h,d,x,y,z,material,parent=scene){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
function glowPlane(w,h,x,y,z,text,color='#dceccc'){
 const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:textureText([text],{glow:true,color}),transparent:true,depthWrite:false,toneMapped:false}));m.position.set(x,y,z);scene.add(m);return m;
}
function buildRoom(){
 const meta=industrialAssets.metadata;
 space=createGallerySpace(meta);layout=meta.visitorLayout || meta;
 sceneObstacles=hallFurnitureObstacles(layout);
 const room=buildGalleryRoom({THREE,renderer,projects,makeProjectModel:(id,T)=>makeProjectModel(id,T,Math.min(renderer.capabilities.getMaxAnisotropy(),mobile.matches||limitedDevice?2:6)),labelTexture:textureText,artworks,requestRender:scheduleRender,industrialAssets});roomAtmosphere=room;scene=room.scene;benches=room.benches||[];pickOccluders=pickOccluderNames.map(name=>scene.getObjectByName(name)).filter(Boolean);windowGlazing=createStaticWindowGlazing({THREE,scene,layouts:windowLayouts});setModelFinish(modelFinish);tables.length=0;shell.dataset.floorReflections='room-probe';shell.dataset.floorMirrorPasses='0';shell.dataset.architectureBatches=String(scene.userData.staticArchitecture?.batches||0);shell.dataset.entranceDesign=scene.userData.entranceDesign||'';shell.dataset.modelWindows=String(room.tables.find(t=>t.featured)?.model?.userData.windowCount||0);tables.push(...room.tables);sceneObstacles.push(...workshopObstacles(tables));floorNavigation=createFloorNavigation(space,[
   ...sceneObstacles.map(obstacle=>floorBox(obstacle)),
   ...tables.map(table=>floorBox({...table,halfWidth:table.width/2,halfDepth:table.depth/2},.35))
 ]);for(const table of tables){table.planters=[];table.neighbours=tables;table.orbitBounds=space.orbitBounds;table.focusViews=layout.focusViews?.[table.group.userData.projectId];addGlazedTable(table)}shell.dataset.modelSizing=DISPLAY_SCALE_LABEL;shell.dataset.hallAuthoring='Blender';shell.dataset.hallPhysicalMetres=space.width+' × '+space.depth;shell.dataset.modelPlacement=JSON.stringify(tables.map(t=>({id:t.group.userData.projectId,...t.model.userData.displayPlacement})));shell.dataset.koupelniBatches=JSON.stringify(tables.find(t=>t.featured)?.model.userData.staticBatches || {});pickables.push(...room.pickables);doors=room.doors;doors.forEach(d=>d.userData.closedX=d.position.x);installModel=room.replaceModel;loadPlinthContact=room.loadPlinthContact;lightRig=room.setLighting;wallMap=addWallMap({THREE,scene,projects,pickables,compact:mobile.matches||limitedDevice,requestRender:scheduleRender});const mapLight=galleryMapLight=new THREE.PointLight(0xf4f4dd,5,7,2);const atlas=layout.atlasCenter||layout.atlasPosition||[-space.width+.40,3.3,14.65*space.stretch];wallMap.group.position.fromArray(atlas);wallMap.group.rotation.y=Math.PI/2;const mapScale=.46;
 wallMap.group.scale.setScalar(mapScale);
 const mapView=(position)=>position.map((v,i)=>atlas[i]+(v-atlas[i])*mapScale/.74);
 wallMap.lookFrom=mapView(layout.atlasCamera);wallMap.mobileLookFrom=mapView(layout.atlasCameraMobile);wallMap.lookAt=atlas;wallMap.group.updateMatrixWorld(true);mapLight.position.set(atlas[0]+.9,atlas[1]+1.8,atlas[2]);scene.add(mapLight);
 pickables.push(wallMap.group);
 updatePickRoots();
 applyLighting();
 // From outside the entrance the far side of the park dome is up to 269 world units away.
 camera=new THREE.PerspectiveCamera(mobile.matches?84:52,1,.035,280);camera.position.set(mobile.matches?0:.35,3.15,space.depth+(mobile.matches?4.15:3.9));cameraTarget.set(-.32,2.92,space.depth-4.0);camera.lookAt(cameraTarget);doorPose();
 controls=new OrbitControls(camera,renderer.domElement);syncTouchPolicy();controls.enabled=false;controls.enableDamping=false;controls.enablePan=false;controls.minPolarAngle=0;controls.maxPolarAngle=Math.PI;controls.rotateSpeed=.65;controls.zoomSpeed=.8;controls.target.copy(cameraTarget);controls.update();controls.addEventListener('change',()=>{
   cameraTarget.copy(controls.target);
   if(controls.enabled&&selected>=0){
     desktopOffset.copy(camera.position).sub(cameraTarget);
     const r=desktopOffset.length();desktopOffset.normalize();
     const safe=orbitDistance(tables[selected],cameraTarget,desktopOffset,r);
     if(Math.abs(r-safe)>.0001)camera.position.copy(cameraTarget).addScaledVector(desktopOffset,safe);
   }
   scheduleRender();
 });controls.addEventListener('start',()=>{touchRadius=0;cancelAnimationFrame(cameraFrame);cameraFrame=0});
}
function updateHotspots(){
 const layer=$('hotspotLayer');if(!layer||!camera)return;const show=entered&&!walking&&!mapMode&&tables[selected]?.featured;layer.hidden=!show;if(!show){$('annotationCard').hidden=true;return}
 if(!layer.children.length)layer.innerHTML='<button class="info-dock-button" data-note="facade" aria-label="Architektura"><span>Architektura</span><i>+</i></button><button class="info-dock-button" data-note="conversion" aria-label="O stavbě"><span>O stavbě</span><i>+</i></button>';
 const card=$('annotationCard');card.hidden=!activeNote;if(activeNote){card.style.left=mobile.matches?'5vw':'3.5vw';card.style.top='auto';card.style.bottom=mobile.matches?'225px':'160px'}
}
function syncMapLighting(){if(galleryMapLight)galleryMapLight.intensity=lighting.preset==='day'||mapMode?5:.3;if(!wallMap)return;wallMap.group.traverse(o=>{for(const m of Array.isArray(o.material)?o.material:[o.material]){if(!m?.isMeshBasicMaterial&&!m?.isLineBasicMaterial)continue;if(!mapColors.has(m))mapColors.set(m,m.color.clone());m.color.copy(mapColors.get(m)).multiplyScalar(lighting.preset==='day'||mapMode?1:.27)}})}
function applyLighting(){if(!lightRig)return;lightRig(lighting);$('viewLamps').hidden=lighting.preset==='day';$('accentLabel').textContent=lighting.preset==='neon'?'Síla neonu':'Síla podsvícení';updateKeyControl();windowGlazing?.setLighting(lighting);shell.dataset.litExhibits=String(scene.userData.fixedExhibitLights?.filter(l=>l.intensity>0).length||0);shell.dataset.neonModels=String(scene.userData.allExhibitLighting?.count||0);shell.dataset.fixturePositions=JSON.stringify(scene.userData.fixedExhibitLights||[]);shell.dataset.exhibitLightStrength=String(scene.userData.allExhibitLighting?.strength||0);shell.dataset.roomFinish=scene.userData.roomFinish||'';syncMapLighting();renderer.toneMappingExposure=lighting.preset==='day'?1.05:lighting.preset==='neon'?.84:.89;shell.dataset.lightingProfile=roomAtmosphere?.modelFinish==='plastic'?'workshop-side-light':'original';shell.dataset.lighting=lighting.preset;shell.dataset.ledColor=lighting.color;$('lightingValue').textContent=Math.round(lighting.intensity*100)+' %';document.querySelectorAll('.light-presets button[data-light-preset]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.lightPreset===lighting.preset)));document.querySelectorAll('.led-colors button[data-led-color]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ledColor===lighting.color)));scheduleRender()}
let atlasUI, atlasReady, atlasStyles, mapBookmark=null;
function loadAtlasUI(){
 if(atlasReady)return atlasReady;
 if(!atlasStyles){
   atlasStyles=new Promise((resolve,reject)=>{
     const link=document.createElement('link');
     link.rel='stylesheet';
     link.href=new URL('./workshop-atlas-v41.css?v=41.3',import.meta.url);
     link.onload=resolve;
     link.onerror=()=>{link.remove();atlasStyles=null;reject(new Error('Atlas stylesheet unavailable'))};
     document.head.append(link);
   });
 }
 const boundary=fetch('assets/v2/czech-detailed.geojson').then(r=>r.ok?r.json():null).catch(()=>null);
 atlasReady=Promise.all([import('./workshop-atlas-v41.js?v=41.1'),boundary,atlasStyles]).then(([module,geo])=>{
   atlasUI=module.createWorkshopAtlas({
     layer:$('wallMapLayer'),projects,geo,projectUrl:projectPageUrl,
     onClose:leaveWallMap,
     onModel:id=>{focusProject(id);host.focus({preventScroll:true})}
   });
   return atlasUI;
 }).catch(error=>{atlasReady=null;throw error});
 return atlasReady;
}
function updateWallMap(){
 $('wallMapButton').setAttribute('aria-expanded',String(mapMode));
 if(mapMode)return;
 mapBookmark=null;
 if(shell.classList.contains('atlas-reading')){
   atlasUI?.hide();
   $('wallMapLayer').hidden=true;
   shell.classList.remove('atlas-reading');
   host.inert=false;
 }
}
function leaveWallMap(){
 const view=mapBookmark;
 if(!view)return;
 mapMode=false;updateWallMap();
 if(view.seat){
   seatMode=view.seat;walking=false;selected=-1;
   updateSelection();$('walkToggle').innerHTML='Vstát a projít dílnu <span>↗</span>';
 }else if(view.project&&!view.walk){
   focusProject(view.project,false,false);detailProject=view.detail;updateSelection();
 }else{
   setTravelMode(view.walk);
   updateSelection();
 }
 flyTo(view.eye,view.aim,reduced.matches?0:620);
 view.trigger.focus({preventScroll:true});
}
async function showWallMap(projectId=null,trigger=host){
 if(!galleryReady||!wallMap||completeEntry)return;
 if(mapMode){leaveWallMap();return}
 const view={seat:seatMode,project:projects[selected]?.id,detail:detailProject,walk:walking,
   eye:camera.position.toArray(),aim:cameraTarget.toArray(),trigger};
 setWalking(false);
 mapMode=true;mapBookmark=view;selected=-1;activeNote=null;
 $('selectedExhibit').hidden=true;markEntered();updateSelection();
 $('walkToggle').innerHTML='Zavřít atlas <span>↩</span>';
 say('Otevírám Atlas míst.');
 const arrival=new Promise(resolve=>{
   flyTo(mobile.matches?wallMap.mobileLookFrom:wallMap.lookFrom,wallMap.lookAt,850,resolve);
 });
 try{
   const [ui]=await Promise.all([loadAtlasUI(),arrival]);
   if(!mapMode||mapBookmark!==view)return;
   $('wallMapLayer').hidden=false;
   shell.classList.add('atlas-reading');host.inert=true;
   ui.open(projectId || view.project);
 }catch{
   if(!mapMode||mapBookmark!==view)return;
   leaveWallMap();
   say('Atlas se nepodařilo načíst. Otevřete jej znovu nebo vyberte stavbu v katalogu.');
 }
}
function showNote(key){const n=noteContent[key];if(!n)return;activeNote=activeNote===key?null:key;$('annotationCard').innerHTML=`<button class="note-close" data-note-close aria-label="Zavřít popisek">×</button><span class="eyebrow">KOUPELNÍ 2 / DETAIL</span><h3>${esc(n.title)}</h3><p>${esc(n.copy)}</p>${key==='hiarch'?'<button data-company="hiarch" class="note-more">O ateliéru HiARCH ↗</button>':'<button class="note-more" data-open="koupelni">Fotografie projektu ↗</button>'}`;updateHotspots();shell.dataset.annotation=activeNote||''}

function openArtwork(id){suspendNavigation();const art=artworks.find(a=>a.id===id);if(!art)return;$('projectDialogBody').innerHTML=`<article class="artwork-detail"><div class="artwork-image"><img src="${esc(art.image)}" alt="${esc(art.title)}"></div><div><span class="eyebrow">KOUPELNÍ 2 / PROJEKTOVÝ PANEL</span><h2>${esc(art.title)}</h2><p>${esc(art.subtitle)}</p><a class="art-project-link" href="projekty/koupelni.html?snimek=${({'floor-5np':11,'axonometry':12,'real-building':1,'interior-living':10,'interior-bedroom':6,'interior-room':6})[id]||1}">Koupelní 2 · otevřít projekt ↗</a><a href="${esc(art.source)}" target="_blank" rel="noopener">Původní projektové podklady ↗</a></div></article>`;if(!$('projectDialog').open)$('projectDialog').showModal()}
// The guestbook sits on the central brass table between the rear sofas.
let bookLoading=false, bookRetry=0;
function loadNearbyBook(){
 if(!scene||!industrialAssets||!entered||bookLoading||performance.now()<bookRetry||camera.position.z>-8)return;
 bookLoading=true;
 industrialAssets.loader.loadAsync(new URL('assets/v39/guestbook.glb',import.meta.url).href).then(({scene:book})=>{
   book.name='Guestbook · Kniha hostů';
   book.position.set(0,1.209,-28.35);
   book.userData.guestbook=true;
   book.traverse(node=>{node.userData.guestbook=true;if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
   const target=new THREE.Mesh(new THREE.BoxGeometry(1.30,1.72,1.32),new THREE.MeshBasicMaterial());
   target.position.y=-.35;target.layers.set(PICK_LAYER);target.userData.guestbook=true;book.add(target);
   scene.add(book);pickables.push(book);updatePickRoots();
   scheduleRender();
 }).catch(()=>{bookLoading=false;bookRetry=performance.now()+15000;});
}
function updatePickRoots(){
 const all=new Set(pickables);
 hitRoots=[...all].filter(object=>{
   for(let parent=object.parent;parent;parent=parent.parent)if(all.has(parent))return false;
   return true;
 });
 hoverRoots=hitRoots.filter(o=>o.userData.artworkId||o.userData.seatId||o.userData.guestbook||o.userData.wallMap);
 for(const t of tables)if(!tableBounds.has(t.group)){
   tableBounds.set(t.group,new THREE.Box3(
     new THREE.Vector3(t.x-t.width/2-.06,0,t.z-t.depth/2-.06),
     new THREE.Vector3(t.x+t.width/2+.06,t.targetY+t.scaledSize.y*.52+.10,t.z+t.depth/2+.06)));
 }
}
const pickerRay=new THREE.Raycaster(),mousePoint=new THREE.Vector2(),floorPoint=new THREE.Vector3();
const pickOccluderNames=['Baked_Stone','Hall_LimeWash','Glass_Clear','Baked_Brick','Baked_FrontBrick'];
let pickOccluders=[];
const floorPlane=new THREE.Plane(new THREE.Vector3(0,1,0),-.025);
pickerRay.layers.enable(PICK_LAYER);
function pointPicker(event){
 const rect=host.getBoundingClientRect();
 mousePoint.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
 pickerRay.setFromCamera(mousePoint,camera);
}
function visiblePickDistance(){
 const hit=pickerRay.intersectObjects(pickOccluders,false)[0];
 return hit?hit.distance:Infinity;
}
function firstPick(roots,limit){
 const candidates=roots.filter(root=>{
   for(let node=root;node;node=node.parent)if(!node.visible)return false;
   const box=tableBounds.get(root);return !box||pickerRay.ray.intersectsBox(box);
 });
 return pickerRay.intersectObjects(candidates,true).find(hit=>reachableHit(hit,limit));
}
function hoverExhibit(event){
 if(!renderer||!camera||gesture||!entered||contextLost)return;
 pointPicker(event);
 const hit=firstPick(hoverRoots,visiblePickDistance())?.object;
 host.style.cursor=hit?'pointer':'grab';
 host.title=hit&&wallMap?.group.getObjectById(hit.id)?'Otevřít Atlas míst':hit?.userData.guestbook?'Otevřít knihu hostů':hit?.userData.artworkId?'Otevřít projektový panel':hit?.userData.seatId?'Posadit se na lavičku':'';
}
let hoverFrame=0;host.addEventListener('pointermove',event=>{if(event.pointerType!=='mouse'||gesture||hoverFrame)return;hoverFrame=requestAnimationFrame(()=>{hoverFrame=0;hoverExhibit(event)})});
function sitAtBench(id){
 const bench=benches.find(b=>b.id===id);
 if(!bench||seatMode===id)return;
 const takeSeat=()=>{
   setWalking(false);selected=-1;seatMode=id;markEntered();
   $('selectedExhibit').hidden=true;updateSelection();
   $('walkToggle').innerHTML='Vstát a projít dílnu <span>↗</span>';
   flyTo(bench.seat,bench.lookAt,700,()=>host.focus({preventScroll:true}));
   say('Sedíte v dílně. Tažením nebo šipkami se rozhlédněte. Tlačítkem Vstát se vrátíte k chůzi.');
 };
 const [x,,z]=bench.approach;
 if(seatMode){standFromBench(()=>walkTo(x,z,takeSeat));return}
 walkTo(x,z,takeSeat);
}
function standFromBench(onComplete){
 const bench=benches.find(b=>b.id===seatMode);
 if(!bench)return;
 const [x,y,z]=bench.approach;
 // Keep movement disabled until the eye has left the occupied sofa footprint.
 flyTo(bench.approach,[x+bench.lookAt[0]-bench.seat[0],y,z+bench.lookAt[2]-bench.seat[2]],600,()=>{
   setWalking(true,true);
   onComplete?.();
 });
}
function pick(event){
 if(!renderer||contextLost||completeEntry||mapMode||!entered)return;pointPicker(event);
 const floorHit=pickerRay.ray.intersectPlane(floorPlane,floorPoint);
 const obstruction=visiblePickDistance();
 const floorDistance=floorHit?camera.position.distanceTo(floorHit):Infinity;
 const hit=firstPick(hitRoots,Math.min(obstruction,floorDistance+.01));
 if(hit){
   let part=hit.object, atlasProject=null;
   while(part){
     atlasProject??=part.userData.projectId;
     if(part.userData.wallMap){showWallMap(atlasProject);return}
     part=part.parent;
   }
 }
 if(hit?.object.userData.guestbook){suspendNavigation();document.dispatchEvent(new Event('workshop:open-book'));return}
 if(hit?.object.userData.linkedStudio && hit.uv?.x>=hit.object.userData.companyMinU){
   openCompany(hit.object.userData.linkedStudio);return;
 }
 if(hit){let o=hit.object;while(o&&!o.userData.wallMap&&!o.userData.annotationId&&!o.userData.companyId&&!o.userData.projectId&&!o.userData.artworkId&&!o.userData.seatId)o=o.parent;if(o?.userData.artworkId){openArtwork(o.userData.artworkId);return}if(o?.userData.seatId){sitAtBench(o.userData.seatId);return}if(o?.userData.annotationId){showNote(o.userData.annotationId);return}if(o?.userData.companyId){openCompany(o.userData.companyId);return}if(o?.userData.projectId){if(!walking&&projects[selected]?.id===o.userData.projectId)openProject(o.userData.projectId);else focusProject(o.userData.projectId);return}}
 if(seatMode||!floorHit||floorDistance>obstruction)return;const pos=walkPosition(floorHit.x,floorHit.z);if(!pos)return;walkTo(pos[0],pos[1]);
}
function addGlazedTable(table){
 if(table&&!table.model.userData.loading)windowGlazing?.addTable(table);
}
function updateModelProgress(state){
 if(!galleryReady)loadProgress('models',state.loadedIds.length/7);
 const missing=Object.keys(state.errors).length;modelStatusSuffix=missing?` ${missing} ze 7 modelů se nepodařilo načíst. Fotografie jsou v detailu projektu.`:'';
 if(status.textContent!==statusMessage+modelStatusSuffix)status.textContent=statusMessage+modelStatusSuffix;
 shell.dataset.detailedModels=['koupelni',...state.fullIds].join(',');
 shell.dataset.loadedModels=state.loadedIds.join(',');shell.dataset.previewModels=state.previewIds.join(',');shell.dataset.whiteModels=state.whiteIds.join(',');
 shell.dataset.modelPayloadBytes=String(state.payloadBytes);shell.dataset.modelErrors=Object.keys(state.errors).join(',');
 shell.dataset.modelFallbacks=Object.keys(state.detailErrors).join(',');shell.dataset.modelManifest=String(state.manifestRevision||'loading');shell.dataset.modelsPending=String(state.pendingIds.length);
 if(state.id&&state.loadedIds.includes(state.id)&&installModel?.(state.id,state.whiteIds.includes(state.id)?'white':state.previewIds.includes(state.id)?'preview':'full')){addGlazedTable(tables.find(t=>t.group.userData.projectId===state.id));shell.dataset.modelPlacement=JSON.stringify(tables.map(t=>({id:t.group.userData.projectId,...t.model.userData.displayPlacement})));shell.dataset.neonModels=String(scene.userData.allExhibitLighting?.count||0);scheduleRender()}
 if(state.id){
   const link=document.querySelector('[data-project-card="'+state.id+'"] .card-actions button');
   if(link)link.textContent=state.errors[state.id]?'Znovu načíst 3D model ↻':'Obejít 3D model ↗';
 }
}
function setFallback(){
 const restoreFocus=shell.contains(document.activeElement);
 galleryReady=false;
 shell.dataset.roomReady='false';
 shell.dataset.renderer='html';
 host.setAttribute('aria-busy','false');
 $('galleryLoading').hidden=true;
 $('entrancePoster').hidden=true;
 $('museumFallback').hidden=false;
 host.inert=true;
 host.setAttribute('aria-disabled','true');
 host.setAttribute('aria-hidden','true');
 document.body.classList.remove('gallery-entering');
 document.body.classList.add('gallery-fallback');
 document.body.classList.remove('gallery-at-entry');
 if(restoreFocus)$('retryGallery').focus({preventScroll:true});
 say('Fotografie a výkresy jsou v přehledu projektů.');
}
let transferEntryFocus=false;
function unlockEntrance(keepPoster=false){
 transferEntryFocus=$('galleryLoading').contains(document.activeElement);
 galleryReady=true;
 shell.dataset.renderer='webgl';
 shell.dataset.roomReady='true';
 shell.dataset.readyMs=performance.now().toFixed(1);
 host.setAttribute('aria-busy','false');
 $('galleryLoading').hidden=true;
 $('entrancePoster').hidden=!keepPoster;
 $('museumFallback').hidden=true;
 host.inert=false;host.tabIndex=0;
 host.removeAttribute('aria-hidden');
 host.setAttribute('aria-disabled','false');
 for(const button of document.querySelectorAll('.card-actions [data-focus]'))button.disabled=false;
 say('Dílna je připravená.');
}
async function init(){
 const wasEntryLink=location.hash==='#vstoupit';
 if(wasEntryLink)history.replaceState(history.state,'',location.pathname+location.search);
 try{const response=await fetch('assets/v29/projects.json');if(!response.ok)throw Error();const data=await response.json();projects=data.projects||[];if(!projects.length)throw Error();lastProject=projects[0].id;}catch{setFallback();say('Projektové podklady se nepodařilo načíst. Obnovte stránku.');return}
 buildInterface();
 const query=new URLSearchParams(location.search);
 const linkedProject=projects.find(p=>p.id===query.get('projekt'));
 const linkedLight=new Map([['den','day'],['noc','evening'],['neon','neon']]).get(query.get('svetlo'));
 if(linkedLight){lighting.preset=linkedLight;lightWasChosen=true;syncProjectLinks()}
 else if(linkedProject)lighting.preset='day';
 try{
   renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
   loadProgress('sources',.3);
   shell.dataset.modelLoadStartMs=performance.now().toFixed(1);
   await Promise.all([
     loadClientModels(THREE,{onUpdate:updateModelProgress,original:modelFinish==='original'}).then(state=>{
       if(state.loadedIds.length!==7||Object.keys(state.errors).length)throw Error('Incomplete model set');
       shell.dataset.modelsCompleteMs=performance.now().toFixed(1);
     }),
     loadIndustrialAssets({THREE,mobile:mobile.matches||limitedDevice,onHallProgress:event=>{
       if(event.total>0)loadProgress('hall',.9*event.loaded/event.total);
     }}).then(assets=>{industrialAssets=assets;loadProgress('hall',1)}),
     document.fonts.load('500 20px "Space Grotesk"','Modelářská dílna · Koupelní 2').catch(()=>{}),
     fetch('assets/v21/window-layouts.json').then(r=>r.json()).then(d=>windowLayouts=d.layouts||{}).catch(()=>{shell.dataset.windowGlazingError='window-layout'}),
     fetch('assets/v7/art/artworks.json?v=20.1').then(r=>r.json()).then(data=>{
       const paper=document.createElement('canvas');paper.width=paper.height=1;
       const ctx=paper.getContext('2d');ctx.fillStyle='#b6ad98';ctx.fillRect(0,0,1,1);
       const loader=new THREE.ImageLoader();
       artworks=data.artworks.map(art=>{
         const texture=new THREE.Texture(paper);
         texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=2;texture.needsUpdate=true;
         const item={...art,texture};
         // The four prints can already be seen through the entrance glass.
         // A tiny preview in the metadata fills their mounts until the visit starts.
         if(art.miniature)loader.load(art.miniature,image=>{
           if(item.previewReady)return;
           texture.dispose();texture.image=image;texture.needsUpdate=true;
           scheduleRender();
         });
         return item;
       });
     }).catch(()=>{})
   ]);
   loadProgress('sources',1);
   renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.domElement.setAttribute('aria-hidden','true');host.append(renderer.domElement);buildRoom();
   if(tables.length!==projects.length||tables.some(t=>t.model.userData.loading))throw Error('Exhibit not mounted');
   loadPlinthContact?.();
   loadProgress('interior',1);
   await Promise.all(['streets','quay'].map(kind=>requestSiteWorks(kind,true)));
   loadProgress('surroundings',1);
   renderer.shadowMap.needsUpdate=true;shell.dataset.exhibits=String(tables.length);shell.dataset.revision='44.0';shell.dataset.reducedMotion=String(reduced.matches);shell.dataset.artworks=String(artworks.length);shell.dataset.facadeMode='geometric';let lastWidth=0,lastHeight=0,lastMobile=mobile.matches;
 let lastOrientation=globalThis.screen?.orientation?.type;
 const resize=()=>{
   const w=host.clientWidth,h=host.clientHeight;
   if(!w||!h||(w===lastWidth&&h===lastHeight))return;
   const isMobile=mobile.matches,orientation=globalThis.screen?.orientation?.type;
   // Mobile browser chrome changes height while scrolling. Keep orbit distance stable then.
   const reframe=lastWidth&&(w!==lastWidth||orientation!==lastOrientation||(!isMobile&&!lastMobile));
   const table=reframe&&selected>=0&&shell.dataset.mode==='orbit'&&!cameraFrame?tables[selected]:null;
   const previousProjection=table?{
     aspect:lastWidth/lastHeight,fov:galleryFieldOfView(lastWidth,lastHeight,false),near:camera.near
   }:null;
   const previousMobile=lastMobile;
   lastWidth=w;lastHeight=h;lastMobile=isMobile;lastOrientation=orientation;
   const ratio=galleryPixelRatio(devicePixelRatio,w,h,isMobile,limitedDevice);
   renderer.setDrawingBufferSize(w,h,ratio);
   camera.aspect=w/h;camera.fov=galleryFieldOfView(w,h,walking);
   camera.updateProjectionMatrix();shell.dataset.fov=String(camera.fov);
   if(table){
     const start=canonicalOrbitView;
     const atStartView=start?.table===table&&camera.position.distanceToSquared(start.position)<.0025&&
       cameraTarget.distanceToSquared(start.target)<.0025;
     if(atStartView){
       const view=detailProject===table.group.userData.projectId?modelDetailView(THREE,table,camera):exhibitView(table,camera,THREE,isMobile,tables);
       camera.position.copy(view.position);cameraTarget.copy(view.target);
     }else{
       const direction=camera.position.clone().sub(cameraTarget),distance=direction.length();
       direction.normalize();
       const oldFit=exhibitOrbitFitDistance(table,cameraTarget,direction,previousProjection,THREE,previousMobile);
       const newFit=exhibitOrbitFitDistance(table,cameraTarget,direction,camera,THREE,isMobile);
       const limit=THREE.MathUtils.clamp(distance*newFit/oldFit,controls.minDistance,controls.maxDistance);
       camera.position.copy(cameraTarget).addScaledVector(direction,orbitDistance(tables[selected],cameraTarget,direction,limit));
     }
     touchRadius=0;touchController?.reset();camera.lookAt(cameraTarget);syncControls();
     if(atStartView)canonicalOrbitView={table,position:camera.position.clone(),target:cameraTarget.clone()};
   }
   // Resizing resets the WebGL drawing buffer. Refill it in this same layout
   // callback so the compositor never sees a resized, undrawn, visible canvas.
   cancelAnimationFrame(renderFrame);renderFrame=0;render();
 };
 new ResizeObserver(resize).observe(host);resize();
 // Keep the static door photograph in place through the first complete GPU frame.
 await new Promise(requestAnimationFrame);
 render(true);
 if(!frameCount||renderer.getContext().isContextLost())throw Error('First gallery frame unavailable');
 loadProgress('frame',1);
 await new Promise(requestAnimationFrame);
 const animatesEntry=!linkedProject&&!atlasVisit&&!benchVisit&&!pendantVisit;
 unlockEntrance(animatesEntry);
 if(linkedProject){
   focusProject(linkedProject.id,false,true,0);
   if(query.get('pohled')==='detail')setDetailView(true);
   returnView(linkedProject.id,query);
   if(transferEntryFocus)host.focus({preventScroll:true});
 }
 else if(atlasVisit){
   enterGallery();
   showWallMap(projects.find(project=>project.id===query.get('stavba'))?.id,$('wallMapButton'));
 }
 else if(shell.dataset.explicitEntry==='true'||benchVisit||pendantVisit||wasEntryLink||query.get('projekt'))enterGallery();
 renderer.domElement.addEventListener('webglcontextlost',event=>{
   event.preventDefault();contextLost=true;syncModelLoading();stopFrames();setFallback();
 });
 renderer.domElement.addEventListener('webglcontextrestored',()=>{
   contextLost=false;syncModelLoading();renderer.shadowMap.needsUpdate=true;render(true);unlockEntrance();
   document.body.classList.remove('gallery-fallback');
   document.body.classList.toggle('gallery-at-entry',!entered);
   host.setAttribute('aria-disabled','false');renderer.shadowMap.needsUpdate=true;
   updateSelection();scheduleRender();say('Dílna je připravená.');
 });
 }
 catch(error){console.warn('Museum 3D unavailable; project index retained.',error);setFallback();if(linkedProject)document.querySelector('[data-project-card="'+linkedProject.id+'"]')?.scrollIntoView({block:'center'})}
}
// The canvas reserves only horizontal motion for the gallery. This CSS policy
// also applies to a touchscreen laptop or a phone rotated to landscape.
function syncTouchPolicy(){
 if(renderer)renderer.domElement.style.touchAction='pan-y';
 shell.dataset.touchNavigation='page-scroll';
}
mobile.addEventListener('change',()=>{syncTouchPolicy();if(camera)updateSelection()});
host.addEventListener('wheel',event=>{if((mobile.matches||matchMedia('(pointer:coarse)').matches)&&!event.ctrlKey&&!event.metaKey)event.stopImmediatePropagation()},{capture:true,passive:true});
host.addEventListener('wheel',event=>{if(!walking)return;event.preventDefault();const step=event.deltaY>0?-1:1;const pos=walkPosition(camera.position.x-Math.sin(yaw)*step,camera.position.z-Math.cos(yaw)*step);if(pos)walkTo(...pos)},{passive:false});
$('wallMapButton').addEventListener('click',event=>showWallMap(null,event.currentTarget));$('ledIntensity').addEventListener('input',event=>{lighting.intensity=Number(event.target.value)/100;applyLighting()});
// Interface works independently of the 3D canvas.
document.addEventListener('click',event=>{const b=event.target.closest('button');if(!b)return;if(b.dataset.modelFinish){setModelFinish(b.dataset.modelFinish);return}if(b.dataset.lightPreset){lighting.preset=b.dataset.lightPreset;lightWasChosen=true;applyLighting();syncProjectLinks();return}if(b.dataset.ledColor){lighting.color=b.dataset.ledColor;applyLighting();return}if(b.hasAttribute('data-note-close')){activeNote=null;updateHotspots();return}if(b.dataset.note){showNote(b.dataset.note);return}if(b.dataset.company){openCompany(b.dataset.company);return}if(b.dataset.focus){focusProject(b.dataset.focus,b.hasAttribute('data-scroll'));return}if(b.dataset.open){openProject(b.dataset.open);return}if(b.hasAttribute('data-close'))b.closest('dialog')?.close()});
$('overviewButton').addEventListener('click',overview);$('walkToggle').addEventListener('click',()=>{if(seatMode){standFromBench();return}if(mapMode){leaveWallMap();return}if(walking)focusProject(lastProject);else {selected=-1;setWalking(true,true)}});$('nextExhibit').addEventListener('click',()=>focusProject(projects[(selected+1+projects.length)%projects.length]?.id));$('previousExhibit').addEventListener('click',()=>focusProject(projects[selected<0?projects.length-1:(selected-1+projects.length)%projects.length]?.id));$('openProject').addEventListener('click',()=>{if(selected>=0)openProject(projects[selected].id)});
$('viewLamps').addEventListener('click',visitLamps);
$('keyAngle').addEventListener('input',event=>{
 keyAngle=event.target.valueAsNumber;
 updateKeyControl();syncProjectLinks();
});
$('modelDetailView').addEventListener('click',()=>setDetailView());
$('orbitToolbar').addEventListener('click',event=>{const action=event.target.closest('button[data-orbit]')?.dataset.orbit;if(action)orbitAction(action)});
for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
// The guestbook dialog is created on demand, including during the entrance.
document.addEventListener('close',event=>{if(event.target instanceof HTMLDialogElement)resumeNavigation()},true);
// FD Prohlidka bindings: W/S forward/back, A/D strafe, left/right arrows turn.
const keyMap={w:'forward',arrowup:'forward',s:'back',arrowdown:'back',a:'left',d:'right',arrowleft:'turnLeft',arrowright:'turnRight'};
document.addEventListener('keydown',event=>{if(event.defaultPrevented)return;if(event.key==='Escape'&&mapMode&&!document.querySelector('dialog[open]')){event.preventDefault();leaveWallMap();return}if(event.key==='Escape'&&!document.querySelector('dialog[open]')&&shell.classList.contains('expanded-gallery')){toggleExpanded();return}if(event.metaKey||event.ctrlKey||event.altKey||!entered||completeEntry||!shell.contains(document.activeElement)||document.querySelector('dialog[open]')||['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))return;if(seatMode){const angles={ArrowLeft:[.12,0],ArrowRight:[-.12,0],ArrowUp:[0,.08],ArrowDown:[0,-.08]},delta=angles[event.key];if(delta){event.preventDefault();yaw+=delta[0];pitch=THREE.MathUtils.clamp(pitch+delta[1],-.8,.7);lookFromWalk();scheduleRender()}return}if(!walking){if(selected<0||mapMode)return;const action=event.key==='ArrowLeft'?'left':event.key==='ArrowRight'?'right':event.key==='+'||event.key==='='?'near':event.key==='-'||event.key==='_'?'far':null;if(action){event.preventDefault();orbitAction(action)}return}
 shiftHeld=event.shiftKey;
 const key=keyMap[event.key.toLowerCase()];
 if(!key)return;
 event.preventDefault();startStep(key);
});
document.addEventListener('keyup',event=>{
 if(event.key==='Shift')shiftHeld=event.shiftKey;
 const key=keyMap[event.key.toLowerCase()];
 if(key)keys.delete(key);
});
shell.addEventListener('focusout',event=>{
 if(!shell.contains(event.relatedTarget))clearMovementKeys();
});
padController=bindMovePad({pad:$('walkPad'),onStart:()=>{if(!walking)setWalking(true,true);route=null;host.focus({preventScroll:true})},onChange:(side,forward)=>{navSide=side;navForward=forward;if(side||forward)ensureMovement()},onNudge:(side,forward)=>{const x=camera.position.x+(-Math.sin(yaw)*forward+Math.cos(yaw)*side)*.65,z=camera.position.z+(-Math.cos(yaw)*forward-Math.sin(yaw)*side)*.65;const pos=walkPosition(x,z);if(pos)walkTo(...pos)}});
function applyTouchOrbit(angle){
 orbitDirection.copy(camera.position).sub(cameraTarget).normalize();
 if(angle)orbitDirection.applyAxisAngle(orbitUp,angle);
 const distance=orbitDistance(tables[selected],cameraTarget,orbitDirection,touchRadius);
 camera.position.copy(cameraTarget).addScaledVector(orbitDirection,distance);
 controls.update();
}
touchController=bindGalleryTouch(host,{
 onContact(){
   touchMode=!camera||cameraFrame?'transition':walking?'walk':seatMode?'seated':controls?.enabled?'orbit':'select';
   if(touchMode==='orbit'&&!touchRadius)touchRadius=camera.position.distanceTo(cameraTarget);
 },
 onTurn(dx){
   const angle=-dx*Math.PI*.85/Math.max(host.clientWidth,1);
   if(touchMode==='orbit'&&controls?.enabled)applyTouchOrbit(angle);
   if((touchMode==='walk'&&walking)||(touchMode==='seated'&&seatMode)){if(walking)shell.classList.add('walk-guidance-used');route=null;yaw+=angle;lookFromWalk();scheduleRender()}
 },
 onPinchStart(){if(touchMode==='orbit')pinchRadius=camera.position.distanceTo(cameraTarget)},
 onPinch(scale){
   if(touchMode!=='orbit'||!controls?.enabled)return;
   touchRadius=THREE.MathUtils.clamp(pinchRadius*scale,controls.minDistance,controls.maxDistance);
   applyTouchOrbit(0);
 },
 onTap(event){if(camera&&touchMode!=='transition')pick(event)}
});
host.addEventListener('pointerdown',event=>{
 if(event.pointerType==='touch'||event.button>0||gesture)return;
 gesture={id:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,dragged:false};
 host.focus({preventScroll:true});
 if(walking||seatMode)host.setPointerCapture(event.pointerId);
});
host.addEventListener('pointermove',event=>{
 if(!gesture||gesture.id!==event.pointerId)return;
 const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
 if(Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)>8)gesture.dragged=true;
 if((walking||seatMode)&&gesture.dragged){
   cancelAnimationFrame(cameraFrame);cameraFrame=0;finishFlight=null;route=null;
   yaw-=dx*.004;pitch=THREE.MathUtils.clamp(pitch-dy*.003,-.8,.7);
   lookFromWalk();scheduleRender();host.classList.add('is-dragging');
 }
 gesture.x=event.clientX;gesture.y=event.clientY;
});
host.addEventListener('pointerup',event=>{
 if(!gesture||gesture.id!==event.pointerId)return;
 const tap=!gesture.dragged;gesture=null;host.classList.remove('is-dragging');
 if(tap)pick(event);
});
function cancelMouseGesture(event){
 if(gesture?.id===event.pointerId){gesture=null;host.classList.remove('is-dragging')}
}
host.addEventListener('pointercancel',cancelMouseGesture);
host.addEventListener('lostpointercapture',cancelMouseGesture);
function toggleExpanded(){const expand=!shell.classList.contains('expanded-gallery');shell.classList.toggle('expanded-gallery',expand);document.body.classList.toggle('gallery-is-expanded',expand);$('expandGallery').setAttribute('aria-pressed',String(expand));$('expandGallery').setAttribute('aria-label',expand?'Zmenšit dílnu':'Rozbalit dílnu');host.focus({preventScroll:true})}
$('expandGallery').addEventListener('click',toggleExpanded);
document.querySelector('.mobile-projects-link').addEventListener('click',()=>{if(shell.classList.contains('expanded-gallery'))toggleExpanded()});
$('helpGallery').addEventListener('click',()=>{suspendNavigation();$('navigationHelp').showModal()});
$('pagerPrevious').addEventListener('click',()=>focusProject(projects[selected<0?projects.length-1:(selected-1+projects.length)%projects.length]?.id));
$('pagerNext').addEventListener('click',()=>focusProject(projects[(selected+1+projects.length)%projects.length].id));
$('pagerDetail').addEventListener('click',()=>{if(selected>=0)openProject(projects[selected].id)});
function suspendNavigation(){
 if(completeEntry){pauseEntryAnimation?.();return}
 const finish=finishFlight;
 stopFrames();finish?.();
 gesture=null;host.classList.remove('is-dragging');
}
function syncModelLoading(){
 const paused=document.hidden||contextLost||(galleryReady&&!visible);
 setModelLoadingPaused(paused);
 shell.dataset.modelLoadingPaused=String(paused);
}
function resumeNavigation(){
 resumeEntryAnimation?.();
 scheduleRender();
}
new IntersectionObserver(entries=>{
 visible=entries[0].isIntersecting;
 syncModelLoading();
 if(!visible)suspendNavigation();else resumeNavigation();
},{threshold:.03}).observe(shell);
document.addEventListener('visibilitychange',()=>{
 syncModelLoading();
 if(document.hidden)suspendNavigation();else resumeNavigation();
});
window.addEventListener('blur',()=>{if(!completeEntry)suspendNavigation()});
window.addEventListener('focus',resumeNavigation);
init();
