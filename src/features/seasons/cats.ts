/**
 * A black kitten and a white kitten sitting together in the field, facing
 * the viewer, the white one resting her head on the black one's shoulder.
 * They breathe, blink and twitch their ears; every so often she rubs her
 * head against him, he closes his eyes, and a heart floats up.
 *
 * Sizes are in multiples of `s`, so the kittens scale with the wheel.
 */

const TAU = Math.PI * 2;
/** How often she rubs against him, in seconds. */
const NUZZLE_EVERY = 7;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
/** 0 outside [from, to], rising and falling smoothly inside it. */
const bump = (t: number, from: number, to: number) =>
  t <= from || t >= to ? 0 : Math.sin(Math.PI * ((t - from) / (to - from)));

interface Coat {
  /** Fur: light side, dark side. */
  light: string;
  dark: string;
  edge: string;
  innerEar: string;
  iris: string;
  whisker: string;
}

const BLACK: Coat = {
  light: "#3b3d47",
  dark: "#0f1014",
  edge: "#050506",
  innerEar: "#6b4a55",
  iris: "#cdd96a",
  whisker: "rgba(255,255,255,0.55)",
};
const WHITE: Coat = {
  light: "#ffffff",
  dark: "#d5d9e3",
  edge: "#a9aebb",
  innerEar: "#f5b5c4",
  iris: "#8fc4f2",
  whisker: "rgba(90,95,110,0.55)",
};

/** A soft fill that is lighter at the upper left, so the fur looks round. */
function fur(
  ctx: CanvasRenderingContext2D,
  coat: Coat,
  x: number,
  y: number,
  r: number,
) {
  const gradient = ctx.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.1, x, y, r * 1.15);
  gradient.addColorStop(0, coat.light);
  gradient.addColorStop(1, coat.dark);
  return gradient;
}

function ellipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rotation = 0,
) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rotation, 0, TAU);
}

interface KittenPose {
  /** Head tilt in radians (positive leans right). */
  tilt: number;
  /** Head offset from its resting place, in units. */
  headX: number;
  headY: number;
  /** Body lean in radians. */
  lean: number;
  breathe: number;
  /** 0 open, 1 closed (a blink); `happy` draws contented closed eyes. */
  blink: number;
  happy: boolean;
  ear: number;
  /** Tail curling direction (1 curls right, -1 curls left) and sway. */
  tailSide: 1 | -1;
  tailSway: number;
}

