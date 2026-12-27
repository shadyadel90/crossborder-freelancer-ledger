
/** What a date needs from a rule. The rule files and the first packs both have it. */
export interface DateRule { readonly id: string; readonly month: number; readonly day: number; readonly yearOffset: 0 | 1 | 2; readonly weekend: "keep" | "next-weekday" }
type DayOff = { readonly month: number } & ({ readonly day: number } | { readonly weekday: number; readonly nth: number });
interface Zoned { readonly timeZone: string }
interface YearStart { readonly taxYearStart: { readonly month: number; readonly day: number } }
interface Dated<D extends DateRule> extends Zoned, YearStart { readonly deadlines: readonly D[]; readonly holidays?: readonly DayOff[] }

/** A calendar date with no time and no zone: YYYY-MM-DD. */
export type IsoDate = string;

export interface Deadline<D extends DateRule = DateRule> {
  readonly rule: D;
  readonly taxYear: number;
  readonly date: IsoDate;
  readonly movedFrom: IsoDate | null;
  /** The instant the day ends in the pack's time zone, in UTC. */
  readonly endsAt: string;
}

export function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** The instant when a wall clock in `timeZone` shows this date and time. */
export function zonedInstant(date: IsoDate, time: string, timeZone: string): Date {
  const wanted = Date.parse(`${date}T${time}Z`);
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const shown = (instant: number): number => {
    const p = Object.fromEntries(format.formatToParts(instant).map((x) => [x.type, x.value]));
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
  };
  let guess = wanted;
  for (let i = 0; i < 3; i++) guess += wanted - shown(guess);
  return new Date(guess);
}

/** The date on the calendar in the pack's country. Just after midnight in Cairo it is still yesterday in UTC. */
export function todayIn(pack: Zoned, instant: Date): IsoDate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: pack.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

/** The year in which the tax year holding this date began. */
export function taxYearOf(pack: YearStart, date: IsoDate): number {
  const year = Number(date.slice(0, 4));
  return date >= iso(year, pack.taxYearStart.month, pack.taxYearStart.day) ? year : year - 1;
}

export function taxYearRange(pack: YearStart, taxYear: number): { start: IsoDate; end: IsoDate } {
  const { month, day } = pack.taxYearStart;
  return { start: iso(taxYear, month, day), end: addDays(iso(taxYear + 1, month, day), -1) };
}

const weekdayOf = (date: IsoDate) => new Date(`${date}T00:00:00Z`).getUTCDay();
/** The day a holiday is kept in a year. One on a Saturday is kept on Friday, one on a Sunday on Monday. */
export function holidayIn(rule: DayOff, year: number): IsoDate {
  if ("nth" in rule) { const first = iso(year, rule.month, 1); return addDays(first, ((rule.weekday - weekdayOf(first) + 7) % 7) + (rule.nth - 1) * 7); }
  const date = iso(year, rule.month, rule.day), weekday = weekdayOf(date);
  return addDays(date, weekday === 6 ? -1 : weekday === 0 ? 1 : 0);
}
/** The first day from this one on that is neither a weekend nor one of the pack's holidays. */
function nextOpenDay(pack: { readonly holidays?: readonly DayOff[] }, date: IsoDate): IsoDate {
  const closed = (d: IsoDate) => [0, 6].includes(weekdayOf(d)) || (pack.holidays ?? []).some((h) => holidayIn(h, Number(d.slice(0, 4))) === d);
  while (closed(date)) date = addDays(date, 1);
  return date;
}

export function deadlinesFor<D extends DateRule>(pack: Dated<D>, taxYear: number): Deadline<D>[] {
  return pack.deadlines
    .map((rule): Deadline<D> => {
      const nominal = iso(taxYear + rule.yearOffset, rule.month, rule.day);
      const date = rule.weekend === "next-weekday" ? nextOpenDay(pack, nominal) : nominal;
      return {
        rule, taxYear, date, movedFrom: date === nominal ? null : nominal,
        endsAt: zonedInstant(addDays(date, 1), "00:00:00", pack.timeZone).toISOString(),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.rule.id.localeCompare(b.rule.id));
}

/** Upcoming deadlines over the tax years that can still have one due. `packFor` gives each year its own rules. */
export function upcomingDeadlines<D extends DateRule>(pack: Dated<D>, today: IsoDate, packFor: (taxYear: number) => Dated<D> = () => pack): Deadline<D>[] {
  const current = taxYearOf(pack, today);
  return [current - 2, current - 1, current]
    .flatMap((y) => deadlinesFor(packFor(y), y))
    .filter((d) => d.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.rule.id.localeCompare(b.rule.id));
}

/** Reminder instants at 9 in the morning, local time, some days ahead. */
export function reminderTimes(deadline: Pick<Deadline, "date">, pack: Zoned, daysBefore: readonly number[] = [30, 7, 1]) {
  return daysBefore.map((days) => ({
    days, at: zonedInstant(addDays(deadline.date, -days), "09:00:00", pack.timeZone).toISOString(),
  }));
}
