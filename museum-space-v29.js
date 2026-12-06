// All camera and walking coordinates are Three world units (two per physical metre).
export function createGallerySpace(metadata) {
  const {width,depth,eaves}=metadata.hall.physicalMetres;
  const stretch=metadata.architectureHorizontalScale || width/9.6;
  const rearBay=metadata.rearBay;
  const clearance=.40;
  const outer=[-width+.48,Math.max(rearBay.floor.rear,rearBay.rearWindowZ)+clearance,width-.48,depth-.48];
  const wallInset=rearBay.floor.halfWidth-clearance;
  const openingInset=rearBay.opening.halfWidth-clearance;
  const barriers=[];
  function blockSides(inset,rear,front) {
    barriers.push([outer[0],rear,-inset,front],[inset,rear,outer[2],front]);
  }
  blockSides(wallInset,outer[1],rearBay.floor.front);
  blockSides(openingInset,rearBay.opening.rear-clearance,rearBay.opening.front+clearance);
  barriers.push(...rearBay.piers.map(pier=>floorBox(pier,clearance)));

  return {
    width,depth,eaves,stretch,barriers,
    orbitBounds:[-width+1.1,width-1.05,-depth+.90,depth-.9,.32,2*eaves-.42],
    navigationBounds:()=>outer,
    walkable:(x,z)=>inside(x,z,outer)&&barriers.every(box=>!inside(x,z,box))
  };
}

const inside=(x,z,[left,rear,right,front])=>x>=left&&x<=right&&z>=rear&&z<=front;

export function floorBox({x,z,halfWidth,halfDepth},clearance=.30) {
  return [x-halfWidth-clearance,z-halfDepth-clearance,x+halfWidth+clearance,z+halfDepth+clearance];
}

// Test the whole swept segment against obstacles, including along short diagonal
// grid edges. A sampled route can miss a corner even when both endpoints are free.
function segmentHitsBox(ax,az,bx,bz,[left,rear,right,front]) {
  let enter=0,exit=1;
  for(const [start,end,low,high] of [[ax,bx,left,right],[az,bz,rear,front]]) {
    const delta=end-start;
    if(delta===0) {
      if(start<low||start>high)return false;
      continue;
    }
    const a=(low-start)/delta,b=(high-start)/delta;
    enter=Math.max(enter,Math.min(a,b));
    exit=Math.min(exit,Math.max(a,b));
    if(enter>exit)return false;
  }
  return true;
}

export function createFloorNavigation(space,boxes) {
  const within=(x,z)=>space.walkable(x,z);
  const swept=[...space.barriers,...boxes];
  return {
    clear:(x,z)=>within(x,z)&&boxes.every(box=>!inside(x,z,box)),
    reach:(ax,az,bx,bz)=>within(ax,az)&&within(bx,bz)&&swept.every(box=>!segmentHitsBox(ax,az,bx,bz,box))
  };
}

export function roomOrbitDistance(target, direction, desired, bounds) {
  let limit=desired;
  for(const [axis,low,high] of [['x',bounds[0],bounds[1]],['z',bounds[2],bounds[3]],['y',bounds[4],bounds[5]]]){
    const delta=direction[axis];
    if(Math.abs(delta)>1e-7)limit=Math.min(limit,((delta>0?high:low)-target[axis])/delta);
  }
  return Math.max(.04,limit);
}

// Slab intersection measured from the orbit target towards the eye.
function firstBoxEntry(origin, ray, half, limit) {
  let enter = 0, exit = limit;
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(ray[axis]) < 1e-7) {
      if (Math.abs(origin[axis]) > half[axis]) return limit;
      continue;
    }
    const a = (-half[axis] - origin[axis]) / ray[axis];
    const b = (half[axis] - origin[axis]) / ray[axis];
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return limit;
  }
  return Math.max(.04, enter - .10);
}

function avoidOtherExhibits(table, target, direction, limit) {
  const ray = [direction.x, direction.y, direction.z];
  for (const other of table.neighbours || []) {
    if (other === table) continue;
    const halfY = other.surfaceY / 2;
    limit = firstBoxEntry([target.x-other.x,target.y-halfY,target.z-other.z], ray,
      [other.width/2+.05,halfY+.05,other.depth/2+.05], limit);
    const dx=target.x-other.centerX, dz=target.z-other.centerZ;
    const sin=Math.sin(other.yaw), cos=Math.cos(other.yaw), size=other.scaledSize;
    limit = firstBoxEntry([dx*cos-dz*sin, target.y-other.targetY-size.y*.02, dx*sin+dz*cos],
      [ray[0]*cos-ray[2]*sin,ray[1],ray[0]*sin+ray[2]*cos],
      [size.x/2+.04,size.y/2+.04,size.z/2+.04], limit);
  }
  return limit;
}

// Limit zoom using the visible facade along this bearing, including a small near-plane margin.
export function orbitDistance(table,target,direction,desired){
  const c=Math.cos(table.yaw),s=Math.sin(table.yaw),size=table.scaledSize;
  const dx=target.x-table.centerX,dz=target.z-table.centerZ;
  const origin=[dx*c-dz*s,target.y-table.surfaceY-size.y/2,dx*s+dz*c];
  const ray=[direction.x*c-direction.z*s,direction.y,direction.x*s+direction.z*c];
  const half=[size.x/2,size.y/2,size.z/2];
  let exit=Infinity;
  for(let i=0;i<3;i++)if(Math.abs(ray[i])>1e-6)exit=Math.min(exit,((ray[i]>0?half[i]:-half[i])-origin[i])/ray[i]);
  const withinHall = roomOrbitDistance(target,direction,Math.max(desired,Number.isFinite(exit)?exit+.12:.22),table.orbitBounds);
  return avoidOtherExhibits(table, target, direction, withinHall);
}
