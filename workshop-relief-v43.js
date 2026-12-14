// Offline hemisphere samples on the 8 unpainted Blender meshes, including
// the reveals and their neighbours. One single-channel atlas for every table.
// A missing atlas must never keep visitors outside the workshop.
export async function readRelief() {
  if (typeof DecompressionStream !== 'function') return null;
  try {
    const source = await fetch(new URL('./assets/v43/relief.bin', import.meta.url));
    if (!source.ok || !source.body) return null;
    const stream = source.body.pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).arrayBuffer();
  } catch { return null; }
}

export function assignRelief(THREE, library, bytes) {
  if (!bytes) return;
  const header = new DataView(bytes);
  const width = header.getUint16(0,true), height = header.getUint16(2,true);
  let offset = 6;
  const text = new TextDecoder(), sheets = [];
  for (let k=0; k<header.getUint16(4,true); k++) {
    const id = text.decode(new Uint8Array(bytes,offset,12)).replace(/\0+$/, '');
    const size = header.getUint16(offset+12,true);
    offset+=14;
    const groups = [];
    library.get(id)?.traverse(o=>{ if(o.isMesh)groups.push(o.geometry); });
    for (let j=0; j<size; j++) {
      const n = header.getUint32(offset,true);
      offset+=4;
      const coords = new Uint16Array(bytes,offset,n*2);
      offset+=4*n;
      const geometry = groups[j];
      if (!geometry || n!==geometry.attributes.position.count) continue;
      let u=0,v=0;
      for(let i=0;i<coords.length;i+=2){
        u=(u+coords[i])&65535;v=(v+coords[i+1])&65535;
        coords[i]=Math.round(u*65535/(width*8));
        coords[i+1]=Math.round(v*65535/(height*8));
      }
      sheets.push({geometry,coords});
    }
  }
  if(offset+width*height!==bytes.byteLength) return;
  const texels = new Uint8Array(bytes,offset,width*height);
  let last=0;
  for(let i=0;i<texels.length;i++){
    last=(last+texels[i])&255;
    texels[i]=Math.round(last*255/24);
  }
  const ao = new THREE.DataTexture(texels,width,height,THREE.RedFormat);
  ao.name='HiARCH · stíny ve spárách';
  ao.minFilter=ao.magFilter=THREE.LinearFilter;
  ao.generateMipmaps=false;
  ao.needsUpdate=true;
  for(const {geometry,coords} of sheets)geometry.setAttribute('cutUV',new THREE.BufferAttribute(coords,2,true));
  library.relief=ao;
}

// Graded skylight and a faint edge return, fixed to the physical model.
// They share the original single shadow pass. Cutouts don't glow in the dark.
export function finishSheet(material, atlas, daylight, minY, height) {
  const prior=material.onBeforeCompile, priorKey=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>priorKey+'|cut-paper-44';
  material.onBeforeCompile=function(shader,renderer) {
    prior.call(this,shader,renderer);
    shader.uniforms.uCutLight={value:atlas};
    shader.uniforms.uCutDay=daylight;
    shader.uniforms.uCutSpan={value:[minY,1/Math.max(.001,height)]};
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute vec2 cutUV;
      varying vec3 vCut;
      uniform vec2 uCutSpan;`).replace('#include <begin_vertex>',`#include <begin_vertex>
      vCut = vec3(cutUV,clamp((position.y-uCutSpan.x)*uCutSpan.y,0.,1.));`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vCut;
      uniform sampler2D uCutLight;
      uniform float uCutDay;`).replace('#include <opaque_fragment>',`
      float recess = texture2D(uCutLight,vCut.xy).r;
      float sky = smoothstep(.01,.94,vCut.z);
      vec3 nCut = inverseTransformDirection(normal,viewMatrix);
      float facing = clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      float grazing = 1.-facing;
      float side = max(0.,dot(nCut,vec3(-.72,.51,-.47)));
      vec3 fill = vec3(.083,.123,.175)*(.26+.74*side);
      float ledge = .48 + .52*sky;
      vec3 edge = vec3(.72,.86,1.)*grazing*grazing*.154;
      outgoingLight *= .63 + .435*sky;
      outgoingLight *= mix(vec3(1.),vec3(.87,.916,.98),.65*(1.-sky));
      outgoingLight += (fill*diffuseColor.rgb*ledge+edge)*mix(.25,1.,uCutDay);
      outgoingLight *= mix(vec3(1.),vec3(.165,.193,.239),smoothstep(.004,.748,recess));
      #include <opaque_fragment>`);
  };
}
