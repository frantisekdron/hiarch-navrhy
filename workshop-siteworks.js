// The white finish reuses the full site geometry and no original color maps.
// Keep texture declarations in glTF so its parser restores the exact samplers
// and image decoding when the visitor asks for the original materials.
export async function loadWorkshopSite(loader, assetUrl, name, THREE) {
  try {
    const { scene, parser } = await loader.loadAsync(assetUrl('assets/v39/siteworks/' + name + '.glb'));
    const materials = new Set();
    scene.traverse(mesh => {
      if (!mesh.isMesh) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of list) {
        if (Number.isInteger(material.userData.workshopColorTexture)) materials.add(material);
      }
    });
    let job;
    function loadSourceMaps() {
      job ??= Promise.all([...materials].map(async material => {
        const texture = await parser.getDependency('texture', material.userData.workshopColorTexture);
        if (!texture) return;
        texture.colorSpace = THREE.SRGBColorSpace;
        material.map = texture;
        material.needsUpdate = true;
      }));
      return job;
    }
    return { scene, loadSourceMaps };
  } catch {
    const { scene } = await loader.loadAsync(assetUrl('assets/v31/' + name + '.glb'));
    return { scene };
  }
}
