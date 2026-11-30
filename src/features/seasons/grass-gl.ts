/**
 * Draws tens of thousands of swaying grass blades on the GPU. Each blade is
 * one thin triangle; the vertex shader places it on the tilted disc, bends
 * its tip in the wind, and colours it by season: blades the golden hand has
 * already swept past show the new season, the rest the old one.
 */

const VERTEX = `
attribute float a_r;
attribute float a_angle;
attribute float a_height;
attribute float a_lean;
attribute float a_phase;
attribute float a_side;
attribute vec3 a_tint;
uniform float u_time;
uniform float u_R;
uniform float u_tilt;
uniform float u_width;
uniform vec2 u_center;
uniform vec2 u_size;
uniform vec3 u_from;
uniform vec3 u_to;
uniform float u_fromHeight;
uniform float u_toHeight;
uniform float u_fromGround;
uniform float u_toGround;
uniform float u_fromSnow;
uniform float u_toSnow;
uniform float u_start;
uniform float u_sweep;
varying vec3 v_color;
varying float v_ground;
varying float v_snow;
varying vec2 v_disc;

void main() {
  float s = sin(a_angle);
  vec2 base = u_center + vec2(cos(a_angle) * a_r * u_R, s * a_r * u_R * u_tilt);

  // How far behind the sweeping hand this blade is (0 = not reached yet).
  float behind = u_sweep - mod(a_angle - u_start, 6.2831853);
  float t = clamp(behind / 0.45, 0.0, 1.0);
  float glow = behind > 0.0 ? exp(-behind * 2.2) : 0.0;
  v_disc = vec2(cos(a_angle), s) * a_r;
  v_snow = mix(u_fromSnow, u_toSnow, t);
  v_ground = 0.0;

  // The ground under the grass, in a darker shade of the season, drawn
  // furthest back so no bare soil shows between the blades.
  if (a_side > 1.5) {
    vec2 ground = base / u_size * 2.0 - 1.0;
    gl_Position = vec4(ground.x, -ground.y, 0.999, 1.0);
    v_ground = 1.0;
    // Dark soil-shaded ground under grass; bright snow in winter.
    v_color = mix(u_from * u_fromGround, u_to * u_toGround, t) * mix(0.84, 1.08, 0.5 + 0.5 * s);
    return;
  }

  float h = a_height * mix(u_fromHeight, u_toHeight, t) * (0.8 + 0.28 * s * a_r);
  float wind = sin(u_time * 2.1 - base.x * 0.02 + a_phase * 0.4) * 0.3
    + sin(u_time * 0.75 - base.x * 0.007 + base.y * 0.012) * 0.3;
  vec2 p = a_side == 0.0
    ? base + vec2(a_lean + wind * h, -h)
    : base + vec2(a_side * u_width, 0.0);
  vec2 clip = p / u_size * 2.0 - 1.0;
  // Nearer blades (lower on screen) win the depth test.
  float depth = 1.0 - base.y / u_size.y;
  gl_Position = vec4(clip.x, -clip.y, depth * 2.0 - 1.0, 1.0);

  vec3 season = mix(u_from, u_to, t) * a_tint;
  // Lighter towards the viewer, at the tips, where the wind bends the
  // blades over, and just behind the hand.
  float light = mix(0.8, 1.06, 0.5 + 0.5 * s * a_r) + wind * 0.14 + glow * 0.4;
  // Darker at the root, unless the blade is so short it is just texture
  // (snow), where it should match the ground.
  float root = mix(1.0, 0.62, clamp(h / 4.0, 0.0, 1.0));
  v_color = season * light * (a_side == 0.0 ? 1.1 : root);
}
`;

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 v_color;
varying float v_ground;
varying float v_snow;
varying vec2 v_disc;
uniform float u_sparkleTime;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float fbm(vec2 p) {
  float value = 0.0;
  float amount = 0.5;
  for (int k = 0; k < 4; k++) {
    value += amount * noise(p);
    p *= 2.03;
    amount *= 0.5;
  }
  return value;
}

