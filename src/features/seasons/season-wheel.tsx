"use client";

import { useEffect, useRef } from "react";

import { parseLocalDate } from "@/domain/time";
import { useSpace } from "@/features/space/space-context";
import { fmt } from "@/i18n/config";
import { useI18n } from "@/i18n/i18n-provider";
import { useNow } from "@/lib/use-now";

import { createGrassRenderer } from "./grass-gl";

type RGB = [number, number, number];
type Season = 0 | 1 | 2 | 3; // spring, summer, autumn, winter

const TAU = Math.PI * 2;
const DAY_MS = 86_400_000;
/** How flat the disc looks: the height of its ellipse over its width. */
const TILT = 0.5;
/** The hub in the middle, as a share of the disc's radius. */
const HUB = 0.2;
/** One whole year turns past in this many seconds. */
const YEAR_SECONDS = 20;

/** Colour of the grass through the year, keyed at the middle of a month. */
const seasonKeys: Array<[month: number, color: RGB, height: number]> = [
  [0.5, [238, 244, 252], 3], // January: snow
  [3.5, [124, 206, 96], 9], // April: fresh spring green
  [6.5, [52, 146, 54], 12], // July: deep summer green
  [9.5, [220, 164, 60], 13], // October: golden autumn
];

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const mod = (value: number, by: number) => ((value % by) + by) % by;
/** 0 before `from`, 1 after `to`, smooth in between. */
const ramp = (t: number, from: number, to: number) =>
  smooth(clamp01((t - from) / (to - from)));

/** Grass colour and blade height on a given day of the year (0-364). */
function grassAt(day: number): { color: RGB; height: number } {
  const month = (day / 365) * 12;
  for (let i = 0; i < seasonKeys.length; i += 1) {
    const [from, fromColor, fromHeight] = seasonKeys[i];
    const [to, toColor, toHeight] = seasonKeys[(i + 1) % seasonKeys.length];
    const span = mod(to - from, 12);
    const into = mod(month - from, 12);
    if (into <= span) {
      // Hold each season a while, then turn into the next.
      const t = ramp(into / span, 0.35, 1);
      return {
        color: fromColor.map((c, k) => c + (toColor[k] - c) * t) as RGB,
        height: fromHeight + (toHeight - fromHeight) * t,
      };
    }
  }
  return { color: seasonKeys[0][1], height: seasonKeys[0][2] };
}

/** Meteorological seasons: spring is March to May, and so on. */
const seasonOf = (month: number): Season =>
  Math.floor(mod(month - 2, 12) / 3) as Season;
const monthOfDay = (day: number) =>
  Math.min(11, Math.floor((mod(day, 365) / 365) * 12));

function dayOfYear(date: Date): number {
  const start = Date.UTC(date.getFullYear(), 0, 1);
  const here = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.min(364, Math.round((here - start) / DAY_MS));
}

/** A tiny pseudo-random generator, so the grass looks the same every time. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

function heartPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
) {
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.55);
  ctx.bezierCurveTo(x - size, y - size * 0.2, x - size * 0.55, y - size, x, y - size * 0.45);
  ctx.bezierCurveTo(x + size * 0.55, y - size, x + size, y - size * 0.2, x, y + size * 0.55);
}

interface CatPose {
  /** How far the head leans towards the other cat. */
  lean: number;
  /** How high the cat has hopped. */
  hop: number;
  /** 0 to 1: a front paw lifted to bat at the other cat. */
  paw: number;
  tail: number;
  breathe: number;
  eyesClosed: boolean;
  ear: number;
}

