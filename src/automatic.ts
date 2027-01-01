import { planRestDays } from "./restDays";
import {
  differenceInCalendarWeeks,
  parseISO,
  startOfWeek,
  format,
} from "date-fns";
import {
  checkMonthlyAvailability,
  dates,
  date,
  plus,
  member,
  key,
  snapshot,
  work,
  valid,
  type Data,
  type Person,
  type Schedule,
  type Entry,
} from "./domain";
import { holidays } from "./holidays";

export const cashierHours = { startTime: "08:00", endTime: "18:00" };
export const isCashier = (p: Person) => /\bcaixa\b/i.test(p.position);
export const isAttendant = (p: Person) =>
  !isCashier(p) && /frentista/i.test(p.position);

export function finalizedWeeks(schedules: Schedule[], month: string) {
  return schedules
    .filter(
      (s) =>
        s.period === "WEEKLY" &&
        s.status === "FINALIZED" &&
        s.startDate.slice(0, 7) <= month &&
        s.endDate.slice(0, 7) >= month,
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

// O Firestore carrega os lançamentos separadamente dos cabeçalhos.
export function generationSources(schedules: Schedule[], month: string) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[012])$/.test(month)) return [];
  const start = month + "-01",
    cutoff = plus(start, -35);
  const year = Number(month.slice(0, 4));
  const calendar = { ...holidays(year - 1), ...holidays(year) };
  const prior = schedules
    .filter((s) => s.status === "FINALIZED" && s.startDate < start)
    .sort((a, b) => b.endDate.localeCompare(a.endDate));
  const latestHoliday = prior.find((s) =>
    [
      ...Object.keys(calendar),
      ...Object.keys(s.days).filter((d) => /feriado/i.test(s.days[d])),
    ].some((d) => d < start && d >= s.startDate && d <= s.endDate),
  );
  return [
    ...new Set([
      ...finalizedWeeks(schedules, month),
      ...prior.filter((s) => s.endDate >= cutoff || s === latestHoliday),
    ]),
  ];
}

function historyFor(
  sources: Schedule[],
  start: string,
  team: Person[],
  calendar: Record<string, string>,
) {
  const records = new Map<string, Schedule>();
  for (const s of sources) {
    if (
      s.status === "DRAFT" &&
      (s.period !== "MONTHLY" || s.endDate !== plus(start, -1))
    )
      continue;
    for (const day of dates(s.startDate, s.period)) {
      if (day >= start) continue;
      const previous = records.get(day);
      if (
        previous &&
        team.some((p) => {
          const k = key(p.id, day);
          return (
            previous.entries[k]?.type !== s.entries[k]?.type &&
            work(previous.entries[k]) !== work(s.entries[k])
          );
        })
      )
        throw Error(
          "Escalas finalizadas divergentes em " +
            date(day) +
            ". Confira o histórico.",
        );
      records.set(day, s);
    }
  }
  const lastSunday = team.map(() => "");
  let lastHoliday = -1;
  for (const d of [...records.keys()].sort()) {
    const s = records.get(d)!;
    const workers = team.flatMap((p, i) =>
      work(s.entries[key(p.id, d)]) ? [i] : [],
    );
    if (workers.length !== 1) continue;
    if (parseISO(d).getDay() === 0) lastSunday[workers[0]] = d;
    if (calendar[d] || /feriado/i.test(s.days[d] || ""))
      lastHoliday = workers[0];
  }
  return { records, lastSunday, lastHoliday };
}

export function generateMonth(data: Data, month: string, ids: string[]) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[012])$/.test(month))
    throw Error("Selecione o mês.");
  checkMonthlyAvailability(data.schedules, month);
  const last = plus(month + "-01", -1);
  const first = last.slice(0, 7) + "-01";
  const previousName = date(first, "MMMM 'de' yyyy");
  const targetName = date(month + "-01", "MMMM 'de' yyyy");
  const previous = data.schedules.filter(
    (s) => s.startDate <= last && s.endDate >= first,
  );
  const monthly = previous.find(
    (s) =>
      s.period === "MONTHLY" && s.startDate === first && s.endDate === last,
  );
  const required = monthly
    ? [monthly]
    : previous.filter((s) => s.status === "FINALIZED");
  if (!required.length)
    throw Error(
      "Não é possível gerar " +
        targetName +
        ". Crie primeiro a escala de " +
        previousName +
        ".",
    );
  for (const d of dates(first, "MONTHLY")) {
    const covered = required.some(
      (s) =>
        s.startDate <= d &&
        s.endDate >= d &&
        s.employees.length > 0 &&
        s.employees.every((p) => !!s.entries[key(p.employeeId, d)]),
    );
    if (!covered)
      throw Error(
        "Complete a escala de " +
          previousName +
          " antes de gerar " +
          targetName +
          ". Confira os registros de " +
          date(d) +
          ".",
      );
  }
  const sources = generationSources(data.schedules, month);
  if (monthly?.status === "DRAFT") sources.push(monthly);
  const result = buildMonth(data, month, ids, sources);
  return {
    ...result,
    required,
    previousName,
    usingDraft: monthly?.status === "DRAFT",
  };
}

