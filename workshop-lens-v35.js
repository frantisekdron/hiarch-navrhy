// Keep the full maquette in focus. Only geometry beyond its farthest corner
// enters the circle of confusion; samples on a nearer silhouette are rejected.
export function createWorkshopLens(THREE, renderer) {
  if (!renderer.capabilities.isWebGL2 || !renderer.extensions.has('EXT_color_buffer_float')) return null;
  const size = new THREE.Vector2(), forward = new THREE.Vector3(), center = new THREE.Vector3();
  const depth = new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
  const target = new THREE.WebGLRenderTarget(1,1,{
    type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    generateMipmaps: false, stencilBuffer: false, depthTexture: depth
  });
  const gl=renderer.getContext();
  const sampleCounts=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES);
  const highDensityTouch=window.matchMedia('(pointer: coarse)').matches && window.devicePixelRatio>=1.5;
  target.samples=highDensityTouch?0:Array.from(sampleCounts||[]).filter(count=>count<=4).sort((a,b)=>b-a)[0]||0;
  const uniforms = {
    source:{value:target.texture}, depthMap:{value:depth}, pixel:{value:new THREE.Vector2()},
    clip:{value:new THREE.Vector2()}, focusEnd:{value:1}, radius:{value:1}
  };
  const material = new THREE.ShaderMaterial({
    uniforms, depthTest:false, depthWrite:false,
    vertexShader:`varying vec2 tex;
      void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`varying vec2 tex;
      uniform sampler2D source,depthMap;
      uniform vec2 pixel,clip;
      uniform float focusEnd,radius;
      float distanceAt(vec2 uv){
        float depth=texture2D(depthMap,uv).r;
        return clip.x*clip.y / (clip.y - depth*(clip.y-clip.x));
      }
      void main(){
        float distance=distanceAt(tex);
        float blur=radius*clamp(1.-focusEnd/distance,0.,1.);
        vec3 color=texture2D(source,tex).rgb;
        if(blur>.45){
          vec3 sum=color;float total=1.;
          for(int i=0;i<14;i++){
            float n=float(i)+.5, a=n*2.39996323;
            vec2 uv=tex+vec2(cos(a),sin(a))*sqrt(n/14.)*blur*pixel;
            float weight=smoothstep(focusEnd,focusEnd+.30,distanceAt(uv));
            sum+=texture2D(source,uv).rgb*weight;total+=weight;
          }
          color=sum/total;
        }
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;
  const screen=new THREE.Scene(), projection=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  screen.add(quad);
  function draw(scene,camera,table) {
    renderer.getDrawingBufferSize(size);
    if(!size.x||!size.y)return;
    if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y);
    uniforms.pixel.value.set(1/size.x,1/size.y);
    uniforms.clip.value.set(camera.near,camera.far);
    camera.getWorldDirection(forward);
    center.set(table.centerX, table.surfaceY+table.scaledSize.y/2, table.centerZ).sub(camera.position);
    // The actual table footprint already includes its rotated model and terrain.
    const halfDepth=(Math.abs(forward.x)*table.width+Math.abs(forward.z)*table.depth+
      Math.abs(forward.y)*table.scaledSize.y)*.5;
    uniforms.focusEnd.value=Math.max(camera.near,center.dot(forward)+halfDepth+.12);
    uniforms.radius.value=Math.min(5.8,size.y*.0062);
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    renderer.setRenderTarget(previous);
    const autoReset=renderer.info.autoReset;
    renderer.info.autoReset=false;
    try { renderer.render(screen,projection); }
    finally { renderer.info.autoReset=autoReset; }
  }
  return {draw,dispose(){target.dispose();quad.geometry.dispose();material.dispose()}};
}
