/**
 * The black cat and the white cat on the year wheel, and how they play:
 * one crouches and pounces, the other jumps in surprise, they tumble
 * together, scamper apart and sit facing each other; then they swap roles.
 *
 * A cat's shape is a blend of three key poses (sitting, crouching and
 * stretched out), so it flows from one to the next instead of snapping.
 * All sizes are in multiples of `s`, so the cats scale with the wheel.
 */

const TAU = Math.PI * 2;

/** Length of one round of play, in seconds. */
const ROUND = 6.5;

export interface CatState {
  black: boolean;
  /** Horizontal offset from the middle of their play area, in pixels. */
  x: number;
  /** Height off the ground, in pixels. */
  lift: number;
  /** -1 (facing left) to 1 (facing right); passes through 0 when turning. */
  facing: number;
  /** How much of each key pose: sitting, crouching, stretched out. */
  sit: number;
  crouch: number;
  stretch: number;
  roll: number;
  /** 0 to 1: how much the legs are running. */
  gait: number;
  gaitPhase: number;
  /** Positive squashes the cat flat (landing), negative stretches it tall. */
  squash: number;
  /** Seconds, for the tail, ears and breathing. */
  time: number;
  /** A different offset per cat so they don't move in step. */
  phase: number;
  eyesClosed: boolean;
  headTilt: number;
  /** 0 to 1: a front paw lifted to the mouth (washing). */
  paw: number;
}

type Key = [time: number, value: number];

const smoother = (p: number) => p * p * p * (p * (p * 6 - 15) + 10);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Value at time `u` along a list of keyframes, eased between them. */
function track(keys: Key[], u: number): number {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i += 1) {
    const [t1, v1] = keys[i];
    if (u <= t1) {
      const [t0, v0] = keys[i - 1];
      return v0 + (v1 - v0) * smoother((u - t0) / (t1 - t0));
    }
  }
  return keys[keys.length - 1][1];
}

/** 0 outside [from, to], rising and falling smoothly inside it. */
const envelope = (u: number, from: number, to: number) =>
  u <= from || u >= to ? 0 : Math.sin(Math.PI * ((u - from) / (to - from)));

/** Height of a jump between two times, as a smooth arc. */
const jump = (u: number, from: number, to: number, height: number) =>
  envelope(u, from, to) * height;

/** A quick squash after landing at time `at`. */
const landing = (u: number, at: number, amount: number) =>
  u < at ? 0 : amount * Math.exp(-(u - at) * 12) * Math.cos((u - at) * 18);

