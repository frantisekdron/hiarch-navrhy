// A narrow change of normal at the convex folds makes a cut styrene edge catch
// the strip light. Coplanar triangulation, silhouettes of foliage, and inward
// corners have no fold bits. The latter retain their natural occlusion.
const foldShader = `
#ifdef WORKSHOP_FOLDS
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
  vec3 faceCross = cross(px,py);
  float faceArea = max(length(faceCross),1.e-12);
  vec3 faceNormal = faceCross/faceArea;
  vec3 du = cross(py,faceNormal)/faceArea, dv = cross(faceNormal,px)/faceArea;
  vec3 bx = dFdx(vWorkshopFold), by = dFdy(vWorkshopFold);
  vec3 roll = vec3(0.);
  for (int j=0;j<3;j++) {
    vec3 slope = du*bx[j]+dv*by[j];
    float inverseHeight = max(length(slope),1.e-5);
    float distanceToFold = max(0.,vWorkshopFold[j])/inverseHeight;
    float footprint = max(abs(bx[j])+abs(by[j]),1.e-6)/inverseHeight;
    // Width is expressed in scene units (2 units per physical metre).
    // Coverage softly decreases when the shoulder becomes subpixel on phones.
    float radius = .0082;
    float cover = (1.-smoothstep(0.,radius+.30*footprint,distanceToFold))
                * min(1.,1.22*radius/max(footprint,.0001));
    roll -= cover*slope/inverseHeight;
  }
  normal = normalize(normal + roll*.72);
#endif
`;

const stripShader = `
  vec3 styreneNormal = inverseTransformDirection(normal,viewMatrix);
  vec3 styreneView = inverseTransformDirection(normalize(vViewPosition),viewMatrix);
  vec3 reflected = reflect(-styreneView,styreneNormal);
  vec3 panelAcross = normalize(cross(vec3(0.,1.,0.),uWorkshopStrip));
  vec3 panelUp = cross(uWorkshopStrip,panelAcross);
  // Finite, rectangular diffuser reflected by the satin cut edge. It rotates
  // with the key, but stays in the room when the visitor orbits the model.
  float horizontal = dot(reflected,panelAcross);
  float vertical = dot(reflected,panelUp);
  float panel = exp(-1.85*horizontal*horizontal-8.*vertical*vertical)
              * smoothstep(.25,.88,dot(reflected,uWorkshopStrip));
  float grazing = 1.-clamp(dot(styreneNormal,styreneView),0.,1.);
  vec3 panelTint=mix(vec3(.87,.94,1.),vec3(.69)+.31*uWorkshopStripTint,clamp(uWorkshopStripAccent,0.,.40));
  outgoingLight += panelTint * panel * (.024+.23*grazing*grazing) * uWorkshopPower;
`;

export function finishPlasticShader(material, strip, strength, practicalFill) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uWorkshopStrip = strip;
    shader.uniforms.uWorkshopPower = strength;
    shader.uniforms.uWorkshopStripTint = practicalFill.tint;
    shader.uniforms.uWorkshopStripAccent = practicalFill.accent;
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      '#include <common>\n#ifdef WORKSHOP_FOLDS\nattribute vec3 workshopFold; varying vec3 vWorkshopFold;\n#endif')
      .replace('#include <begin_vertex>',
      '#include <begin_vertex>\n#ifdef WORKSHOP_FOLDS\n vWorkshopFold = workshopFold;\n#endif');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nuniform vec3 uWorkshopStrip; uniform float uWorkshopPower;\nuniform vec3 uWorkshopStripTint; uniform float uWorkshopStripAccent;\n#ifdef WORKSHOP_FOLDS\nvarying vec3 vWorkshopFold;\n#endif')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = diffuse;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n'+foldShader)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
#ifdef USE_AOMAP
  // The baked indirect visibility also tempers a small fraction of the broad
  // diffuse light falling into window recesses and deep balcony junctions.
  reflectedLight.directDiffuse *= mix(.68,1.,smoothstep(.15,.96,ambientOcclusion));
#endif`)
      .replace('#include <opaque_fragment>', stripShader+'\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'hiarch-styrene-37';
}

function extendMaterial(material, suffix, extend) {
  const compile=material.onBeforeCompile;
  const key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    extend(shader);
  };
  material.customProgramCacheKey=()=>key+'|'+suffix;
}

