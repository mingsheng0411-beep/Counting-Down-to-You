"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import type { Plan } from "@/domain/types";
import { useSpace } from "@/features/space/space-context";
import { fmt } from "@/i18n/config";
import { useI18n } from "@/i18n/i18n-provider";
import { cx } from "@/lib/cx";
import { useNow } from "@/lib/use-now";

const ymd = (date: Date) =>
  `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;

/**
 * A Google Calendar "new event" link for a plan. When the next meeting is
 * still ahead, the event is put on that day, as something to do together
 * then; otherwise Google Calendar picks the day and they choose.
 */
function calendarLink(
  title: string,
  details: string,
  meeting: { at: string; placeName: string } | null,
  now: number | null,
) {
  const params = new URLSearchParams({ action: "TEMPLATE", text: title, details });
  const day = meeting ? new Date(meeting.at) : null;
  if (day && now !== null && day.getTime() > now) {
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    params.set("dates", `${ymd(day)}/${ymd(next)}`);
    if (meeting?.placeName) params.set("location", meeting.placeName);
  }
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** A Ctrip (携程) travel-guide search for a plan, in the meeting city if known. */
function ctripLink(title: string, place: string | undefined) {
  const keyword = [place, title].filter(Boolean).join(" ");
  return `https://you.ctrip.com/globalsearch/?keyword=${encodeURIComponent(keyword)}`;
}

/**
 * Things the two of them want to do together: add one, tick it off when it
 * is done, remove it if plans change.
 */
export function PlansSection() {
  const { space, updateSpace } = useSpace();
  const { dict } = useI18n();
  const now = useNow();
  const t = dict.plans;
  const plans = space.plans ?? [];
  const [text, setText] = useState("");
  const [failed, setFailed] = useState(false);

  const save = async (next: Plan[]) => {
    setFailed(false);
    try {
      await updateSpace({ plans: next });
    } catch {
      setFailed(true);
    }
  };

  const add = (event: FormEvent) => {
    event.preventDefault();
    const title = text.trim();
    if (!title) return;
    setText("");
    void save([
      ...plans,
      {
        id: crypto.randomUUID(),
        title,
        done: false,
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  const toggle = (id: string) =>
    void save(
      plans.map((plan) => (plan.id === id ? { ...plan, done: !plan.done } : plan)),
    );

  const remove = (id: string) =>
    void save(plans.filter((plan) => plan.id !== id));

  const doneCount = plans.filter((plan) => plan.done).length;
  const details = fmt(t.calendarDetails, {
    a: space.partners.a.name || "A",
    b: space.partners.b.name || "B",
  });

  return (
    <section className="@container min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        {/* Sized to the column, so the title stays on one line. */}
        <h2 className="text-[min(3.75rem,9.2cqw)] font-bold tracking-[-0.03em]">
          {t.title}
        </h2>
        {plans.length > 0 && (
          <p className="rounded-full bg-sea/70 px-3.5 py-1.5 text-sm font-bold tabular-nums">
            {fmt(t.done, { done: doneCount, total: plans.length })}
          </p>
        )}
      </div>

      <div className="glass mt-10 rounded-[1.75rem] p-3 sm:p-4">
        <form onSubmit={add} className="flex gap-2">
          <input
            aria-label={t.inputLabel}
            maxLength={80}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={t.placeholder}
            className={inputClass}
          />
          <Button type="submit" disabled={!text.trim()} className="shrink-0">
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
            {t.add}
          </Button>
        </form>

        {failed && (
          <p role="alert" className="px-2 pt-3 text-sm font-medium text-red-600">
            {dict.common.saveFailed}
          </p>
        )}

        {plans.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-2xl font-bold tracking-tight text-faint">
              {t.empty}
            </p>
            <p className="mt-2 text-mute">{t.emptySub}</p>
          </div>
        ) : (
          <ul className="mt-3 flex flex-col gap-1">
            {plans.map((plan) => (
              <li
                key={plan.id}
                className="group flex items-center gap-3 rounded-2xl px-2 py-2 transition hover:bg-white/60 sm:px-3"
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={plan.done}
                  aria-label={plan.title}
                  onClick={() => toggle(plan.id)}
                  className={cx(
                    "grid size-7 shrink-0 place-items-center rounded-full border-2 transition",
                    plan.done
                      ? "border-ink bg-ink text-white"
                      : "border-ink/25 bg-white/70 text-transparent hover:border-ink/60",
                  )}
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </button>
                <span
                  className={cx(
                    "min-w-0 flex-1 text-lg font-semibold break-words",
                    plan.done && "text-faint line-through decoration-2",
                  )}
                >
                  {plan.title}
                </span>
                {!plan.done && (
                  <a
                    href={ctripLink(plan.title, space.nextMeeting?.placeName)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t.ctripHint}
                    aria-label={`${t.ctrip}: ${plan.title}`}
                    className="flex shrink-0 items-center gap-1.5 rounded-full bg-sea/60 px-3 py-1.5 text-sm font-bold text-ink transition hover:bg-sea"
                  >
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <rect x="3.5" y="7" width="17" height="13" rx="3" />
                      <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3.5 12.5h17" />
                    </svg>
                    <span className="@max-xl:hidden">{t.ctrip}</span>
                  </a>
                )}
                {!plan.done && (
                  <a
                    href={calendarLink(plan.title, details, space.nextMeeting, now)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t.calendarHint}
                    aria-label={`${t.calendar}: ${plan.title}`}
                    className="flex shrink-0 items-center gap-1.5 rounded-full bg-sea/60 px-3 py-1.5 text-sm font-bold text-ink transition hover:bg-sea"
                  >
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
                      <path d="M3.5 10h17M8 3v4M16 3v4M12 13v4.5M9.75 15.25h4.5" />
                    </svg>
                    <span className="@max-xl:hidden">{t.calendar}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => remove(plan.id)}
                  aria-label={t.remove}
                  title={t.remove}
                  className="grid size-8 shrink-0 place-items-center rounded-full text-faint opacity-0 transition group-hover:opacity-100 hover:bg-ink/5 hover:text-ink focus-visible:opacity-100 max-sm:opacity-100"
                >
                  <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
