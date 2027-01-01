import { z } from "zod";
import { date, type Vacation } from "./domain";

export function changeVacations(
  periods: Vacation[],
  original?: Vacation,
  next?: Vacation,
) {
  const remaining = periods.filter(
    (p) => !original || p.start !== original.start || p.end !== original.end,
  );
  if (original && remaining.length === periods.length)
    throw Error("Este período já foi alterado. Atualize a página.");
  if (!next) return remaining;
  if (
    !z.iso.date().safeParse(next.start).success ||
    !z.iso.date().safeParse(next.end).success ||
    next.start > next.end
  )
    throw Error(
      "Informe datas válidas. O último dia deve ser igual ou posterior ao primeiro.",
    );
  const conflict = remaining.find(
    (p) => p.start <= next.end && p.end >= next.start,
  );
  if (conflict)
    throw Error(
      "Já existem férias de " +
        date(conflict.start) +
        " a " +
        date(conflict.end) +
        " nesse período.",
    );
  return [...remaining, next].sort((a, b) => a.start.localeCompare(b.start));
}

export function vacationLabels(
  periods: Vacation[] = [],
  start: string,
  end: string,
) {
  return periods
    .filter((p) => p.start <= end && p.end >= start)
    .map((p) => {
      const from = p.start < start ? start : p.start;
      const to = p.end > end ? end : p.end;
      return from === to
        ? date(from, "dd/MM")
        : date(from, "dd/MM") + " a " + date(to, "dd/MM");
    });
}
