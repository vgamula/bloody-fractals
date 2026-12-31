import { createGpuRenderer } from "./gpu-renderer.js";

const canvas = document.querySelector("#fractal");
const gpuCanvas = document.querySelector("#fractal-gpu");
const stage = document.querySelector("#stage");
const gallery = document.querySelector("#gallery");
const controls = document.querySelector(".controls");
const message = document.querySelector("#render-message");
const name = document.querySelector("#fractal-name");
const formula = document.querySelector("#formula");
const coordinates = document.querySelector("#coordinates");
const zoomValue = document.querySelector("#zoom-value");
const zoomIn = document.querySelector("#zoom-in");
const zoomOut = document.querySelector("#zoom-out");
const iterations = document.querySelector("#iterations");
const iterationValue = document.querySelector("#iteration-value");
const exportButton = document.querySelector("#export");
const paletteList = document.querySelector("#palettes");
const context = canvas.getContext("2d", { alpha: false });
const renderer = new Worker(new URL("./render-worker.js", import.meta.url), { type: "module" });

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 1_000_000;
const MAX_RENDER_SIDE = 2048;
const PREVIEW_OVERSCAN = 1.2;
const PREVIEW_MAX_PIXELS = 560;
const PREVIEW_MAX_ITERATIONS = 256;
const SETTLE_MS = 120;
let kind = 0;
let palette;
let maxIterations = Number(iterations.value);
let camera;
let fractals;
let palettes;
let cards;
let thumbnailJobs;
let drag;
let frameRequest;
let viewport;
let gpu;
let paintedFrame;
let renderMode = "full";
let settleTimer;
let revision = 0;
let currentJob;
let pendingJob;
let failed = false;

function createCard(fractal, index) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "fractal-card";
  button.setAttribute("aria-pressed", String(kind === index));

  const preview = document.createElement("canvas");
  preview.width = 400;
  preview.height = 120;
  preview.setAttribute("aria-hidden", "true");

  const label = document.createElement("span");
  label.className = "card-info";
  const title = document.createElement("strong");
  title.textContent = fractal.name;
  const marker = document.createElement("span");
  marker.textContent = "●";
  marker.setAttribute("aria-hidden", "true");
  label.append(title, marker);
  button.append(preview, label);
  button.addEventListener("click", () => selectFractal(index));
  gallery.append(button);
  return { button, preview };
}

function initializeCatalog(catalog) {
  fractals = catalog.fractals;
  const selected = fractals[kind];
  name.textContent = selected.name;
  formula.textContent = selected.formula;
  palette = selected.palette;
  const ramps = catalog.palettes.map(({ colors }) => colors);
  gpu = createGpuRenderer(gpuCanvas, ramps);
  palettes = catalog.palettes.map(({ name, colors }, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "palette";
    button.dataset.palette = index;
    button.setAttribute("aria-pressed", String(index === palette));

    const swatch = document.createElement("span");
    const stops = [colors[3], colors[6], colors[9]].map((color) => `#${color.toString(16).padStart(6, "0")}`);
    swatch.style.backgroundImage = `linear-gradient(90deg, ${stops.join(", ")})`;
    button.append(swatch, name);
    button.addEventListener("click", () => selectPalette(index));
    paletteList.append(button);
    return button;
  });
  cards = fractals.map(createCard);
  thumbnailJobs = fractals.map((fractal, index) => {
    const { width, height } = cards[index].preview;
    return {
      thumbnail: index, width, height, kind: index, palette: fractal.palette,
      x: fractal.x, y: fractal.y, scale: fractal.span / Math.min(width, height * 2.2),
      iterations: 192,
    };
  });
  controls.inert = false;
  resetView();
}

function reportError(error) {
  failed = true;
  exportButton.disabled = true;
  message.textContent = error || "The Blood renderer stopped. Reload to try again.";
  message.hidden = false;
  renderer.terminate();
}

renderer.onerror = (event) => reportError(event.message);
renderer.onmessage = ({ data: result }) => {
  if (result.error) {
    reportError(result.error);
    return;
  }
  if (result.catalog) {
    initializeCatalog(result.catalog);
    return;
  }
  currentJob = undefined;

  if (result.thumbnail !== undefined) {
    const image = new ImageData(result.pixels, result.width, result.height);
    cards[result.thumbnail].preview.getContext("2d").putImageData(image, 0, 0);
  } else if (canPaintFrame(result)) {
    const { pixels, ...frame } = result;
    const image = new ImageData(pixels, frame.width, frame.height);
    if (canvas.width !== frame.width) canvas.width = frame.width;
    if (canvas.height !== frame.height) canvas.height = frame.height;
    context.putImageData(image, 0, 0);
    if (frame.mode !== "preview") canvas.style.transform = "";
    presentFrame(frame, false);
    positionPaintedFrame();
  }
  sendNextJob();
};

