import { holidayDays } from "./restDays";
import { parseISO } from "date-fns";
import {
  date,
  duration,
  gross,
  key,
  plus,
  valid,
  weeks,
  work,
  type Data,
  type Schedule,
  type Member,
  type Entry,
} from "./domain";
export function summary(s: Schedule, p: Member, days: string[], data: Data) {
  const cfg = data.settings;
  const get = (d: string) => s.entries[key(p.employeeId, d)];
  const external = data.schedules.filter(
    (x) => x.id !== s.id && x.status === "FINALIZED",
  );
  const lookup = (d: string): Entry | undefined =>
    d >= s.startDate && d <= s.endDate
      ? get(d)
      : external.map((x) => x.entries[key(p.employeeId, d)]).find(Boolean);
  const holiday = holidayDays(s);
  const cells = days.map(get),
    jobs = cells.filter(work),
    off = cells.filter(
      (e, i) => e?.type === "DAY_OFF" && !holiday.has(days[i]),
    ).length;
  const pending = jobs.some((e) => e.breakMinutes == null),
    total = jobs.reduce(
      (n, e) => n + gross(e) - (pending ? 0 : (e.breakMinutes ?? 0)),
      0,
    );
  const notes: string[] = [];
  const missing = cells.filter((e) => !e).length;
  const special = cells.length - jobs.length - off - missing;
  const start =
    s.period === "MONTHLY"
      ? plus(days[0], -((parseISO(days[0]).getDay() + 6) % 7))
      : days[0];
  const full = Array.from({ length: 7 }, (_, i) => lookup(plus(start, i)));
  const shifts = full.filter((e): e is Entry => !!e && work(e));
  if (shifts.length > cfg.work) notes.push("Excesso de dias");
  if (
    full.every(Boolean) &&
    full.every((e) => work(e) || e?.type === "DAY_OFF") &&
    7 - shifts.length < cfg.off
  )
    notes.push("Poucas folgas");
  if (
    shifts.every((e) => e.breakMinutes != null) &&
    shifts.reduce((n, e) => n + gross(e) - (e.breakMinutes ?? 0), 0) >
      (p.weeklyWorkloadMinutes || cfg.minutes)
  )
    notes.push("Carga excedida");
  let run = 0;
  for (let i = -cfg.limit; i < days.length + cfg.limit; i++) {
    run = work(lookup(plus(days[0], i))) ? run + 1 : 0;
    if (run > cfg.limit) {
      notes.push("Dias consecutivos");
      break;
    }
  }
  if (missing) notes.push(missing + " pendente(s)");
  if (pending) notes.push("Carga líquida pendente");
  return {
    days: jobs.length,
    off,
    hours: duration(total) + (pending ? " brutas" : " líquidas"),
    notes,
    detail: [
      days.length < 7 ? "Semana parcial" : "",
      special ? special + " ausência(s) ou feriado(s)" : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
export function validate(s: Schedule, data: Data) {
  const errors: string[] = [],
    warnings: string[] = [],
    cfg = data.settings;
  if (!s.name.trim() || !s.employees.length)
    errors.push("Informe nome e participantes.");
  for (const other of data.schedules)
    if (
      other.id !== s.id &&
      other.status === "FINALIZED" &&
      other.startDate <= s.endDate &&
      s.startDate <= other.endDate
    )
      warnings.push("Sobreposição com " + other.name);
  const holidays = holidayDays(s);
  weeks(s).forEach((ds, i) => {
    for (const p of s.employees) {
      const r = summary(s, p, ds, data);
      if (
        ds.length === 7 &&
        ds.some((d) => holidays.has(d)) &&
        r.off < 2 &&
        ds.every((d) => {
          const e = s.entries[key(p.employeeId, d)];
          return e && (work(e) || e.type === "HOLIDAY" || e.type === "DAY_OFF");
        })
      )
        errors.push(
          "Semana " +
            (i + 1) +
            " · " +
            p.displayName +
            ": são necessárias duas folgas além do feriado.",
        );
      if (r.notes.length)
        warnings.push(
          "Semana " +
            (i + 1) +
            " · " +
            p.displayName +
            ": " +
            r.notes.join(", "),
        );
    }
    for (const d of ds) {
      const cells = s.employees.map((p) => s.entries[key(p.employeeId, d)]);
      if (holidays.has(d)) {
        if (s.period === "MONTHLY" && cells.filter(work).length !== 1)
          errors.push(
            date(d) + ": apenas uma pessoa deve trabalhar no feriado.",
          );
        for (const [i, entry] of cells.entries()) {
          if (entry?.type === "DAY_OFF")
            errors.push(
              date(d) +
                " · " +
                s.employees[i].displayName +
                ": feriado não conta como folga. Transfira a folga para outro dia da semana.",
            );
        }
      }
      if (cells.some((e) => !e || (work(e) && !valid(e))))
        errors.push(
          date(d) + ": preencha as células e confira horários e intervalos.",
        );
      if (!cfg.opening[parseISO(d).getDay()].open) continue;
      const jobs = cells.filter(work);
      if (!jobs.length || jobs.length < cfg.minimum)
        warnings.push(date(d) + ": equipe insuficiente (" + jobs.length + ")");
      if (cfg.perShift)
        for (const shift of data.shifts.filter((t) => t.active))
          if (jobs.filter((e) => e.shiftId === shift.id).length < cfg.perShift)
            warnings.push(date(d) + ": abaixo do mínimo em " + shift.name);
    }
  });
  return { errors, warnings };
}