/** A small sitting cat facing right (facing 1) or left (facing -1). */
function drawSittingCat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  facing: 1 | -1,
  black: boolean,
  pose: CatPose,
) {
  const fill = black ? "#17181e" : "#fcfcf8";
  const line = black ? "#000000" : "#30313a";

  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(x, y, 6 * s * (1 - pose.hop / (20 * s)), 1.8 * s, 0, 0, TAU);
  ctx.fill();

  ctx.translate(x, y - pose.hop);
  ctx.scale(facing, 1);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Tail, curling up behind.
  const tailPath = () => {
    ctx.beginPath();
    ctx.moveTo(-3.5 * s, -1.5 * s);
    ctx.bezierCurveTo(
      -9 * s,
      -2 * s,
      -9.5 * s + pose.tail * 1.5 * s,
      -8 * s,
      -6.8 * s + pose.tail * 2.6 * s,
      -11.5 * s,
    );
  };
  ctx.strokeStyle = line;
  ctx.lineWidth = 2.8 * s;
  tailPath();
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = 1.9 * s;
  tailPath();
  ctx.stroke();

  // Body.
  ctx.fillStyle = fill;
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(0.8, 0.22 * s);
  ctx.beginPath();
  ctx.ellipse(0, -5.6 * s, 4.7 * s, 5.8 * s * pose.breathe, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Front paws, one of them perhaps raised.
  ctx.beginPath();
  ctx.ellipse(1.4 * s, -0.7 * s, 1.4 * s, 0.95 * s, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  const pawX = 3.3 * s + pose.paw * 3.2 * s;
  const pawY = -0.7 * s - pose.paw * 6.5 * s;
  ctx.beginPath();
  ctx.ellipse(pawX, pawY, 1.4 * s, 0.95 * s, -pose.paw * 0.9, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Head and ears.
  const hx = 2.3 * s + pose.lean;
  const hy = -12.4 * s + Math.abs(pose.lean) * 0.12;
  ctx.beginPath();
  ctx.moveTo(hx - 3.2 * s, hy - 1.6 * s);
  ctx.lineTo(hx - 2.9 * s, hy - 6.2 * s);
  ctx.lineTo(hx - 0.6 * s, hy - 3.6 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.translate(hx + 2.4 * s, hy - 3.2 * s);
  ctx.rotate(pose.ear * 0.5);
  ctx.beginPath();
  ctx.moveTo(-1.9 * s, -0.3 * s);
  ctx.lineTo(0.6 * s, -3 * s);
  ctx.lineTo(1.2 * s, 1.4 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(hx, hy, 4.1 * s, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Face: happy closed eyes while nuzzling, round eyes otherwise.
  const eye = black ? "#ffd23f" : "#2d2e36";
  for (const ex of [hx + 0.2 * s, hx + 2.4 * s]) {
    if (pose.eyesClosed) {
      ctx.strokeStyle = eye;
      ctx.lineWidth = Math.max(0.8, 0.35 * s);
      ctx.beginPath();
      ctx.arc(ex, hy - 0.2 * s, 0.75 * s, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      ctx.fillStyle = eye;
      ctx.beginPath();
      ctx.arc(ex, hy - 0.4 * s, 0.6 * s, 0, TAU);
      ctx.fill();
    }
  }
  ctx.fillStyle = "#ff9fb2";
  ctx.beginPath();
  ctx.arc(hx + 1.6 * s, hy + 1.1 * s, 0.45 * s, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = black ? 0.35 : 0.55;
  ctx.beginPath();
  ctx.ellipse(hx + 3 * s, hy + 1.2 * s, 0.9 * s, 0.55 * s, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * The year as a turntable of grass that keeps turning: snow in winter,
 * fresh green in spring, deep green in summer, gold in autumn, all swaying
 * in the wind. A golden stalk is planted on today, memories glow on the days
 * they happened, a heart marks the next meeting, and a black cat and a white
 * cat (the two of them) sit together in the field and play.
 */
export function SeasonWheel() {
  const { space, memories } = useSpace();
  const { dict } = useI18n();
  const now = useNow();
  const t = dict.seasons;
  const wrapRef = useRef<HTMLDivElement>(null);
  const underRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overRef = useRef<HTMLCanvasElement>(null);

  const today = now === null ? null : new Date(now);
  const todayDay = today ? dayOfYear(today) : 0;
  const todayKey = today ? today.toDateString() : "";

  const meeting = space.nextMeeting ? new Date(space.nextMeeting.at) : null;
  const meetingDay = meeting ? dayOfYear(meeting) : null;
  const daysToMeeting =
    meeting && today
      ? Math.round(
          (new Date(meeting.getFullYear(), meeting.getMonth(), meeting.getDate()).getTime() -
            new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
            DAY_MS,
        )
      : null;

  // Values the animation reads without restarting.
  const marksRef = useRef<{ memories: number[]; meeting: number | null }>({
    memories: [],
    meeting: null,
  });
  const seasonNamesRef = useRef(t.names);
  useEffect(() => {
    marksRef.current = {
      memories: memories.map((memory) => dayOfYear(parseLocalDate(memory.date))),
      meeting: daysToMeeting !== null && daysToMeeting >= 0 ? meetingDay : null,
    };
    seasonNamesRef.current = t.names;
  }, [memories, meetingDay, daysToMeeting, t.names]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const under = underRef.current;
    const glCanvas = canvasRef.current;
    const over = overRef.current;
    const underCtx = under?.getContext("2d");
    const ctx = over?.getContext("2d");
    if (!wrap || !under || !glCanvas || !over || !underCtx || !ctx || !todayKey) {
      return;
    }
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const grass = createGrassRenderer(glCanvas);

    let width = 0;
    let height = 0;
    let dpr = 1;
    let cx = 0;
    let cy = 0;
    let R = 0;
    // Every blade belongs to one day of the year and turns with the disc.
    let count = 0;
    let bladeR = new Float32Array(0);
    let bladeAngle = new Float32Array(0);
    let bladeHeight = new Float32Array(0);
    let bladeLean = new Float32Array(0);
    let bladePhase = new Float32Array(0);
    let bladeRGB = new Float32Array(0);

    const resize = () => {
      width = wrap.clientWidth;
      height = Math.round(width * 0.68);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      wrap.style.height = `${height}px`;
      for (const target of [under, glCanvas, over]) {
        target.width = Math.round(width * dpr);
        target.height = Math.round(height * dpr);
      }
      R = width * 0.45;
      cx = width / 2;
      cy = height * 0.47;

      // The still layer underneath: stars, the disc's side, the soil.
      const random = seeded(7);
      const c = underCtx;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, width, height);
      for (let i = 0; i < 140; i += 1) {
        c.fillStyle = `rgba(255,255,255,${0.15 + random() * 0.55})`;
        c.beginPath();
        c.arc(random() * width, random() * height, random() * 1.1 + 0.2, 0, TAU);
        c.fill();
      }
      const depth = R * 0.07;
      c.fillStyle = "#0b0c10";
      c.beginPath();
      c.ellipse(cx, cy + depth, R, R * TILT, 0, 0, Math.PI);
      c.lineTo(cx - R, cy);
      c.ellipse(cx, cy, R, R * TILT, 0, Math.PI, 0, true);
      c.closePath();
      c.fill();
      c.fillStyle = "#2a2213";
      c.beginPath();
      c.ellipse(cx, cy, R, R * TILT, 0, 0, TAU);
      c.fill();

      // Lots of grass where the GPU draws it; a lighter field otherwise.
      count = grass
        ? Math.round(Math.min(20000, R * R * 0.36))
        : Math.round(Math.min(2500, R * R * 0.05));
      bladeR = new Float32Array(count);
      bladeAngle = new Float32Array(count);
      bladeHeight = new Float32Array(count);
      bladeLean = new Float32Array(count);
      bladePhase = new Float32Array(count);
      bladeRGB = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        const r = Math.sqrt(HUB * HUB + random() * (1 - HUB * HUB)) * 0.985;
        const day = random() * 365;
        const g = grassAt(day);
        const shade = 0.78 + random() * 0.3;
        bladeR[i] = r;
        bladeAngle[i] = (day / 365) * TAU;
        bladeHeight[i] = g.height * (0.55 + random() * 0.7) * (R / 220);
        bladeLean[i] = (random() - 0.5) * 3;
        bladePhase[i] = random() * TAU;
        for (let k = 0; k < 3; k += 1) {
          bladeRGB[i * 3 + k] = Math.min(1, (g.color[k] / 255) * shade);
        }
      }
      grass?.setBlades({
        r: bladeR,
        angle: bladeAngle,
        height: bladeHeight,
        lean: bladeLean,
        phase: bladePhase,
        rgb: bladeRGB,
      });
    };

    const windAt = (x: number, y: number, phase: number, seconds: number) =>
      Math.sin(seconds * 2.1 - x * 0.02 + phase * 0.4) * 0.32 +
      Math.sin(seconds * 0.8 - x * 0.006 + y * 0.01) * 0.28;
    const rgbOf = (i: number) =>
      `rgb(${Math.round(bladeRGB[i * 3] * 255)},${Math.round(bladeRGB[i * 3 + 1] * 255)},${Math.round(bladeRGB[i * 3 + 2] * 255)})`;

    // Drifting particles; what they are depends on the season at the front.
    const random = seeded(99);
    const particles = Array.from({ length: 80 }, () => ({
      x: random(),
      y: random(),
      speed: 0.25 + random() * 0.6,
      size: 0.6 + random() * 1.4,
      wobble: random() * TAU,
    }));
    const particleColors = ["#ffc4dc", "#fff6a0", "#f0a24a", "#ffffff"];
    // Little hearts that float up when the cats nuzzle.
    const hearts: Array<{ born: number; dx: number }> = [];
    let lastCycle = -1;

    let frame = 0;
    let visible = true;
    let startedAt: number | null = null;

    const draw = (time: number) => {
      frame = 0;
      if (!visible) return;
      if (!reduceMotion) frame = requestAnimationFrame(draw);
      startedAt ??= time;
      const seconds = reduceMotion ? 0 : (time - startedAt) / 1000;

      // The day of the year currently at the front, nearest the viewer.
      const frontDay = mod(todayDay + (seconds / YEAR_SECONDS) * 365, 365);
      const turn = Math.PI / 2 - (frontDay / 365) * TAU;
      const at = (angle: number, r: number): [number, number] => [
        cx + Math.cos(angle) * r * R,
        cy + Math.sin(angle) * r * R * TILT,
      ];
      const angleOfDay = (day: number) => turn + (day / 365) * TAU;
      const frontSeason = seasonOf(monthOfDay(frontDay));
      const lineWidth = Math.max(1, R / 170);

      // Where the cats sit: front left, the field turning beneath them.
      const [catX, catY] = at(Math.PI / 2 + 0.55, 0.56);
      const s = R / 70;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Grass, swaying in a wind that rolls across the field.
      if (grass) {
        grass.draw({
          turn,
          seconds,
          cx,
          cy,
          R,
          width,
          height,
          bladeWidth: lineWidth * 0.9,
        });
      } else {
        ctx.lineCap = "round";
        ctx.lineWidth = lineWidth;
        for (let i = 0; i < count; i += 1) {
          const [x, y] = at(bladeAngle[i] + turn, bladeR[i]);
          const h = bladeHeight[i];
          ctx.strokeStyle = rgbOf(i);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + bladeLean[i] + windAt(x, y, bladePhase[i], seconds) * h, y - h);
          ctx.stroke();
        }
      }

      // Month ticks on the side of the disc.
      const depth = R * 0.07;
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 1.2;
      for (let month = 0; month < 12; month += 1) {
        const angle = angleOfDay(dayOfYear(new Date(2025, month, 1)));
        if (Math.sin(angle) <= 0.05) continue;
        const [x, y] = at(angle, 1);
        ctx.beginPath();
        ctx.moveTo(x, y + depth * 0.3);
        ctx.lineTo(x, y + depth * 0.85);
        ctx.stroke();
      }

      // The far side of the field falls a little into shadow.
      const shadeTop = cy - R * TILT - 16;
      const shade = ctx.createLinearGradient(0, shadeTop, 0, cy + R * TILT * 0.15);
      shade.addColorStop(0, "rgba(4,6,16,0.5)");
      shade.addColorStop(1, "rgba(4,6,16,0)");
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy - 8, R + 6, R * TILT + 14, 0, 0, TAU);
      ctx.clip();
      ctx.fillStyle = shade;
      ctx.fillRect(cx - R - 10, shadeTop, R * 2 + 20, R * TILT * 1.3);
      ctx.restore();

      // Month numbers just outside the rim.
      ctx.font = `600 ${Math.max(10, R / 17)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let month = 0; month < 12; month += 1) {
        const angle = angleOfDay(dayOfYear(new Date(2025, month, 15)));
        const [x, y] = at(angle, 1.1);
        ctx.fillStyle = `rgba(255,255,255,${0.3 + (0.5 * (Math.sin(angle) + 1)) / 2})`;
        ctx.fillText(String(month + 1), x, y + (Math.sin(angle) > 0 ? R * 0.06 : 0));
      }

      // The hub, with the season at the front written on it.
      ctx.fillStyle = "#050507";
      ctx.beginPath();
      ctx.ellipse(cx, cy + depth * 0.5, R * HUB, R * HUB * TILT, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#101116";
      ctx.beginPath();
      ctx.ellipse(cx, cy, R * HUB, R * HUB * TILT, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.lineWidth = 1;
      for (const ring of [0.55, 0.75, 0.92]) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, R * HUB * ring, R * HUB * ring * TILT, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.font = `700 ${Math.max(12, R * 0.085)}px ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.fillText(seasonNamesRef.current[frontSeason], cx, cy + 1);

      // Memories glow on their day; the next meeting is a heart; a golden
      // stalk is planted on today. All of them turn with the field.
      const { memories: memoryDays, meeting: meetDay } = marksRef.current;
      for (const day of memoryDays) {
        const [x, y] = at(angleOfDay(day), 0.86);
        const glow = ctx.createRadialGradient(x, y - 8, 0, x, y - 8, 11);
        glow.addColorStop(0, "rgba(255,255,255,0.95)");
        glow.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(x - 12, y - 20, 24, 24);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(x, y - 8, 2.2, 0, TAU);
        ctx.fill();
      }
      if (meetDay !== null) {
        const [x, y] = at(angleOfDay(meetDay), 0.86);
        const beat = 1 + Math.max(0, Math.sin(seconds * 5)) * 0.2;
        ctx.fillStyle = "#ff5a7a";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        heartPath(ctx, x, y - 16, 7 * beat);
        ctx.fill();
        ctx.stroke();
      }
      {
        const [x, y] = at(angleOfDay(todayDay), 0.9);
        const stalk = R * 0.17;
        const sway = Math.sin(seconds * 2) * 3;
        ctx.save();
        ctx.shadowColor = "rgba(255,214,120,0.85)";
        ctx.shadowBlur = 10;
        ctx.strokeStyle = "#f2d38a";
        ctx.lineWidth = Math.max(1.6, R / 120);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + sway * 0.3, y - stalk * 0.6, x + sway, y - stalk);
        ctx.stroke();
        ctx.fillStyle = "#f7dd9a";
        for (let k = 0; k < 7; k += 1) {
          const along = 0.62 + k * 0.06;
          ctx.beginPath();
          ctx.ellipse(
            x + sway * along + (k % 2 ? 2.6 : -2.6),
            y - stalk * along,
            2.2,
            3.6,
            k % 2 ? 0.55 : -0.55,
            0,
            TAU,
          );
          ctx.fill();
        }
        ctx.restore();
      }

      // The two cats, sitting close and playing: they lean in and nuzzle,
      // the white one hops, the black one bats at her with a paw.
      const cycle = mod(seconds, 5.5);
      const nuzzle = reduceMotion
        ? 1
        : ramp(cycle, 0.4, 1.1) * (1 - ramp(cycle, 2.5, 3.1));
      const hop = Math.sin(Math.PI * clamp01((cycle - 3.7) / 0.55)) * 4.5 * s;
      const paw = Math.sin(Math.PI * clamp01((cycle - 3.3) / 1.1));
      const breathe = 1 + Math.sin(seconds * 2.4) * 0.03;
      const cycleIndex = Math.floor(seconds / 5.5);
      if (!reduceMotion && cycle > 1.2 && cycleIndex !== lastCycle) {
        lastCycle = cycleIndex;
        hearts.push({ born: seconds, dx: -1 }, { born: seconds + 0.35, dx: 1 });
      }
      drawSittingCat(ctx, catX - 6.4 * s, catY, s, 1, true, {
        lean: -0.6 * s + nuzzle * 1.9 * s,
        hop: 0,
        paw,
        tail: Math.sin(seconds * 2.6),
        breathe,
        eyesClosed: nuzzle > 0.6,
        ear: Math.max(0, Math.sin(seconds * 3.1)) ** 8,
      });
      drawSittingCat(ctx, catX + 6.4 * s, catY, s, -1, false, {
        lean: -0.6 * s + nuzzle * 1.9 * s,
        hop,
        paw: 0,
        tail: Math.sin(seconds * 2.6 + 1.5),
        breathe: 2 - breathe,
        eyesClosed: nuzzle > 0.6,
        ear: Math.max(0, Math.sin(seconds * 2.3 + 1)) ** 8,
      });
      // A few blades of grass in front of their paws, so they sit in it.
      ctx.lineCap = "round";
      ctx.lineWidth = lineWidth;
      for (let i = 0; i < count; i += 1) {
        const angle = bladeAngle[i] + turn;
        const y = cy + Math.sin(angle) * bladeR[i] * R * TILT;
        if (y < catY - 1 || y > catY + 9) continue;
        const x = cx + Math.cos(angle) * bladeR[i] * R;
        if (Math.abs(x - catX) > 14 * s) continue;
        const h = bladeHeight[i];
        ctx.strokeStyle = rgbOf(i);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + bladeLean[i] + windAt(x, y, bladePhase[i], seconds) * h, y - h);
        ctx.stroke();
      }
      // Hearts rising from between them.
      for (let k = hearts.length - 1; k >= 0; k -= 1) {
        const age = seconds - hearts[k].born;
        if (age > 1.8) {
          hearts.splice(k, 1);
          continue;
        }
        if (age < 0) continue;
        ctx.globalAlpha = 1 - age / 1.8;
        ctx.fillStyle = "#ff7d97";
        heartPath(
          ctx,
          catX + hearts[k].dx * 2.5 * s + Math.sin(age * 5) * 1.5 * s,
          catY - 19 * s - age * 14 * s,
          (1.6 + age) * s,
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Snow, petals, fireflies or leaves for the season at the front.
      const color = particleColors[frontSeason];
      for (const p of particles) {
        const fall = frontSeason === 1 ? -0.2 : 1;
        const y = mod(p.y + seconds * 0.035 * p.speed * fall, 1);
        const x = p.x + Math.sin(seconds * 0.8 + p.wobble) * 0.012;
        ctx.globalAlpha =
          Math.sin(Math.PI * y) *
          (frontSeason === 1 ? 0.5 + 0.5 * Math.sin(seconds * 3 + p.wobble) : 0.85);
        ctx.fillStyle = color;
        ctx.beginPath();
        if (frontSeason === 0 || frontSeason === 2) {
          ctx.ellipse(x * width, y * height, p.size * 1.8, p.size, seconds + p.wobble, 0, TAU);
        } else {
          ctx.arc(x * width, y * height, p.size, 0, TAU);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (reduceMotion) draw(performance.now());
    });
    resizeObserver.observe(wrap);
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !frame) frame = requestAnimationFrame(draw);
    });
    visibilityObserver.observe(wrap);
    resize();

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      grass?.dispose();
    };
  }, [todayKey, todayDay]);

  const seasonNow = today ? seasonOf(today.getMonth()) : null;
  const seasonStart = today
    ? new Date(
        today.getMonth() < 2 ? today.getFullYear() - 1 : today.getFullYear(),
        (seasonOf(today.getMonth()) * 3 + 2) % 12,
        1,
      )
    : null;
  const dayInSeason =
    today && seasonStart
      ? Math.floor(
          (new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() -
            seasonStart.getTime()) /
            DAY_MS,
        ) + 1
      : null;
  const { a, b } = space.partners;

  return (
    <div className="overflow-hidden rounded-[2rem] bg-[radial-gradient(120%_90%_at_50%_0%,#1b2140,#07080d_70%)] text-white shadow-[0_30px_70px_-30px_rgb(10_20_50/0.7)] ring-1 ring-white/10">
      <div className="px-6 pt-6">
        <p className="text-sm font-semibold text-white/55">{t.title}</p>
        {seasonNow !== null && dayInSeason !== null && (
          <p className="mt-1 text-2xl font-bold tracking-tight">
            {fmt(t.dayOf, { season: t.names[seasonNow], n: dayInSeason })}
          </p>
        )}
      </div>
      {/* Three layers: still ground, grass (drawn on the GPU), and on top
          the hub, marks, cats and particles. */}
      <div
        ref={wrapRef}
        role="img"
        aria-label={t.title}
        className="relative w-full"
      >
        <canvas ref={underRef} className="absolute inset-0 size-full" />
        <canvas ref={canvasRef} className="absolute inset-0 size-full" />
        <canvas ref={overRef} className="absolute inset-0 size-full" />
      </div>
      <div className="flex flex-col gap-2 px-6 pb-6 text-sm font-medium text-white/70">
        {daysToMeeting !== null && daysToMeeting >= 0 && meeting && (
          <p className="text-base font-semibold text-white">
            {daysToMeeting === 0
              ? t.meetToday
              : fmt(t.meetIn, {
                  n: daysToMeeting,
                  season: t.names[seasonOf(meeting.getMonth())],
                })}
          </p>
        )}
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-white shadow-[0_0_6px_#fff]" />
            {t.legendMemory}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="text-[#ff5a7a]">♥</span>
            {t.legendMeet}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-0.5 rounded-full bg-[#f2d38a]" />
            {t.legendToday}
          </span>
        </p>
        <p className="text-xs text-white/50">
          {fmt(t.cats, { a: a.name || "A", b: b.name || "B" })}
        </p>
      </div>
    </div>
  );
}