/** One kitten sitting and facing the viewer, its paws on the ground at (0, 0). */
function drawKitten(
  ctx: CanvasRenderingContext2D,
  s: number,
  coat: Coat,
  pose: KittenPose,
) {
  ctx.save();
  ctx.rotate(pose.lean);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Tail, curling round in front of the paws.
  const side = pose.tailSide;
  ctx.beginPath();
  ctx.moveTo(-side * 3.5 * s, -1.2 * s);
  ctx.bezierCurveTo(
    -side * 6.5 * s,
    0.6 * s,
    side * 2 * s,
    2.1 * s,
    side * (6.5 + pose.tailSway) * s,
    (0.2 - Math.abs(pose.tailSway) * 0.4) * s,
  );
  ctx.strokeStyle = coat.edge;
  ctx.lineWidth = 2.4 * s;
  ctx.stroke();
  ctx.strokeStyle = coat.dark;
  ctx.lineWidth = 1.7 * s;
  ctx.stroke();

  // Body: a soft pear, haunches wide at the bottom.
  ctx.fillStyle = fur(ctx, coat, 0, -5.5 * s, 7 * s);
  ctx.strokeStyle = coat.edge;
  ctx.lineWidth = Math.max(0.6, 0.18 * s);
  ellipse(ctx, 0, -3 * s, 5.8 * s, 3.3 * s);
  ctx.fill();
  ctx.stroke();
  ellipse(ctx, 0, -6.6 * s, 4.6 * s, 6 * pose.breathe * s);
  ctx.fill();
  ctx.stroke();

  // Front legs and paws.
  for (const x of [-1.7, 1.7]) {
    ctx.fillStyle = fur(ctx, coat, x * s, -3.5 * s, 3 * s);
    ellipse(ctx, x * s, -2.8 * s, 1.35 * s, 3 * s);
    ctx.fill();
    ellipse(ctx, x * s, -0.55 * s, 1.55 * s, 0.95 * s);
    ctx.fill();
    ctx.stroke();
  }

  // Head: big and round, as kittens' are.
  ctx.save();
  ctx.translate(pose.headX * s, (-14.2 + pose.headY) * s);
  ctx.rotate(pose.tilt);
  const R = 6 * s;

  // Ears, with pink insides; one twitches now and then.
  for (const sideEar of [-1, 1] as const) {
    ctx.save();
    ctx.translate(sideEar * 3.6 * s, -3.6 * s);
    ctx.rotate(sideEar * (0.2 + (sideEar === 1 ? pose.ear * 0.35 : 0)));
    ctx.beginPath();
    ctx.moveTo(-2.2 * s, 1.2 * s);
    ctx.quadraticCurveTo(-0.6 * s, -4.6 * s, 0.4 * s, -4.6 * s);
    ctx.quadraticCurveTo(1.4 * s, -2 * s, 2.2 * s, 1.4 * s);
    ctx.closePath();
    ctx.fillStyle = coat.dark;
    ctx.fill();
    ctx.strokeStyle = coat.edge;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-1.1 * s, 0.6 * s);
    ctx.quadraticCurveTo(-0.2 * s, -3 * s, 0.4 * s, -3 * s);
    ctx.quadraticCurveTo(0.9 * s, -1.4 * s, 1.2 * s, 0.8 * s);
    ctx.closePath();
    ctx.fillStyle = coat.innerEar;
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = fur(ctx, coat, 0, 0, R);
  ctx.strokeStyle = coat.edge;
  ellipse(ctx, 0, 0, R * 1.05, R * 0.93);
  ctx.fill();
  ctx.stroke();
  // Fluffy cheeks.
  ctx.strokeStyle = coat.dark;
  ctx.lineWidth = Math.max(0.6, 0.25 * s);
  for (const sideCheek of [-1, 1]) {
    for (let k = 0; k < 3; k += 1) {
      const y = (1 + k * 1.1) * s;
      ctx.beginPath();
      ctx.moveTo(sideCheek * 5.6 * s, y);
      ctx.lineTo(sideCheek * (6.6 - k * 0.2) * s, y + 0.5 * s);
      ctx.stroke();
    }
  }

  // Eyes: big, with a coloured iris, a pupil and a catchlight.
  for (const sideEye of [-1, 1]) {
    const ex = sideEye * 2.45 * s;
    const ey = -0.2 * s;
    if (pose.happy) {
      ctx.strokeStyle = coat === BLACK ? "#d9df8a" : "#3a3f4c";
      ctx.lineWidth = Math.max(0.7, 0.4 * s);
      ctx.beginPath();
      ctx.arc(ex, ey + 0.4 * s, 1.2 * s, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      continue;
    }
    const open = 1 - pose.blink;
    ctx.fillStyle = coat.iris;
    ellipse(ctx, ex, ey, 1.55 * s, 1.75 * s * Math.max(0.08, open));
    ctx.fill();
    if (open > 0.3) {
      ctx.fillStyle = "#0a0a0d";
      ellipse(ctx, ex, ey, 0.85 * s, 1.35 * s * open);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ellipse(ctx, ex - 0.45 * s, ey - 0.6 * s, 0.42 * s, 0.42 * s);
      ctx.fill();
    }
  }

  // Nose, mouth and whiskers.
  ctx.fillStyle = "#f2a0b3";
  ctx.beginPath();
  ctx.moveTo(-0.6 * s, 1.7 * s);
  ctx.lineTo(0.6 * s, 1.7 * s);
  ctx.lineTo(0, 2.4 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = coat === BLACK ? "rgba(255,255,255,0.35)" : "rgba(60,64,76,0.6)";
  ctx.lineWidth = Math.max(0.5, 0.2 * s);
  ctx.beginPath();
  ctx.moveTo(0, 2.4 * s);
  ctx.quadraticCurveTo(-0.5 * s, 3.1 * s, -1.1 * s, 2.8 * s);
  ctx.moveTo(0, 2.4 * s);
  ctx.quadraticCurveTo(0.5 * s, 3.1 * s, 1.1 * s, 2.8 * s);
  ctx.stroke();
  ctx.strokeStyle = coat.whisker;
  for (const sideWhisker of [-1, 1]) {
    for (const dy of [-0.4, 0.5]) {
      ctx.beginPath();
      ctx.moveTo(sideWhisker * 2.2 * s, (2.2 + dy * 0.4) * s);
      ctx.lineTo(sideWhisker * 7.8 * s, (1.9 + dy * 1.6) * s);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.restore();
}

/**
 * Draws the two kittens with their paws on the ground at (x, y). Returns
 * which nuzzle it is and whether it is happening, for the floating hearts.
 */
export function drawCuddlingCats(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  seconds: number,
): { nuzzling: boolean; nuzzle: number } {
  const nuzzle = Math.floor(seconds / NUZZLE_EVERY);
  const into = seconds - nuzzle * NUZZLE_EVERY;
  const rub = bump(into, 3.5, 5.5);
  const rubWiggle = Math.sin(into * 9) * rub;
  const blinkAt = (offset: number) => {
    const t = (seconds + offset) % 4.3;
    return t < 0.18 ? bump(t, 0, 0.18) : 0;
  };

  // Shadow on the ground under both of them.
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ellipse(ctx, x, y + 0.2 * s, 14 * s, 2.4 * s);
  ctx.fill();
  ctx.restore();

  // He sits on the left, upright, his head leaning a little towards her.
  ctx.save();
  ctx.translate(x - 5.6 * s, y);
  drawKitten(ctx, s, BLACK, {
    tilt: 0.1 + 0.05 * rub + 0.03 * Math.sin(seconds * 0.8),
    headX: -0.3,
    headY: -0.6,
    lean: 0.04,
    breathe: 1 + 0.03 * Math.sin(seconds * 2.2),
    blink: blinkAt(0),
    happy: rub > 0.35,
    ear: Math.max(0, Math.sin(seconds * 1.7)) ** 12,
    tailSide: 1,
    tailSway: 0.6 * Math.sin(seconds * 1.3),
  });
  ctx.restore();

  // She leans into him, her head resting on his shoulder.
  ctx.save();
  ctx.translate(x + 5.4 * s, y);
  drawKitten(ctx, s, WHITE, {
    tilt: -0.42 - 0.08 * rubWiggle + 0.03 * Math.sin(seconds * 0.9 + 1),
    headX: -1.7 + 0.4 * rubWiggle,
    headY: 4.2 - 0.5 * rub,
    lean: -0.1,
    breathe: 1 + 0.03 * Math.sin(seconds * 2.2 + 1.4),
    blink: blinkAt(2.1),
    happy: (seconds + 1.5) % 11 < 3 || rub > 0.2,
    ear: Math.max(0, Math.sin(seconds * 1.3 + 2)) ** 12,
    tailSide: -1,
    tailSway: 0.6 * Math.sin(seconds * 1.1 + 2),
  });
  ctx.restore();

  return { nuzzling: clamp01(rub) > 0.6, nuzzle };
}