/** Where both cats are and what they are doing at a moment. */
export function playCats(
  seconds: number,
  s: number,
): { cats: CatState[]; hugging: boolean; round: number } {
  const round = Math.floor(seconds / ROUND);
  const u = seconds - round * ROUND;
  // The cat on the left starts each round as the one who pounces.
  const leftIsWhite = round % 2 === 0;

  const common = (black: boolean, phase: number) => ({
    black,
    time: seconds,
    phase,
    gaitPhase: u * 15 + phase,
    headTilt: 0.16 * Math.sin(seconds * 1.1 + phase * 2),
    // A blink every few seconds.
    eyesClosed: (seconds + phase) % 3.4 < 0.13,
    paw: 0,
  });
  const tumble = envelope(u, 2.65, 3.6);

  // The pouncer.
  const hunterFacing = track([[0, 1], [4.55, 1], [4.75, -1]], u);
  const hunterLeap = clamp01((u - 1.97) / 0.55);
  const hunter: CatState = {
    ...common(!leftIsWhite, 0),
    x:
      (track(
        // Pounce onto her, roll over her to the far side, hop away.
        [[0, -12], [1, -12], [1.4, -12.8], [1.95, -12.8], [2.52, 3.6], [2.7, 4.4], [3.6, 7.8], [4.55, 12.5]],
        u,
      ) +
        0.4 * Math.sin((u - 2.7) * 7) * tumble) *
      s,
    facing: hunterFacing,
    sit: track([[0, 1], [1, 1], [1.4, 0], [4.6, 0], [4.85, 1]], u),
    crouch: track(
      [[0, 0], [1, 0], [1.4, 1], [1.92, 1], [2.05, 0], [2.5, 0], [2.62, 0.6], [2.8, 0.15], [3.55, 0.15], [3.7, 0.5], [3.8, 0]],
      u,
    ),
    stretch: track(
      [[0, 0], [1.85, 0], [2.02, 1], [2.5, 1], [2.62, 0.4], [2.8, 0.85], [3.55, 0.85], [3.7, 0.5], [3.8, 1], [4.55, 1], [4.8, 0]],
      u,
    ),
    lift:
      (jump(u, 1.97, 2.52, 6) +
        Math.abs(Math.sin((u - 2.7) * 7.5)) * 0.6 * tumble +
        envelope(u, 2.9, 3.45) * 2.6) * // over the top of her as they roll
      s,
    gait: track([[0, 0], [3.72, 0], [3.82, 0.8], [4.45, 0.8], [4.6, 0]], u),
    roll:
      Math.sign(hunterFacing) * (-0.28 + 0.56 * hunterLeap) * envelope(u, 1.97, 2.52) +
      0.32 * Math.sin((u - 2.7) * 6.8) * tumble,
    squash:
      landing(u, 2.52, 0.9) +
      landing(u, 4.55, 0.35) -
      0.25 * envelope(u, 1.92, 2.1),
  };
  // Run bounce, wiggle before the pounce, and a wash afterwards.
  hunter.lift += Math.abs(Math.sin(hunter.gaitPhase * 0.5)) * 1.3 * s * hunter.gait;
  hunter.x += Math.sin(u * 32) * 0.3 * s * envelope(u, 1.4, 1.92);
  hunter.paw = envelope(u, 5.4, 6.2);
  hunter.eyesClosed ||= tumble > 0.3 || hunter.paw > 0.5;
  hunter.headTilt *= hunter.sit;

  // The one being pounced on.
  const preyFacing = track([[0, -1], [4.6, -1], [4.8, 1]], u);
  const prey: CatState = {
    ...common(leftIsWhite, 1.7),
    x:
      // Startled, then rolled under him to his side, then away to the left.
      (track([[0, 12], [2.05, 12], [2.5, 9.6], [2.7, 8.4], [3.6, 3.2], [4.6, -12]], u) -
        0.4 * Math.sin((u - 2.7) * 7) * tumble) *
      s,
    facing: preyFacing,
    sit: track([[0, 1], [2, 1], [2.12, 0.4], [2.45, 0.5], [2.6, 0], [4.7, 0], [4.9, 1]], u),
    crouch: track([[0, 0], [2.45, 0], [2.58, 0.5], [2.75, 0.15], [3.55, 0.15], [3.65, 0]], u),
    stretch: track(
      [[0, 0], [2, 0], [2.12, 0.6], [2.45, 0.5], [2.6, 0.5], [2.75, 0.85], [3.55, 0.85], [3.7, 1], [4.6, 1], [4.85, 0]],
      u,
    ),
    lift:
      (jump(u, 2.02, 2.5, 6.5) +
        Math.abs(Math.sin((u - 2.7) * 7.5 + 1)) * 0.6 * tumble) *
      s,
    gait: track([[0, 0], [3.62, 0], [3.75, 1], [4.5, 1], [4.65, 0]], u),
    roll:
      Math.sign(preyFacing) * 0.18 * envelope(u, 2.02, 2.5) -
      0.32 * Math.sin((u - 2.7) * 6.8) * tumble,
    squash: landing(u, 2.5, 0.8) + landing(u, 4.6, 0.35),
  };
  prey.lift += Math.abs(Math.sin(prey.gaitPhase * 0.5)) * 1.3 * s * prey.gait;
  prey.eyesClosed ||= tumble > 0.3;
  // While sitting and waiting, she watches him with a tilted head.
  prey.headTilt *= prey.sit;

  return { cats: [prey, hunter], hugging: u > 2.75 && u < 3.5, round };
}

