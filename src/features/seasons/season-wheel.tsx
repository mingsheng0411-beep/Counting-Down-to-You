"use client";

import { useEffect, useRef } from "react";

import { useSpace } from "@/features/space/space-context";
import { fmt } from "@/i18n/config";
import { useI18n } from "@/i18n/i18n-provider";
import { useNow } from "@/lib/use-now";

import { drawCuddlingCats } from "./cats";
import { createGrassRenderer } from "./grass-gl";

type Season = 0 | 1 | 2 | 3; // spring, summer, autumn, winter
type RGB = readonly [number, number, number];

const TAU = Math.PI * 2;
const DAY_MS = 86_400_000;
/** How flat the disc looks: the height of its ellipse over its width. */
const TILT = 0.5;
/** The hub in the middle, as a share of the disc's radius. */
const HUB = 0.19;
/** One sweep of the golden hand, turning the field into the next season. */
const CYCLE_SECONDS = 6;
/** The new season fades in over this much angle behind the hand. */
const SOFT_EDGE = 0.45;
/**
 * The kittens' picture, in kitten units around the spot they sit on: from
 * `left` to `-left` across, and from `top` above it to `bottom` below.
 */
const CATS_BOX = { left: -16, top: -26, bottom: 4 };

/** Grass colour (0 to 1) and blade height for each season. */
/** `ground` is how bright the surface under the grass is. */
const SEASONS: Array<{ color: RGB; height: number; ground: number }> = [
  { color: [0.47, 0.75, 0.3], height: 14, ground: 0.42 }, // spring: fresh green
  { color: [0.27, 0.56, 0.18], height: 18, ground: 0.42 }, // summer: deep green
  { color: [0.84, 0.58, 0.24], height: 19, ground: 0.45 }, // autumn: gold
  // winter: a flat field of snow, the grass buried under it
  { color: [0.9, 0.93, 0.98], height: 0.35, ground: 0.97 },
];

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const mod = (value: number, by: number) => ((value % by) + by) % by;

/** Meteorological seasons: spring is March to May, and so on. */
const seasonOf = (month: number): Season =>
  Math.floor(mod(month - 2, 12) / 3) as Season;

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

/**
 * The year as a turntable of grass. A golden wheat stalk sweeps round it
 * like a clock hand, and behind it the whole field turns into the next
 * season: fresh spring green, deep summer green, autumn gold, winter snow.
 * The grass sways in the wind, petals, seeds or snow drift past, and a
 * black cat and a white cat (the two of them) play together in the field.
 */
