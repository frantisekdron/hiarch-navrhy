let libraryPromise;

// The hall and its model loader share the same decoded maquette library.
export function loadWorkshopMaquettes() {
  libraryPromise ??= loadLibrary();
  return libraryPromise;
}

async function loadLibrary() {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('./assets/vendor/GLTFLoader.js'),
    import('./assets/vendor/meshopt_decoder.module.js')
  ]);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const library = new Map();
  await Promise.all(['maquettes', 'koupelni'].map(async file => {
    try {
      const url = new URL('./assets/v38/' + file + '.glb', import.meta.url);
      const { scene } = await loader.loadAsync(url.href);
      scene.traverse(node => {
        if (node.name.startsWith('model_')) library.set(node.name.slice(6), node);
      });
    } catch (error) {
      // The untextured finish can still use the corresponding source geometry.
      console.warn('Workshop maquette unavailable:', file, error);
    }
  }));
  return library;
}