function presentFrame(frame, onGpu) {
  paintedFrame = { ...frame, onGpu };
  gpuCanvas.hidden = !onGpu;
  message.hidden = true;
  exportButton.disabled = frame.mode === "preview" || frame.revision !== revision;
  if (!exportButton.disabled) renderMode = "full";
}

function canPaintFrame(frame) {
  if (frame.revision <= (paintedFrame?.revision ?? -1)) return false;
  if (frame.revision === revision) return true;
  if (frame.kind !== kind || frame.palette !== palette) return false;
  if (renderMode === "preview") return frame.zoom === camera.zoom;
  if (renderMode !== "zoom" || frame.mode !== "zoom") return false;

  // During a zoom burst, show completed frames that move toward the requested scale.
  const shownZoom = paintedFrame?.zoom ?? camera.zoom;
  return frame.zoom >= Math.min(shownZoom, camera.zoom) &&
    frame.zoom <= Math.max(shownZoom, camera.zoom);
}

function sendNextJob() {
  if (failed || currentJob || frameRequest) return;
  currentJob = pendingJob ?? thumbnailJobs.shift();
  pendingJob = undefined;
  if (currentJob) renderer.postMessage(currentJob);
}

function unitsPerPixel(width, height) {
  return fractals[kind].span / (Math.min(width, height * 1.8) * camera.zoom);
}

