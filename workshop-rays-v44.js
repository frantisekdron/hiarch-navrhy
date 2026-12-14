// Fixed shop geometry. One R8 sample holds hemispherical visibility in the
// lower range, sun through the frame in the upper range. The second term is
// gated separately so daylight cannot bleed into a night visit.
export async function fetchJoinery(THREE) {
  if (!globalThis.DecompressionStream) return null;
  try {
    const [image, bytes] = await Promise.all([
      new THREE.TextureLoader().loadAsync(new URL('./assets/v44/fittings.webp', import.meta.url).href),
      fetch(new URL('./assets/v44/fittings.bin', import.meta.url)).then(r =>
        new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    ]);
    const n = new DataView(bytes).getUint16(0,true);
    const info = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,2,n)));
    const [w,h] = info.size;
    if (image.image.width!==w || image.image.height!==h) return null;
    image.minFilter = image.magFilter = THREE.LinearFilter;
    image.generateMipmaps = image.flipY = false;
    image.format = THREE.RedFormat;
    image.unpackAlignment = 1;
    image.needsUpdate = true;
    return {image, info, rects:new Uint16Array(bytes,n+2), daylight:{value:1}};
  } catch { return null; }
}

function layer(material,id,patch) {
  const prior = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = function(shader,renderer) {
    prior.call(this,shader,renderer);
    patch(shader);
  };
  material.customProgramCacheKey = () => key+'|joinery-light-44-'+id;
  material.needsUpdate = true;
}

export function shadeJoinery(THREE,scene,bake) {
  if (!bake) return;
  const {image,info,rects,daylight} = bake;
  const [w,h] = info.size;
  const lookup = new Map();
  scene.traverse(n=>{
    if (n.isInstancedMesh && (n.name.startsWith('Dílna ·') || n.name.startsWith('Boční ponk ·')))
    {
      const key=[n.name,n.material.color.getHexString(),n.count].join('/');
      if(!lookup.has(key))lookup.set(key,[]);
      lookup.get(key).push(n);
    }
  });
  // Each pair of opposing faces shares a rectangle. Their rows are separated
  // by a two-pixel gutter. Identical sheet batches keep their relative order.
  let start=0, total=0;
  for (const [name,color,count] of info.items) {
    const mesh=lookup.get([name,color,count].join('/'))?.shift();
    const group=rects.subarray(start,start+count*12);
    start+=count*12;
    if (!mesh || group.length!==count*12) continue;
    const box=mesh.geometry.type==='BoxGeometry';
    if (!box) {
      const old=mesh.material;
      mesh.material=old.clone();
      mesh.material.onBeforeCompile=old.onBeforeCompile;
      mesh.material.customProgramCacheKey=old.customProgramCacheKey;
    }
    const geometry=mesh.geometry=mesh.geometry.clone();
    const data=new THREE.InstancedInterleavedBuffer(group,12);
    for(let i=0;i<3;i++)geometry.setAttribute('shopFace'+i,new THREE.InterleavedBufferAttribute(data,4,i*4,false));
    total+=count;
    const board=name.endsWith('peg/face') && mesh.material.map;
    const wood=mesh.material.map?.name==='Cut oak';
    layer(mesh.material,board?'peg':wood?'oak':'faces',shader=>{
      if(board) shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        vec2 cell=vMapUv*vec2(74.,41.);
        vec2 peg=fract(cell)-.5;
        float width=clamp(fwidth(cell.x)*.44,.008,.45);
        float radius=length(peg);
        float reveal=1.-smoothstep(.157-width,.157+width,radius);
        float rim=1.-smoothstep(.22-width,.22+width,radius);
        float glow=clamp((rim-reveal)*(-peg.y*2.7+.35),-.18,.58);
        vec3 board=texture2D(map,vMapUv).rgb*vec3(.66,.62,.56);
        diffuseColor.rgb*=mix(board*(1.+glow),vec3(.018,.014,.009),reveal);`);
      if(wood) shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        // Preserve the scale of the grain on short drawer fronts and cut edges.
        vec2 span=vFaceMask.x*vBoardSize.zy+vFaceMask.y*vBoardSize.xz+vFaceMask.z*vBoardSize.xy;
        vec2 st=(vMapUv-.5)*max(span/vec2(3.1,2.1),vec2(.13,.027))+.5;
        vec3 grain=texture2D(map,st).rgb;
        vec3 pores=texture2D(map,st*vec2(1.87,2.65)+vec2(.27,.51)).rgb;
        float edgeCut=1.-vFaceMask.y;
        vec3 oak=mix(grain,pores,.22);
        oak=mix(oak,vec3(.46,.26,.127),.23);
        oak*=vec3(1.,.945,.84)*(1.-.085*edgeCut);
        diffuseColor.rgb*=oak;`).replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=clamp(.65-oak.g*.51,.32,.61);`);

      shader.uniforms.uFittings={value:image};
      shader.uniforms.uShopDay=daylight;
      shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
        attribute vec4 shopFace0, shopFace1, shopFace2;
        varying vec2 vShopLight;`).replace('#include <begin_vertex>',`#include <begin_vertex>
        vec3 aFace=abs(normal);
        vec4 r=shopFace0*aFace.x + shopFace1*aFace.y + shopFace2*aFace.z;
        vec2 st=position.zy*aFace.x + position.xz*aFace.y + position.xy*aFace.z;
        r.y+=step(.5,-dot(normal,vec3(1.)))*(r.w+2.);
        vShopLight=(r.xy+.5+(st+.5)*(r.zw-1.))/vec2(${w}.,${h}.);`);
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        uniform sampler2D uFittings;
        uniform float uShopDay;
        varying vec2 vShopLight;`).replace('#include <opaque_fragment>',`
        float shopIrr=texture2D(uFittings,vShopLight).r;
        float contact=clamp(1.-shopIrr*1.64,0.,1.);
        float windowSun=max(0.,(shopIrr-.618)*2.68)*uShopDay;
        vec3 shopOcclusion=mix(vec3(1.),vec3(.18,.146,.11),1.-pow(1.-contact,1.8));
        vec3 indirect=mix(vec3(1.),vec3(.68,.715,.76),uShopDay);
        outgoingLight = outgoingLight*indirect + (outgoingLight*.34+diffuseColor.rgb*vec3(.53,.39,.245))*windowSun;
        outgoingLight *= shopOcclusion;
        #include <opaque_fragment>`);
    });
  }
  const floor=scene.getObjectByName('Baked_Floor');
  if(floor) layer(floor.material,'ground',shader=>{
    const [x,y,fw,fh]=info.floor;
    shader.uniforms.uFittings={value:image};
    shader.fragmentShader='uniform sampler2D uFittings;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 uvFeet=clamp((vWorkshopPoolPosition.xz+vec2(16.,30.2))/vec2(32.,60.),0.,1.);
      float foot=texture2D(uFittings, (vec2(${x}.,${y}.)+.5 + uvFeet*vec2(${fw-1}.,${fh-1}.))/vec2(${w}.,${h}.)).r;
      outgoingLight*=mix(vec3(1.),vec3(.13,.116,.093),smoothstep(.0,.48,foot));
      #include <opaque_fragment>`);
  });
  scene.userData.workshopBakedFittings=total;
}

