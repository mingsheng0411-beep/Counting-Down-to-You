/**
 * The black cat and the white cat on the year wheel, and how they play:
 * one crouches and pounces, the other jumps in surprise, they tumble
 * together, scamper apart and sit facing each other; then they swap roles.
 * All sizes are in multiples of `s`, so the cats scale with the wheel.
 */

const TAU = Math.PI * 2;

export type CatKind = "sit" | "crouch" | "stretch";

export interface CatState {
  black: boolean;
  /** Horizontal offset from the middle of their play area, in pixels. */
  x: number;
  /** Height off the ground, in pixels. */
  lift: number;
  facing: 1 | -1;
  kind: CatKind;
  roll: number;
  /** Leg swing, as an angle that keeps increasing while running. */
  legs: number;
  tail: number;
  ear: number;
  eyesClosed: boolean;
  /** 0 to 1: a front paw lifted (sitting only). */
  paw: number;
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const easeOut = (t: number) => 1 - (1 - t) ** 2;
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Length of one round of play, in seconds. */
const ROUND = 6;

/**
 * Where both cats are and what they are doing at a moment. `hugging` is true
 * while they tumble together.
 */
export function playCats(
  seconds: number,
  s: number,
): { cats: CatState[]; hugging: boolean; round: number } {
  const round = Math.floor(seconds / ROUND);
  const u = seconds - round * ROUND;
  const part = (from: number, to: number) => clamp01((u - from) / (to - from));
  // The cat on the left starts each round as the one who pounces.
  const leftIsWhite = round % 2 === 0;
  const left = -9 * s;
  const right = 9 * s;
  const meet = 6.5 * s;

  const base = (black: boolean, tailPhase: number, earPhase: number) => ({
    black,
    lift: 0,
    roll: 0,
    legs: 0,
    paw: 0,
    eyesClosed: false,
    tail: Math.sin(seconds * 2.6 + tailPhase),
    ear: Math.max(0, Math.sin(seconds * 3.1 + earPhase)) ** 8,
  });

  // The pouncer.
  const hunter: CatState = {
    ...base(!leftIsWhite, 0, 0),
    x: left,
    facing: 1,
    kind: "sit",
  };
  if (u < 1) {
    // Sitting, watching.
  } else if (u < 1.7) {
    hunter.kind = "crouch";
    hunter.x = left + Math.sin(u * 38) * 0.35 * s; // the wiggle before a pounce
  } else if (u < 2.3) {
    const t = part(1.7, 2.3);
    hunter.kind = "stretch";
    hunter.x = left + (meet - 2.2 * s - left) * easeOut(t);
    hunter.lift = Math.sin(Math.PI * t) * 7 * s;
    hunter.legs = t < 0.5 ? Math.PI / 2 : -Math.PI / 2;
  } else if (u < 3.4) {
    hunter.kind = "stretch";
    hunter.x = meet - 2.2 * s + Math.sin(u * 9) * 0.8 * s;
    hunter.lift = Math.abs(Math.sin(u * 7)) * 1.6 * s;
    hunter.roll = Math.sin(u * 6) * 0.45;
    hunter.legs = u * 14;
    hunter.eyesClosed = true;
  } else if (u < 4.3) {
    const t = part(3.4, 4.3);
    hunter.kind = "stretch";
    hunter.x = meet - 2.2 * s + (right - (meet - 2.2 * s)) * easeInOut(t);
    hunter.lift = Math.abs(Math.sin(t * Math.PI * 2)) * 2.6 * s;
    hunter.legs = u * 16;
  } else {
    hunter.x = right;
    hunter.facing = -1;
    hunter.paw = Math.sin(Math.PI * part(5, 5.6)); // a quick paw-lick
    hunter.eyesClosed = u > 5.1 && u < 5.5;
  }

  // The one being pounced on.
  const prey: CatState = {
    ...base(leftIsWhite, 1.5, 1),
    x: right,
    facing: -1,
    kind: "sit",
  };
  if (u < 1.85) {
    // Sitting, unaware.
  } else if (u < 2.3) {
    prey.lift = Math.sin(Math.PI * part(1.85, 2.3)) * 8 * s; // a startled jump
  } else if (u < 3.4) {
    prey.kind = "stretch";
    prey.x = meet + 2.2 * s - Math.sin(u * 9) * 0.8 * s;
    prey.lift = Math.abs(Math.sin(u * 7 + 1)) * 1.6 * s;
    prey.roll = -Math.sin(u * 6) * 0.45;
    prey.legs = u * 14 + 1;
    prey.eyesClosed = true;
  } else if (u < 4.3) {
    const t = part(3.4, 4.3);
    prey.kind = "stretch";
    prey.x = meet + 2.2 * s + (left - (meet + 2.2 * s)) * easeInOut(t);
    prey.lift = Math.abs(Math.sin(t * Math.PI * 3)) * 3 * s;
    prey.legs = u * 18;
  } else {
    prey.x = left;
    prey.facing = 1;
  }

  return { cats: [prey, hunter], hugging: u > 2.3 && u < 3.4, round };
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
  ctx.lineWidth = 2.5 * s;
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = 1.7 * s;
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
  ctx.fillStyle = fill;
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(0.8, 0.22 * s);
  ctx.beginPath();
  ctx.moveTo(hx - 2.7 * s, hy - 1.3 * s);
  ctx.lineTo(hx - 2.4 * s, hy - 5.5 * s);
  ctx.lineTo(hx - 0.4 * s, hy - 3.1 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.translate(hx + 2.1 * s, hy - 2.8 * s);
  ctx.rotate(cat.ear * 0.5);
  ctx.beginPath();
  ctx.moveTo(-1.7 * s, -0.3 * s);
  ctx.lineTo(0.5 * s, -2.8 * s);
  ctx.lineTo(1.1 * s, 1.3 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(hx, hy, 3.6 * s, 0, TAU);
  ctx.fill();
  ctx.stroke();

  const eye = cat.black ? "#ffd23f" : "#2d2e36";
  for (const ex of [hx + 0.3 * s, hx + 2.2 * s]) {
    if (cat.eyesClosed) {
      ctx.strokeStyle = eye;
      ctx.lineWidth = Math.max(0.8, 0.32 * s);
      ctx.beginPath();
      ctx.arc(ex, hy - 0.1 * s, 0.7 * s, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      ctx.fillStyle = eye;
      ctx.beginPath();
      ctx.arc(ex, hy - 0.3 * s, 0.55 * s, 0, TAU);
      ctx.fill();
    }
  }
  ctx.fillStyle = "#ff9fb2";
  ctx.beginPath();
  ctx.arc(hx + 1.5 * s, hy + 1 * s, 0.4 * s, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = cat.black ? 0.3 : 0.5;
  ctx.beginPath();
  ctx.ellipse(hx + 2.7 * s, hy + 1.1 * s, 0.8 * s, 0.5 * s, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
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
  const line = cat.black ? "#000000" : "#3a3b44";
  const outline = Math.max(0.8, 0.22 * s);

  ctx.save();
  // Shadow, smaller and fainter the higher the cat is.
  const shrink = 1 / (1 + cat.lift / (10 * s));
  ctx.fillStyle = `rgba(0,0,0,${0.32 * shrink})`;
  ctx.beginPath();
  ctx.ellipse(x, y, 7 * s * shrink, 2 * s * shrink, 0, 0, TAU);
  ctx.fill();

  ctx.translate(x, y - cat.lift);
  ctx.rotate(cat.roll);
  ctx.scale(cat.facing, 1);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (cat.kind === "sit") {
    ctx.beginPath();
    ctx.moveTo(-3.3 * s, -1.4 * s);
    ctx.bezierCurveTo(
      -8.5 * s,
      -1.8 * s,
      -9 * s + cat.tail * 1.4 * s,
      -7.5 * s,
      -6.4 * s + cat.tail * 2.4 * s,
      -10.8 * s,
    );
    ctx.strokeStyle = line;
    ctx.lineWidth = 2.6 * s;
    ctx.stroke();
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1.8 * s;
    ctx.stroke();

    ctx.fillStyle = fill;
    ctx.strokeStyle = line;
    ctx.lineWidth = outline;
    ctx.beginPath();
    ctx.ellipse(0, -5.2 * s, 4.3 * s, 5.3 * s, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(1.3 * s, -0.6 * s, 1.3 * s, 0.9 * s, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(
      3 * s + cat.paw * 2.6 * s,
      -0.6 * s - cat.paw * 6.5 * s,
      1.3 * s,
      0.9 * s,
      -cat.paw * 0.9,
      0,
      TAU,
    );
    ctx.fill();
    ctx.stroke();
    drawHead(ctx, 2 * s, -11.4 * s, s, cat, fill, line);
  } else if (cat.kind === "crouch") {
    // Low to the ground, rear up, tail flicking: about to pounce.
    ctx.beginPath();
    ctx.moveTo(-5.5 * s, -3.8 * s);
    ctx.quadraticCurveTo(-8.5 * s, -4.2 * s, -11 * s, -4.6 * s + cat.tail * 1.6 * s);
    ctx.strokeStyle = line;
    ctx.lineWidth = 2.5 * s;
    ctx.stroke();
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1.7 * s;
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.strokeStyle = line;
    ctx.lineWidth = outline;
    ctx.beginPath();
    ctx.ellipse(-3.6 * s, -1.8 * s, 2.4 * s, 1.8 * s, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.translate(0, -3.4 * s);
    ctx.rotate(0.14);
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.2 * s, 2.9 * s, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    for (const px of [4 * s, 5.5 * s]) {
      ctx.beginPath();
      ctx.ellipse(px, -0.6 * s, 1.3 * s, 0.85 * s, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    drawHead(ctx, 6 * s, -4.6 * s, s, cat, fill, line);
  } else {
    // Stretched out: leaping, running or tumbling.
    const swing = Math.sin(cat.legs);
    ctx.beginPath();
    ctx.moveTo(-6 * s, -6 * s);
    ctx.quadraticCurveTo(-10 * s, -8 * s, -12.5 * s, -10 * s + cat.tail * 2 * s);
    ctx.strokeStyle = line;
    ctx.lineWidth = 2.5 * s;
    ctx.stroke();
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1.7 * s;
    ctx.stroke();
    limb(ctx, -4.2 * s, -5 * s, -7.8 * s - swing * 1.6 * s, -1.8 * s, s, fill, line);
    limb(ctx, -3.2 * s, -5 * s, -6.4 * s + swing * 1.6 * s, -1.2 * s, s, fill, line);
    limb(ctx, 3.8 * s, -5 * s, 7.6 * s + swing * 1.6 * s, -1.6 * s, s, fill, line);
    limb(ctx, 2.8 * s, -5 * s, 6.2 * s - swing * 1.6 * s, -1 * s, s, fill, line);
    ctx.fillStyle = fill;
    ctx.strokeStyle = line;
    ctx.lineWidth = outline;
    ctx.beginPath();
    ctx.ellipse(0, -5.8 * s, 6.6 * s, 2.9 * s, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    drawHead(ctx, 7.2 * s, -7.8 * s, s, cat, fill, line);
  }
  ctx.restore();
}
