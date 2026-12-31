const vertexSource = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}
`;

const fragmentSource = `#version 300 es
precision highp float;
precision highp int;

uniform vec2 uSize;
uniform vec2 uCenter;
uniform vec2 uStep;
uniform int uFractal;
uniform int uIterations;
uniform vec3 uRamp[11];

out vec4 pixel;

bool inMandelbrotInterior(vec2 point) {
  float a = point.x - 0.25;
  float ii = point.y * point.y;
  float q = a * a + ii;
  float bulb = point.x + 1.0;
  return q * (q + a) <= 0.25 * ii || bulb * bulb + ii <= 0.0625;
}

void main() {
  // WebGL counts rows up from the bottom. The Blood view counts down from the top.
  vec2 samplePosition = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec2 point = uCenter + (samplePosition - uSize * 0.5) * uStep;
  pixel = vec4(vec3(5.0, 5.0, 12.0) / 255.0, 1.0);

  if (uFractal == 0 && inMandelbrotInterior(point)) return;

  bool julia = uFractal == 1;
  vec2 c = julia ? vec2(-0.8, 0.156) : point;
  vec2 z = julia ? point : vec2(0.0);

  for (int step = 0; step < uIterations; ++step) {
    vec2 squared = z * z;
    float magnitude = squared.x + squared.y;
    if (magnitude > 256.0) {
      float smoothEscape = float(step) + 1.0 - log2(0.5 * log2(magnitude));
      float t = min(log2(1.0 + max(smoothEscape, 0.0)) * 1.35, 10.0);
      int band = int(t);
      pixel = vec4(mix(uRamp[band], uRamp[min(band + 1, 10)], fract(t)), 1.0);
      return;
    }

    float cross = 2.0 * z.x * z.y;
    z = vec2(squared.x - squared.y, uFractal == 2 ? abs(cross) : cross) + c;
  }
}
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

export function createGpuRenderer(canvas, ramps) {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) return null;

  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (vertex && fragment && program) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
  }
  if (vertex) gl.deleteShader(vertex);
  if (fragment) gl.deleteShader(fragment);
  if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (program) gl.deleteProgram(program);
    return null;
  }

  const precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision;
  const viewportLimits = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  if (!precision || !viewportLimits) {
    gl.deleteProgram(program);
    return null;
  }
  const [maxWidth, maxHeight] = viewportLimits;
  const minimumStepRatio = 2 ** (5 - precision);
  const size = gl.getUniformLocation(program, "uSize");
  const center = gl.getUniformLocation(program, "uCenter");
  const step = gl.getUniformLocation(program, "uStep");
  const fractal = gl.getUniformLocation(program, "uFractal");
  const iterations = gl.getUniformLocation(program, "uIterations");
  const ramp = gl.getUniformLocation(program, "uRamp[0]");
  const palettes = ramps.map((colors) => Float32Array.from(colors.flatMap((rgb) => [
    (rgb >>> 16) / 255, ((rgb >>> 8) & 255) / 255, (rgb & 255) / 255,
  ])));
  let fence;

  gl.useProgram(program);
  gl.disable(gl.DITHER);

  function draw(frame) {
    if (canvas.width !== frame.width) canvas.width = frame.width;
    if (canvas.height !== frame.height) canvas.height = frame.height;
    gl.viewport(0, 0, frame.width, frame.height);
    gl.uniform2f(size, frame.width, frame.height);
    gl.uniform2f(center, frame.x, frame.y);
    gl.uniform2f(step, frame.scale, frame.scale * frame.yDirection);
    gl.uniform1i(fractal, frame.kind);
    gl.uniform1i(iterations, frame.iterations);
    gl.uniform3fv(ramp, palettes[frame.palette]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (fence) gl.deleteSync(fence);
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }

  return {
    supports(frame) {
      // Leave room for rounding at each pixel. Deep zooms use Blood's f64 renderer.
      const extent = Math.max(1, Math.abs(frame.x) + frame.width * frame.scale / 2,
        Math.abs(frame.y) + frame.height * frame.scale / 2);
      return !gl.isContextLost() && frame.width <= maxWidth && frame.height <= maxHeight &&
        frame.scale >= extent * minimumStepRatio;
    },
    tryDraw(frame) {
      // Avoid queuing another frame behind unfinished GPU work.
      if (fence && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
      draw(frame);
      return true;
    },
    snapshot(frame, callback) {
      // The browser may discard the drawing buffer after compositing it.
      draw(frame);
      canvas.toBlob(callback);
    },
  };
}
