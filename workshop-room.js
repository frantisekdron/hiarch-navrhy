import {joinery} from './workshop-edges-v43.js';
import {furnishStations, stockObstacle, draftingObstacles} from './workshop-stations-v34.js?v=36.0';
import {workshopEquipmentObstacles} from './workshop-equipment-v34.js?v=44.0';
// The hall has two world units per metre. The original building and terrain
// anchors stay fixed while the cabinets underneath become open workbenches.
const extensions = {
  wurmova: { side: 1, width: 2.05 },
  selska84: { side: 1, width: 1.38 },
  koupelni: { side: -1, width: 1.66 }
};

const sheetRacks = [
  { x: 14.6, z: 18.3, width: 1.12, depth: 4.1 },
  { x: 14.6, z: -1.4, width: 1.12, depth: 3.35 }
];

function extensionFor(table) {
  const spec = extensions[table.group.userData.projectId];
  if (!spec) return null;
  return {
    x: table.x + spec.side * (table.width + spec.width) / 2,
    z: table.z, width: spec.width, depth: table.depth
  };
}

export function workshopObstacles(tables) {
  const original = [...tables.map(extensionFor).filter(Boolean), ...sheetRacks].map(item => ({
    x: item.x, z: item.z, halfWidth: item.width / 2, halfDepth: item.depth / 2
  }));
  return [...original, stockObstacle, ...draftingObstacles, ...workshopEquipmentObstacles()];
}

export function hallFurnitureObstacles(layout) {
  const sideTables = layout.sideTables.map(table => ({
    x: table.x, z: table.z, halfWidth: .622, halfDepth: .636
  }));
  const planters = layout.planters.map(plant => ({
    x: plant.x, z: plant.z, halfWidth: .52, halfDepth: .52
  }));
  // The rear tree leans into the cross-aisle at standing eye height.
  const trunk = { x: -11.92, z: -25.62, halfWidth: .76, halfDepth: .60 };
  return [...layout.benches, ...sideTables, ...planters, trunk];
}

// The Blender export batches cabinet faces with wall and salon furniture by
// finish. Only remove triangles wholly inside the original eight cabinet bounds.
function removeCabinets(THREE, root, tables) {
  root.updateWorldMatrix(true, true);
  const world = new THREE.Vector3();
  const bounds = tables.map(({x,z,width,depth,surfaceY}) =>
    new THREE.Box3(new THREE.Vector3(x-width/2-.016,-.02,z-depth/2-.016),
                   new THREE.Vector3(x+width/2+.016,surfaceY+.014,z+depth/2+.016)));
  let removed = 0;
  for (const name of ['Hall_OiledWalnut','Hall_DarkJoint','Hall_BrushedNickel','Hall_PaperWarm']) {
    const mesh = root.getObjectByName(name);
    if (!mesh?.isMesh) continue;
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    const membership = new Int8Array(position.count).fill(-1);
    for (let index=0; index<position.count; index++) {
      world.fromBufferAttribute(position,index).applyMatrix4(mesh.matrixWorld);
      membership[index]=bounds.findIndex(box=>box.containsPoint(world));
    }
    const original = geometry.getIndex();
    const total = original ? original.count : position.count;
    const kept=[];
    for (let n=0;n<total;n+=3) {
      const a=original ? original.getX(n) : n;
      const b=original ? original.getX(n+1) : n+1;
      const c=original ? original.getX(n+2) : n+2;
      if (membership[a]>=0 && membership[a]===membership[b] && membership[a]===membership[c]) removed++;
      else kept.push(a,b,c);
    }
    if (kept.length===total) continue;
    if (!kept.length) { mesh.visible=false; continue; }
    // These are single-finish, single-primitive meshes in the authored hall.
    geometry.setIndex(kept);
    geometry.clearGroups();
  }
  return removed;
}

function canvasMap(THREE,width,height,paint) {
  const canvas=document.createElement('canvas');
  canvas.width=width;
  canvas.height=height;
  paint(canvas.getContext('2d'));
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.anisotropy=6;
  return texture;
}