/** One key pose: where every part of the cat sits, facing right. */
interface Pose {
  bx: number; by: number; brx: number; bry: number; btilt: number;
  hx: number; hy: number;
  hax: number; hay: number; harx: number; hary: number;
  sx: number; sy: number; fx: number; fy: number;
  ix: number; iy: number; px: number; py: number;
  tbx: number; tby: number; tcx: number; tcy: number; ttx: number; tty: number;
}

const SIT: Pose = {
  bx: 0, by: -5, brx: 3.9, bry: 5, btilt: -0.15,
  hx: 2.2, hy: -10.8,
  hax: -1.6, hay: -2.4, harx: 3.2, hary: 2.6,
  sx: 1.6, sy: -5.5, fx: 1.9, fy: -0.4,
  ix: -2, iy: -2, px: 0.4, py: -0.4,
  tbx: -3.4, tby: -1.2, tcx: -8.5, tcy: -1.6, ttx: -7.5, tty: -9,
};
const CROUCH: Pose = {
  bx: -0.5, by: -2.9, brx: 6, bry: 2.7, btilt: 0.12,
  hx: 5.8, hy: -4,
  hax: -4, hay: -2.4, harx: 2.6, hary: 2.3,
  sx: 3.6, sy: -2.8, fx: 5.4, fy: -0.4,
  ix: -3.8, iy: -2.3, px: -2.2, py: -0.3,
  tbx: -6, tby: -3.5, tcx: -9, tcy: -4, ttx: -11.5, tty: -4.4,
};
const STRETCH: Pose = {
  bx: 0, by: -5.6, brx: 6.8, bry: 2.8, btilt: 0,
  hx: 7.4, hy: -7.4,
  hax: -4.2, hay: -5.2, harx: 2.6, hary: 2.4,
  sx: 4.2, sy: -5, fx: 8.4, fy: -2.2,
  ix: -4.4, iy: -5, px: -8.4, py: -2.4,
  tbx: -6.4, tby: -6, tcx: -10.5, tcy: -8, ttx: -13, tty: -10,
};
const POSE_KEYS = Object.keys(SIT) as Array<keyof Pose>;

function blendPose(sit: number, crouch: number, stretch: number): Pose {
  const total = Math.max(0.0001, sit + crouch + stretch);
  const pose = {} as Pose;
  for (const key of POSE_KEYS) {
    pose[key] = (SIT[key] * sit + CROUCH[key] * crouch + STRETCH[key] * stretch) / total;
  }
  return pose;
}

function limb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  s: number,
  fill: string,
  line: string,
) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = line;
  ctx.lineWidth = 2.4 * s;
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = 1.65 * s;
  ctx.stroke();
}