// These are the real branch joints and opposing leaf tips of the original
// Blender garden. They need no unique UV charts, textures or per-frame updates.
export async function restoreGarden(THREE,gltf) {
  const meta=gltf.parser.json.asset.extras?.canopy;
  if(!meta)return;
  const {scale,origin,step,base,pitch,counts}=meta;
  const parts=await Promise.all(['centres','axes','branches','indices'].map(
    k=>gltf.parser.getDependency('bufferView',meta[k])));
  const centres=new Uint16Array(parts[0]),axes=new Int8Array(parts[1]);
  const joints=new Uint16Array(parts[2]),indices=new Uint16Array(parts[3]);
  const coords=new Float32Array(joints.length);
  for(let i=0;i<coords.length;i++) coords[i]=base[i%3]+pitch[i%3]*joints[i];
  const bark=new THREE.BufferGeometry();
  bark.setAttribute('position',new THREE.BufferAttribute(coords,3));
  bark.setIndex(new THREE.BufferAttribute(indices,1));
  bark.computeVertexNormals();
  const trees=new THREE.Mesh(bark,new THREE.MeshStandardMaterial({color:0x63442b,roughness:.92}));
  trees.scale.fromArray(scale);
  trees.name='Park · větve';
  gltf.scene.add(trees);
  const position=new Float32Array(centres.length*4);
  const colors=new Uint8Array(position.length), uv=new Uint8Array(centres.length/3*8);
  const faces=new Uint16Array(centres.length*2);
  let i=0;
  const shades=[0x58632d,0x829333,0xb7b540,0x4b682e,0x9ca740];
  counts.forEach((count,k)=>{
    const tint=new THREE.Color(shades[k]).toArray();
    for(let j=0;j<count;j++,i++){
      const light=.78+((i*41)%73)/112;
      for(let corner=0;corner<4;corner++){
        const amp=(corner<2?1:-1)/1100;
        for(let axis=0;axis<3;axis++){
          const idx=i*12+corner*3+axis;
          position[idx]=origin[axis]+step[axis]*centres[3*i+axis]+axes[6*i+3*(corner%2)+axis]*amp;
          colors[idx]=Math.min(255,255*tint[axis]*light);
        }
      }
      const n=i*4;
      faces.set([n,n+1,n+2,n,n+2,n+3],6*i);
      uv.set([0,0,1,0,1,1,0,1],8*i);
    }
  });
  const crown=new THREE.BufferGeometry();
  crown.setAttribute('position',new THREE.BufferAttribute(position,3));
  crown.setIndex(new THREE.BufferAttribute(faces,1));
  crown.setAttribute('color',new THREE.BufferAttribute(colors,3,true));
  crown.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  crown.computeVertexNormals();
  const leaf=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  layer(leaf,'canopy',shader=>{
    shader.vertexShader='varying vec2 vTip;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\nvTip=vec2(uv.x+uv.y-1.,uv.y-uv.x);');
    shader.fragmentShader='varying vec2 vTip;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float blade=abs(vTip.y)+abs(vTip.x);
      float tip=abs(vTip.x);
      float taper=.78*(1.-tip*tip);
      float resolved=1.-smoothstep(.15,.55,fwidth(vTip.y));
      if(abs(vTip.y)>mix(1.,taper,resolved))discard;
      float vein=1.-smoothstep(.0,.05+fwidth(vTip.y),abs(vTip.y));
      outgoingLight*=.73+.24*blade+.08*vein;
      outgoingLight+=diffuseColor.rgb*vec3(.46,.51,.20)*clamp(ambientLightColor.r+directionalLights[0].color.r*.38,0.,1.);
      #include <opaque_fragment>`);
  });
  const leaves=new THREE.Mesh(crown,leaf);
  leaves.name='Park · koruny stromů';
  leaves.scale.fromArray(scale);
  gltf.scene.add(leaves);
}

