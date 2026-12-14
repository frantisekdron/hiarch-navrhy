import { EXHIBIT_SCALE } from './museum-placement-v29.js?v=43.0';
import { orbitDistance } from './museum-space-v29.js?v=39.0';

// Survey offsets and the visible spans are in architectural metres, along the
// axes of the installed table. Each point sits on the detail of the full model.
const views = {
  wurmova:   { photo: 2, label: 'Nárožní arkýř',        anchor: [7.3, 4.9, -3.3],    eye: [.92,.22,.35],    width: 11.5, height: 10.5 },
  selska84:  { photo: 2, label: 'Balkony do ulice',    anchor: [5.16, 7.3, -4.04], eye: [.53,.14,-.84],   width: 12, height: 8.8 },
  transped:  { photo: 2, label: 'Přesah patra',       anchor: [6.03, 7.1, 6.2],   eye: [.43,.14,.89],    width: 17, height: 9.5 },
  bystrc:    { photo: 4, label: 'Membránová střecha', anchor: [.95, 4.55, 2.26],  eye: [-.51,.34,.78],   width: 19, height: 10 },
  nebovidy:  { photo: 3, label: 'Čelní lodžie',       anchor: [15.57, 7.6, -.58], eye: [.50,.16,.85],    width: 15, height: 10 },
  ivancice:  { photo: 1, label: 'Členění fasády',     anchor: [4.55, 5.04, 3.81], eye: [-.47,.17,.86],   width: 23, height: 13 },
  hustopece: { photo: 2, label: 'Okenní rámy v nároží', anchor: [-6.7,4.9,-12.8], eye: [.44,.30,-.85],  width: 29, height: 14 },
  koupelni:  { photo: 5, label: 'Členění průčelí',    anchor: [.22,14.21,5.02],   eye: [-.40,.13,.91],   width: 26, height: 16 }
};

export function detailPhoto(id) {
  return views[id]?.photo || 1;
}

export function detailLabel(id) {
  return views[id]?.label;
}

export function modelDetailView(THREE, table, camera) {
  const view = views[table.group.userData.projectId];
  const target = new THREE.Vector3(...view.anchor).multiplyScalar(EXHIBIT_SCALE);
  target.add(new THREE.Vector3(table.centerX, table.surfaceY, table.centerZ));
  const direction = new THREE.Vector3(...view.eye).normalize();
  const aperture = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const distance = Math.max(view.height, view.width / camera.aspect) * EXHIBIT_SCALE / aperture;
  const radius = orbitDistance(table, target, direction, distance);
  return { target, position: target.clone().addScaledVector(direction, radius) };
}