function worldPosition(shader, declaration, output) {
  shader.vertexShader=declaration+'\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
    vec4 bouncePosition=vec4(transformed,1.);
    #ifdef USE_BATCHING
      bouncePosition=batchingMatrix*bouncePosition;
    #endif
    #ifdef USE_INSTANCING
      bouncePosition=instanceMatrix*bouncePosition;
    #endif
    bouncePosition=modelMatrix*bouncePosition;
    ${output}`);
}

// Two channels store the warm reflector footprint and offset annular spill.
// The same small field shades wood, metal and the floor without an added draw.
export function createWorkshopSpill(THREE,tables,domain) {
  const [minX,minZ,maxX,maxZ]=domain;
  const width=80,height=Math.round(width*(maxZ-minZ)/(maxX-minX));
  const data=new Uint8Array(width*height*4);
  const pools=tables.map(table=>{
    const lamp=table.workLight;
    const axis=lamp.target.position.clone().sub(lamp.position);
    const hit=lamp.position.clone().addScaledVector(axis,(.02-lamp.position.y)/axis.y);
    const offset=axis.clone().setY(0).setLength(.35+.16*Math.min(table.width,table.depth));
    return {
      warmX:THREE.MathUtils.lerp(table.x,hit.x,.50),warmZ:THREE.MathUtils.lerp(table.z,hit.z,.50),
      accentX:table.x+offset.x,accentZ:table.z+offset.z,
      width:table.width/2+1.55,depth:table.depth/2+1.48
    };
  });
  for(let row=0;row<height;row++){
    const z=minZ+(maxZ-minZ)*(row+.5)/height;
    for(let col=0;col<width;col++){
      const x=minX+(maxX-minX)*(col+.5)/width;
      let warm=0,accent=0;
      for(const pool of pools){
        const distance=((x-pool.warmX)/pool.width)**2+((z-pool.warmZ)/pool.depth)**2;
        const offset=((x-pool.accentX)/pool.width)**2+((z-pool.accentZ)/pool.depth)**2;
        warm=Math.max(warm,Math.max(0,1-distance)**2);
        accent=Math.max(accent,Math.max(0,1-offset)**2.4);
      }
      const i=(row*width+col)*4;
      data[i]=Math.round(warm*255);
      data[i+1]=Math.round(accent*255);
      data[i+3]=255;
    }
  }
  const texture=new THREE.DataTexture(data,width,height,THREE.RGBAFormat);
  texture.magFilter=texture.minFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return {texture:{value:texture},bounds:{value:new THREE.Vector4(...domain)},warm:{value:0},accent:{value:0}};
}

export function applyWorkshopSpill(material,field,tint,floor) {
  extendMaterial(material,floor?'workshop-floor-spill-v37':'workshop-bench-spill-v37',shader=>{
    shader.uniforms.uWorkshopPools=field.texture;
    shader.uniforms.uWorkshopPoolBounds=field.bounds;
    shader.uniforms.uWorkshopPoolWarm=field.warm;
    shader.uniforms.uWorkshopPoolAccent=field.accent;
    shader.uniforms.uWorkshopPoolTint=tint;
    worldPosition(shader,'varying vec3 vWorkshopPoolPosition;','vWorkshopPoolPosition=bouncePosition.xyz;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vWorkshopPoolPosition;
      uniform sampler2D uWorkshopPools;
      uniform vec4 uWorkshopPoolBounds;
      uniform float uWorkshopPoolWarm;
      uniform float uWorkshopPoolAccent;
      uniform vec3 uWorkshopPoolTint;`).replace('#include <opaque_fragment>',`
      if(uWorkshopPoolWarm+uWorkshopPoolAccent>0.){
        vec2 uv=(vWorkshopPoolPosition.xz-uWorkshopPoolBounds.xy)/(uWorkshopPoolBounds.zw-uWorkshopPoolBounds.xy);
        vec2 pools=texture2D(uWorkshopPools,clamp(uv,0.,1.)).rg;
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        float bounce=max(0.,n.y);
        ${floor?'':'bounce*= .20 + .80*smoothstep(1.34,2.1,vWorkshopPoolPosition.y);'}
        vec3 warm=pools.r*uWorkshopPoolWarm*vec3(1.,.62,.35);
        vec3 accent=pools.g*uWorkshopPoolAccent*uWorkshopPoolTint;
        outgoingLight+=diffuseColor.rgb*(warm+accent)*bounce;
        ${floor?'':`float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        outgoingLight+=(warm+accent)*bounce*(1.-roughnessFactor)*(.08+.17*grazing*grazing);`}
      }
      #include <opaque_fragment>`);
  });
}

