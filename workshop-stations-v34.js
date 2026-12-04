// Model-making equipment is built at the same physical scale as the visitor (2 units/m).
const stock = { x: 12.35, z: 6.8, width: 2.2, depth: 7.0 };
export const stockObstacle = {x:stock.x,z:stock.z,halfWidth:stock.width/2,halfDepth:stock.depth/2};
const drafting={x:-6.94,z:21.80,w:3.16,d:1.65};
const draughtSeat={x:-6.84,z:23.04};
export const draftingObstacles=[
  {x:drafting.x,z:drafting.z,halfWidth:drafting.w/2,halfDepth:drafting.d/2},
  {...draughtSeat,halfWidth:.39,halfDepth:.39}
];
const photoWall = {x:-15.09, z:-14.65};
const proofLayouts = {
  'real-building':    [ 1.96,3.72,1.54, .018],
  'interior-living':  [  .31,3.57,1.36,-.025],
  'interior-bedroom': [-1.22,3.76,1.32, .030],
  'interior-room':    [-1.04,2.81,1.08,-.038]
};

export function consultationPrints(anchors) {
  return anchors.filter(a=>a.scope==='hall').map(a=>{
    const [z,y,width,roll]=proofLayouts[a.id];
    return {...a, width, height:width*a.height/a.width, roll,
      position:[photoWall.x+.12,y,photoWall.z+z]};
  });
}

export function consultationBrands(brands) {
  return brands.filter(b=>b.id!=='entrance').map((b,i)=>({
    ...b, width:1.10, height:.36, position:[photoWall.x+.13,2.37,photoWall.z+1.85-i*1.28]
  }));
}

// The original hall batches its mounts, mouldings and picture lights by finish.
// Remove only triangles wholly inside the envelope of one original picture.
export function takeDownFrames(THREE,root,originalArt) {
  root.updateWorldMatrix(true,true);
  const legacy=originalArt.filter(a=>a.scope==='hall');
  const point=new THREE.Vector3();
  for(const name of ['Hall_OiledWalnut','Hall_PaperWarm','Hall_ChampagneBrass','Hall_IronBlack']){
    const mesh=root.getObjectByName(name);
    if(!mesh?.isMesh)continue;
    const g=mesh.geometry, pos=g.attributes.position, index=g.index, keep=[];
    const which=new Int8Array(pos.count).fill(-1);
    for(let n=0;n<pos.count;n++){
      point.fromBufferAttribute(pos,n).applyMatrix4(mesh.matrixWorld);
      if(point.x < -15.93 || point.x > -14.85)continue;
      which[n]=legacy.findIndex(a=>Math.abs(point.z-a.position[2])<a.width/2+.41 &&
        point.y>a.position[1]-a.height/2-.35 && point.y<a.position[1]+a.height/2+.57);
    }
    const length=index?.count??pos.count;
    for(let n=0;n<length;n+=3){
      const a=index?index.getX(n):n,b=index?index.getX(n+1):n+1,c=index?index.getX(n+2):n+2;
      if(which[a]<0 || which[a]!==which[b] || which[b]!==which[c])keep.push(a,b,c);
    }
    if(keep.length<length){g.setIndex(keep);g.clearGroups()}
  }
  root.traverse(n=>{if(n.name.startsWith('Brand_')||n.name==='Art_Lamp_Glow')n.visible=false});
}

