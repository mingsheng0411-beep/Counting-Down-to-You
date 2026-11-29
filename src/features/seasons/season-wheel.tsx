"use client";

import { useEffect, useRef } from "react";

import { parseLocalDate } from "@/domain/time";
import { useSpace } from "@/features/space/space-context";
import { fmt } from "@/i18n/config";
import { useI18n } from "@/i18n/i18n-provider";
import { useNow } from "@/lib/use-now";

type RGB = [number, number, number];
type Season = 0 | 1 | 2 | 3; // spring, summer, autumn, winter

const TAU = Math.PI * 2;
const DAY_MS = 86_400_000;
/** How flat the disc looks: the height of its ellipse over its width. */
const TILT = 0.5;
/** The hub in the middle, as a share of the disc's radius. */
const HUB = 0.2;

/** Colour of the grass through the year, keyed at the middle of a month. */
const seasonKeys: Array<[month: number, color: RGB, height: number]> = [
  [0.5, [236, 242, 250], 2.6], // January: snow
  [3.5, [128, 202, 104], 5.5], // April: fresh spring green
  [6.5, [58, 142, 58], 7], // July: deep summer green
  [9.5, [214, 160, 64], 8], // October: golden autumn
];

const smooth = (t: number) => t * t * (3 - 2 * t);
const mod = (value: number, by: number) => ((value % by) + by) % by;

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
      const t = smooth(Math.min(1, Math.max(0, (into / span - 0.35) / 0.65)));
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
  (Math.floor(mod(month - 2, 12) / 3) as Season);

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

