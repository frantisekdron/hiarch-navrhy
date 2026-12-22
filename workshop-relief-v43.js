// Offline hemisphere samples on the 8 unpainted Blender meshes, including
// the reveals and their neighbours. One single-channel atlas for every table.
// A missing atlas must never keep visitors outside the workshop.
export async function readRelief() {
  if (typeof DecompressionStream !== 'function') return null;
  try {
    const source = await fetch(new URL('./assets/v45/relief.bin', import.meta.url));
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
  const ao = new THREE.DataTexture(texels,width,height,THREE.RedFormat);
  ao.name='HiARCH · stíny ve spárách';
  ao.minFilter=ao.magFilter=THREE.LinearFilter;
  ao.generateMipmaps=false;
  ao.needsUpdate=true;
  for(const {geometry,coords} of sheets)geometry.setAttribute('cutUV',new THREE.BufferAttribute(coords,2,true));
  library.relief=ao;
}

// A low-order diffuse probe for each workbench. Coefficients were sampled
// offline at five positions in the furnished room (4096 directions each).
// Order: mean, X, Y, Z in world space, scene-linear RGB. No probe textures.
const roomLight = {
  wurmova: [0.367, 0.32, 0.311, 0.063, 0.113, 0.157, 0.059, 0.108, 0.162, 0.036, 0.052, 0.071],
  selska84: [0.498, 0.386, 0.348, 0.071, 0.113, 0.152, -0.104, 0.051, 0.157, 0.021, 0.038, 0.056],
  transped: [0.35, 0.289, 0.269, 0.062, 0.114, 0.157, 0.051, 0.098, 0.147, 0.016, 0.021, 0.029],
  bystrc: [0.478, 0.36, 0.317, 0.064, 0.115, 0.16, -0.094, 0.053, 0.151, 0.019, 0.015, 0.019],
  nebovidy: [0.352, 0.287, 0.263, 0.052, 0.111, 0.156, 0.049, 0.095, 0.142, -0.0, 0.005, 0.012],
  ivancice: [0.375, 0.295, 0.263, 0.042, 0.102, 0.147, 0.018, 0.08, 0.134, -0.001, -0.005, -0.0],
  hustopece: [0.503, 0.379, 0.331, 0.06, 0.107, 0.148, -0.074, 0.079, 0.179, 0.0, -0.0, 0.012],
  koupelni: [0.384, 0.318, 0.288, 0.052, 0.078, 0.101, 0.059, 0.123, 0.176, -0.052, -0.062, -0.061]
};

export function finishSheet(material, atlas, daylight, minY, height, id, projectGlass) {
  const prior=material.onBeforeCompile, priorKey=material.customProgramCacheKey();
  const glazed = material.name==='Styren · Recess';
  material.customProgramCacheKey=()=>priorKey+(glazed?'|satin-pane-45':'|styrene-45');
  material.onBeforeCompile=function(shader,renderer) {
    prior.call(this,shader,renderer);
    // Reuse the static room probe, including the actual wall and roof planes.
    // The thin satin acrylic inserts stay opaque, including on mobile.
    if(glazed && projectGlass) projectGlass(shader);
    shader.uniforms.uCutLight={value:atlas};
    shader.uniforms.uCutDay=daylight;
    shader.uniforms.uBounce={value:roomLight[id]||roomLight.wurmova};
    shader.uniforms.uCutSpan={value:[minY,1/Math.max(.001,height)]};
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute vec2 cutUV;
      varying vec3 vCut;
      uniform vec2 uCutSpan;`).replace('#include <begin_vertex>',`#include <begin_vertex>
      vCut = vec3(cutUV,clamp((position.y-uCutSpan.x)*uCutSpan.y,0.,1.));`)
      .replace('#include <shadowmap_vertex>',`
      // The backs of double-sided sheets are visible in dormers and windows.
      // Bias the receiver on the visible side, never into its own depth map.
      transformedNormal=faceforward(transformedNormal,mvPosition.xyz,transformedNormal);
      #include <shadowmap_vertex>`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vCut;
      uniform vec3 uBounce[4];
      uniform sampler2D uCutLight;
      uniform float uCutDay;`).replace('#include <opaque_fragment>',`
      float recess = texture2D(uCutLight,vCut.xy).r;
      float sky = smoothstep(.01,.94,vCut.z);
      vec3 nCut = inverseTransformDirection(normal,viewMatrix);
      vec3 room = uBounce[0]+uBounce[1]*nCut.x+uBounce[2]*nCut.y+uBounce[3]*nCut.z;
      float grazing = 1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      vec3 rim = vec3(.96,.97,1.)*grazing*grazing*.105;
      vec3 bounce = mix(vec3(.016,.018,.024),room*vec3(.233,.261,.29)*(1.-.265*sky),uCutDay);
      outgoingLight *= .774+.222*sky;
      outgoingLight += diffuseColor.rgb*bounce + rim*mix(.27,1.,uCutDay);
      ${glazed ? `// The reflection belongs to the recess, never the frame.
      outgoingLight += reflectedLight.indirectSpecular * mix(1.3,3.8,uCutDay);` : ''}
      // A small part of the reflected light also reaches the inner reveal.
      outgoingLight *= mix(vec3(1.),vec3(.164,.181,.212),smoothstep(.008,.634,recess));
      #include <opaque_fragment>`);
  };
}
