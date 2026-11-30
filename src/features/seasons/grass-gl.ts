/**
 * Draws tens of thousands of swaying grass blades on the GPU. Each blade is
 * one thin triangle; the vertex shader places it on the tilted, turning
 * disc and bends its tip in the wind, so the CPU only sends a few numbers
 * per frame.
 */

const VERTEX = `
attribute float a_r;
attribute float a_angle;
attribute float a_height;
attribute float a_lean;
attribute float a_phase;
attribute float a_side;
attribute vec3 a_color;
uniform float u_turn;
uniform float u_time;
uniform float u_R;
uniform float u_tilt;
uniform float u_width;
uniform vec2 u_center;
uniform vec2 u_size;
varying vec3 v_color;

void main() {
  float angle = a_angle + u_turn;
  float s = sin(angle);
  vec2 base = u_center + vec2(cos(angle) * a_r * u_R, s * a_r * u_R * u_tilt);
  float h = a_height * (0.78 + 0.3 * s * a_r);
  float wind = sin(u_time * 2.1 - base.x * 0.02 + a_phase * 0.4) * 0.32
    + sin(u_time * 0.8 - base.x * 0.006 + base.y * 0.01) * 0.28;
  vec2 p = a_side == 0.0
    ? base + vec2(a_lean + wind * h, -h)
    : base + vec2(a_side * u_width, 0.0);
  vec2 clip = p / u_size * 2.0 - 1.0;
  // Nearer blades (lower on screen) win the depth test.
  float depth = 1.0 - base.y / u_size.y;
  gl_Position = vec4(clip.x, -clip.y, depth * 2.0 - 1.0, 1.0);
  // Lighter towards the viewer and towards the tip.
  float light = mix(0.78, 1.06, 0.5 + 0.5 * s * a_r);
  v_color = a_color * light * (a_side == 0.0 ? 1.08 : 0.72);
}
`;

const FRAGMENT = `
precision mediump float;
varying vec3 v_color;
void main() {
  gl_FragColor = vec4(min(v_color, vec3(1.0)), 1.0);
}
`;

const FIELDS = ["a_r", "a_angle", "a_height", "a_lean", "a_phase", "a_side"] as const;
const STRIDE = FIELDS.length + 3; // plus colour

export interface Blades {
  r: Float32Array;
  angle: Float32Array;
  height: Float32Array;
  lean: Float32Array;
  phase: Float32Array;
  /** Three numbers (0 to 1) per blade. */
  rgb: Float32Array;
}

export interface GrassFrame {
  turn: number;
  seconds: number;
  cx: number;
  cy: number;
  R: number;
  width: number;
  height: number;
  bladeWidth: number;
}

export interface GrassRenderer {
  setBlades(blades: Blades): void;
  draw(frame: GrassFrame): void;
  dispose(): void;
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

/** Returns null when WebGL is unavailable, so the caller can fall back. */
export function createGrassRenderer(
  canvas: HTMLCanvasElement,
): GrassRenderer | null {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
  });
  if (!gl) return null;
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

  const buffer = gl.createBuffer();
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const u = {
    turn: uniform("u_turn"),
    time: uniform("u_time"),
    R: uniform("u_R"),
    tilt: uniform("u_tilt"),
    width: uniform("u_width"),
    center: uniform("u_center"),
    size: uniform("u_size"),
  };
  let vertices = 0;

  return {
    setBlades(blades) {
      const count = blades.r.length;
      const data = new Float32Array(count * 3 * STRIDE);
      const sides = [-1, 1, 0];
      for (let i = 0; i < count; i += 1) {
        for (let v = 0; v < 3; v += 1) {
          const o = (i * 3 + v) * STRIDE;
          data[o] = blades.r[i];
          data[o + 1] = blades.angle[i];
          data[o + 2] = blades.height[i];
          data[o + 3] = blades.lean[i];
          data[o + 4] = blades.phase[i];
          data[o + 5] = sides[v];
          data[o + 6] = blades.rgb[i * 3];
          data[o + 7] = blades.rgb[i * 3 + 1];
          data[o + 8] = blades.rgb[i * 3 + 2];
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      vertices = count * 3;
    },

    draw(frame) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (vertices === 0) return;

      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const bytes = STRIDE * 4;
      FIELDS.forEach((name, index) => {
        const location = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, 1, gl.FLOAT, false, bytes, index * 4);
      });
      const color = gl.getAttribLocation(program, "a_color");
      gl.enableVertexAttribArray(color);
      gl.vertexAttribPointer(color, 3, gl.FLOAT, false, bytes, FIELDS.length * 4);

      gl.uniform1f(u.turn, frame.turn);
      gl.uniform1f(u.time, frame.seconds);
      gl.uniform1f(u.R, frame.R);
      gl.uniform1f(u.tilt, 0.5);
      gl.uniform1f(u.width, frame.bladeWidth);
      gl.uniform2f(u.center, frame.cx, frame.cy);
      gl.uniform2f(u.size, frame.width, frame.height);
      gl.drawArrays(gl.TRIANGLES, 0, vertices);
    },

    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    },
  };
}