export async function loadWorkshopTextures(THREE) {
  const loader = new THREE.TextureLoader();
  async function load(file,base="./assets/v33/craft/",data=false) {
    const texture = await loader.loadAsync(new URL(base+file,import.meta.url).href);
    texture.colorSpace = data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    texture.anisotropy = 6;
    return texture;
  }
  // A missing optional finish must not prevent opening the portfolio.
  const [veneer,drawing,labels] = await Promise.all([
    load('bench-working-face.webp','./assets/v34/'),
    load('wurmova-working-drawing.webp','./assets/v34/'),load('bench-labels.webp')
  ].map(job=>job.catch(()=>null)));
  if(veneer){veneer.name='Cut oak';veneer.wrapS=veneer.wrapT=THREE.MirroredRepeatWrapping;}
  for(const t of [labels,drawing]) if(t){
    t.format=THREE.RedFormat;t.unpackAlignment=1;t.colorSpace=THREE.NoColorSpace;
  }
  if(labels) labels.flipY=false; // The catalogue atlas retains the supplied glTF UVs.
  return {veneer,drawing,labels};
}

function birchGrain(THREE) {
  return canvasMap(THREE,768,192,ctx=>{
    ctx.fillStyle='#cab08b';
    ctx.fillRect(0,0,768,192);
    let seed=72821;
    const rand=()=>((seed=seed*16807%2147483647)/2147483647);
    for(let i=0;i<270;i++){
      const y=rand()*195;
      const dy=rand()*7-3.5;
      ctx.strokeStyle=i%3?'rgba(103,75,45,.085)':'rgba(255,238,203,.23)';
      ctx.lineWidth=.3+rand()*.8;
      ctx.beginPath();
      ctx.moveTo(-5,y);
      ctx.bezierCurveTo(185,y+dy,465,y-dy,775,y+dy*.3);
      ctx.stroke();
    }
  });
}

function cuttingGrid(THREE) {
  return canvasMap(THREE,896,624,ctx=>{
    const pxPerCm=896/74.25;
    const left=22,top=16,cols=70,rows=49;
    const right=left+cols*pxPerCm,bottom=top+rows*pxPerCm;
    const line=(x0,y0,x1,y1)=>{
      ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
    };
    ctx.fillStyle='#4c6863';ctx.fillRect(0,0,896,624);
    ctx.fillStyle='#d1d6bd';ctx.font='10px sans-serif';
    for(let i=0;i<=cols;i++){
      const x=left+i*pxPerCm,y=top+i*pxPerCm;
      ctx.lineWidth=i%5===0?1.05:.48;
      ctx.strokeStyle=i%5===0?'#b8c6ae':'#98ada0';
      line(x,top,x,bottom);
      if(i<=rows)line(left,y,right,y);
      if(i%10===0){
        ctx.fillText(String(i),x+2,bottom+13);
        if(i && i<=rows)ctx.fillText(String(i),2,y-2);
      }
    }
    ctx.lineWidth=.75;ctx.strokeStyle='#c2cdb2';
    line(left,bottom,left+rows*pxPerCm,top);
    line(right,bottom,right-rows*pxPerCm,top);
    ctx.lineWidth=.68;ctx.strokeStyle='rgba(30,46,39,.32)';
    for(const stroke of [[220,107,440,215],[194,122,406,227],[165,283,349,286],[313,115,504,117],[358,190,359,301]])
      line(...stroke);
  });
}

function scaleMarkings(THREE) {
  return canvasMap(THREE,1024,92,ctx=>{
    ctx.fillStyle='#c9ceca';ctx.fillRect(0,0,1024,92);
    ctx.strokeStyle='#39423f';ctx.fillStyle='#39423f';ctx.font='16px sans-serif';
    // A 500 mm rule on a 516.5 mm strip. Long divisions are centimetres.
    for(let mm=0;mm<=500;mm++){
      const x=13+mm*1.98;
      const length=mm%10===0?31:mm%5===0?22:12;
      ctx.lineWidth=mm%10===0?1.55:.92;
      ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,length);ctx.stroke();
      if(mm%50===0)ctx.fillText(String(mm/10),mm===500?x-17:x+2,52);
    }
    ctx.font='11px sans-serif';ctx.fillText('cm',14,76);
  });
}