function drawCat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  facing: 1 | -1,
  black: boolean,
  step: number,
) {
  const s = size;
  ctx.save();
  // Shadow on the grass.
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(x, y, 8 * s, 2.4 * s, 0, 0, TAU);
  ctx.fill();

  ctx.translate(x, y - Math.abs(Math.sin(step)) * 1.2 * s);
  ctx.scale(facing, 1);
  const fill = black ? "#15161c" : "#fbfbf8";
  const line = black ? "#000000" : "#2a2b33";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Legs, swinging as it walks.
  ctx.strokeStyle = fill;
  ctx.lineWidth = 1.9 * s;
  for (const [hip, phase] of [[-4.5, 0], [-3, Math.PI], [3.5, Math.PI], [5, 0]] as const) {
    const swing = Math.sin(step + phase) * 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(hip * s, -5 * s);
    ctx.lineTo(hip * s + swing, -0.4 * s);
    ctx.stroke();
  }

  // Tail.
  ctx.strokeStyle = fill;
  ctx.lineWidth = 1.8 * s;
  ctx.beginPath();
  ctx.moveTo(-6.5 * s, -7.5 * s);
  ctx.quadraticCurveTo(
    -11 * s,
    -9 * s,
    -10 * s + Math.sin(step * 0.5) * 1.5 * s,
    -14.5 * s,
  );
  ctx.stroke();

  // Body, head and ears.
  ctx.fillStyle = fill;
  ctx.strokeStyle = line;
  ctx.lineWidth = black ? 0.6 : 0.9;
  ctx.beginPath();
  ctx.ellipse(0, -7.2 * s, 7 * s, 3.6 * s, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(6.6 * s, -10.6 * s, 3.4 * s, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(4.4 * s, -12.8 * s);
  ctx.lineTo(4.9 * s, -16.2 * s);
  ctx.lineTo(6.8 * s, -13.8 * s);
  ctx.moveTo(7.2 * s, -13.8 * s);
  ctx.lineTo(9.1 * s, -16 * s);
  ctx.lineTo(9.6 * s, -12.4 * s);
  ctx.fill();
  ctx.stroke();

  // Eyes.
  ctx.fillStyle = black ? "#ffd23f" : "#2a2b33";
  ctx.beginPath();
  ctx.arc(8.3 * s, -11 * s, 0.65 * s, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * The year as a turntable of grass: snow in winter, fresh green in spring,
 * deep green in summer, gold in autumn. A golden stalk points at today,
 * memories glow on the days they happened, a heart marks the next meeting,
 * and a black cat and a white cat (the two of them) wander across it.
 */
export function SeasonWheel() {
  const { space, memories } = useSpace();
  const { dict } = useI18n();
  const now = useNow();
  const t = dict.seasons;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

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
  useEffect(() => {
    marksRef.current = {
      memories: memories.map((memory) => dayOfYear(parseLocalDate(memory.date))),
      meeting: daysToMeeting !== null && daysToMeeting >= 0 ? meetingDay : null,
    };
  }, [memories, meetingDay, daysToMeeting]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx || !todayKey) return;

    const base = document.createElement("canvas");
    const baseCtx = base.getContext("2d");
    if (!baseCtx) return;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const season = seasonOf(new Date(todayKey).getMonth());

    let width = 0;
    let height = 0;
    let dpr = 1;
    let cx = 0;
    let cy = 0;
    let R = 0;
    /** Today sits at the front of the disc, nearest the viewer. */
    const angleOf = (day: number) => Math.PI / 2 + ((day - todayDay) / 365) * TAU;
    const at = (angle: number, r: number): [number, number] => [
      cx + Math.cos(angle) * r * R,
      cy + Math.sin(angle) * r * R * TILT,
    ];

    /** Everything that stays still: stars, the disc's side, grass, hub. */
    const paintBase = () => {
      const c = baseCtx;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, width, height);
      const random = seeded(7);

      for (let i = 0; i < 140; i += 1) {
        c.fillStyle = `rgba(255,255,255,${0.15 + random() * 0.55})`;
        c.beginPath();
        c.arc(random() * width, random() * height, random() * 1.1 + 0.2, 0, TAU);
        c.fill();
      }

      // The side of the disc, with a tick for every month.
      const depth = R * 0.07;
      c.fillStyle = "#0b0c10";
      c.beginPath();
      c.ellipse(cx, cy + depth, R, R * TILT, 0, 0, Math.PI);
      c.lineTo(cx - R, cy);
      c.ellipse(cx, cy, R, R * TILT, 0, Math.PI, 0, true);
      c.closePath();
      c.fill();
      c.strokeStyle = "rgba(255,255,255,0.55)";
      c.lineWidth = 1.2;
      for (let month = 0; month < 12; month += 1) {
        const startDay = dayOfYear(new Date(2025, month, 1));
        const angle = angleOf(startDay);
        if (Math.sin(angle) <= 0.05) continue;
        const [x, y] = at(angle, 1);
        c.beginPath();
        c.moveTo(x, y + depth * 0.25);
        c.lineTo(x, y + depth * 0.8);
        c.stroke();
      }

      // Soil, then the grass, back to front.
      c.fillStyle = "#2c2414";
      c.beginPath();
      c.ellipse(cx, cy, R, R * TILT, 0, 0, TAU);
      c.fill();

      const blades: Array<[x: number, y: number, h: number, color: string, lean: number]> = [];
      const count = Math.round(Math.min(14000, R * R * 0.32));
      for (let i = 0; i < count; i += 1) {
        const r = Math.sqrt(HUB * HUB + random() * (1 - HUB * HUB)) * 0.985;
        const angle = random() * TAU;
        // Which day this spot belongs to.
        const day = mod(todayDay + ((angle - Math.PI / 2) / TAU) * 365, 365);
        const grass = grassAt(day);
        const shade = 0.78 + random() * 0.32;
        const near = 0.75 + 0.25 * Math.sin(angle) * r; // nearer looks lighter
        const [red, green, blue] = grass.color.map((v) =>
          Math.min(255, Math.round(v * shade * near)),
        );
        const [x, y] = at(angle, r);
        blades.push([
          x,
          y,
          grass.height * (0.6 + random() * 0.6) * (R / 200) * (0.8 + 0.25 * Math.sin(angle)),
          `rgb(${red},${green},${blue})`,
          (random() - 0.5) * 2.2,
        ]);
      }
      blades.sort((p, q) => p[1] - q[1]);
      c.lineCap = "round";
      c.lineWidth = Math.max(0.9, R / 190);
      for (const [x, y, h, color, lean] of blades) {
        c.strokeStyle = color;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + lean, y - h);
        c.stroke();
      }

      // Month numbers just outside the rim.
      c.font = `600 ${Math.max(10, R / 17)}px ui-sans-serif, system-ui, sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      for (let month = 0; month < 12; month += 1) {
        const mid = dayOfYear(new Date(2025, month, 15));
        const angle = angleOf(mid);
        const [x, y] = at(angle, 1.1);
        c.fillStyle = `rgba(255,255,255,${0.35 + 0.45 * (Math.sin(angle) + 1) / 2})`;
        c.fillText(String(month + 1), x, y + (Math.sin(angle) > 0 ? R * 0.06 : 0));
      }

      // The hub, like the middle of a record.
      const [hx, hy] = [cx, cy];
      c.fillStyle = "#050507";
      c.beginPath();
      c.ellipse(hx, hy + depth * 0.5, R * HUB, R * HUB * TILT, 0, 0, TAU);
      c.fill();
      c.fillStyle = "#101116";
      c.beginPath();
      c.ellipse(hx, hy, R * HUB, R * HUB * TILT, 0, 0, TAU);
      c.fill();
      c.strokeStyle = "rgba(255,255,255,0.12)";
      c.lineWidth = 1;
      for (const ring of [0.55, 0.75, 0.92]) {
        c.beginPath();
        c.ellipse(hx, hy, R * HUB * ring, R * HUB * ring * TILT, 0, 0, TAU);
        c.stroke();
      }
    };

    const resize = () => {
      width = wrap.clientWidth;
      height = Math.round(width * 0.68);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const target of [canvas, base]) {
        target.width = Math.round(width * dpr);
        target.height = Math.round(height * dpr);
      }
      canvas.style.height = `${height}px`;
      R = width * 0.45;
      cx = width / 2;
      cy = height * 0.47;
      paintBase();
    };

    // Seasonal particles drifting over the disc.
    const random = seeded(99);
    const particles = Array.from({ length: 70 }, () => ({
      x: random(),
      y: random(),
      speed: 0.25 + random() * 0.6,
      size: 0.6 + random() * 1.4,
      wobble: random() * TAU,
    }));
    const particleColor = ["#ffc4dc", "#fff6a0", "#f0a24a", "#ffffff"][season];

    let frame = 0;
    let visible = true;
    const draw = (time: number) => {
      frame = 0;
      if (!visible) return;
      if (!reduceMotion) frame = requestAnimationFrame(draw);
      const seconds = reduceMotion ? 0 : time / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(base, 0, 0, width, height);

      // Memories glow on their day; the next meeting is a heart.
      const { memories: memoryDays, meeting: meetDay } = marksRef.current;
      for (const day of memoryDays) {
        const [x, y] = at(angleOf(day), 0.86);
        const glow = ctx.createRadialGradient(x, y - 4, 0, x, y - 4, 9);
        glow.addColorStop(0, "rgba(255,255,255,0.95)");
        glow.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(x - 10, y - 14, 20, 20);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(x, y - 4, 2.1, 0, TAU);
        ctx.fill();
      }
      if (meetDay !== null) {
        const [x, y] = at(angleOf(meetDay), 0.86);
        const beat = 1 + Math.max(0, Math.sin(seconds * 5)) * 0.18;
        ctx.save();
        ctx.translate(x, y - 12);
        ctx.scale(beat, beat);
        ctx.fillStyle = "#ff5a7a";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 5);
        ctx.bezierCurveTo(-9, -2, -5, -9, 0, -4);
        ctx.bezierCurveTo(5, -9, 9, -2, 0, 5);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // The golden stalk from the hub to today.
      const [fromX, fromY] = at(Math.PI / 2, HUB);
      const [toX, toY] = at(Math.PI / 2, 0.99);
      ctx.save();
      ctx.shadowColor = "rgba(255,214,120,0.8)";
      ctx.shadowBlur = 10;
      ctx.strokeStyle = "#f2d38a";
      ctx.lineWidth = Math.max(2, R / 90);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(toX, toY - 4);
      ctx.stroke();
      ctx.fillStyle = "#f7dd9a";
      for (let i = 0; i < 6; i += 1) {
        ctx.beginPath();
        ctx.ellipse(toX + (i % 2 ? 3 : -3), toY - 8 - i * 4, 2.6, 4, i % 2 ? 0.5 : -0.5, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      // Two cats wander round, the white one trailing the black one.
      const lap = seconds * (TAU / 46);
      const gap = 0.42 + Math.sin(seconds * 0.35) * 0.22;
      const cats = [
        { angle: lap, black: true },
        { angle: lap - gap, black: false },
      ]
        .map((cat) => {
          const radius = 0.6 + Math.sin(cat.angle * 2) * 0.05;
          const [x, y] = at(cat.angle, radius);
          const [ax, ay] = at(cat.angle + 0.05, radius);
          return { ...cat, x, y, facing: (ax >= x ? 1 : -1) as 1 | -1, depth: ay };
        })
        .sort((p, q) => p.depth - q.depth);
      for (const cat of cats) {
        const size = (R / 95) * (0.8 + 0.25 * Math.sin(cat.angle));
        drawCat(ctx, cat.x, cat.y, size, cat.facing, cat.black, seconds * 9);
      }

      // Snow, petals, fireflies or leaves, depending on the season today.
      for (const p of particles) {
        const fall = season === 1 ? -0.2 : 1;
        const y = mod(p.y + seconds * 0.035 * p.speed * fall, 1);
        const x = p.x + Math.sin(seconds * 0.8 + p.wobble) * 0.012;
        ctx.globalAlpha = Math.sin(Math.PI * y) * (season === 1 ? 0.5 + 0.5 * Math.sin(seconds * 3 + p.wobble) : 0.85);
        ctx.fillStyle = particleColor;
        ctx.beginPath();
        if (season === 0 || season === 2) {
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
      if (reduceMotion) draw(0);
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
    };
  }, [todayKey, todayDay]);

  const seasonNow = today ? seasonOf(today.getMonth()) : null;
  const seasonStart = today
    ? new Date(
        today.getMonth() < 2 ? today.getFullYear() - 1 : today.getFullYear(),
        ((seasonOf(today.getMonth()) * 3 + 2) % 12),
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
      <div ref={wrapRef} className="w-full">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={t.title}
          className="block w-full"
        />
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