export function furnishStations({THREE,scene,group,tables,artAnchors,drawingMap,mat,wood,ply,steel,softMetal,dark,white,card,printedSheet,add,box}){
  const enamel=mat(0x3c514e,.67,{metalness:.18});
  const burnt=mat(0xb65e37,.74), kraft=mat(0xb7986f,.94);
  const paper=mat(0xe4ddd0,.90), tape=mat(0xd4c299,.96);
  const milk=mat(0xe9eadc,.71,{emissive:0xffebca,emissiveIntensity:.65});
  const rubber=mat(0x343932,.99), cork=mat(0x98795a,.98);
  const needle=new THREE.Vector3(0,1,0), dir=new THREE.Vector3(), mid=new THREE.Vector3();
  const q=new THREE.Quaternion(), euler=new THREE.Euler();
  function rod(m,a,b,r,rect=false,depth=r){
    const start=new THREE.Vector3(...a), end=new THREE.Vector3(...b);
    dir.subVectors(end,start);const length=dir.length();
    mid.addVectors(start,end).multiplyScalar(.5);
    euler.setFromQuaternion(q.setFromUnitVectors(needle,dir.normalize()));
    add(rect?'box':'dowel',m,mid.x,mid.y,mid.z,r,length,depth,euler.x,euler.y,euler.z);
  }
  function wheel(x,z,y=.13){
    add('dowel',rubber,x,y,z,.099,.085,.099,0,0,Math.PI/2);
    box(softMetal,x,y+.12,z,.068,.14,.11);
  }
  function drawers(x,z,width,depth,top,count){
    const base=.30;
    box(enamel,x,(top+base)/2,z,width,top-base,depth);
    const h=(top-base-.09)/count, front=z+depth*.5;
    for(let i=0;i<count;i++){
      const cy=base+.045+(i+.5)*h;
      box(wood,x,cy,front+.026,width-.085,h-.032,.053);
      box(softMetal,x,cy+h*.17,front+.073,Math.min(width*.50,.51),.040,.088);
    }
    for(const side of [-1,1])for(const end of [-1,1])wheel(x+side*(width*.5-.12),z+end*(depth*.5-.13));
  }
  function benchLamp(x,y,z){
    // A screw clamp with two paired links, a spring and a spun enamel reflector.
    box(enamel,x,y+.041,z,.15,.077,.24);
    box(enamel,x,y-.077,z-.103,.15,.24,.05);
    box(enamel,x,y-.197,z,.15,.057,.24);
    add('dowel',softMetal,x,y-.16,z+.035,.026,.22,.026);
    box(dark,x,y-.283,z+.035,.20,.032,.036);
    const base=[x,y+.16,z], elbow=[x+.37,y+1.12,z-.035], head=[x-.29,y+1.43,z+.23];
    for(const slide of [-.040,.040]){
      const off=p=>[p[0],p[1],p[2]+slide];
      rod(enamel,off(base),off(elbow),.043,true,.023);
      rod(enamel,off(elbow),off(head),.042,true,.023);
    }
    [base,elbow,head].forEach(p=>{
      add('dowel',softMetal,...p,.063,.125,.063,Math.PI/2);
      add('dowel',dark,p[0],p[1],p[2]+.068,.036,.022,.036,Math.PI/2);
    });
    const a=new THREE.Vector3(x+.05,y+.38,z+.073),b=new THREE.Vector3(x+.18,y+.92,z+.073);
    let last=a.toArray();
    for(let i=1;i<=48;i++){
      const t=i/48,p=a.clone().lerp(b,t);
      p.x+=.020*Math.sin(t*Math.PI*16);p.z+=.020*Math.cos(t*Math.PI*16);
      const end=p.toArray();rod(softMetal,last,end,.008);last=end;
    }
    const shade=new THREE.Group();shade.position.set(...head);shade.rotation.z=-.50;shade.rotation.x=-.21;
    const g=new THREE.LatheGeometry([[.020,0],[.077,-.014],[.085,-.10],[.16,-.16],[.245,-.245],[.249,-.267],[.239,-.277]]
      .map(([r,h])=>new THREE.Vector2(r,h)),28);
    const outer=enamel.clone();outer.side=THREE.DoubleSide;
    const dome=new THREE.Mesh(g,outer);dome.castShadow=true;dome.receiveShadow=true;
    const lens=new THREE.Mesh(new THREE.CircleGeometry(.232,28),milk);lens.rotation.x=Math.PI/2;lens.position.y=-.266;
    shade.add(dome,lens);group.add(shade);
    // Cloth flex drops from the rear lip of the desk and curves into its frame.
    const cord=new THREE.CatmullRomCurve3([[x,y+.11,z],[x+.08,y+.02,z-.16],[x+.08,y-.42,z-.19],[x-.12,y-.86,z-.18],[x-.43,y-.73,z-.14]].map(p=>new THREE.Vector3(...p)));
    const wire=new THREE.Mesh(new THREE.TubeGeometry(cord,20,.014,6,false),rubber);group.add(wire);
    const spot=new THREE.SpotLight(0xffe8bf,3.4,3.8,.75,.64,2);
    spot.position.set(head[0]-.10,head[1]-.13,head[2]+.01);
    spot.target.position.set(x-.37,y+.04,z+.62);
    scene.add(spot,spot.target);
  }
  function glueStation(x,y,z){
    // White glue, fine applicator and a folded piece held square whilst the seam sets.
    add('dowel',paper,x,y+.145,z,.075,.27,.075);
    add('dowel',burnt,x,y+.29,z,.065,.052,.065);
    add('cone',paper,x,y+.38,z,.041,.14,.041);
    const h=.32, w=.47;
    box(card,x+.39,y+.016,z+.09,.70,.032,.47,.015);
    box(white,x+.38,y+h/2+.032,z,w,h,.018);
    box(white,x+.38-w/2,y+h/2+.032,z+.131,.018,h,.262);
    for(const dx of [-.12,.08]){
      box(burnt,x+.38+dx,y+.30,z+.012,.045,.15,.10);
      box(dark,x+.38+dx,y+.372,z+.012,.058,.044,.12);
    }
  }
  function stool(x,z){
    const seat=.99, r=.33;
    add('dowel',wood,x,seat,z,r,.10,r);
    add('dowel',enamel,x,seat-.078,z,r*.84,.060,r*.84);
    for(let i=0;i<4;i++){
      const a=Math.PI/4+i*Math.PI/2,c=Math.cos(a),s=Math.sin(a);
      rod(steel,[x+.245*c,seat-.081,z+.245*s],[x+.39*c,.045,z+.39*s],.030);
      add('dowel',rubber,x+.39*c,.040,z+.39*s,.042,.070,.042);
      const a2=a+Math.PI/2;
      rod(steel,[x+.34*c,.31,z+.34*s],[x+.34*Math.cos(a2),.31,z+.34*Math.sin(a2)],.018);
    }
  }
  function drawingStation(){
    const {x,z,w,d}=drafting, top=1.76,tilt=.46;
    // Two folding timber trestles support the inclined drawing leaf and its front lip.
    for(const side of [-1,1]){
      const tx=x+side*(w/2-.36);
      for(const end of [-1,1])rod(ply,[tx,top-.035,z+end*.16],[tx,.044,z+end*(d/2-.03)],.093,true,.135);
      box(wood,tx,.56,z,.098,.13,d*.71);
    }
    box(steel,x,.67,z,w-.58,.08,.09);
    const boardW=w-.06, boardD=1.61, centerY=top+.40;
    add('box',wood,x,centerY,z,boardW,.105,boardD,tilt);
    const normal=[Math.cos(tilt),Math.sin(tilt)];
    function deskPart(shape,m,du,dv,lift,width,height,depth){
      add(shape,m,x+du,centerY-dv*Math.sin(tilt)+lift*normal[0],z+dv*Math.cos(tilt)+lift*normal[1],width,height,depth,tilt);
    }
    deskPart('box',ply,0,boardD*.5-.046,.093,boardW,.094,.068);
    deskPart('sheet',paper,-.21,-.07,.055,2.13,1,1.33);
    deskPart('sheet',printedSheet,-.25,-.06,.059,1.79,1,1.25);
    for(const side of [-1,1])deskPart('sheet',tape,-.25+side*.78,-.61,.061,.23,1,.074);
    deskPart('box',softMetal,.97,0,.075,.076,.021,1.38);
    deskPart('box',softMetal,.37,.29,.089,1.25,.016,.045);
    for(const i of [0,1])deskPart('box',i?burnt:enamel,.75+i*.06,.42,.077,.019,.019,.36);
    // A set of hollow cardboard drawing tubes rests on the lower trestle rail.
    for(let i=0;i<3;i++){
      const ny=.82+(i===2?.165:0),nz=z+.045+(i===1?.20:i===2?.10:0);
      add('dowel',kraft,x,ny,nz,.113,1.47,.113,0,0,Math.PI/2);
      for(const side of [-1,1])add('dowel',rubber,x+side*.737,ny,nz,.079,.008,.079,0,0,Math.PI/2);
    }
    stool(draughtSeat.x,draughtSeat.z);
  }
  function stockRack(){
    const {x,z,width:w,depth:d}=stock;
    for(const side of [-1,1]){
      for(const end of [-1,1])box(enamel,x+side*(w/2-.055),2.36,z+end*(d/2-.06),.083,4.58,.085);
      for(const h of [.36,2.64,4.45])box(enamel,x+side*(w/2-.055),h,z,.077,.105,d);
    }
    for(const h of [.40,2.68,4.49])box(wood,x,h,z,w-.12,.072,d-.09);
    // Three bays hold greyboard, foamcore and slim stripwood, separated by steel hoops.
    for(let i=0;i<10;i++){
      const dx=-.75+i*.14, h=1.58+((i*5)%7)*.07;
      add('box',[card,white,kraft,paper][i%4],x+dx,.45+h/2,z+.39-(i%3)*.12,.05,h,4.61-((i*3)%4)*.28,0,0,-.08);
    }
    for(let i=0;i<6;i++){
      const y=2.79+i*.082;
      box(i%3?ply:wood,x+(i%2)*.046,y,z+1.04,.36+(i%3)*.13,.066,3.9+i*.09);
    }
    for(let i=0;i<4;i++){
      const x0=x-.66+i*.28;
      add('dowel',kraft,x0,2.93,z-1.46,.21,2.77,.21,Math.PI/2);
      add('dowel',dark,x0,2.93,z-.066,.132,.012,.132,Math.PI/2);
    }
  }
  function pinboard(){
    const {x,z}=photoWall;
    box(wood,x-.02,3.55,z,.14,3.45,6.55);
    box(cork,x+.06,3.55,z,.035,3.32,6.44);
    for(const a of consultationPrints(artAnchors)){
      const [ax,ay,az]=a.position;
      add('box',paper,ax-.022,ay,az,.017,a.height+.070,a.width+.068,a.roll);
      for(const side of [-1,1]){
        const dz=side*a.width*.34;
        add('box',tape,ax+.016,ay+a.height*.49,az+dz,.009,.095,.25,a.roll+side*.15);
      }
    }
    for(let i=0;i<3;i++)box(enamel,x+.102,2.37,z+1.85-i*1.28,.028,.34,1.10);
    // A drawing rail keeps the larger working section beside the photographic proofs.
    const plan=new THREE.Mesh(new THREE.PlaneGeometry(1.32,.76),drawingMap?mat(0xffffff,.9,{map:drawingMap}):printedSheet);
    plan.rotation.y=Math.PI/2;plan.position.set(x+.10,4.58,z-2.42);group.add(plan);
    box(softMetal,x+.13,5.02,z-2.42,.065,.050,1.4);
  }
  const hero=tables.find(t=>t.group.userData.projectId==='wurmova');
  if(hero){
    const {x,z,surfaceY:y,width:w,depth:d}=hero;
    benchLamp(x+w/2+1.67,y,z-d/2+.14);
    glueStation(x+w/2+.30,y,z+.94);
    drawers(x-.39,z-.03,1.50,1.43,y-.26,4);
  }
  for(const t of tables.filter(t=>['transped','ivancice','koupelni'].includes(t.group.userData.projectId)))
    drawers(t.x-t.width*.29,t.z,Math.min(t.width*.37,2.6),Math.min(t.depth-.30,1.65),t.surfaceY-.25,5);
  stockRack();pinboard();drawingStation();
}

