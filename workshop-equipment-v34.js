import {joinery} from './workshop-edges-v43.js';
// The side bench is built in shop coordinates. Its long axis runs along the wall,
// its short axis points into the room. The gallery uses two world units per metre.
const station = { x: -15.12, z: 18.55, length: 18.15, depth: 1.90 };

export function workshopEquipmentObstacles() {
  return [{ x: station.x + station.depth / 2, z: station.z - station.length / 2,
    halfWidth: station.depth / 2, halfDepth: station.length / 2 }];
}

export async function loadEquipmentTextures(THREE) {
  const loader = new THREE.TextureLoader();
  async function texture(file) {
    try {
      const map = await loader.loadAsync(new URL('./assets/v34/equipment/' + file, import.meta.url).href);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 6;
      return map;
    } catch { return null; }
  }
  const [perforation, bench] = await Promise.all([texture('oiled-pegboard.webp'), texture('butcher-block.webp')]);
  return { perforation, bench };
}

export function installWorkshopEquipment({ THREE, scene, craft = {}, textures = {} }) {
  const existing = scene.getObjectByName('Boční modelářská dílna');
  if (existing) return existing;
  const room = new THREE.Group();
  room.name = 'Boční modelářská dílna';
  room.rotation.y = Math.PI / 2;
  room.position.set(station.x, 0, station.z);
  scene.add(room);

  const standard = (roughness, metalness = 0, extra = {}) =>
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness, metalness, ...extra });
  const materials = {
    solid: standard(.82), enamel: standard(.60, .16), steel: standard(.46, .43),
    wood: standard(.80, 0, { map: textures.bench || craft.veneer || null }),
    peg: standard(.95, 0, { map: textures.perforation || null }),
    bulb: standard(.8, 0, { emissive: 0xffe7b9, emissiveIntensity: 1.5 })
  };
  const shade = 0x3e4945, iron = 0x444744, silver = 0xb9b9aa, dark = 0x303731;
  const green = 0x5b7168, blue = 0x5a6a70, wood = 0xb99566, kraft = 0xb69667;
  const ochre = 0xc79542, red = 0x9d503a, white = 0xe7e4d3, grey = 0xb5b9aa;
  const geos = {
    box: new THREE.BoxGeometry(1, 1, 1),
    round: new THREE.CylinderGeometry(1, 1, 1, 12),
    point: new THREE.ConeGeometry(1, 1, 9),
    face: new THREE.PlaneGeometry(1, 1),
    shade: new THREE.CylinderGeometry(.46, 1, 1, 20),
    loop: new THREE.TorusGeometry(1, .16, 6, 20)
  };
  function profile(name, outline, holes = []) {
    const contour = (points, path) => {
      path.moveTo(...points[0]);
      for (const point of points.slice(1)) path.lineTo(...point);
      path.closePath(); return path;
    };
    const shape = contour(outline, new THREE.Shape());
    for (const hole of holes) shape.holes.push(contour(hole, new THREE.Path()));
    geos[name] = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 1 });
  }
  profile('triangle', [[0,0],[.76,0],[0,.76]],
    [[[.10,.10],[.10,.53],[.53,.10]]]);
  const teeth = [];
  for (let n=0; n<17; n++) teeth.push([n*.04,.17],[n*.04+.021,.188]);
  profile('saw', [[-.020,.013],[.66,-.045],[.687,.13],...teeth.reverse(),[-.018,.16]]);
  profile('plane', [[-.26,.058],[-.21,0],[.21,0],[.27,.041],[.24,.096],[-.20,.096]]);
  const batches = new Map();
  const pose = new THREE.Object3D();
  const up = new THREE.Vector3(0,1,0);
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), quaternion = new THREE.Quaternion();
  const color = new THREE.Color();
  function stamp(shape, finish, tint, x, y, z, sx, sy, sz, rot = 0) {
    pose.position.set(x,y,z);
    if (typeof rot === 'number') pose.rotation.set(0,0,rot);
    else pose.quaternion.copy(rot);
    pose.scale.set(sx,sy,sz);
    pose.updateMatrix();
    const key = finish+'/'+shape;
    if (!batches.has(key)) batches.set(key,{shape,finish,items:[]});
    batches.get(key).items.push([pose.matrix.clone(),tint]);
  }
  const box = (c,x,y,z,w,h,d,rot=0,finish='solid') => stamp('box',finish,c,x,y,z,w,h,d,rot);
  const cylinder = (c,x,y,z,r,h,finish='solid') => stamp('round',finish,c,x,y,z,r,h,r);
  function rod(c,a,b,r,finish='steel') {
    v1.fromArray(a);v2.fromArray(b).sub(v1);
    const length=v2.length();
    quaternion.setFromUnitVectors(up,v2.normalize());
    stamp('round',finish,c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,length,r,quaternion);
  }
  function quad(c,x,y,z,w,h,finish,angle=0) {
    stamp('face',finish,c,x,y,z,w,h,1,angle);
  }
  function fixing(x,y,z) {
    rod(silver,[x,y,z-.012],[x,y,z+.014],.022);
    box(iron,x,y,z+.017,.022,.003,.003,-.30);
  }

  const top=1.84;
  // Three lengths of joined beech. Plank end seams and the face apron are
  // modelled independently, so the grain runs along each working length.
  for (const [start,end] of [[2.80,6.48],[6.49,10.10],[10.11,13.58]]) {
    const width=end-start, cx=(end+start)/2;
    box(textures.bench || craft.veneer ? 0xffffff : wood,cx,top-.075,.92,width,.15,1.48,0,'wood');
    box(0xa88355,cx,top-.128,1.665,width,.038,.012);
    box(shade,cx,top-.24,1.55,width-.15,.18,.08,0,'enamel');
    for (const x of [start+.13,end-.13]) {
      for (const z of [.33,1.50]) {
        box(shade,x,.815,z,.112,1.63,.112,0,'enamel');
        box(iron,x,.046,z,.15,.09,.15);
      }
      box(shade,x,.43,.92,.085,.10,1.18,0,'enamel');
    }
    box(shade,cx,.43,.33,width-.15,.10,.085,0,'enamel');
  }
  // This flat-file cabinet holds drawings and thin styrene. A second, deeper
  // tool cabinet has drawer pulls in a different rhythm.
  function drawers(cx,width,rows,tint) {
    const bottom=.19, height=1.40, depth=1.13, z=1.50;
    box(shade,cx,bottom-.038,z-depth/2,width-.13,.13,depth-.10,0,'enamel');
    box(0x394740,cx,bottom+height/2,z-depth/2,width,height,depth,0,'enamel');
    let offset=bottom;
    for (const portion of rows) {
      const h=height*portion, y=offset+h/2;offset+=h;
      box(tint,cx,y,z+.017,width-.055,h-.024,.045,0,'enamel');
      const handleY=y+Math.min(.035,h*.13);
      for (const sign of [-1,1]) {
        const mid=cx+sign*width*.27;
        for (const end of [-1,1]) rod(silver,[mid+end*.105,handleY,z+.030],[mid+end*.105,handleY,z+.092],.015);
        rod(silver,[mid-.109,handleY,z+.092],[mid+.109,handleY,z+.092],.020);
      }
      box(silver,cx,y,z+.046,.225,.073,.010,0,'steel');
      box(white,cx,y,z+.052,.176,.043,.004);
    }
  }
  drawers(4.12,2.31,[.12,.12,.12,.12,.16,.16,.20],green);
  drawers(10.82,2.03,[.13,.15,.18,.23,.31],blue);
  for(const cx of [7.07,8.28]) {
    box(wood,cx,.46,.92,1.12,.065,1.04);
    for(let n=0;n<5;n++)box(n%2?0xb79f7e:white,cx+.019*n,.517+n*.034,.91-.009*n,1.0-.024*n,.032,.83);
  }

  // Recessed holes are drawn on a separately textured perforated fibreboard face;
  // the reveal, the hooks and the tools stand in front of it at their actual depths.
  for (const [cx,w] of [[5.02,4.29],[9.41,4.35]]) {
    const h=2.37, cy=3.49;
    box(shade,cx,cy,.235,w+.095,h+.095,.21,0,'enamel');
    box(kraft,cx,cy,.36,w,h,.085);
    quad(textures.perforation?0xffffff:kraft,cx,cy,.406,w,h,'peg');
    if (!textures.perforation) {
      for(let j=0;j<17;j++) for(let i=0;i<30;i++)
        box(0x715947,cx-w*.476+i*w*.952/29,cy-h*.461+j*h*.922/16,.409,.019,.023,.003);
    }
    for(const xs of [-1,1])for(const ys of [-1,1])fixing(cx+xs*(w/2-.082),cy+ys*(h/2-.083),.418);
    box(wood,cx,2.16,.53,w+.02,.07,.60);
  }
  function hook(x,y) {
    rod(silver,[x,y,.419],[x,y,.545],.012);
    rod(silver,[x,y-.009,.535],[x,y+.037,.548],.011);
  }
  function level(x,y,len) {
    hook(x-len*.32,y+.04);hook(x+len*.32,y+.04);
    box(ochre,x,y,.54,len,.155,.065,0,'enamel');
    for (const s of [-1,1])box(iron,x+s*(len/2-.029),y,.54,.056,.16,.072);
    box(iron,x,y,.578,.30,.098,.009);
    box(0xc1ba67,x,y,.586,.145,.042,.008);
    for (const s of [-1,1])box(dark,x+s*.032,y,.592,.006,.044,.005);
  }
  function hangingSaw(x,y,angle) {
    const cs=Math.cos(angle), sn=Math.sin(angle), at=(u,v,d=.546)=>[x+u*cs-v*sn,y+u*sn+v*cs,d];
    hook(...at(-.30,.018).slice(0,2));
    stamp('saw','steel',silver,...at(0,0),1,1,.018,angle);
    rod(iron,at(-.057,.045),at(.18,.035),.024);
    rod(wood,at(-.57,.05),at(-.048,.05),.049,'solid');
    for(let n=0;n<9;n++)rod(0x806d50,at(-.538+n*.054,.05),at(-.527+n*.054,.05),.05,'solid');
  }
  function copingSaw(x,y) {
    hook(x-.16,y+.56);
    const p=(a,b)=>[x+a,y+b,.54];
    const frame=[p(-.21,-.01),p(-.26,.38),p(-.24,.55),p(-.16,.63),p(.19,.64),p(.275,.56),p(.286,.065)];
    for(let i=1;i<frame.length;i++)rod(silver,frame[i-1],frame[i],.022);
    rod(iron,p(-.21,-.012),p(.286,.065),.007);
    rod(wood,p(-.30,-.38),p(-.22,-.025),.047,'solid');
    rod(iron,p(-.225,-.057),p(-.21,.01),.031);
  }
  function hammer(x,y) {
    hook(x,y+.30);
    rod(wood,[x-.045,y-.47,.54],[x,y+.26,.54],.055,'solid');
    box(iron,x+.01,y+.29,.55,.39,.14,.15,-.015,'steel');
    box(silver,x-.187,y+.29,.55,.043,.145,.153,0,'steel');
    box(iron,x+.245,y+.277,.55,.145,.071,.10,-.20,'steel');
  }
  function pliers(x,y,c) {
    hook(x,y+.09);
    const p=(a,b,d=.55)=>[x+a,y+b,d];
    for (const s of [-1,1]) {
      rod(c,p(s*.165,-.33),p(s*.052,-.035),.038,'enamel');
      rod(silver,p(s*.052,-.04),p(-s*.061,.14),.026);
      rod(silver,p(-s*.061,.14),p(-s*.035,.239),.022);
    }
    rod(iron,p(0,.027,.53),p(0,.027,.61),.031);
  }
  function square(x,y,r) {
    hook(x+.02,y+.48);
    stamp('triangle','steel',silver,x,y,.51,1,1,.032,r);
    box(wood,x+.36,y+.008,.56,.84,.061,.095,r);
  }
  level(4.05,4.19,1.68);
  hangingSaw(3.82,3.31,-.94);
  copingSaw(4.72,3.22);
  square(5.43,3.20,0);
  pliers(6.55,3.55,red);
  for (const [x,c] of [[7.69,red],[8.21,ochre]])pliers(x,3.52,c);
  hammer(8.97,3.53);
  // A magnetic rack of six gouges and knives has actual blades, ferrules and handles.
  box(dark,10.24,3.50,.505,1.47,.108,.11);
  for(let n=0;n<6;n++) {
    const x=9.64+n*.242, len=.30+(n%3)*.074;
    box(silver,x,3.45-len/2,.57,.058+n*.003,len,.032,0,'steel');
    cylinder(0xb6a278,x,3.58,.57,.040,.085,'steel');
    cylinder(n%2?wood:0xa67b50,x,3.78,.57,.062,.32);
  }
  level(10.29,4.28,1.88);
  // These F-clamps hang by their fixed jaw. Sliders and a turned screw handle
  // make them legible even in profile.
  box(shade,12.51,4.09,.43,1.91,.15,.22,0,'enamel');
  for(let n=0;n<4;n++){
    const x=11.87+n*.42, bottom=2.37+(n%3)*.19, jaw=bottom+.36;
    box(silver,x, (bottom+4.23)/2,.55,.055,4.23-bottom,.07,0,'steel');
    box(dark,x+.128,4.23,.57,.31,.10,.095,0,'enamel');
    box(iron,x+.12,jaw,.57,.30,.089,.1,0,'enamel');
    box(red,x+.242,4.17,.57,.075,.045,.11);
    cylinder(silver,x+.246,jaw+.07,.57,.018,.17,'steel');
    cylinder(red,x+.246,jaw-.12,.57,.049,.23,'enamel');
  }
  // Two storage bays have different uses. The near bay stores labelled sheet
  // material in low flat trays with paper rolls and cardboard tubes above.
  function rack(cx,width,height,levels) {
    const front=1.23, back=.31;
    for(const x of [cx-width/2+.04,cx+width/2-.04]){
      for(const z of [back,front]){
        box(green,x,height/2,z,.065,height,.082,0,'enamel');
        box(iron,x,.035,z,.12,.07,.14);
      }
      for(const y of levels)box(green,x,y-.04,(front+back)/2,.055,.082,front-back,0,'enamel');
    }
    for(const y of levels){
      box(wood,cx,y,(front+back)/2,width-.065,.071,front-back+.12);
      box(green,cx,y-.03,front,width-.07,.114,.052,0,'enamel');
    }
    rod(green,[cx-width/2+.07,.25,back],[cx+width/2-.07,height-.10,back],.032,'enamel');
    rod(green,[cx+width/2-.07,.25,back+.018],[cx-width/2+.07,height-.10,back+.018],.032,'enamel');
  }
  function sheetPile(cx,y,width,n,depth=.76) {
    for(let i=0;i<n;i++){
      const c=[white,0xd6d4c0,kraft,0xccc7ac,grey,white][i%6];
      box(c,cx+Math.sin(i*3)*.036,y+.019+i*.043,.78+.016*(i%4),width-(i%3)*.077,.037,depth);
    }
  }
  function drawerBox(x,y,z,w,h,d,c,tab=true) {
    box(c,x,y+h/2,z,w,h,d);
    box(c,x,y+h-.02,z,w+.016,.054,d+.03);
    if(tab){
      box(0xe0d6bb,x,y+h*.55,z+d/2+.006,Math.min(.38,w*.54),.099,.012);
      box(0x696458,x,y+h*.56,z+d/2+.014,Math.min(.18,w*.26),.014,.006);
    }
  }
  rack(1.39,2.65,5.44,[.25,1.08,1.78,2.56,3.43,4.40,5.35]);
  sheetPile(1.39,.29,2.39,9);
  sheetPile(1.46,1.12,2.19,7,.82);
  for(let i=0;i<2;i++)drawerBox(.80+i*1.16,1.82,.80,.99,.48,.71, i?kraft:0xb4a58a);
  sheetPile(1.38,2.60,2.28,5);
  for(const [i,c] of [kraft,0xad9673,kraft].entries())drawerBox(.58+i*.80,3.47,.75,.73,.64,.78,c);
  for (let n=0;n<5;n++) {
    const z=.52+n%3*.244, y=4.56+Math.floor(n/3)*.202;
    const length=1.62+((n+2)%3)*.20,e=1.39+length/2;
    rod(n%2?kraft:white,[1.39-length/2,y,z],[e,y,z],.121,'solid');
    rod(0x775f47,[e+.001,y,z],[e+.008,y,z],.086,'solid');
  }
  // Open-ended square sections and stripwood sorted by cross section.
  rack(15.83,4.27,4.53,[.23,1.17,2.04,2.89,3.70,4.45]);
  for(let row=0;row<4;row++){
    const y=[.28,1.22,2.09,2.94][row];
    for(let j=0;j<3;j++)for(let k=0;k<(row===3?1:3);k++){
      const length=3.34+.15*((k+j*3+row)%4),x=15.83+((k+row)%3)*.033;
      const h=[.088,.096,.073,.099][row], d=row===1?.145:.119;
      const z=.53+j*(d+.006), cy=y+h/2+k*(h+.004);
      const c=[wood,white,silver,0xb29566][row];
      box(c,x,cy,z,length,h,d,0,row===2?'steel':'solid');
      if(row===2)box(iron,x+length/2+.002,cy,z,.004,h*.65,d*.63);
    }
  }
  for(let i=0;i<3;i++)drawerBox(14.64+i*1.08,3.74,.80,.93,.50,.72,[0xb3a48c,kraft,0xc4b69d][i]);
  // A jig on the bench holds two styrene walls square while their joint dries.
  box(0x59716a,6.35,top+.013,1.03,1.77,.026,.87);
  box(kraft,6.27,top+.048,1.05,.92,.048,.56);
  box(white,6.27,top+.228,.82,.91,.316,.035);
  box(white,5.827,top+.228,1.05,.035,.316,.49);
  for(const x of [6.08,6.45])box(0xbfa783,x,top+.134,.971,.084,.167,.24);
  for(const x of [6.77,7.00,7.20])box(white,x,top+.045,1.17,.08,.018,.43,-.04);
  for(const x of [5.98,6.48]) {
    box(iron,x,top+.365,.83,.11,.082,.067,0,'enamel');
    for (const sign of [-1,1]) rod(silver,[x+sign*.036,top+.37,.83],[x+sign*.048,top+.483,.847],.009);
  }
  function glue(x,z,r,h) {
    cylinder(white,x,top+h*.38,z,r,h*.76);
    stamp('shade','solid',white,x,top+h*.82,z,r,.15*h,r);
    cylinder(ochre,x,top+h*.925,z,r*.47,.10*h);
    stamp('point','solid',white,x,top+h*1.05,z,r*.24,h*.22,r*.24);
  }
  glue(7.31,.60,.093,.38);
  glue(7.57,.72,.073,.31);
  // Small cast-iron bench vise: two steel jaw faces, an exposed spindle and
  // a sliding tommy bar at hand height, just inside the collision footprint.
  const vx=12.59;
  box(blue,vx,top+.058,1.34,.63,.116,.49,0,'enamel');
  for (const s of [-1,1])fixing(vx+s*.23,top+.12,1.45);
  box(blue,vx,top+.175,1.31,.38,.23,.46,0,'enamel');
  for(const z of [1.42,1.65]){
    box(blue,vx,top+.285,z,.56,.20,.112,0,'enamel');
    box(silver,vx,top+.373,z,.59,.092,.12,0,'steel');
  }
  rod(silver,[vx,top+.20,1.42],[vx,top+.20,1.84],.040);
  rod(iron,[vx-.12,top-.02,1.85],[vx+.102,top+.40,1.85],.018);
  // A small hand plane has an open throat and upright handle.
  stamp('plane','steel',iron,8.67,top+.016,1.06,1,1,.16);
  box(silver,8.66,top+.13,1.14,.052,.15,.105,-.49,'steel');
  stamp('loop','solid',wood,8.83,top+.17,1.14,.082,.103,.094,-.18);
  cylinder(wood,8.50,top+.135,1.14,.049,.085);
  function lamp(x,z,lean) {
    const base=[x,top+.095,z], elbow=[x+.25*lean,top+.96,z-.06], head=[x-.35*lean,top+1.37,z+.22];
    cylinder(shade,x,top+.027,z,.17,.054,'enamel');
    for(const off of [-.038,.038]){
      rod(green,[base[0]+off,base[1],base[2]],[elbow[0]+off,elbow[1],elbow[2]],.021,'enamel');
      rod(green,[elbow[0]+off,elbow[1],elbow[2]],[head[0]+off,head[1],head[2]],.021,'enamel');
    }
    for(const point of [base,elbow,head])rod(silver,[point[0],point[1],point[2]-.05],[point[0],point[1],point[2]+.05],.046);
    const axis=new THREE.Vector3(.23*lean,.88,-.38).normalize();
    quaternion.setFromUnitVectors(up,axis);
    const center=new THREE.Vector3(...head).addScaledVector(axis,-.13);
    stamp('shade','enamel',green,center.x,center.y,center.z,.236,.25,.236,quaternion);
    center.addScaledVector(axis,-.129);
    stamp('round','bulb',0xffedd0,center.x,center.y,center.z,.204,.012,.204,quaternion);
  }
  lamp(5.52,1.03,1);
  // A simple rail-mounted LED over the pegboard is visibly wired into the wall.
  const lipY=5.08;
  for(const [cx,w] of [[5.02,4.36],[9.41,4.42]]) {
    box(wood,cx,lipY,.70,w,.10,.78);
    for(const sign of [-1,1]){
      const x=cx+sign*(w/2-.25);
      rod(shade,[x,lipY-.50,.36],[x,lipY-.09,1.02],.031,'enamel');
    }
    box(0x75837b,cx,lipY-.082,.987,w-.32,.072,.12,0,'enamel');
    box(0xffe6b9,cx,lipY-.123,.987,w-.41,.017,.094,0,'bulb');
  }
  rod(iron,[7.06,5.034,.58],[7.06,4.77,.43],.020);
  rod(iron,[7.06,4.77,.43],[7.06,2.36,.43],.020);

  // One fixed task light serves both benches. The remaining strips and lamp
  // visors use the same luminous finish without extra per-pixel lights.
  const workLight=new THREE.SpotLight(0xffe8bc,13,7,1.12,.78,1.7);
  workLight.name='Pracovní světlo nad bočním ponkem';
  workLight.position.set(6.76,4.87,1.26);
  workLight.target.position.set(6.9,2.20,.74);
  room.add(workLight,workLight.target);

  for(const [key,{shape,finish,items}] of batches) {
    const mesh=new THREE.InstancedMesh(geos[shape],shape==='box'?joinery(materials[finish]):materials[finish],items.length);
    mesh.name='Boční ponk · '+key;
    items.forEach(([matrix,tint],i)=>{
      mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.setHex(tint));
    });
    mesh.instanceMatrix.needsUpdate=true;
    mesh.instanceColor.needsUpdate=true;
    mesh.computeBoundingSphere();
    mesh.receiveShadow=true;
    mesh.castShadow=shape!=='face'&&finish!=='bulb';
    mesh.raycast=()=>{};
    room.add(mesh);
  }
  return room;
}
