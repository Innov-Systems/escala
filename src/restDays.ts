import { type Entry, work, key, type Schedule, date } from "./domain";
import { holidays } from "./holidays";

// A semana começa na segunda. O domingo fica reservado ao plantão.
export function planRestDays(
  regular: number[][],
  holiday: boolean[],
  fixed: (person: number, day: number) => Entry | undefined,
): number[][] | undefined {
  const rests = regular.map((days) => days.filter((day) => !holiday[day]));
  const available = [5, 4, 3, 2, 1, 0].filter((day) => !holiday[day]);
  for (const [i, days] of rests.entries()) {
    for (let day = 0; day < 7; day++) {
      const entry = fixed(i, day);
      if (!entry || holiday[day]) continue;
      if (work(entry) && days.includes(day)) return;
      if (entry.type === "DAY_OFF" && !days.includes(day)) {
        if (day === 6 || days.length >= 2) return;
        days.push(day);
      }
    }
  }
  for (const [i, days] of rests.entries()) {
    while (days.length < 2) {
      const choices = available.filter(
        (day) => !days.includes(day) && !fixed(i, day),
      );
      const load = (day: number) => rests.filter((r) => r.includes(day)).length;
      const best = choices.sort((a, b) => load(a) - load(b))[0];
      if (best === undefined) return;
      days.push(best);
    }
  }
  return rests;
}

export function holidayDays(s: Schedule) {
  const year = Number(s.startDate.slice(0, 4));
  const calendar = new Set(Object.keys(holidays(year)));
  if (!s.endDate.startsWith(String(year)))
    for (const d of Object.keys(holidays(year + 1))) calendar.add(d);
  for (const [d, text] of Object.entries(s.days))
    if (/feriado/i.test(text)) calendar.add(d);
  return calendar;
}

// Para escalas antigas, proponha apenas trocas dentro do trecho editável.
export function holidayRepair(s: Schedule, days: string[]) {
  const holiday = holidayDays(s);
  const entries = { ...s.entries };
  const changes: string[] = [];
  const workers = (d: string) =>
    s.employees.filter((p) => work(entries[key(p.employeeId, d)])).length;
  for (const d of days) {
    if (!holiday.has(d)) continue;
    for (const p of s.employees) {
      const k = key(p.employeeId, d);
      if (entries[k]?.type !== "DAY_OFF") continue;
      entries[k] = { type: "HOLIDAY" };
      if (
        days.filter(
          (day) =>
            !holiday.has(day) &&
            entries[key(p.employeeId, day)]?.type === "DAY_OFF",
        ).length >= 2
      ) {
        changes.push(
          p.displayName +
            " · " +
            date(d, "dd/MM") +
            " fica como feriado. As duas folgas já estão marcadas.",
        );
        continue;
      }
      const options = days.filter(
        (day) =>
          !holiday.has(day) &&
          date(day, "i") !== "7" &&
          work(entries[key(p.employeeId, day)]) &&
          workers(day) > 1,
      );
      const to = options.sort(
        (a, b) => workers(b) - workers(a) || b.localeCompare(a),
      )[0];
      if (!to) return;
      entries[key(p.employeeId, to)] = { type: "DAY_OFF" };
      changes.push(
        p.displayName +
          " · " +
          date(d, "dd/MM") +
          " fica como feriado e a folga passa para " +
          date(to, "dd/MM") +
          ".",
      );
    }
  }
  if (changes.length) return { entries, message: changes.join(" ") };
}
