import { mergeGeometries } from './assets/vendor/BufferGeometryUtils.js';

// Two scene units equal one metre. The centre of the opal lamp doubles as the
// real spotlight origin. The shade pivots on its horizontal brass trunnions.
export function createWorkshopPendants(THREE, scene, placements) {
  const group = new THREE.Group();
  group.name = 'Pendant task lights';
  scene.add(group);
  const vector = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
  const up = vector(0,1,0);
  const finish = (name,color,metalness,roughness) => {
    const material = new THREE.MeshStandardMaterial({color,metalness,roughness});
    material.name = name;
    return material;
  };
  const enamel = finish('Petrol fired enamel',0x486766,.19,.28);
  const iron = finish('Graphite iron',0x454b48,.43,.48);
  const brass = finish('Turned satin brass',0xc3a677,.69,.36);
  const cable = finish('Braided charcoal flex',0x343531,.04,.91);
  const lining = finish('Porcelain reflector',0xe9e3ce,.025,.32);
  // Each ring of the lining receives the internal bulb at a different angle.
  // Lathe V runs from socket to rim, leaving the perimeter visibly cooler.
  const bounce=new Uint8Array(64*4);
  for(let ring=0;ring<64;ring++){
    const falloff=1-ring/63;
    const level=Math.round(255*(.12+.60*falloff**2+.28*falloff**7));
    bounce.set([level,level,level,255],ring*4);
  }
  const liningBounce=new THREE.DataTexture(bounce,1,64,THREE.RGBAFormat);
  liningBounce.magFilter=liningBounce.minFilter=THREE.LinearFilter;
  liningBounce.needsUpdate=true;
  lining.emissiveMap=liningBounce;
  const opal = finish('Opal work bulb',0xf4f0e4,0,.37);
  const accentBand = finish('Recessed annular diffuser',0xc7c6ae,.05,.48);
  // Opal retains its rounded silhouette at high luminance. This is confined
  // to glass fragments, so the opaque enamel always occludes the lamp.
  opal.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float opalFacing=max(0.,dot(normal,normalize(vViewPosition)));
      totalEmissiveRadiance*= .29+.92*smoothstep(0.,.98,opalFacing);`);
  };

  const shades = new Map(), suspension = new Map();
  function collect(batch,material,geometry) {
    if (!batch.has(material)) batch.set(material,[]);
    batch.get(material).push(geometry);
  }
  function lathe(material,profile,sides=48,arc=2*Math.PI,start=0) {
    const points = profile.map(([r,y]) => new THREE.Vector2(r,y));
    collect(shades,material,new THREE.LatheGeometry(points,sides,start,arc));
  }
  // A deep pressed shoulder gives the shallow bell a readable profile from
  // the aisle. Both skins meet the metal bead around the mouth.
  lathe(enamel,[[.609,-.044],[.611,-.017],[.604,-.001],[.589,.007],
    [.579,.014],[.561,.037],[.542,.067],[.511,.088],[.464,.112],
    [.405,.144],[.336,.194],[.278,.244],[.239,.272],[.205,.290],
    [.187,.310],[.183,.335],[.176,.349],[.159,.354],[.146,.354]]);
  lathe(lining,[[.098,.329],[.155,.323],[.165,.301],[.175,.276],
    [.218,.253],[.257,.225],[.318,.174],[.387,.122],[.450,.092],
    [.498,.066],[.528,.047],[.551,.018],[.577,-.010],[.598,-.032],[.604,-.044]]);
  lathe(brass,[[.598,-.035],[.596,-.046],[.598,-.057],[.604,-.061],
    [.612,-.059],[.617,-.053],[.617,-.044],[.612,-.038],[.605,-.035],[.598,-.035]]);
  // Light leaves the narrow accent window through an inset in the lip.
  lathe(accentBand,[[.557,.000],[.569,-.014],[.579,-.020]]);
  lathe(iron,[[.085,.187],[.091,.195],[.098,.204],[.098,.292],
    [.107,.300],[.117,.312],[.117,.327],[.108,.342]]);
  lathe(brass,[[.088,.162],[.094,.164],[.098,.169],[.098,.187],
    [.095,.193],[.091,.198],[.087,.198]],32);
  lathe(opal,[[.0001,-.171],[.046,-.165],[.084,-.151],[.116,-.126],
    [.141,-.092],[.155,-.050],[.159,-.006],[.153,.038],[.137,.078],
    [.111,.114],[.094,.139],[.088,.163],[.088,.177]],40);
  // The ventilated collar is an open shell. Its eight windows reveal the
  // diffuser behind them and keep their dark cast edges when seen obliquely.
  lathe(iron,[[.143,.352],[.153,.360],[.153,.377],[.146,.383]]);
  lathe(iron,[[.145,.461],[.153,.467],[.153,.485],[.139,.493],[.095,.501],[.001,.501]]);
  for(let i=0;i<8;i++) {
    const start=(i+.15)*Math.PI/4;
    lathe(iron,[[.140,.375],[.148,.378],[.148,.465],[.142,.470]],6,.70*Math.PI/4,start);
  }
  lathe(accentBand,[[.127,.374],[.127,.471]],40);
  const pivotY=.447;
  const matrices=[];
  function bar(material,a,b,width,thickness) {
    // A steel member running horizontally between the two plan coordinates.
    const mid=a.clone().lerp(b,.5),axis=b.clone().sub(a);
    if(axis.lengthSq()<1e-6)return;
    const shape=new THREE.BoxGeometry(axis.length(),thickness,width);
    shape.rotateY(-Math.atan2(axis.z,axis.x));
    shape.translate(mid.x,mid.y,mid.z);
    collect(suspension,material,shape);
  }
  function tube(material,a,b,radius,sides=10) {
    const axis=b.clone().sub(a),length=axis.length();
    if(length<1e-4)return;
    const mid=a.clone().lerp(b,.5);
    const g=new THREE.CylinderGeometry(radius,radius,length,sides);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,axis.divideScalar(length)));
    g.translate(mid.x,mid.y,mid.z);
    collect(suspension,material,g);
  }
  function upright(material,p,low,high,radius,sides) {
    tube(material,vector(p.x,low,p.z),vector(p.x,high,p.z),radius,sides);
  }
  for(const {anchor,bulb,target} of placements) {
    const axis=bulb.clone().sub(target).normalize();
    const hinge=vector(axis.z,0,-axis.x);
    if(hinge.lengthSq()<1e-8)hinge.set(1,0,0);
    hinge.normalize();
    const frame=new THREE.Matrix4().makeBasis(hinge,axis,hinge.clone().cross(axis));
    matrices.push(frame.setPosition(bulb));
    const pivot=bulb.clone().addScaledVector(axis,pivotY);
    const top=pivot.clone().addScaledVector(up,.217);
    // The fork remains plumb while its reflector turns about the cross pin.
    const at=(side,y=0)=>pivot.clone().addScaledVector(hinge,side).addScaledVector(up,y);
    const railStart=anchor.clone().addScaledVector(up,-.13);
    const drop=vector(pivot.x,railStart.y,pivot.z);
    const span=drop.distanceTo(railStart);
    upright(iron,anchor,railStart.y-.06,anchor.y+.07,.104,12);
    if(span>.16) {
      const shift=(p,y)=>p.clone().addScaledVector(up,y);
      // Rolled flanges and the centre web form one continuous I section.
      bar(iron,shift(railStart,.041),shift(drop,.041),.115,.023);
      bar(iron,railStart,drop,.039,.080);
      bar(iron,shift(railStart,-.041),shift(drop,-.041),.115,.023);
      if(span>2.3){
        const tie=railStart.clone().lerp(drop,.73);
        const stayHeight=Math.min(.85,span*.13);
        upright(iron,anchor,railStart.y+.02,anchor.y+stayHeight,.045,10);
        tube(iron,shift(anchor,stayHeight),shift(tie,.047),.016,8);
      }
    }
    upright(iron,drop,drop.y-.13,drop.y+.065,.088,16);
    upright(brass,drop,drop.y-.178,drop.y-.106,.046,12);
    upright(cable,drop,top.y+.126,drop.y-.17,.018,10);
    upright(iron,top,top.y+.052,top.y+.139,.041,14);
    upright(brass,top,top.y-.024,top.y+.068,.061,16);
    for(const sign of [-1,1]) {
      const side=sign*.179;
      tube(iron,at(side),at(side,.127),.026,10);
      tube(iron,at(side,.127),at(sign*.133,.195),.026,10);
      tube(iron,at(sign*.133,.195),at(0,.217),.026,10);
    }
    tube(brass,at(-.208),at(.208),.052,20);
    tube(iron,at(-.213),at(-.205),.039,10);
    tube(brass,at(.205),at(.230),.067,12);
  }
  // The complete family costs one instanced draw per head finish; hanging
  // hardware is static, batched by material even when rail spans differ.
  for(const [batch,isHead] of [[shades,true],[suspension,false]]) {
    for(const [material,parts] of batch) {
      const geometry=mergeGeometries(parts,false);
      for(const part of parts)part.dispose();
      const mesh=isHead?new THREE.InstancedMesh(geometry,material,placements.length):new THREE.Mesh(geometry,material);
      if(isHead){matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
      mesh.name=(isHead?'Reflector · ':'Suspension · ')+material.name;
      mesh.raycast=()=>{};
      group.add(mesh);
    }
  }
  function update(preset,accent,amount=1) {
    const day=preset==='day', neon=preset==='neon';
    const strength=THREE.MathUtils.clamp(amount,0,1.5);
    opal.emissive.setHex(neon?0xf6f9ff:0xffdc9f);
    opal.emissiveIntensity=day?0:neon?1.48:1.62;
    lining.emissive.setHex(neon?0xe4ecf5:0xffd69b);
    if(neon)lining.emissive.lerp(accent,Math.min(.30,strength*.24));
    lining.emissiveIntensity=day?0:neon?.52:.70;
    accentBand.emissive.setHex(0xffd294);
    if(neon)accentBand.emissive.copy(accent);
    accentBand.emissiveIntensity=day?0:neon?strength*2.00:.31;
  }
  update('day',new THREE.Color(0xffffff));
  return {update};
}