function drawHead(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  s: number,
  cat: CatState,
  fill: string,
  line: string,
) {
  const ear = Math.max(0, Math.sin(cat.time * 2.3 + cat.phase * 3)) ** 10;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(cat.headTilt);
  ctx.fillStyle = fill;
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(0.7, 0.22 * s);
  ctx.beginPath();
  ctx.moveTo(-2.7 * s, -1.3 * s);
  ctx.lineTo(-2.4 * s, -5.5 * s);
  ctx.lineTo(-0.4 * s, -3.1 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.translate(2.1 * s, -2.8 * s);
  ctx.rotate(ear * 0.5);
  ctx.beginPath();
  ctx.moveTo(-1.7 * s, -0.3 * s);
  ctx.lineTo(0.5 * s, -2.8 * s);
  ctx.lineTo(1.1 * s, 1.3 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, 0, 3.5 * s, 0, TAU);
  ctx.fill();
  ctx.stroke();

  const eye = cat.black ? "#ffd23f" : "#2d2e36";
  for (const ex of [0.3 * s, 2.2 * s]) {
    if (cat.eyesClosed) {
      ctx.strokeStyle = eye;
      ctx.lineWidth = Math.max(0.7, 0.32 * s);
      ctx.beginPath();
      ctx.arc(ex, -0.1 * s, 0.7 * s, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      ctx.fillStyle = eye;
      ctx.beginPath();
      ctx.arc(ex, -0.3 * s, 0.55 * s, 0, TAU);
      ctx.fill();
    }
  }
  ctx.fillStyle = "#ff9fb2";
  ctx.beginPath();
  ctx.arc(1.5 * s, 1 * s, 0.4 * s, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = cat.black ? 0.3 : 0.5;
  ctx.beginPath();
  ctx.ellipse(2.7 * s, 1.1 * s, 0.8 * s, 0.5 * s, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Draws one cat standing on the ground at (x, y). */
export function drawCat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  cat: CatState,
) {
  const fill = cat.black ? "#17181e" : "#fbfaf4";
  const far = cat.black ? "#0d0e12" : "#e4e2d8";
  const line = cat.black ? "#000000" : "#3a3b44";
  const P = blendPose(cat.sit, cat.crouch, cat.stretch);
  const breathe = 1 + Math.sin(cat.time * 2.4 + cat.phase) * 0.03 * cat.sit;

  ctx.save();
  // Shadow, smaller and fainter the higher the cat is.
  const shrink = 1 / (1 + cat.lift / (10 * s));
  ctx.fillStyle = `rgba(0,0,0,${0.3 * shrink})`;
  ctx.beginPath();
  ctx.ellipse(x, y, (P.brx + 2) * s * shrink, 1.8 * s * shrink, 0, 0, TAU);
  ctx.fill();

  ctx.translate(x, y - cat.lift);
  ctx.rotate(cat.roll);
  ctx.scale(cat.facing * (1 + 0.12 * cat.squash), 1 - 0.18 * cat.squash);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Legs: running swings them in turn; washing lifts a front paw.
  const g = cat.gait;
  const swing = Math.sin(cat.gaitPhase);
  const up = Math.cos(cat.gaitPhase);
  const frontNear: [number, number] = [
    P.fx + swing * 2.4 * g + (P.hx - 0.4 - P.fx) * cat.paw,
    P.fy - Math.max(0, up) * 1.6 * g + (P.hy + 3 - P.fy) * cat.paw,
  ];
  const frontFar: [number, number] = [P.fx + 1 - swing * 2.4 * g, P.fy - Math.max(0, -up) * 1.6 * g];
  const hindNear: [number, number] = [P.px - swing * 2.4 * g, P.py - Math.max(0, -up) * 1.4 * g];
  const hindFar: [number, number] = [P.px - 0.9 + swing * 2.4 * g, P.py - Math.max(0, up) * 1.4 * g];

  limb(ctx, (P.sx + 0.8) * s, P.sy * s, frontFar[0] * s, frontFar[1] * s, s, far, line);
  limb(ctx, (P.ix - 0.6) * s, P.iy * s, hindFar[0] * s, hindFar[1] * s, s, far, line);

  // Tail, whipping smoothly: the tip lags behind the middle.
  const t = cat.time * 1.8 + cat.phase;
  ctx.beginPath();
  ctx.moveTo(P.tbx * s, P.tby * s);
  ctx.quadraticCurveTo(
    (P.tcx + Math.sin(t) * 1.3) * s,
    (P.tcy + Math.cos(t) * 0.8) * s,
    (P.ttx + Math.sin(t - 0.9) * 2.4) * s,
    (P.tty + Math.sin(t * 0.7) * 1.2) * s,
  );
  ctx.strokeStyle = line;
  ctx.lineWidth = 2.4 * s;
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = 1.65 * s;
  ctx.stroke();

  // Haunch and body.
  ctx.fillStyle = fill;
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(0.7, 0.22 * s);
  ctx.beginPath();
  ctx.ellipse(P.hax * s, P.hay * s, P.harx * s, P.hary * s, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(P.bx * s, P.by * s, P.brx * s, P.bry * breathe * s, P.btilt, 0, TAU);
  ctx.fill();
  ctx.stroke();

  limb(ctx, P.ix * s, P.iy * s, hindNear[0] * s, hindNear[1] * s, s, fill, line);
  limb(ctx, P.sx * s, P.sy * s, frontNear[0] * s, frontNear[1] * s, s, fill, line);

  drawHead(ctx, P.hx * s, P.hy * s, s, cat, fill, line);
  ctx.restore();
}