// Annex glazing and vegetation contact use two small batches. Both are culled
// with their own bounds and never enter a shadow map or a picking pass.
export function finishAnnex(THREE,scene) {
  const members=[[-2.694,10.733,-40.57,.105,.15,20.98],[2.694,10.733,-40.57,.105,.15,20.98],
    [0,10.767,-40.57,.066,.094,20.98]];
  for(let k=0;k<=9;k++)members.push([0,10.725,-30.34-k*2.293,5.36,.135,.075]);
  const frame=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),
    new THREE.MeshStandardMaterial({color:0x363b38,metalness:.59,roughness:.36,envMapIntensity:.65}),members.length);
  frame.name='Světlík · příčle';
  const matrix=new THREE.Matrix4();
  members.forEach(([x,y,z,w,h,d],i)=>frame.setMatrixAt(i,matrix.makeScale(w,h,d).setPosition(x,y,z)));
  scene.add(frame);

  // The park beyond the windows is a spherical panorama, not a flat mesh.
  // Feather the footprint of each real trunk into that background.
  if (!scene.getObjectByName('Park · větve'))return;
  const roots=[[24.10,26.00],[26.93,12.80],[25.17,-.07],[28.17,-13.90],[-8.30,-59.27],[7.27,-57.93]];
  const earth=new THREE.MeshBasicMaterial({color:0x3c421c,transparent:true,depthWrite:false,fog:false});
  layer(earth,'root',shader=>{
    shader.vertexShader='varying vec2 vUnderTree;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\nvUnderTree=uv*2.-1.;');
    shader.fragmentShader='varying vec2 vUnderTree;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float trunk=length(vUnderTree);
      float lobe=length((vUnderTree+vec2(.23,.05))*vec2(1.34,1.37));
      diffuseColor.a=.37*(1.-smoothstep(.06,.97,lobe))+.56*(1.-smoothstep(.024,.23,trunk));
      #include <opaque_fragment>`);
  });
  const bases=new THREE.InstancedMesh(new THREE.PlaneGeometry(10.2,8.35).rotateX(-Math.PI/2),earth,roots.length);
  roots.forEach(([x,z],i)=>bases.setMatrixAt(i,matrix.makeTranslation(x,-.045,z)));
  bases.name='Park · stín u kořenů';
  scene.add(bases);
}
