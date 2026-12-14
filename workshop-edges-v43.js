// A narrow satin bevel on cut plywood and lacquered hardware. Derive a
// footprint from the existing unit box and its instance scale. No extra
// texture, subdivisions, shadow casters or render pass.
export function joinery(material) {
  const cut = material.clone();
  cut.customProgramCacheKey=()=>'workshop-joinery-v43';
  cut.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      varying vec3 vBoardPoint;
      varying vec3 vBoardSize;
      varying vec3 vFaceMask;`).replace('#include <begin_vertex>',`#include <begin_vertex>
      vBoardPoint=position;
      vFaceMask=abs(normal);
      vBoardSize=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vBoardPoint;
      varying vec3 vBoardSize;
      varying vec3 vFaceMask;`).replace('#include <opaque_fragment>',`
      vec3 reveal=(.5-abs(vBoardPoint))*vBoardSize + vFaceMask;
      float clearance=min(reveal.x,min(reveal.y,reveal.z));
      float fw=max(.0004,fwidth(clearance));
      float bevel=1.-smoothstep(.0,.009+fw,clearance);
      float shoulder=1.-smoothstep(.0,.022+fw,clearance);
      float bevelWeight=min(.85,.015/fw);
      float shine=bevel*bevelWeight;
      float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      outgoingLight *= .97 + .046*vBoardPoint.y - .16*shoulder*bevelWeight + shine*(.27+.18*(1.-facing));
      outgoingLight += vec3(.24,.21,.17)*shine*min(.42,dot(outgoingLight,vec3(.49)));
      #include <opaque_fragment>`);
  };
  return cut;
}