function positionPaintedFrame() {
  if (!paintedFrame || paintedFrame.onGpu || !viewport) return;
  const frame = paintedFrame;
  if (frame.kind !== kind || (frame.mode !== "preview" && frame.revision === revision)) {
    canvas.style.transform = "";
    return;
  }

  // Keep the current pixels at their displayed scale until the zoom render arrives.
  if (renderMode === "zoom" || frame.zoom !== camera.zoom) return;

  // Reproject the last image while panning at the same zoom.
  const { width, height } = viewport;
  const scale = unitsPerPixel(width, height);
  const dx = (frame.x - camera.x) / scale;
  const dy = (frame.y - camera.y) / (scale * fractals[kind].y_direction);
  const sx = (frame.width * frame.scale) / (width * scale);
  const sy = (frame.height * frame.scale) / (height * scale);
  canvas.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`;
}

function updateReadouts() {
  const digits = Math.min(10, 4 + Math.max(0, Math.ceil(Math.log10(camera.zoom))));
  const imaginarySign = camera.y < 0 ? "−" : "+";
  coordinates.textContent = `${camera.x.toFixed(digits)} ${imaginarySign} ${Math.abs(camera.y).toFixed(digits)}i`;
  zoomValue.textContent = `${camera.zoom.toLocaleString("en", { maximumFractionDigits: 2 })}×`;
  zoomIn.disabled = camera.zoom >= MAX_ZOOM;
  zoomOut.disabled = camera.zoom <= MIN_ZOOM;
}

function scheduleRender() {
  if (!camera || failed) return;
  revision += 1;
  pendingJob = undefined;
  exportButton.disabled = true;
  if (frameRequest) return;
  frameRequest = requestAnimationFrame(renderView);
}

function frameAtResolution(ratio, overscan = 1) {
  const width = Math.max(1, Math.round(viewport.width * ratio * overscan));
  const height = Math.max(1, Math.round(viewport.height * ratio * overscan));
  return {
    revision, mode: renderMode, width, height, kind, palette, x: camera.x, y: camera.y,
    zoom: camera.zoom, scale: unitsPerPixel(width, height) * overscan,
    yDirection: fractals[kind].y_direction,
    iterations: renderMode === "preview" ? Math.min(maxIterations, PREVIEW_MAX_ITERATIONS) : maxIterations,
  };
}

function renderView() {
  frameRequest = undefined;
  if (failed) return;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (width < 1 || height < 1) return;
  viewport = { width, height };
  updateReadouts();

  const longestSide = Math.max(width, height);
  const full = frameAtResolution(Math.min(devicePixelRatio, MAX_RENDER_SIDE / longestSide));
  if (gpu?.supports(full)) {
    if (!gpu.tryDraw(full)) {
      frameRequest = requestAnimationFrame(renderView);
      return;
    }
    presentFrame(full, true);
  } else {
    positionPaintedFrame();
    const previewRatio = Math.min(0.65, PREVIEW_MAX_PIXELS / (longestSide * PREVIEW_OVERSCAN));
    pendingJob = renderMode === "preview" ? frameAtResolution(previewRatio, PREVIEW_OVERSCAN) : full;
  }
  sendNextJob();
}

function renderFullView(mode = "full") {
  clearTimeout(settleTimer);
  renderMode = mode;
  scheduleRender();
}

function renderInteraction() {
  renderMode = "preview";
  clearTimeout(settleTimer);
  if (!drag) settleTimer = setTimeout(renderFullView, SETTLE_MS);
  scheduleRender();
}

function resetView() {
  const { x, y } = fractals[kind];
  camera = { x, y, zoom: 1 };
  renderFullView();
}

function selectPalette(index) {
  palette = index;
  palettes.forEach((button, i) => button.setAttribute("aria-pressed", String(i === palette)));
  renderFullView();
}

function selectFractal(index) {
  if (kind === index) return;
  kind = index;
  const fractal = fractals[kind];
  name.textContent = fractal.name;
  formula.textContent = fractal.formula;
  cards.forEach(({ button }, i) => button.setAttribute("aria-pressed", String(i === kind)));
  camera = { x: fractal.x, y: fractal.y, zoom: 1 };
  selectPalette(fractal.palette);
}

function zoomAt(factor, clientX, clientY) {
  if (!camera) return;
  const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom * factor));
  if (nextZoom === camera.zoom) return;
  if (clientX !== undefined) {
    const bounds = stage.getBoundingClientRect();
    const { width, height } = viewport;
    const change = unitsPerPixel(width, height) * (1 - camera.zoom / nextZoom);
    camera.x += (clientX - bounds.left - stage.clientLeft - width / 2) * change;
    camera.y += (clientY - bounds.top - stage.clientTop - height / 2) * change * fractals[kind].y_direction;
  }
  camera.zoom = nextZoom;
  renderFullView("zoom");
}

function pan(dx, dy) {
  if (!viewport || (dx === 0 && dy === 0)) return;
  const scale = unitsPerPixel(viewport.width, viewport.height);
  camera.x -= dx * scale;
  camera.y -= dy * scale * fractals[kind].y_direction;
  renderInteraction();
}

stage.addEventListener("wheel", (event) => {
  if (!viewport) return;
  event.preventDefault();
  const pixels = event.deltaY * [1, 16, viewport.height][event.deltaMode];
  const motion = Math.max(-240, Math.min(240, pixels));
  zoomAt(Math.exp(-motion * 0.0025), event.clientX, event.clientY);
}, { passive: false });

stage.addEventListener("pointerdown", (event) => {
  if (!viewport || event.button !== 0 || drag) return;
  stage.setPointerCapture(event.pointerId);
  stage.classList.add("dragging");
  canvas.focus({ preventScroll: true });
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
});

stage.addEventListener("pointermove", (event) => {
  if (drag?.id !== event.pointerId) return;
  pan(event.clientX - drag.x, event.clientY - drag.y);
  drag.x = event.clientX;
  drag.y = event.clientY;
});

stage.addEventListener("lostpointercapture", (event) => {
  if (drag?.id !== event.pointerId) return;
  stage.classList.remove("dragging");
  drag = undefined;
  if (renderMode === "preview") renderFullView();
});

canvas.addEventListener("keydown", (event) => {
  if (!camera || event.ctrlKey || event.metaKey || event.altKey) return;
  switch (event.key) {
    case "ArrowLeft": pan(40, 0); break;
    case "ArrowRight": pan(-40, 0); break;
    case "ArrowUp": pan(0, 40); break;
    case "ArrowDown": pan(0, -40); break;
    case "+": case "=": zoomAt(1.5); break;
    case "-": case "−": zoomAt(1 / 1.5); break;
    case "0": resetView(); break;
    default: return;
  }
  event.preventDefault();
});

zoomIn.addEventListener("click", () => zoomAt(1.5));
zoomOut.addEventListener("click", () => zoomAt(1 / 1.5));
document.querySelector("#reset").addEventListener("click", resetView);
iterations.addEventListener("input", () => {
  maxIterations = Number(iterations.value);
  iterationValue.textContent = maxIterations.toLocaleString("en");
  renderInteraction();
});

exportButton.addEventListener("click", () => {
  const filename = `${fractals[kind].slug}.png`;
  const save = (blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  if (paintedFrame.onGpu) gpu?.snapshot(paintedFrame, save);
  else canvas.toBlob(save);
});

gpuCanvas.addEventListener("webglcontextlost", () => {
  gpu = undefined;
  scheduleRender();
});

new ResizeObserver(scheduleRender).observe(stage);
renderer.postMessage({ loadCatalog: true });
