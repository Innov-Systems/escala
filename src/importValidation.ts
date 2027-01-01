import { planRestDays } from "./restDays";
import { parseISO } from "date-fns";
import {
  date,
  dates,
  key,
  plus,
  work,
  checkMonthlyAvailability,
  type Data,
  type Schedule,
  type Entry,
} from "./domain";
import { holidays } from "./holidays";
import {
  cashierHours,
  generationSources,
  isAttendant,
  isCashier,
} from "./automatic";
import { validate } from "./validate";

export function checkImport(schedule: Schedule, data: Data) {
  const start = schedule.startDate,
    month = start.slice(0, 7);
  checkMonthlyAvailability(data.schedules, month);
  const overlapping = data.schedules.find(
    (s) => s.startDate <= schedule.endDate && s.endDate >= start,
  );
  if (overlapping)
    throw Error(
      "O período já possui a escala “" +
        overlapping.name +
        "”. Confira as datas antes de importar.",
    );
  const people = data.employees.filter(
    (p) => p.active && schedule.employees.some((m) => p.id === m.employeeId),
  );
  if (people.length !== schedule.employees.length)
    throw Error("Confira os funcionários ativos selecionados.");
  const team = people.filter(isAttendant),
    cashiers = people.filter(isCashier);
  if (team.length !== 4 || team.length + cashiers.length !== people.length)
    throw Error(
      "Associe quatro frentistas ativos e, se houver, funcionários do caixa.",
    );
  const errors: string[] = [];
  const year = Number(start.slice(0, 4));
  const calendar = {
    ...holidays(year - 1),
    ...holidays(year),
    ...holidays(year + 1),
    ...schedule.days,
  };
  const history = generationSources(data.schedules, month);
  const get = (id: string, d: string): Entry | undefined => {
    const k = key(id, d);
    if (d >= start) return schedule.entries[k];
    return history.find((s) => s.entries[k])?.entries[k];
  };
  const sunday = data.settings.opening[0];
  const days = dates(start, "MONTHLY");
  const pastDays = [
    ...new Set(history.flatMap((s) => dates(s.startDate, s.period))),
  ]
    .filter((d) => d < start)
    .sort();
  const holidayWorkers: string[] = [];
  let previousSunday = "";
  for (const d of [...pastDays, ...days]) {
    const current = d >= start;
    const weekday = parseISO(d).getDay();
    const holiday =
      calendar[d] ||
      history.find((s) => /feriado/i.test(s.days[d] || ""))?.days[d];
    const special = weekday === 0 || !!holiday;
    const working = team.filter((p) => work(get(p.id, d)));
    if (special && working.length === 1) {
      const owner = working[0];
      if (holiday) {
        if (current && holidayWorkers.slice(-3).includes(owner.id))
          errors.push(
            date(d) +
              " · " +
              owner.displayName +
              " já fez um dos últimos três plantões de feriado. Confira o rodízio.",
          );
        holidayWorkers.push(owner.id);
      }
      if (weekday === 0) {
        if (current && !holiday && previousSunday === owner.id)
          errors.push(
            date(d) +
              " · Confira o rodízio de domingos de " +
              owner.displayName +
              ".",
          );
        previousSunday = owner.id;
      }
    }
    if (!current) continue;
    if (holiday) schedule.days[d] = holiday;
    if (special && working.length !== 1)
      errors.push(
        date(d) +
          " · Apenas um frentista deve trabalhar no domingo ou feriado.",
      );
    for (const p of people) {
      const e = get(p.id, d);
      const msg = date(d) + " · " + p.displayName + ": ";
      if (!e) {
        errors.push(msg + "registro pendente.");
        continue;
      }
      if (e.type === "HOLIDAY" && !holiday)
        errors.push(msg + "data sem feriado. Confira o cabeçalho.");
      if (holiday && e.type === "DAY_OFF") e.type = "HOLIDAY";
      if (
        isCashier(p) &&
        (weekday === 0 || weekday === 2 || holiday) &&
        work(e)
      )
        errors.push(
          msg + "o caixa folga na terça e no domingo, além dos feriados.",
        );
      if (!work(e)) continue;
      if (special) {
        if (
          !sunday.open ||
          e.startTime !== sunday.start ||
          e.endTime !== sunday.end
        )
          errors.push(
            msg +
              "o plantão deve ser das " +
              sunday.start +
              " às " +
              sunday.end +
              ".",
          );
      } else if (
        !(
          isCashier(p) &&
          e.startTime === cashierHours.startTime &&
          e.endTime === cashierHours.endTime
        ) &&
        !data.shifts.some(
          (t) =>
            t.active && t.startTime === e.startTime && t.endTime === e.endTime,
        )
      ) {
        errors.push(msg + "horário fora dos turnos ativos.");
      }
    }
  }
  // Cada possibilidade representa as folgas de segunda, terça, quarta e quinta.
  // Quem folga segunda também folga sexta e trabalha domingo.
  const first = plus(start, -((parseISO(start).getDay() + 6) % 7));
  const orders = restOrders(team.map((p) => p.id));
  for (let mon = first; mon <= schedule.endDate; mon = plus(mon, 7)) {
    const week = dates(mon, "WEEKLY");
    const special = week.map(
      (d) =>
        !!calendar[d] || history.some((s) => /feriado/i.test(s.days[d] ?? "")),
    );
    const fit = orders.some((order) =>
      planRestDays(
        team.map((p) =>
          order[0] === p.id ? [0, 4] : [order.indexOf(p.id), 6],
        ),
        special,
        (i, j) => get(team[i].id, week[j]),
      ),
    );
    if (
      !planRestDays(
        cashiers.map(() => [1, 6]),
        special,
        (i, j) => get(cashiers[i].id, week[j]),
      )
    )
      errors.push(
        "Semana de " +
          date(mon, "dd/MM") +
          " · Confira as duas folgas do caixa. O feriado não conta como folga.",
      );
    if (!fit) {
      errors.push(
        "Semana de " +
          date(mon, "dd/MM") +
          " a " +
          date(week[6], "dd/MM") +
          " · Confira o 5x2, as folgas de segunda e sexta do plantonista e o revezamento de terça a quinta. Feriados não contam como folga.",
      );
      continue;
    }
  }
  return [...new Set([...errors, ...validate(schedule, data).errors])];
}
function restOrders(ids: string[]): string[][] {
  if (!ids.length) return [[]];
  return ids.flatMap((id) =>
    restOrders(ids.filter((x) => x !== id)).map((rest) => [id, ...rest]),
  );
}