export function addWorkshopModelReturn(material,fill,direction,height) {
  extendMaterial(material,'workshop-model-return-v37',shader=>{
    shader.uniforms.uWorkshopBounceWarm=fill.warm;
    shader.uniforms.uWorkshopBounceAccent=fill.accent;
    shader.uniforms.uWorkshopBounceTint=fill.tint;
    shader.uniforms.uWorkshopBounceDirection={value:direction};
    shader.uniforms.uWorkshopModelHeight={value:height};
    worldPosition(shader,'varying float vWorkshopReturnHeight;','vWorkshopReturnHeight=bouncePosition.y;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying float vWorkshopReturnHeight;
      uniform float uWorkshopBounceWarm;
      uniform float uWorkshopBounceAccent;
      uniform vec3 uWorkshopBounceTint;
      uniform vec3 uWorkshopBounceDirection;
      uniform vec2 uWorkshopModelHeight;`).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      if(uWorkshopBounceWarm+uWorkshopBounceAccent>0.){
        float y=clamp((vWorkshopReturnHeight-uWorkshopModelHeight.x)/uWorkshopModelHeight.y,0.,1.);
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        float vertical=1.-smoothstep(.19,.82,abs(n.y));
        float side=smoothstep(-.48,.78,dot(n,-uWorkshopBounceDirection));
        float reach=(.46+.54*smoothstep(.03,.52,y))*(1.-.24*smoothstep(.74,1.,y));
        vec3 warm=vec3(1.,.82,.64)*uWorkshopBounceWarm*reach*(.42+.58*side);
        vec3 accent=uWorkshopBounceTint*uWorkshopBounceAccent*(1.-smoothstep(.20,.93,y))*(.42+.58*side);
        totalEmissiveRadiance+=diffuseColor.rgb*vertical*(warm+accent);
      }`);
  });
}

// A mask costs one packed bit per eligible triangle side, then run-length
// compression. Fold geometry exists only while examining one full-size model.
// The supplied mesh, its LOD cache and its original-material view stay intact.
const requests = new Map();
function masksFor(id) {
  if(!requests.has(id)){
    const url=new URL('./assets/v35/edges/'+id+'.json',import.meta.url);
    requests.set(id,fetch(url).then(r=>{
      if(!r.ok)throw new Error(String(r.status));
      return r.json();
    }).catch(()=>{requests.delete(id);return null}));
  }
  return requests.get(id);
}

function signature(geometry) {
  const p=geometry.attributes.position;
  if(!p || !geometry.index)return null;
  return [p.count,geometry.index.count,Math.round(p.getX(0)*1000),
    Math.round(p.getY(0)*1000),Math.round(p.getZ(0)*1000)].join('/');
}

function foldGeometry(THREE, geometry, packed) {
  const count=geometry.index.count;
  const corners=new Uint8Array(count*3).fill(255);
  const codes=atob(packed);
  let triangle=0;
  for(let i=0;i<codes.length;i++){
    const code=codes.charCodeAt(i), bits=code & 7, end=triangle+(code>>3)+1;
    if(end>count/3)return null;
    if(bits)for(let t=triangle;t<end;t++)for(let side=0;side<3;side++)if(bits & (1<<side)){
      for(let corner=0;corner<3;corner++)if(corner!==side)corners[t*9+corner*3+side]=0;
    }
    triangle=end;
  }
  if(triangle!==count/3)return null;
  const out=geometry.toNonIndexed();
  out.setAttribute('workshopFold',new THREE.BufferAttribute(corners,3,true));
  return out;
}

export function selectedFolds(THREE,requestRender) {
  let current=null,version=0;
  const replacements=[];
  const materials=new Map();
  function restore() {
    for(const {item,geometry,cut} of replacements){
      item.mesh.geometry=geometry;
      if(item.mesh.material===materials.get(item.plastic))item.mesh.material=item.plastic;
      cut.dispose();
    }
    for(const m of materials.values())m.dispose();
    replacements.length=0;materials.clear();
  }
  return function select(root,record) {
    if(current===root)return;
    current=root;
    const expected=++version;
    restore();
    if(!root||root.userData.assetTier!=='full'||!record)return;
    masksFor(root.userData.modelId).then(masks=>{
      if(expected!==version||!masks)return;
      for(const item of record.meshes){
        const {mesh,plastic}=item,geometry=mesh.geometry;
        if(Array.isArray(plastic)||mesh.isInstancedMesh)continue;
        const data=masks[signature(geometry)];
        if(!data || geometry.index.count>160000)continue;
        const cut=foldGeometry(THREE,geometry,data);
        if(!cut)continue;
        if(!materials.has(plastic)){
          const m=plastic.clone();
          m.onBeforeCompile=plastic.onBeforeCompile;
          m.customProgramCacheKey=plastic.customProgramCacheKey;
          m.defines={...plastic.defines,WORKSHOP_FOLDS:1};
          materials.set(plastic,m);
        }
        mesh.geometry=cut;mesh.material=materials.get(plastic);
        replacements.push({item,geometry,cut});
      }
      if(replacements.length)requestRender();
    });
  };
}
