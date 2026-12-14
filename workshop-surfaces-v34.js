// The architectural shell is in world half-metres; the daylight bake stays on UV1.
const surfaceDirectory = new URL('./assets/v34/surfaces/', import.meta.url);

export async function loadWorkshopSurfaces(THREE, mobile) {
  const loader = new THREE.TextureLoader();
  async function load(name, tiled, data = false) {
    try {
      const map = await loader.loadAsync(new URL(name + (tiled && mobile ? '-mobile' : '') + '.webp', surfaceDirectory).href);
      map.name = name;
      map.flipY = false;
      map.colorSpace = data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      if (tiled) map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.anisotropy = mobile ? 2 : 6;
      return map;
    } catch {
      return null;
    }
  }
  const [brick, floor, wear] = await Promise.all([
    load('lime-brick', true), load('ground-concrete', true), load('floor-wear', false, true)
  ]);
  return { brick, floor, wear };
}

function alignToMetres(THREE, mesh, widthMetres, heightMetres, flat) {
  const position = mesh.geometry.getAttribute('position');
  const normal = mesh.geometry.getAttribute('normal');
  const values = new Float32Array(position.count * 2);
  const vertex = new THREE.Vector3(), face = new THREE.Vector3();
  const normals = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    face.fromBufferAttribute(normal, i).applyNormalMatrix(normals);
    const horizontal = flat || Math.abs(face.y) > .7;
    let across = vertex.x, vertical = horizontal ? vertex.z : -vertex.y;
    if (!horizontal) {
      across = Math.abs(face.z) >= Math.abs(face.x)
        ? vertex.x * Math.sign(face.z) : -vertex.z * Math.sign(face.x);
    }
    values[i * 2] = across / (2 * widthMetres);
    values[i * 2 + 1] = vertical / (2 * heightMetres);
  }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(values, 2));
}

// The photographed relief maps are shared by multiple GLB finishes. Copy their
// transforms for the new metric UV0 without touching the salon or the atlas.
function alignDataMaps(material) {
  for (const key of ['normalMap', 'roughnessMap']) {
    if (!material[key]) continue;
    const map = material[key].clone();
    map.repeat.set(1, 1);
    map.offset.set(0, 0);
    map.updateMatrix();
    material[key] = map;
  }
}

function addSurfaceLayer(material, kind, fragment, uniforms = {}) {
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => previousKey + '|model-shop-44-' + kind;
  material.onBeforeCompile = function(shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vWorkshopMetres;\n' + shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nvWorkshopMetres = (modelMatrix * vec4(transformed, 1.0)).xyz * .5;'
    );
    const sampler = uniforms.uWear ? 'uniform sampler2D uWear;\n' : '';
    shader.fragmentShader = 'varying vec3 vWorkshopMetres;\n' + sampler + shader.fragmentShader.replace(
      '#include <map_fragment>', '#include <map_fragment>\n' + fragment
    );
    if (kind === 'wall' && material.map) {
      // The lime joints and the normal come from exactly the same texel. At a
      // distance the gradient vanishes with the mip level instead of shimmering.
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 sx=-dFdx(vViewPosition), sy=-dFdy(vViewPosition);
        vec3 rx=cross(sy,normal), ry=cross(normal,sx);
        float detBrick=dot(sx,rx);
        vec3 slope=sign(detBrick)*(dFdx(brickHeight)*rx+dFdy(brickHeight)*ry);
        float amt=min(.032/max(abs(detBrick),1e-8),.32/max(length(slope),1e-8));
        normal=normalize(normal-slope*amt);
      `);
    } else if (kind === 'reading-room') {
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 terrace=vWorkshopMetres.xz;
        // Walnut box seats are 88 by 300 cm. The two penumbras meet at the plinth.
        vec2 edgeSeat=max(abs(vec2(abs(terrace.x)-4.2,terrace.y+22.915))-vec2(.445,1.51),0.);
        float seat=length(edgeSeat);
        float frame=min(5.25-abs(terrace.x),terrace.y+25.50);
        float contact=(.17+.54*smoothstep(-.02,.16,seat)+.29*smoothstep(.03,.61,seat)) *
                      mix(.42,1.,smoothstep(.0,.27,frame));
        #ifdef USE_LIGHTMAP
        if(lightMapIntensity>.0){
          // Broad glancing reflection in the polished portion at the far glazing.
          vec3 fromEye=vWorkshopMetres-cameraPosition*.5;
          float d=max(.001,-fromEye.z);
          float t=(terrace.y+25.5)/d;
          vec2 atGlass=vec2(terrace.x+fromEye.x*t,-fromEye.y*t);
          vec2 panes=abs(fract(atGlass/vec2(1.75,1.775))-.5);
          float band=(1.-smoothstep(.31,.5,max(panes.x,panes.y)))*.46+.54;
          float reflectance=(1.-smoothstep(4.5,5.55,abs(atGlass.x))) *
                            (1.-smoothstep(4.52,5.5,atGlass.y))*smoothstep(.02,.84,d);
          float grain=dot(diffuseColor.rgb,vec3(.21,.72,.07));
          outgoingLight += vec3(.145,.159,.16)*band*reflectance*(.5+grain);
        }
        #endif
        outgoingLight*=contact;
        #include <opaque_fragment>`);
    } else if (kind === 'floor') {
      // Gloss changes over the aggregate and the wear mask, reusing the
      // parallax-corrected reflection probe without a mirror buffer.
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        float aggregate=dot(diffuseColor.rgb,vec3(.22,.7,.08));
        roughnessFactor=clamp(roughnessFactor+.23*(.38-aggregate)+.15*wear.r-.10*wear.b,.36,.78);
      `).replace('#include <opaque_fragment>',`
        #ifdef USE_LIGHTMAP
        if(lightMapIntensity>.0){
          // The tall panes exceed the resolution of the small reflection
          // probe. Reconstruct only their soft highlight, at the same pitch
          // as the steel frame; do not sample or re-render the room.
          vec3 fromEye=vWorkshopMetres-cameraPosition*.5;
          float d=max(.001,fromEye.x);
          float t=(7.99-vWorkshopMetres.x)/d;
          vec2 glass=vec2(vWorkshopMetres.z+fromEye.z*t,-fromEye.y*t);
          vec2 cells=(glass-vec2(.56,.17))/vec2(1.575,1.87);
          cells+=.12*(aggregate-.29);
          vec2 section=abs(fract(cells)-.5);
          float mottling=(1.-smoothstep(.275,.50,max(section.x,section.y)))*.32+.68;
          float atWindow=(1.-smoothstep(13.45,15.2,abs(glass.x))) *
                     (1.-smoothstep(6.7,7.44,glass.y))*smoothstep(.14,.41,glass.y)*smoothstep(.25,1.4,d);
          float weight=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
          outgoingLight += vec3(.205,.194,.151)*mottling*atWindow*weight*weight*(.46+aggregate);
        }
        #endif
        #include <opaque_fragment>`);
    }
  };
  material.needsUpdate = true;
}

