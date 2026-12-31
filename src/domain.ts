import { addDays, parseISO, format, getDaysInMonth } from "date-fns";
import { z } from "zod";
import { ptBR } from "date-fns/locale";
import type { Timestamp } from "firebase/firestore";
export type Person = {
  id: string;
  name: string;
  displayName: string;
  active: boolean;
  phone: string;
  position: string;
  weeklyWorkloadMinutes: number | null;
  notes: string;
  deletedAt?: Timestamp;
};
export type Hours = {
  startTime: string;
  endTime: string;
  breakMinutes: number | null;
  color: string;
};
export type Shift = Hours & {
  id: string;
  name: string;
  active: boolean;
  notes: string;
};
export const absences = {
  DAY_OFF: "Folga",
  VACATION: "Férias",
  MEDICAL_LEAVE: "Atestado",
  HOLIDAY: "Feriado",
};
export type Entry = Partial<Hours> & {
  type: keyof typeof absences | "WORK" | "CUSTOM";
  shiftId?: string;
  shiftName?: string;
};
export const periods = {
  WEEKLY: "Semanal",
  BIWEEKLY: "Quinzenal",
  THREE_WEEKS: "Três semanas",
  MONTHLY: "Mensal",
};
export type Period = keyof typeof periods;
export type Member = {
  employeeId: string;
  displayName: string;
  weeklyWorkloadMinutes: number | null;
  order: number;
};
export type Schedule = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  period: Period;
  status: "DRAFT" | "FINALIZED";
  employees: Member[];
  entries: Record<string, Entry>;
  publicNotes: string;
  privateNotes: string;
  days: Record<string, string>;
  revision: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
};
export const defaults = {
  name: "Posto Atlântic",
  city: "Sertaneja",
  state: "Paraná",
  notes: "",
  minimum: 1,
  perShift: 0,
  work: 5,
  off: 2,
  minutes: 2640,
  limit: 5,
  opening: Array.from({ length: 7 }, () => ({
    open: true,
    start: "06:00",
    end: "20:00",
  })),
};
export type Data = {
  employees: Person[];
  shifts: Shift[];
  schedules: Schedule[];
  settings: typeof defaults;
};
export const clock = () => {
  const timeZone = "America/Sao_Paulo",
    n = new Date();
  return {
    today: n.toLocaleDateString("sv-SE", { timeZone }),
    time: n.toLocaleTimeString("pt-BR", { timeZone }).slice(0, 5),
  };
};
export function endedSchedules(
  month: string,
  schedules: Schedule[],
  today: string,
) {
  return schedules.filter(
    (s) =>
      month < today.slice(0, 7) &&
      s.startDate.slice(0, 7) === month &&
      s.endDate < today,
  );
}
export const date = (d: string, f = "dd/MM/yyyy") =>
  format(parseISO(d), f, { locale: ptBR });
export const plus = (d: string, n: number) =>
  format(addDays(parseISO(d), n), "yyyy-MM-dd");