void main() {
  vec3 color = v_color;
  // Snow on the ground gets a surface of its own: soft drifts with blue
  // in the hollows, ripples left by the wind, a fine crystal grain, and a
  // few glints that twinkle.
  if (v_ground > 0.5 && v_snow > 0.01) {
    vec2 p = v_disc;
    float drift = fbm(p * 3.2 + 4.0);
    float ripple = fbm(vec2(p.x * 5.0 + p.y * 2.0, p.y * 26.0 - p.x * 7.0));
    float grain = noise(p * 150.0);
    vec3 snow = color * (0.86 + 0.24 * drift + 0.15 * (ripple - 0.5) + 0.07 * (grain - 0.5));
    snow = mix(snow, snow * vec3(0.8, 0.87, 1.0), smoothstep(0.55, 0.28, drift) * 0.7);
    float sparkle = hash(floor(p * 170.0));
    snow += step(0.985, sparkle) * pow(max(0.0, sin(u_sparkleTime * 2.4 + sparkle * 60.0)), 8.0) * 0.7;
    color = mix(color, snow, v_snow);
  }
  gl_FragColor = vec4(min(color, vec3(1.0)), 1.0);
}
`;

/**
 * A picture standing upright in the field (the kittens). It is drawn at the
 * depth of the spot it stands on, so blades rooted in front of it cover it
 * and blades behind it stay behind.
 */
const SPRITE_VERTEX = `
attribute vec2 a_corner;
uniform vec4 u_rect;
uniform vec2 u_size;
uniform float u_depth;
varying vec2 v_uv;
void main() {
  vec2 clip = (u_rect.xy + a_corner * u_rect.zw) / u_size * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, u_depth, 1.0);
  v_uv = a_corner;
}
`;

const SPRITE_FRAGMENT = `
precision mediump float;
uniform sampler2D u_image;
varying vec2 v_uv;
void main() {
  vec4 color = texture2D(u_image, v_uv);
  if (color.a < 0.004) discard;
  gl_FragColor = color;
}
`;

const FIELDS = ["a_r", "a_angle", "a_height", "a_lean", "a_phase", "a_side"] as const;
const STRIDE = FIELDS.length + 3; // plus tint

export interface Blades {
  r: Float32Array;
  angle: Float32Array;
  height: Float32Array;
  lean: Float32Array;
  phase: Float32Array;
  /** Three numbers per blade, around 1, multiplied into the season colour. */
  tint: Float32Array;
}

export interface GrassFrame {
  seconds: number;
  cx: number;
  cy: number;
  R: number;
  tilt: number;
  width: number;
  height: number;
  bladeWidth: number;
  from: readonly [number, number, number];
  to: readonly [number, number, number];
  fromHeight: number;
  toHeight: number;
  /** Brightness of the ground under the grass for each season. */
  fromGround: number;
  toGround: number;
  /** 1 for a season whose ground is snow, else 0. */
  fromSnow: number;
  toSnow: number;
  /** Where the hand started, and how far round it has gone (radians). */
  start: number;
  sweep: number;
  sprite?: GrassSprite;
}

/** A picture standing in the field, placed in CSS pixels. */
export interface GrassSprite {
  image: HTMLCanvasElement;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Screen y of the spot it stands on. */
  groundY: number;
}

export interface GrassRenderer {
  setBlades(blades: Blades): void;
  draw(frame: GrassFrame): void;
  dispose(): void;
}

/** The disc's surface as a ring of thin wedges, as (radius, angle) pairs. */
function groundVertices(): Array<[number, number]> {
  const wedges = 240;
  const inner = 0.18;
  const out: Array<[number, number]> = [];
  for (let k = 0; k < wedges; k += 1) {
    const a = (k / wedges) * Math.PI * 2;
    const b = ((k + 1) / wedges) * Math.PI * 2;
    out.push([inner, a], [1, a], [1, b], [inner, a], [1, b], [inner, b]);
  }
  return out;
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

function link(gl: WebGLRenderingContext, vertexSource: string, fragmentSource: string) {
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  // The program keeps them; flag them for deletion along with it.
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  return program;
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
  const program = link(gl, VERTEX, FRAGMENT);
  const spriteProgram = link(gl, SPRITE_VERTEX, SPRITE_FRAGMENT);
  if (!program || !spriteProgram) return null;

  const buffer = gl.createBuffer();
  const locations = FIELDS.map((name) => gl.getAttribLocation(program, name));
  const tintLocation = gl.getAttribLocation(program, "a_tint");

  // The sprite: a unit square drawn as two triangles, and its texture.
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]),
    gl.STATIC_DRAW,
  );
  const cornerLocation = gl.getAttribLocation(spriteProgram, "a_corner");
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const spriteUniform = (name: string) => gl.getUniformLocation(spriteProgram, name);
  const su = {
    rect: spriteUniform("u_rect"),
    size: spriteUniform("u_size"),
    depth: spriteUniform("u_depth"),
    image: spriteUniform("u_image"),
  };
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const u = {
    time: uniform("u_time"),
    R: uniform("u_R"),
    tilt: uniform("u_tilt"),
    width: uniform("u_width"),
    center: uniform("u_center"),
    size: uniform("u_size"),
    from: uniform("u_from"),
    to: uniform("u_to"),
    fromHeight: uniform("u_fromHeight"),
    toHeight: uniform("u_toHeight"),
    fromGround: uniform("u_fromGround"),
    toGround: uniform("u_toGround"),
    fromSnow: uniform("u_fromSnow"),
    toSnow: uniform("u_toSnow"),
    sparkleTime: uniform("u_sparkleTime"),
    start: uniform("u_start"),
    sweep: uniform("u_sweep"),
  };
  let vertices = 0;

  return {
    setBlades(blades) {
      const count = blades.r.length;
      const ground = groundVertices();
      const data = new Float32Array((count * 3 + ground.length) * STRIDE);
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
          data[o + 6] = blades.tint[i * 3];
          data[o + 7] = blades.tint[i * 3 + 1];
          data[o + 8] = blades.tint[i * 3 + 2];
        }
      }
      ground.forEach(([r, angle], index) => {
        const o = (count * 3 + index) * STRIDE;
        data[o] = r;
        data[o + 1] = angle;
        data[o + 5] = 2; // marks a ground vertex
        data[o + 6] = 1;
        data[o + 7] = 1;
        data[o + 8] = 1;
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      vertices = count * 3 + ground.length;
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
      locations.forEach((location, index) => {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, 1, gl.FLOAT, false, bytes, index * 4);
      });
      gl.enableVertexAttribArray(tintLocation);
      gl.vertexAttribPointer(tintLocation, 3, gl.FLOAT, false, bytes, FIELDS.length * 4);

      gl.uniform1f(u.time, frame.seconds);
      gl.uniform1f(u.R, frame.R);
      gl.uniform1f(u.tilt, frame.tilt);
      gl.uniform1f(u.width, frame.bladeWidth);
      gl.uniform2f(u.center, frame.cx, frame.cy);
      gl.uniform2f(u.size, frame.width, frame.height);
      gl.uniform3f(u.from, ...frame.from);
      gl.uniform3f(u.to, ...frame.to);
      gl.uniform1f(u.fromHeight, frame.fromHeight);
      gl.uniform1f(u.toHeight, frame.toHeight);
      gl.uniform1f(u.fromGround, frame.fromGround);
      gl.uniform1f(u.toGround, frame.toGround);
      gl.uniform1f(u.fromSnow, frame.fromSnow);
      gl.uniform1f(u.toSnow, frame.toSnow);
      gl.uniform1f(u.sparkleTime, frame.seconds);
      gl.uniform1f(u.start, frame.start);
      gl.uniform1f(u.sweep, frame.sweep);
      gl.drawArrays(gl.TRIANGLES, 0, vertices);
      for (const location of [...locations, tintLocation]) {
        gl.disableVertexAttribArray(location);
      }

      const sprite = frame.sprite;
      if (!sprite) return;
      gl.useProgram(spriteProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sprite.image);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.enableVertexAttribArray(cornerLocation);
      gl.vertexAttribPointer(cornerLocation, 2, gl.FLOAT, false, 0, 0);
      gl.uniform4f(su.rect, sprite.x, sprite.y, sprite.width, sprite.height);
      gl.uniform2f(su.size, frame.width, frame.height);
      // Same depth as a blade rooted where the sprite stands.
      gl.uniform1f(su.depth, (1 - sprite.groundY / frame.height) * 2 - 1);
      gl.uniform1i(su.image, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(cornerLocation);
    },

    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteBuffer(corners);
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
      gl.deleteProgram(spriteProgram);
    },
  };
}