export function SeasonWheel() {
  const { space } = useSpace();
  const { dict } = useI18n();
  const now = useNow();
  const t = dict.seasons;
  const wrapRef = useRef<HTMLDivElement>(null);
  const underRef = useRef<HTMLCanvasElement>(null);
  const grassRef = useRef<HTMLCanvasElement>(null);
  const overRef = useRef<HTMLCanvasElement>(null);

  const today = now === null ? null : new Date(now);
  const seasonNow = today ? seasonOf(today.getMonth()) : null;

  const namesRef = useRef(t.names);
  useEffect(() => {
    namesRef.current = t.names;
  }, [t.names]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const under = underRef.current;
    const grassCanvas = grassRef.current;
    const over = overRef.current;
    const underCtx = under?.getContext("2d");
    const ctx = over?.getContext("2d");
    if (!wrap || !under || !grassCanvas || !over || !underCtx || !ctx) return;
    if (seasonNow === null) return;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const grass = createGrassRenderer(grassCanvas);
    // The kittens are drawn here first, then stood up in the field.
    const cats = document.createElement("canvas");
    const catsCtx = cats.getContext("2d");
    if (!catsCtx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let cx = 0;
    let cy = 0;
    let R = 0;
    let count = 0;
    let bladeR = new Float32Array(0);
    let bladeAngle = new Float32Array(0);
    let bladeHeight = new Float32Array(0);
    let bladeLean = new Float32Array(0);
    let bladePhase = new Float32Array(0);
    let bladeTint = new Float32Array(0);

    const at = (angle: number, r: number): [number, number] => [
      cx + Math.cos(angle) * r * R,
      cy + Math.sin(angle) * r * R * TILT,
    ];

    const resize = () => {
      width = wrap.clientWidth;
      height = Math.round(width * 0.62);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      wrap.style.height = `${height}px`;
      for (const target of [under, grassCanvas, over]) {
        target.width = Math.round(width * dpr);
        target.height = Math.round(height * dpr);
      }
      R = width * 0.46;
      cx = width / 2;
      cy = height * 0.5;
      const catSize = R / 130;
      cats.width = Math.round(-2 * CATS_BOX.left * catSize * dpr);
      cats.height = Math.round((CATS_BOX.bottom - CATS_BOX.top) * catSize * dpr);

      // The still layer underneath: stars, the disc's side with its
      // ticks, and the soil.
      const random = seeded(7);
      const c = underCtx;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, width, height);
      for (let i = 0; i < 160; i += 1) {
        c.fillStyle = `rgba(255,255,255,${0.15 + random() * 0.55})`;
        c.beginPath();
        c.arc(random() * width, random() * height, random() * 1.1 + 0.2, 0, TAU);
        c.fill();
      }
      const depth = R * 0.075;
      c.fillStyle = "#08090c";
      c.beginPath();
      c.ellipse(cx, cy + depth, R, R * TILT, 0, 0, Math.PI);
      c.lineTo(cx - R, cy);
      c.ellipse(cx, cy, R, R * TILT, 0, Math.PI, 0, true);
      c.closePath();
      c.fill();
      c.strokeStyle = "rgba(255,255,255,0.6)";
      c.lineWidth = 1.2;
      for (let k = 0; k < 72; k += 1) {
        const angle = (k / 72) * TAU;
        if (Math.sin(angle) <= 0.04) continue;
        const [x, y] = at(angle, 1);
        c.beginPath();
        c.moveTo(x, y + depth * 0.3);
        c.lineTo(x, y + depth * (k % 6 === 0 ? 0.9 : 0.65));
        c.stroke();
      }
      c.fillStyle = "#241c10";
      c.beginPath();
      c.ellipse(cx, cy, R, R * TILT, 0, 0, TAU);
      c.fill();

      // Dense grass where the GPU draws it; a lighter field otherwise.
      count = grass
        ? Math.round(Math.min(34000, R * R * 0.6))
        : Math.round(Math.min(2500, R * R * 0.05));
      bladeR = new Float32Array(count);
      bladeAngle = new Float32Array(count);
      bladeHeight = new Float32Array(count);
      bladeLean = new Float32Array(count);
      bladePhase = new Float32Array(count);
      bladeTint = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        bladeR[i] = Math.sqrt(HUB * HUB + random() * (1 - HUB * HUB)) * 0.985;
        bladeAngle[i] = random() * TAU;
        bladeHeight[i] = (0.55 + random() * 0.75) * (R / 220);
        bladeLean[i] = (random() - 0.5) * 3;
        bladePhase[i] = random() * TAU;
        const shade = 0.72 + random() * 0.38;
        const hue = (random() - 0.5) * 0.12;
        bladeTint[i * 3] = shade * (1 - hue);
        bladeTint[i * 3 + 1] = shade * (1 + hue);
        bladeTint[i * 3 + 2] = shade;
      }
      grass?.setBlades({
        r: bladeR,
        angle: bladeAngle,
        height: bladeHeight,
        lean: bladeLean,
        phase: bladePhase,
        tint: bladeTint,
      });
    };

    const windAt = (x: number, y: number, phase: number, seconds: number) =>
      Math.sin(seconds * 2.1 - x * 0.02 + phase * 0.4) * 0.3 +
      Math.sin(seconds * 0.75 - x * 0.007 + y * 0.012) * 0.3;

    /** A blade drawn on the 2D canvas, coloured by where the hand is. */
    const drawBlade = (
      i: number,
      seconds: number,
      from: (typeof SEASONS)[number],
      to: (typeof SEASONS)[number],
      start: number,
      sweep: number,
    ) => {
      const [x, y] = at(bladeAngle[i], bladeR[i]);
      const behind = sweep - mod(bladeAngle[i] - start, TAU);
      const mix = clamp01(behind / SOFT_EDGE);
      const h = bladeHeight[i] * (from.height + (to.height - from.height) * mix);
      const rgb = [0, 1, 2].map((k) =>
        Math.round(
          Math.min(1, (from.color[k] + (to.color[k] - from.color[k]) * mix) * bladeTint[i * 3 + k]) *
            255,
        ),
      );
      ctx.strokeStyle = `rgb(${rgb.join(",")})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + bladeLean[i] + windAt(x, y, bladePhase[i], seconds) * h, y - h);
      ctx.stroke();
    };

    // Drifting particles, by season: petals, fluff, seeds on the wind, snow.
    const random = seeded(99);
    const particles = Array.from({ length: 220 }, () => ({
      x: random(),
      y: random(),
      speed: 0.4 + random() * 0.9,
      size: 0.5 + random() * 1.4,
      wobble: random() * TAU,
      pink: random() < 0.35,
    }));
    const drift: Array<[dx: number, dy: number, count: number]> = [
      [0.014, 0.006, 110], // spring
      [0.008, -0.004, 120], // summer
      [-0.075, -0.025, 170], // autumn: seeds streaming off on the wind
      [0.006, 0.05, 220], // winter: falling snow
    ];
    const drawParticles = (season: Season, seconds: number, weight: number) => {
      if (weight <= 0.01) return;
      const [dx, dy, amount] = drift[season];
      for (let k = 0; k < amount; k += 1) {
        const p = particles[k];
        const x = mod(p.x + seconds * dx * p.speed + Math.sin(seconds * 0.9 + p.wobble) * 0.01, 1);
        const y = mod(p.y + seconds * dy * p.speed + Math.sin(seconds * 1.3 + p.wobble) * 0.008, 1);
        const edge = Math.sin(Math.PI * x) * Math.sin(Math.PI * y);
        let alpha = edge * weight;
        if (season === 1) alpha *= 0.45 + 0.55 * Math.abs(Math.sin(seconds * 2.5 + p.wobble));
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.beginPath();
        if (season === 0) {
          ctx.fillStyle = p.pink ? "#ffc8dc" : "#fff8fb";
          ctx.ellipse(x * width, y * height, p.size * 1.7, p.size, seconds + p.wobble, 0, TAU);
        } else if (season === 1) {
          ctx.fillStyle = k % 7 === 0 ? "#fff3a0" : "#ffffff";
          ctx.arc(x * width, y * height, p.size * (k % 7 === 0 ? 1.3 : 0.7), 0, TAU);
        } else if (season === 2) {
          ctx.fillStyle = p.pink ? "#ffe3a6" : "#f4cf86";
          ctx.ellipse(x * width, y * height, p.size * 2.2, p.size * 0.7, -0.3, 0, TAU);
        } else {
          ctx.fillStyle = "#ffffff";
          ctx.arc(x * width, y * height, p.size * 1.1, 0, TAU);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    // Little hearts that float up when the cats tumble together.
    const hearts: Array<{ born: number; dx: number }> = [];
    let heartRound = -1;

    let frame = 0;
    let visible = true;
    let startedAt: number | null = null;

    const draw = (time: number) => {
      frame = 0;
      if (!visible) return;
      if (!reduceMotion) frame = requestAnimationFrame(draw);
      startedAt ??= time;
      const seconds = reduceMotion ? 0 : (time - startedAt) / 1000;

      // Which seasons the hand is between, and how far round it is. Each
      // sweep goes a little past a full turn so the soft edge finishes;
      // the next sweep starts where the hand already is.
      const cycle = Math.floor(seconds / CYCLE_SECONDS);
      const progress = (seconds - cycle * CYCLE_SECONDS) / CYCLE_SECONDS;
      const fromSeason = ((seasonNow + cycle) % 4) as Season;
      const toSeason = ((seasonNow + cycle + 1) % 4) as Season;
      const from = SEASONS[fromSeason];
      const to = SEASONS[toSeason];
      const turn = TAU + SOFT_EDGE;
      const start = mod(-Math.PI / 2 + cycle * SOFT_EDGE, TAU);
      const sweep = reduceMotion ? turn : progress * turn;
      const handAngle = start + sweep;
      const lineWidth = Math.max(1, R / 160);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // The two kittens, front and centre, leaning on each other.
      const s = R / 130;
      const [playX, playY] = at(Math.PI / 2 - 0.12, 0.76);
      const catsBox = {
        x: playX + CATS_BOX.left * s,
        y: playY + CATS_BOX.top * s,
        width: -2 * CATS_BOX.left * s,
        height: (CATS_BOX.bottom - CATS_BOX.top) * s,
      };
      catsCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      catsCtx.clearRect(0, 0, catsBox.width, catsBox.height);
      const { nuzzling, nuzzle } = drawCuddlingCats(
        catsCtx,
        playX - catsBox.x,
        playY - catsBox.y,
        s,
        reduceMotion ? 0 : seconds,
      );

      // Grass, swaying in a wind that rolls across the field, with the
      // kittens sitting in it: blades in front of them hide their bodies.
      if (grass) {
        grass.draw({
          seconds,
          cx,
          cy,
          R,
          tilt: TILT,
          width,
          height,
          bladeWidth: lineWidth * 1.5,
          from: from.color,
          to: to.color,
          fromHeight: from.height,
          fromGround: from.ground,
          toGround: to.ground,
          fromSnow: from === SEASONS[3] ? 1 : 0,
          toSnow: to === SEASONS[3] ? 1 : 0,
          toHeight: to.height,
          start,
          sweep,
          sprite: { image: cats, ...catsBox, groundY: playY },
        });
      } else {
        ctx.lineCap = "round";
        ctx.lineWidth = lineWidth;
        for (let i = 0; i < count; i += 1) drawBlade(i, seconds, from, to, start, sweep);
      }

      // The far side of the field falls a little into shadow.
      const shadeTop = cy - R * TILT - 18;
      const shade = ctx.createLinearGradient(0, shadeTop, 0, cy + R * TILT * 0.1);
      shade.addColorStop(0, "rgba(4,6,16,0.38)");
      shade.addColorStop(1, "rgba(4,6,16,0)");
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy - 8, R + 6, R * TILT + 16, 0, 0, TAU);
      ctx.clip();
      ctx.fillStyle = shade;
      ctx.fillRect(cx - R - 10, shadeTop, R * 2 + 20, R * TILT * 1.3);
      ctx.restore();

      // The golden wheat stalk, lying on the field like a clock hand.
      {
        const [x0, y0] = at(handAngle, HUB * 1.08);
        const [x1, y1] = at(handAngle, 1.15);
        const length = Math.hypot(x1 - x0, y1 - y0);
        const ux = (x1 - x0) / length;
        const uy = (y1 - y0) / length;
        const along = (k: number): [number, number] => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
        const stalkWidth = Math.max(2, R / 85);
        ctx.save();
        ctx.lineCap = "round";
        ctx.strokeStyle = "rgba(0,0,0,0.28)";
        ctx.lineWidth = stalkWidth * 1.6;
        ctx.beginPath();
        ctx.moveTo(x0 + 2, y0 + 3);
        ctx.lineTo(x1 + 2, y1 + 3);
        ctx.stroke();
        ctx.shadowColor = "rgba(255,220,140,0.75)";
        ctx.shadowBlur = 12;
        ctx.strokeStyle = "#ecd58f";
        ctx.lineWidth = stalkWidth;
        const [ex, ey] = along(0.84);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        // The ear: a plump head of grains with fine awns.
        const angle = Math.atan2(uy, ux);
        const earLength = length * 0.17;
        const earWidth = Math.max(4, R * 0.028);
        ctx.fillStyle = "#f2d98e";
        ctx.beginPath();
        const [mx, my] = along(0.915);
        ctx.ellipse(mx, my, earLength / 2, earWidth, angle, 0, TAU);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(170,130,50,0.55)";
        ctx.lineWidth = 1;
        for (let k = 0; k < 9; k += 1) {
          const [gx, gy] = along(0.84 + k * 0.017);
          const side = k % 2 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(gx - uy * side * earWidth * 0.2, gy + ux * side * earWidth * 0.2);
          ctx.lineTo(gx - uy * side * earWidth * 0.9 + ux * 4, gy + ux * side * earWidth * 0.9 + uy * 4);
          ctx.stroke();
          ctx.strokeStyle = "rgba(245,225,160,0.7)";
          ctx.beginPath();
          ctx.moveTo(gx - uy * side * earWidth, gy + ux * side * earWidth);
          ctx.lineTo(gx - uy * side * earWidth * 1.9 + ux * 6, gy + ux * side * earWidth * 1.9 + uy * 6);
          ctx.stroke();
          ctx.strokeStyle = "rgba(170,130,50,0.55)";
        }
        ctx.restore();
      }
      // Where the hand lies on the field behind the kittens, they hide it.
      if (grass) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(catsBox.x, catsBox.y, catsBox.width, playY - catsBox.y);
        ctx.clip();
        ctx.globalCompositeOperation = "destination-out";
        ctx.drawImage(cats, catsBox.x, catsBox.y, catsBox.width, catsBox.height);
        ctx.restore();
      }

      // The hub: a dark well with a pale rim, like the middle of a record.
      {
        const depth = R * 0.03;
        ctx.fillStyle = "#cdbf94";
        ctx.beginPath();
        ctx.ellipse(cx, cy, R * HUB * 1.1, R * HUB * 1.1 * TILT, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#040405";
        ctx.beginPath();
        ctx.ellipse(cx, cy + depth * 0.4, R * HUB, R * HUB * TILT, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy + depth, R * HUB * 0.62, R * HUB * 0.62 * TILT, 0, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.88)";
        ctx.font = `700 ${Math.max(12, R * 0.08)}px ui-sans-serif, system-ui, "PingFang SC", "Microsoft YaHei", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(namesRef.current[toSeason], cx, cy + depth);
      }

      // Without WebGL the kittens go on top, with a few blades in front.
      if (!grass) {
        ctx.drawImage(cats, catsBox.x, catsBox.y, catsBox.width, catsBox.height);
        ctx.lineCap = "round";
        ctx.lineWidth = lineWidth;
        for (let i = 0; i < count; i += 1) {
          const y = cy + Math.sin(bladeAngle[i]) * bladeR[i] * R * TILT;
          if (y < playY - 1 || y > playY + 8) continue;
          const x = cx + Math.cos(bladeAngle[i]) * bladeR[i] * R;
          if (Math.abs(x - playX) > 15 * s) continue;
          drawBlade(i, seconds, from, to, start, sweep);
        }
      }
      if (nuzzling && nuzzle !== heartRound) {
        heartRound = nuzzle;
        hearts.push({ born: seconds, dx: -1 }, { born: seconds + 0.3, dx: 1 });
      }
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
          playX + hearts[k].dx * 2.5 * s + Math.sin(age * 5) * 1.5 * s,
          playY - 24 * s - age * 14 * s,
          (1.6 + age) * s,
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Particles cross-fade from the old season to the new one.
      const blend = clamp01(progress / 0.25);
      drawParticles(fromSeason, seconds, 1 - blend);
      drawParticles(toSeason, seconds, blend);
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
  }, [seasonNow]);

  const meeting = space.nextMeeting ? new Date(space.nextMeeting.at) : null;
  const daysToMeeting =
    meeting && today
      ? Math.round(
          (new Date(meeting.getFullYear(), meeting.getMonth(), meeting.getDate()).getTime() -
            new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
            DAY_MS,
        )
      : null;
  const seasonStart =
    today && seasonNow !== null
      ? new Date(
          today.getMonth() < 2 ? today.getFullYear() - 1 : today.getFullYear(),
          (seasonNow * 3 + 2) % 12,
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
          the hand, the hub, the cats and the particles. */}
      <div
        ref={wrapRef}
        role="img"
        aria-label={t.title}
        className="relative w-full"
      >
        <canvas ref={underRef} className="absolute inset-0 size-full" />
        <canvas ref={grassRef} className="absolute inset-0 size-full" />
        <canvas ref={overRef} className="absolute inset-0 size-full" />
      </div>
      <div className="flex flex-col gap-1.5 px-6 pb-6 text-sm font-medium text-white/70">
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
        <p className="text-xs text-white/50">
          {fmt(t.cats, { a: a.name || "A", b: b.name || "B" })}
        </p>
      </div>
    </div>
  );
}
