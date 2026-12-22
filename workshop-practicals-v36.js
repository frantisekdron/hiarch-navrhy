// Eight physical spotlights. The worktop and model determine the reflector's
// beam width. The inspected or nearest model owns the one cached shadow map.
import { createWorkshopPendants } from './workshop-pendants-v36.js?v=37.0';
import { EXHIBIT_SCALE } from './museum-placement-v29.js?v=43.0';
import { applyWorkshopSpill, createWorkshopSpill } from './workshop-lighting-v35.js?v=37.0';

const bearing = {wurmova:44, selska84:104, transped:60, bystrc:35,
  nebovidy:80, ivancice:35, hustopece:208, koupelni:49};

export function createPracticalLights(THREE, scene, renderer, tables, metadata, mobile) {
  const positions = [], mounting = [];
  const layoutById=new Map(metadata.tables.map(t=>[t.id,t]));
  const tableById=new Map(tables.map(t=>[t.group.userData.projectId,t]));
  const byTable=new Map();
  const fill={warm:{value:0},accent:{value:0},tint:{value:new THREE.Color()},directions:new Map()};
  for(const fixture of metadata.fixtures){
    const table=tableById.get(fixture.projectId);
    const height=layoutById.get(fixture.projectId).sourceMetresXYZ[1]*EXHIBIT_SCALE;
    const target=new THREE.Vector3(table.centerX,table.surfaceY+height*.44,table.centerZ);
    const elevation=table.surfaceY+height+2.12;
    const offset=(elevation-target.y)*.59;
    const a=THREE.MathUtils.degToRad(bearing[fixture.projectId]);
    const bulb=new THREE.Vector3(target.x+offset*Math.sin(a),elevation,target.z+offset*Math.cos(a));
    // The existing overhead tracks run 5.90 m above the original datum and
    // were stretched vertically by 1.2 before export (2 scene units per metre).
    const anchor=new THREE.Vector3(fixture.mouth[0],14.16,fixture.mouth[2]);
    const spot=new THREE.SpotLight(0xffebd2,0,0,.52,.81,1.6);
    spot.name=fixture.id;spot.userData.projectId=fixture.projectId;
    spot.position.copy(bulb);
    spot.target.position.copy(target);
    const distance=bulb.distanceTo(target);
    const coverage=Math.hypot(table.width,table.depth)*.54;
    spot.angle=THREE.MathUtils.clamp(Math.atan2(coverage+.95,distance),.60,1.08);
    spot.distance=distance+Math.max(8,coverage*2.4);
    spot.penumbra=.82;
    const shadow=spot.shadow;
    shadow.mapSize.setScalar(mobile?768:1024);
    shadow.camera.near=.16;
    // Keep a penumbra-sized offset as the beam widens on larger benches.
    shadow.bias=-.00012;
    shadow.normalBias=2.9*distance*Math.tan(spot.angle)/shadow.mapSize.x;
    shadow.autoUpdate=false;
    scene.add(spot,spot.target);
    table.workLight=spot;
    byTable.set(table,spot);
    fill.directions.set(fixture.projectId,bulb.clone().sub(target).setY(0).normalize());
    mounting.push({id:fixture.projectId,anchor,bulb,target});
    positions.push({id:fixture.id,projectId:fixture.projectId,position:bulb.toArray(),target:target.toArray(),shadow:false,intensity:0});
  }

  const pendants=createWorkshopPendants(THREE,scene,mounting);
  const fixtures=Array.from(byTable.values());
  const spill=createWorkshopSpill(THREE,tables,metadata.foliage.domain);
  const floor=scene.getObjectByName('Baked_Floor');
  if(floor?.material?.isMeshStandardMaterial)applyWorkshopSpill(floor.material,spill,fill.tint,true);
  const furniture=new Set();
  scene.getObjectByName('Modelářská dílna')?.traverse(object=>{
    if(object.isInstancedMesh&&object.material.isMeshStandardMaterial)furniture.add(object.material);
  });
  for(const material of furniture)applyWorkshopSpill(material,spill,fill.tint,false);
  let mode='day', selected=null, shadowSpot=null, cachedMap=null;

  function selectShadow(next) {
    if(shadowSpot===next)return;
    if(shadowSpot){
      shadowSpot.castShadow=false;
      if(shadowSpot.shadow.map)cachedMap=shadowSpot.shadow.map;
      shadowSpot.shadow.map=null;
    }
    shadowSpot=next;
    if(next){
      next.shadow.map=cachedMap;
      next.castShadow=true;
      next.shadow.needsUpdate=true;
    }
    for(let i=0;i<fixtures.length;i++)positions[i].shadow=fixtures[i]===next;
    renderer.shadowMap.needsUpdate=true;
  }
  function viewpoint(camera) {
    if(mode==='day')return;
    let next=selected?byTable.get(selected):null;
    if(!next){
      let closest=Infinity;
      for(const [table,spot] of byTable){
        const dx=Math.max(0,Math.abs(camera.position.x-table.x)-table.width/2);
        const dz=Math.max(0,Math.abs(camera.position.z-table.z)-table.depth/2);
        const stable=dx*dx+dz*dz-(spot===shadowSpot?1:0);
        if(stable<closest){next=spot;closest=stable}
      }
    }
    selectShadow(next);
  }
  function focus(table){
    selected=table;
    if(mode!=='day'&&table)selectShadow(byTable.get(table));
  }
  function refresh() {
    if(shadowSpot){shadowSpot.shadow.needsUpdate=true;renderer.shadowMap.needsUpdate=true}
  }
  const warm=new THREE.Color(0xffebd5), neutral=new THREE.Color(0xfff2e5);
  const requested=new THREE.Color();
  function update(preset,accent,amount,color){
    mode=preset;
    const day=preset==='day', neon=preset==='neon';
    requested.set(color||'#a9dcc6');
    // Keep the near-white LED neutral; saturated swatches receive a little
    // of their actual spectrum to soften the hue of the annular insert.
    fill.tint.value.copy(accent);
    if(neon){
      if(Math.min(requested.r,requested.g,requested.b)>.68)fill.tint.value.copy(requested);
      else fill.tint.value.lerp(requested,.32);
    }
    fill.warm.value=day?0:neon?.16:.144;
    fill.accent.value=neon?.58*amount:0;
    spill.warm.value=day?0:neon?.055:.14;
    spill.accent.value=neon?.39*amount:0;
    pendants.update(preset,fill.tint.value,amount);
    if(day)selectShadow(null);
    else if(selected)selectShadow(byTable.get(selected));
    fixtures.forEach((spot,i)=>{
      spot.visible=!day;
      const distance=spot.position.distanceTo(spot.target.position);
      // The task lamp remains readable when the separate RGB channel is dimmed.
      spot.color.copy(neon?neutral:warm);
      if(neon)spot.color.lerp(fill.tint.value,.28*amount);
      spot.intensity=day?0:(neon?2.16:2.63)*distance**spot.decay;
      positions[i].intensity=spot.intensity;
    });
  }
  return {positions, fill, update, focus, viewpoint, refresh};
}