const paintedBase = `
  float chalk=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
  float pits=1.-smoothstep(.24,.57,chalk);
  float brickHeight=chalk*.42+.58*smoothstep(.22,.47,chalk);
  // Keep the pale lime on the edges, let a little fired clay show through.
  diffuseColor.rgb=max(vec3(.026),mix(vec3(.51,.50,.455),diffuseColor.rgb,1.31));
  diffuseColor.rgb*=mix(vec3(1.075,.925,.811),vec3(.98,.753,.604),pits);
  // Washable lower wall paint has a brushed, irregular edge at 1.32 metres.
  float edge = 1.32 + .0022 * sin((vWorkshopMetres.x + vWorkshopMetres.z) * 11.4);
  float transition = max(.0035, fwidth(vWorkshopMetres.y));
  float kick = 1.0 - smoothstep(edge - transition, edge + transition, vWorkshopMetres.y);
  float toe = 1.0 - smoothstep(.035, .20, vWorkshopMetres.y);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(.395, .56, .51), kick);
  diffuseColor.rgb *= 1.0 - toe * .13;
`;

const floorMarks = `
  vec2 floorUv = (vWorkshopMetres.xz + vec2(8.0, 15.0)) / vec2(16.0, 30.0);
  vec3 wear = texture2D(uWear, floorUv).rgb;
  diffuseColor.rgb *= 1.0 - .61 * wear.r;
  diffuseColor.rgb += vec3(.18, .17, .14) * wear.g;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.77, .81, .81), wear.b);
`;

export function applyWorkshopSurfaces(THREE, root, maps = {}) {

  const seen = new Set();
  root.updateWorldMatrix(true, true);
  root.traverse(mesh => {
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const material = mesh.material;
    const brick = /^(Baked_Brick|Baked_FrontBrick|Hall_ReclaimedBrick)$/.test(mesh.name);
    const annex = mesh.name === 'Baked_FloorAnnex';
    const floor = annex || mesh.name === 'Baked_Floor';
    if ((brick && maps.brick) || (floor && maps.floor))
      alignToMetres(THREE, mesh, brick ? 1.40 : 2.15, brick ? 1.04 : 2.15, floor);
    if (seen.has(material)) return;
    if (brick) {
      if (maps.brick) {
        material.map = maps.brick;
        alignDataMaps(material);
      }
      material.color.set(maps.brick ? 0xffffff : 0xd0cfc2);
      material.roughness = 1;
      material.normalScale.setScalar(.56);
      material.envMapIntensity = .35;
      addSurfaceLayer(material, 'wall', paintedBase);
    } else if (floor) {
      if (maps.floor) {
        material.map = maps.floor;
        alignDataMaps(material);
      }
      material.color.setHex(0xffffff);
      material.roughnessMap = null;
      material.metalnessMap = null;
      material.metalness = 0;
      material.roughness = .53;
      material.envMapIntensity = .90;
      material.normalScale.setScalar(.21);
      if (annex) addSurfaceLayer(material, 'reading-room', '');
      else if (maps.wear) addSurfaceLayer(material, 'floor', floorMarks, { uWear: {value: maps.wear} });
    } else if (mesh.name === 'Baked_Roof' || mesh.name === 'Annex_Roof') {
      // Aged boards stay visible between the steel trusses even in oblique light.
      addSurfaceLayer(material, 'roof', `
        float grain = dot(diffuseColor.rgb, vec3(.2126,.7152,.0722));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.105,.111,.101) + grain * vec3(.88,.77,.625), .54);
      `);
      material.roughness = .95;
      material.envMapIntensity = .40;
    } else if (/^Hall_(IronBlack|SteelEdge)$/.test(mesh.name)) {
      material.color.setHex(mesh.name === 'Hall_IronBlack' ? 0x495251 : 0x595f59);
      material.metalness = .26;
      material.roughness = .71;
      material.envMapIntensity = .46;
      if (material.isMeshPhysicalMaterial) material.anisotropy = .08;
    } else return;
    seen.add(material);
    material.needsUpdate = true;
  });
}