export function fitSlidingDoors(THREE, doors) {
  // Local coordinates follow the two independently sliding leaves of the authored doors.
  const blank=document.createElement('canvas');blank.width=512;blank.height=160;
  const ctx=blank.getContext('2d');
  const paint=ctx.createLinearGradient(0,0,0,160);
  paint.addColorStop(0,'#7c8884');paint.addColorStop(.49,'#8a9590');paint.addColorStop(1,'#65716e');
  ctx.fillStyle=paint;ctx.fillRect(0,0,512,160);
  let state=493;
  const random=()=>((state=(state*1664525+1013904223)>>>0)/4294967296);
  for(let i=0;i<5700;i++){
    const y=random()*160;
    ctx.fillStyle=i%4===0?'rgba(224,228,218,.10)':'rgba(40,46,43,.07)';
    ctx.fillRect(random()*512,y,1+random()*8,.4+random()*.8);
  }
  for(let i=0;i<58;i++){
    const x=18+random()*478,y=65+random()*87;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+random()*23-6,y+random()*5-2);
    ctx.lineWidth=.43+random()*.5;ctx.strokeStyle='rgba(58,65,63,.28)';ctx.stroke();
  }
  const map=new THREE.CanvasTexture(blank);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const face=new THREE.MeshStandardMaterial({map,roughness:.82,metalness:.18});
  const hardware=new THREE.MeshStandardMaterial({color:0x67706d,roughness:.53,metalness:.48});
  const panel=new THREE.BoxGeometry(.995,.52,.018);
  const rivet=new THREE.CylinderGeometry(.008,.008,.012,10).rotateX(Math.PI/2);
  for(const door of doors){
    door.traverse(n=>{if(n.isMesh && n.name.startsWith('Grip_'))n.material=hardware});
    const kick=new THREE.Mesh(panel,face);kick.name='Ochranný plech';kick.position.set(0,.34,.012);
    const pins=new THREE.InstancedMesh(rivet,hardware,12);const m=new THREE.Matrix4();
    let i=0;
    for(const z of [-.002,.025])for(const x of [-.478,0,.478])for(const y of [.103,.576])
      pins.setMatrixAt(i++,m.makeTranslation(x,y,z));
    door.add(kick,pins);
  }
}