// Montagem da grade, também utilizada na reconstrução de escalas antigas.
export function buildMonth(
  data: Data,
  month: string,
  ids: string[],
  sources: Schedule[] = data.schedules,
) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[012])$/.test(month))
    throw Error("Selecione o mês.");
  checkMonthlyAvailability(data.schedules, month);
  const selected = data.employees.filter((p) => p.active && ids.includes(p.id));
  const cashiers = selected.filter(isCashier);
  const team = selected
    .filter(isAttendant)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (team.length !== 4) throw Error("Selecione quatro frentistas ativos.");
  const shifts = data.shifts
    .filter((t) => t.active)
    .sort(
      (a, b) =>
        a.startTime.localeCompare(b.startTime) || a.id.localeCompare(b.id),
    );
  if (!shifts.length || shifts.some((t) => !valid(t)))
    throw Error("Confira os horários ativos antes de gerar a escala.");
  const intermediate = shifts.find(
    (shift) =>
      shift.startTime === cashierHours.startTime &&
      shift.endTime === cashierHours.endTime,
  );
  const cashierShift: Entry = intermediate
    ? snapshot(intermediate)
    : {
        type: "CUSTOM",
        ...cashierHours,
        breakMinutes: null,
        color: "#16a34a",
      };
  const sunday = data.settings.opening[0];
  const special: Entry = {
    type: "CUSTOM",
    startTime: sunday.start,
    endTime: sunday.end,
    breakMinutes: null,
    color: "#003da5",
  };
  if (!sunday.open || !valid(special))
    throw Error("Configure o funcionamento de domingo em Configurações.");
  const startDate = month + "-01",
    days = dates(startDate, "MONTHLY"),
    endDate = days.at(-1)!;
  const schedule: Schedule = {
    id: "",
    name: "Escala de " + date(startDate, "MMMM 'de' yyyy"),
    startDate,
    endDate,
    period: "MONTHLY",
    status: "DRAFT",
    employees: [...team, ...cashiers].map(member),
    entries: {},
    days: {},
    revision: 0,
    publicNotes: data.settings.notes,
    privateNotes: "",
  };
  const warnings: string[] = [];
  const year = Number(month.slice(0, 4));
  const calendar = {
    ...holidays(year - 1),
    ...holidays(year),
    ...holidays(year + 1),
  };
  // A ordem fixa mantém o rodízio quando meses são gerados fora de sequência.
  const holidayDates = Object.keys(calendar).sort();
  const firstMonday = format(
    startOfWeek(parseISO(startDate), { weekStartsOn: 1 }),
    "yyyy-MM-dd",
  );
  const cycle = (n: number, size = 4) => ((n % size) + size) % size;
  const existing = finalizedWeeks(sources, month);
  const { records, lastSunday, lastHoliday } = historyFor(
    sources,
    startDate,
    team,
    calendar,
  );
  const historicalDays = [...records.keys()]
    .filter((d) => d >= firstMonday)
    .sort();
  const holidayOwners = new Map<string, number>();
  let previous = lastHoliday;
  for (const d of holidayDates) {
    const source =
      records.get(d) ??
      existing.find((s) => s.startDate <= d && s.endDate >= d);
    const assigned = source
      ? team.findIndex((p) => work(source.entries[key(p.id, d)]))
      : -1;
    if (assigned >= 0) holidayOwners.set(d, assigned);
    if (d < startDate) continue;
    previous =
      assigned >= 0
        ? assigned
        : previous >= 0
          ? cycle(previous + 1)
          : holidayDates.indexOf(d) % 4;
    holidayOwners.set(d, previous);
  }
  const dutyFor = (week: string[]) =>
    week.map((d) =>
      calendar[d] ? (holidayOwners.get(d) ?? holidayDates.indexOf(d) % 4) : -1,
    );
  // Reserve primeiro os domingos com restrições. Nos demais, distribua
  // as vagas entre os quatro frentistas no mesmo ciclo de quatro semanas.
  function sundayRotation(start: string) {
    const slots = [0, 1, 2, 3].map((offset) => {
      const duty = dutyFor(dates(plus(start, 7 * offset), "WEEKLY"));
      const available = [0, 1, 2, 3]
        .map((i) => cycle(offset + i))
        .filter((i) => i !== duty[0] && i !== duty[4]);
      return { offset, choices: duty[6] >= 0 ? [duty[6]] : available };
    });
    const owners: number[] = [];
    for (const { offset, choices } of slots.sort(
      (a, b) => a.choices.length - b.choices.length,
    )) {
      owners[offset] = choices.find((i) => !owners.includes(i)) ?? choices[0];
    }
    return owners;
  }
  for (let mon = firstMonday; mon <= endDate; mon = plus(mon, 7)) {
    const week = dates(mon, "WEEKLY");
    const index = differenceInCalendarWeeks(
      parseISO(mon),
      parseISO("2027-01-04"),
      { weekStartsOn: 1 },
    );
    const duty = dutyFor(week);
    const candidates = [0, 1, 2, 3].map((i) => cycle(index + i));
    const offset = cycle(index);
    const preferred = sundayRotation(plus(mon, -7 * offset))[offset];
    const owners = [preferred, ...candidates.filter((i) => i !== preferred)];
    if (records.size)
      owners.sort((a, b) => lastSunday[a].localeCompare(lastSunday[b]));
    const fixed = week.map((d) =>
      d < startDate
        ? records.get(d)
        : existing.find((s) => s.startDate <= d && s.endDate >= d),
    );
    const copiedSunday = fixed[6];
    if (copiedSunday) {
      const worker = team.findIndex((p) =>
        work(copiedSunday.entries[key(p.id, week[6])]),
      );
      if (worker >= 0) lastSunday[worker] = week[6];
      if (week.every((d, i) => d < startDate || fixed[i])) continue;
    }
    const holiday = week.map(
      (d, i) => !!calendar[d] || /feriado/i.test(fixed[i]?.days[d] ?? ""),
    );
    const recorded = (id: string, day: number) => {
      const source = fixed[day];
      if (!source) return;
      const entry = source.entries[key(id, week[day])];
      if (!entry && source.employees.some((m) => m.employeeId === id))
        throw Error("Registro ausente em " + date(week[day]) + ".");
      return entry;
    };
    // Teste todas as distribuições de terça a quinta, preservando as
    // folgas já cumpridas, inclusive se o gestor as trocou manualmente.
    let off: number[][] | undefined;
    for (const owner of owners) {
      if (
        owner === duty[0] ||
        owner === duty[4] ||
        (duty[6] >= 0 && owner !== duty[6])
      )
        continue;
      const others = [1, 2, 3].map((n) => cycle(owner + n));
      const orders = [others, [...others].reverse()].flatMap((list) =>
        [0, 1, 2].map((n) => list.slice(n).concat(list.slice(0, n))),
      );
      for (const order of orders) {
        if (order.some((i, j) => i === duty[j + 1])) continue;
        const regular = team.map((_, i) =>
          i === owner ? [0, 4] : [order.indexOf(i) + 1, 6],
        );
        off = planRestDays(regular, holiday, (i, day) =>
          recorded(team[i].id, day),
        );
        if (off) break;
      }
      if (!off) continue;
      duty[6] = owner;
      lastSunday[owner] = week[6];
      break;
    }
    if (!off)
      throw Error(
        "As folgas e plantões finalizados não permitem completar o 5x2 na semana de " +
          date(mon) +
          ". Confira a escala anterior.",
      );
    const rests = off;
    const cashierOff = planRestDays(
      cashiers.map(() => [1, 6]),
      holiday,
      (i, day) => recorded(cashiers[i].id, day),
    );
    if (!cashierOff)
      throw Error("Confira as folgas do caixa na semana de " + date(mon) + ".");
    week.forEach((d, day) => {
      if (d < startDate || d > endDate) return;
      if (calendar[d]) schedule.days[d] = calendar[d];
      if (!data.settings.opening[(day + 1) % 7].open)
        warnings.push(
          date(d, "dd/MM") +
            " · Dia fechado nas configurações. Confira o plantão.",
        );
      // A semana começa na segunda. O caixa não participa dos plantões.
      for (const [i, cashier] of cashiers.entries()) {
        schedule.entries[key(cashier.id, d)] = cashierOff[i].includes(day)
          ? { type: "DAY_OFF" }
          : calendar[d]
            ? { type: "HOLIDAY" }
            : { ...cashierShift };
      }
      const working = candidates.filter((i) => !rests[i].includes(day));
      team.forEach((person, i) => {
        const slot = cycle(working.indexOf(i) + index + day, shifts.length);
        schedule.entries[key(person.id, d)] = rests[i].includes(day)
          ? { type: "DAY_OFF" }
          : duty[day] >= 0
            ? duty[day] === i
              ? { ...special }
              : { type: "HOLIDAY" }
            : snapshot(shifts[slot]);
      });
    });
  }

  const copied = new Set<string>();
  for (const source of existing) {
    if (
      source.employees.length !== schedule.employees.length ||
      source.employees.some(
        (p) => !schedule.employees.some((m) => m.employeeId === p.employeeId),
      )
    )
      throw Error(
        "Selecione a mesma equipe da escala finalizada: " + source.name,
      );
    for (const d of days) {
      if (d < source.startDate || d > source.endDate) continue;
      if (copied.has(d))
        throw Error(
          "Há duas escalas semanais finalizadas em " +
            date(d) +
            ". Confira a sobreposição.",
        );
      copied.add(d);
      if (source.days[d]) schedule.days[d] = source.days[d];
      else delete schedule.days[d];
      for (const p of source.employees) {
        const k = key(p.employeeId, d);
        const entry = source.entries[k];
        if (!entry)
          throw Error(
            "Falta o registro de " +
              p.displayName +
              " em " +
              date(d) +
              " na escala finalizada.",
          );
        schedule.entries[k] = { ...entry };
      }
    }
  }
  if (existing.length)
    schedule.employees = existing[0].employees.map((p) => ({ ...p }));
  return { schedule, warnings, historicalDays };
}