// Keep each enamel face and its company-link UVs intact. Scale in the plane
// of each label (the four labels share one mesh); move end labels to the new
// outer edge of a bench extension. Subject and picking data remain unchanged.
function seatLabel(table, extension, atlas) {
  const plate=table.nameplate;
  if(!plate)return;
  const g=plate.geometry, position=g.getAttribute('position');
  const worldScale=plate.scale.x, top=(table.surfaceY-.045)/worldScale;
  const ratio=.70, side=extensions[table.group.userData.projectId]?.side||0;
  const extra=extension?extension.width/worldScale:0;
  for(let i=0;i<position.count;i++){
    let x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    const end=Math.abs(x)/table.width>Math.abs(z)/table.depth;
    if(end){
      if(side===Math.sign(x))x+=extra*side;
      z*=ratio;
    }else x*=ratio;
    position.setXYZ(i,x,top+(y-top)*ratio,z);
  }
  position.needsUpdate=true;
  g.computeBoundingBox();g.computeBoundingSphere();
  plate.userData.plaqueWidth*=ratio;plate.userData.plaqueHeight*=ratio;
  if(atlas){
    const m=plate.material;
    m.map=atlas;m.emissive.setHex(0);m.emissiveMap=null;
    m.customProgramCacheKey=()=>'enamel-44';
    m.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        float ink=texture2D(map,vMapUv).r;
        vec3 clay=mix(vec3(.016,.038,.03),vec3(.817,.738,.567),smoothstep(.21,.875,ink));
        diffuseColor.rgb*=clay;`);
    };
    m.roughness=.64;m.metalness=0;m.needsUpdate=true;
  }
}

export function installWorkshopRoom({THREE, scene, root, tables, artAnchors, drawingMap, craft={}}) {
  if (scene.userData.workshopRoom) return scene.userData.workshopRoom;
  const removed=removeCabinets(THREE,root,tables);
  root.traverse(node=>{
    if (/^(Plant_|Zinc_Planters|Glow_Plinth_|Brand_entrance$)/.test(node.name)) node.visible=false;
  });
  const group=new THREE.Group();
  group.name='Modelářská dílna';
  scene.add(group);
  const mat=(color,roughness=.84,extra={})=>new THREE.MeshStandardMaterial({color,roughness,metalness:0,...extra});
  const wood=mat(0xf8f2ed,.53,{map:craft.veneer||birchGrain(THREE)});
  const ply=mat(0x9c794f), steel=mat(0x4a534e,.66,{metalness:.18});
  const softMetal=mat(0xafb1a6,.63,{metalness:.32});
  const dark=mat(0x424641), white=mat(0xe6e4dc), card=mat(0xcaba9f);
  const grey=mat(0xb8b9b1), pencil=mat(0xaf6c3d);
  // The drawing, grid and rule are single-ink prints. Keep the linework at
  // full resolution and restore the stock and ink tint in one shared program.
  function print(map,roughness,slope,offset) {
    const m=mat(0xffffff,roughness,{map:map||null});
    if (!map) return m;
    map.format=THREE.RedFormat;
    map.unpackAlignment=1;
    map.colorSpace=THREE.NoColorSpace;
    m.onBeforeCompile=shader=>{
      shader.uniforms.uPrintTint={value:[...slope,...offset]};
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        uniform vec4 uPrintTint;`).replace('#include <map_fragment>',`
        float ink=texture2D(map,vMapUv).r;
        vec3 sheet=vec3(ink,ink*uPrintTint.xy+uPrintTint.zw);
        diffuseColor.rgb*=sheet*(sheet*(sheet*.305306+.682171)+.012523);`);
    };
    m.customProgramCacheKey=()=>'one-ink-45';
    return m;
  }
  const printedSheet=print(craft.drawing,.94,[1,1],[.003,-.027]);
  const matSurface=print(cuttingGrid(THREE),.95,[.862,.686],[.152,.184]);
  const ruleSurface=print(scaleMarkings(THREE),.68,[.972,.965],[.041,.031]);
  const shapes = {
    box:new THREE.BoxGeometry(1,1,1),
    sheet:new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),
    dowel:new THREE.CylinderGeometry(1,1,1,12),
    pencil:new THREE.CylinderGeometry(1,1,1,6),
    cone:new THREE.ConeGeometry(1,1,8)
  };
  const batches=new Map();
  const pose=new THREE.Object3D();
  function add(shape,material,x,y,z,sx,sy,sz,ax=0,ay=0,az=0) {
    let byMaterial=batches.get(shape);
    if(!byMaterial){byMaterial=new Map();batches.set(shape,byMaterial);}
    if(!byMaterial.has(material))byMaterial.set(material,[]);
    pose.position.set(x,y,z);pose.rotation.set(ax,ay,az);pose.scale.set(sx,sy,sz);pose.updateMatrix();
    byMaterial.get(material).push(pose.matrix.clone());
  }
  function box(material,x,y,z,w,h,d,angle=0) {add('box',material,x,y,z,w,h,d,0,angle);}
  function surface(material,x,y,z,w,d,angle=0) {add('sheet',material,x,y,z,w,1,d,0,angle);}
  function railBay(cx,cz,w,d,top) {
    // A plywood cap with visible cross-laminations and a recessed steel apron.
    const thick=.14;
    box(wood,cx,top-thick/2,cz,w,thick,d);
    for(const down of [.038,.079,.111]){
      box(ply,cx,top-down,cz,w+.0025,.006,d+.0025);
    }
    const left=cx-w/2+.14,right=cx+w/2-.14;
    const near=cz+d/2-.14,far=cz-d/2+.14;
    const stations = w>9 ? [left,cx,right] : [left,right];
    for(const x of stations){
      for(const z of [near,far]){
        box(steel,x,(top-.14)/2,z,.093,top-.14,.093);
        box(dark,x,.028,z,.119,.056,.119);
      }
      box(steel,x,.38,cz,.066,.085,d-.28);
      box(steel,x,top-.23,cz,.081,.17,d-.18);
    }
    for(const z of [near,far]) box(steel,cx,top-.23,z,w-.18,.17,.078);
    box(steel,cx,.38,far,w-.25,.086,.07);
    for(const offset of [-.23,.23]) box(steel,cx,.383,cz+d*offset,w-.26,.064,.056);
  }
  function storeStock(x,z,width,depth,id){
    const shelfY=.45;
    box(wood,x,shelfY,z,width,.067,depth);
    const count={wurmova:3,selska84:4,transped:2,bystrc:1,nebovidy:2,ivancice:3,hustopece:2,koupelni:3}[id]||2;
    for(let i=0;i<count;i++){
      const strip=id==='hustopece'||id==='transped';
      const thickness=i===0?.048:.022;
      const bottom=shelfY+.034+(i===0?0:.048+(i-1)*.022);
      box(i===0?card:i%2?white:grey,x+.027*(i%2),bottom+thickness*.5,z-.035*i,
          width*(.89-i*.07),thickness,depth*(strip?.44:.86-i*.063),-.013*i);
    }
  }
  function makePencil(x,y,z,angle) {
    // World-space orientation keeps the tip, graphite and barrel collinear.
    const barrel=.32, tip=.055;
    const rx=Math.cos(angle),rz=-Math.sin(angle);
    const linePart=(shape,material,offset,radius,length)=>{
      let byMaterial=batches.get(shape);
      if(!byMaterial){byMaterial=new Map();batches.set(shape,byMaterial);}
      if(!byMaterial.has(material))byMaterial.set(material,[]);
      pose.position.set(x+rx*offset,y,z+rz*offset);
      pose.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(rx,0,rz));
      pose.scale.set(radius,length,radius);pose.updateMatrix();
      byMaterial.get(material).push(pose.matrix.clone());
    };
    linePart('pencil',pencil,0,.0135,barrel);
    linePart('cone',card,(barrel+tip)/2,.0135,tip);
    linePart('cone',dark,barrel/2+tip-.003,.0041,.012);
  }
  function setSquare(x,y,z) {
    const outline=new THREE.Shape();
    outline.moveTo(0,0);outline.lineTo(.41,0);outline.lineTo(0,.31);outline.closePath();
    const hole=new THREE.Path();
    hole.moveTo(.065,.061);hole.lineTo(.065,.199);hole.lineTo(.255,.061);hole.closePath();
    outline.holes.push(hole);
    const geometry=new THREE.ExtrudeGeometry(outline,{depth:.009,bevelEnabled:false});
    geometry.rotateX(-Math.PI/2);
    const triangle=new THREE.Mesh(geometry,softMetal);
    triangle.rotation.y=-.16;
    triangle.position.set(x,y,z);triangle.receiveShadow=true;
    triangle.raycast=()=>{};
    group.add(triangle);
  }
  function drawingBoard(ex,ez,deskTop) {
    const tilt=1.23,h=.60,w=.86;
    const y=deskTop+h*.5*Math.sin(tilt)+.012,z=ez-.79;
    const dy=Math.cos(tilt),dz=Math.sin(tilt);
    // Backing, sheet and actual folded clip all share the inclined board plane.
    add('box',ply,ex,y,z,w+.036,.026,h+.04,tilt);
    add('sheet',printedSheet,ex,y+.014*dy,z+.014*dz,w,1,h,tilt);
    for(const sign of [-1,1]){
      box(dark,ex+sign*.26,deskTop+.020,z,.065,.04,.37);
      add('box',softMetal,ex+sign*.26,deskTop+.105,z-.084,.023,.22,.035,-.52);
    }
    const clipY=y+Math.sin(tilt)*(h*.5-.012);
    const clipZ=z-Math.cos(tilt)*(h*.5-.012);
    add('box',dark,ex,clipY+.021*dy,clipZ+.021*dz,.104,.029,.046,tilt);
    add('box',softMetal,ex,clipY+.035,clipZ+.019,.064,.009,.012,tilt);
  }
  function boardCutout(x,y,z) {
    // One punched sheet has a continuous face and genuine through-opening.
    const outline=new THREE.Shape();
    outline.moveTo(-.35,-.213);outline.lineTo(.35,-.213);
    outline.lineTo(.35,.213);outline.lineTo(-.35,.213);outline.closePath();
    const window=new THREE.Path();
    window.moveTo(-.193,-.115);window.lineTo(-.193,.115);
    window.lineTo(.075,.115);window.lineTo(.075,-.115);window.closePath();
    outline.holes.push(window);
    const geometry=new THREE.ExtrudeGeometry(outline,{depth:.012,bevelEnabled:false,curveSegments:1});
    geometry.rotateX(-Math.PI/2);
    const sheet=new THREE.Mesh(geometry,white);
    sheet.position.set(x,y,z);sheet.castShadow=true;sheet.receiveShadow=true;sheet.raycast=()=>{};
    group.add(sheet);
    box(white,x+.446,y+.006,z+.082,.267,.012,.228,.21);
    // Small graphite registration ticks remain on the uncut part of the card.
    const pencilY=y+.0125;
    for(const mark of [-.191,.077]){
      surface(grey,x+mark,pencilY,z-.155,.003,.061);
      surface(grey,x+mark,pencilY,z+.153,.003,.062);
    }
    surface(grey,x+.228,pencilY,z-.115,.044,.003);
  }
  for(const table of tables){
    const id=table.group.userData.projectId, extension=extensionFor(table);
    const w=table.width+(extension?.width||0);
    const x=table.x+(extension?extensions[id].side*extension.width/2:0);
    const z=table.z,d=table.depth,y=table.surfaceY;
    seatLabel(table,extension,craft.labels);
    railBay(x,z,w,d,y);
    // Small clips bridge the recessed apron to the physical label faces.
    const reach=table.nameplate?.userData.plaqueWidth||1.25;
    for(const sign of [-1,1]){
      for(const pinch of [-1,1]){
        box(steel,table.x+pinch*reach*.34,y-.145,z+sign*(d/2-.06),.056,.16,.14);
        box(steel,x+sign*(w/2-.06),y-.145,z+pinch*reach*.34,.14,.16,.056);
      }
    }
    const shelfWidth=Math.min(w*.62,3.25);
    storeStock(x+(w-shelfWidth)*.27,z,shelfWidth,Math.min(d*.64,1.74),id);
    if(!extension)continue;
    const ex=extension.x,ez=extension.z;
    if(id==='wurmova'){
      const workY=y+.021;
      box(dark,ex,y+.01,ez,1.49,.02,1.04);
      surface(matSurface,ex,workY,ez,1.485,1.035);
      // The offcut lies next to the opening in the matching strip of mounting board.
      const sx=ex-.21,sz=ez-.08;
      boardCutout(sx,workY,sz);
      if(craft.drawing)drawingBoard(ex,ez,y);
      const angle=.12;
      box(softMetal,ex+.03,workY+.012,ez+.438,1.04,.016,.102,angle);
      surface(ruleSurface,ex+.03,workY+.0215,ez+.438,1.033,.100,angle);
      setSquare(ex+.29,workY+.002,ez-.18);
      makePencil(ex+.13,workY+.017,ez-.39,-.23);
    }else if(id==='selska84'){
      for(let i=0;i<4;i++){
        const delta=i*.066;
        box(i===3?white:i===2?grey:card,ex+delta-.1,y+.018+i*.037,ez-d*.05-delta,.87,.035,.64,-.10+delta);
      }
      makePencil(ex,y+.015,ez+.46,-.23);
    }else{
      // Rolled tracing-paper, with the dark opening visible from both ends.
      for (let n=0;n<3;n++){
        const zPos=ez-.28+n*.21;
        const r=.096;
        add('dowel',n===0?card:white,ex,y+r,zPos,r,.90,r,0,0,Math.PI/2);
        for(const sign of [-1,1]){
          add('dowel',ply,ex+sign*.451,y+r,zPos,r*.66,.005,r*.66,0,0,Math.PI/2);
          add('dowel',dark,ex+sign*.455,y+r,zPos,r*.43,.005,r*.43,0,0,Math.PI/2);
        }
      }
    }
  }
  for(const [rackIndex,rack] of sheetRacks.entries()){
    const {x,z,width:w,depth:d}=rack;
    box(wood,x,.20,z,w,.14,d);
    for(const sign of [-1,1]){
      box(steel,x+sign*w*.42,.10,z,.09,.16,d-.12);
      box(wood,x,.83,z+sign*(d-.07)/2,w,1.36,.07);
    }
    box(wood,x+w*.48,.92,z,.065,1.57,d);
    box(wood,x-w*.47,.48,z,.072,.51,d);
    for(let i=0;i<6;i++){
      const sheetH=1.1+((i+2*rackIndex)%4)*.18;
      const dz=d-(i%3)*.27-.28;
      const sx=x-.34+i*.104;
      add('box',i%3===1?card:i%3===2?grey:white,sx,.29+sheetH/2,z+.03*((i%2)-.5),
          .032,sheetH,dz,0,0,-.035);
    }
  }
  furnishStations({THREE, scene, group, tables, artAnchors, drawingMap, mat, wood, ply, steel, softMetal, dark,
    white, card, printedSheet, add, box});
  let draws=0;
  for(const [shape,materials] of batches) for(const [material,matrices] of materials){
    const mesh=new THREE.InstancedMesh(shapes[shape],shape==='box'?joinery(material):material,matrices.length);
    mesh.name='Dílna · '+shape;
    matrices.forEach((matrix,index)=>mesh.setMatrixAt(index,matrix));
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingSphere();
    mesh.receiveShadow=true;
    // Thin mat decals get their shade from the bench and tools. Excluding them
    // from the shadow map avoids a near-coplanar pattern over the working area.
    mesh.castShadow=shape!=='sheet';
    mesh.raycast=()=>{};
    group.add(mesh);
    draws++;
  }
  const report={benches:tables.length,deskExtensions:Object.keys(extensions).length,
    sheetRacks:sheetRacks.length,cabinetTrianglesRemoved:removed,drawBatches:draws+2};
  scene.userData.workshopRoom=report;
  return report;
}
