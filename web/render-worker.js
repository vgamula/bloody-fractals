// Blood owns the math and writes RGBA pixels directly into Wasm memory.
let modulePromise;

async function loadRenderer() {
  const response = await fetch("./fractals.wasm");
  if (!response.ok) throw new Error("Could not load fractals.wasm. Run make -C web build from the repository root.");
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer());
  const renderer = instance.exports;
  renderer.__wasm_call_ctors?.();
  return renderer;
}

function withScratch(renderer, size, read) {
  const pointer = renderer.blood_alloc(size, 16) >>> 0;
  if (!pointer) throw new Error("The renderer ran out of memory.");
  try {
    return read(pointer);
  } finally {
    renderer.blood_free(pointer, size);
  }
}

function readCatalog(renderer, capacity = 1024) {
  const result = withScratch(renderer, capacity, (pointer) => {
    const size = renderer.write_catalog_json(pointer, capacity);
    if (size > capacity) return size;
    const bytes = new Uint8Array(renderer.memory.buffer, pointer, size);
    return JSON.parse(new TextDecoder().decode(bytes));
  });
  return typeof result === "number" ? readCatalog(renderer, result) : result;
}

self.onmessage = async ({ data: job }) => {
  try {
    modulePromise ??= loadRenderer();
    const renderer = await modulePromise;
    if (job.loadCatalog) {
      self.postMessage({ catalog: readCatalog(renderer) });
      return;
    }
    const { width, height, kind, palette, x, y, scale, iterations } = job;
    const size = width * height * 4;
    const pixels = withScratch(renderer, size, (pointer) => {
      const ok = renderer.render_rgba(pointer, size, width, height, kind, palette, x, y, scale, iterations);
      if (!ok) throw new Error("The renderer rejected the view settings.");
      return new Uint8ClampedArray(renderer.memory.buffer, pointer, size).slice();
    });

    self.postMessage({ ...job, pixels }, [pixels.buffer]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