export function dates(start: string, p: Period) {
  const n =
    p === "MONTHLY"
      ? getDaysInMonth(parseISO(start))
      : { WEEKLY: 7, BIWEEKLY: 14, THREE_WEEKS: 21 }[p];
  return Array.from({ length: n }, (_, i) => plus(start, i));
}
export function checkMonthlyAvailability(schedules: Schedule[], month: string) {
  if (
    schedules.some(
      (s) => s.period === "MONTHLY" && s.startDate.slice(0, 7) === month,
    )
  )
    throw Error(
      "Já existe uma escala mensal para " +
        date(month + "-01", "MMMM 'de' yyyy") +
        ". Abra a escala existente em Escalas.",
    );
}
export function weeks(s: Schedule) {
  const d = dates(s.startDate, s.period);
  if (s.period === "MONTHLY") {
    const groups: string[][] = [];
    for (const day of d) {
      if (!groups.length || parseISO(day).getDay() === 1) groups.push([]);
      groups[groups.length - 1].push(day);
    }
    return groups;
  }
  return Array.from({ length: Math.ceil(d.length / 7) }, (_, i) =>
    d.slice(i * 7, i * 7 + 7),
  );
}
export const key = (id: string, d: string) => id + "_" + d;
// Apenas para a grade do editor. O período salvo e exportado permanece mensal.
export function previousWeekDays(s: Schedule, schedules: Schedule[]) {
  if (s.period !== "MONTHLY") return [];
  const count = (parseISO(s.startDate).getDay() + 6) % 7;
  return Array.from({ length: count }, (_, i) => {
    const day = plus(s.startDate, i - count);
    const sources = schedules.filter(
      (other) =>
        other.id !== s.id &&
        other.status === "FINALIZED" &&
        other.startDate <= day &&
        other.endDate >= day,
    );
    return {
      day,
      entryFor(employeeId: string): Entry | undefined {
        const k = key(employeeId, day);
        return sources.find((other) => other.entries[k])?.entries[k];
      },
    };
  });
}

export const member = (p: Person, order: number) => ({
  employeeId: p.id,
  order,
  displayName: p.displayName,
  weeklyWorkloadMinutes: p.weeklyWorkloadMinutes,
});
export function duplicate(s: Schedule, start: string, id: string): Schedule {
  const ds = dates(start, s.period),
    entries: Schedule["entries"] = {},
    days: Schedule["days"] = {};
  dates(s.startDate, s.period).forEach((d, i) => {
    if (!ds[i]) return;
    if (s.days[d]) days[ds[i]] = s.days[d];
    for (const p of s.employees) {
      const e = s.entries[key(p.employeeId, d)];
      if (e) entries[key(p.employeeId, ds[i])] = { ...e };
    }
  });
  return {
    ...s,
    id,
    revision: 0,
    name: s.name + " (cópia)",
    status: "DRAFT",
    startDate: start,
    endDate: ds.at(-1)!,
    entries,
    days,
  };
}
export const work = (e?: Entry) => e?.type === "WORK" || e?.type === "CUSTOM";
export const snapshot = ({
  id,
  name,
  startTime,
  endTime,
  breakMinutes,
  color,
}: Shift): Entry => ({
  shiftId: id,
  shiftName: name,
  type: "WORK",
  startTime,
  endTime,
  breakMinutes,
  color,
});
export const label = (e?: Entry, pub = false) =>
  !e
    ? "Pendente"
    : e.type === "WORK" || e.type === "CUSTOM"
      ? e.startTime + " – " + e.endTime
      : pub && ["MEDICAL_LEAVE", "VACATION"].includes(e.type)
        ? "Ausente"
        : absences[e.type];
export const color = (e?: Entry, pub = false) =>
  !e
    ? "#64748b"
    : work(e)
      ? e.color || "#003da5"
      : label(e, pub) === "Ausente"
        ? "#64748b"
        : (
            {
              DAY_OFF: "#dc2626",
              MEDICAL_LEAVE: "#b77800",
              VACATION: "#9333ea",
              HOLIDAY: "#64748b",
            } as Record<string, string>
          )[e.type];
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
export function gross(e: Partial<Hours>) {
  return minutes(e.endTime || "") - minutes(e.startTime || "");
}
const timeSchema = z.iso.time({ precision: -1 });
export function valid(e: Partial<Hours>) {
  return (
    [e.startTime, e.endTime].every((t) => timeSchema.safeParse(t).success) &&
    gross(e) > 0 &&
    (e.breakMinutes == null ||
      (Number.isInteger(e.breakMinutes) &&
        e.breakMinutes >= 0 &&
        e.breakMinutes <= gross(e)))
  );
}
export const duration = (m: number) =>
  Math.floor(m / 60) + "h" + (m % 60 ? String(m % 60).padStart(2, "0") : "");
