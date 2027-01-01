import { holidayRepair } from "../src/restDays";
import test from "node:test";
import assert from "node:assert/strict";
import { whatsappLink } from "../src/whatsapp";
import {
  formatPhone,
  hoursInput,
  workloadMinutes,
} from "../src/employeeFields";

test("Máscara de telefone preserva DDD e aceita fixo, celular e código do país", () => {
  assert.equal(formatPhone(""), "");
  assert.equal(formatPhone("4330001234"), "(43) 3000-1234");
  assert.equal(formatPhone("55900001234"), "(55) 90000-1234");
  assert.equal(formatPhone("+55 (43) 90000-1234"), "+55 (43) 90000-1234");
});

test("Máscara bloqueia dígitos excedentes ao digitar ou colar", () => {
  assert.equal(formatPhone("43999999999999999"), "(43) 99999-9999");
  assert.equal(formatPhone("4333333333999"), "(43) 3333-3333");
  assert.equal(formatPhone("(55) 99999-99998"), "(55) 99999-9999");
  assert.equal(formatPhone("+55 43 99999-999999"), "+55 (43) 99999-9999");
});

test("Carga opcional em horas mantém os minutos de cadastros anteriores", () => {
  assert.equal(workloadMinutes(""), null);
  assert.equal(workloadMinutes("44"), 2640);
  assert.equal(workloadMinutes("40,5"), 2430);
  assert.equal(workloadMinutes("40.5"), 2430);
  assert.equal(workloadMinutes("169"), undefined);
  for (let i = 1; i <= 10080; i++)
    assert.equal(workloadMinutes(hoursInput(i)), i);
});

test("WhatsApp individual usa DDD, período selecionado e mensagem codificada", () => {
  const url = (phone?: string) =>
    whatsappLink(
      phone,
      "Luiz & Cia",
      "2026-12-28",
      "2027-01-03",
      "Posto Atlântic",
    );
  for (const phone of [
    "(43) 90000-1234",
    "+55 43 90000-1234",
    "5543900001234",
  ]) {
    const link = new URL(url(phone)!);
    assert.equal(link.origin + link.pathname, "https://wa.me/5543900001234");
    assert.match(
      link.searchParams.get("text")!,
      /Luiz & Cia.*28\/12\/2026 a 03\/01\/2027.*Posto Atlântic/s,
    );
  }
  for (const phone of [undefined, "", "900001234", "(43) 90000-1234 ramal 5"])
    assert.equal(url(phone), null);
});
import {
  dates,
  defaults,
  duplicate,
  snapshot,
  key,
  gross,
  label,
  valid,
  weeks,
  previousWeekDays,
  isArchived,
  type Data,
  type Schedule,
  type Shift,
  type Period,
} from "../src/domain";
import { summary, validate } from "../src/validate";
const cases: [Period, string, number, string][] = [
  ["WEEKLY", "2026-12-28", 7, "2027-01-03"],
  ["BIWEEKLY", "2026-01-25", 14, "2026-02-07"],
  ["THREE_WEEKS", "2026-12-21", 21, "2027-01-10"],
  ["MONTHLY", "2026-02-01", 28, "2026-02-28"],
  ["MONTHLY", "2028-02-01", 29, "2028-02-29"],
  ["MONTHLY", "2026-12-01", 31, "2026-12-31"],
];
for (const [p, start, n, end] of cases)
  test(p + " " + start, () => {
    const ds = dates(start, p);
    assert.equal(ds.length, n);
    assert.equal(ds.at(-1), end);
  });
const shift: Shift = {
  id: "t",
  name: "Dia",
  startTime: "06:00",
  endTime: "16:00",
  breakMinutes: 120,
  color: "#003da5",
  active: true,
  notes: "interno",
};
const p = {
  employeeId: "a",
  order: 0,
  weeklyWorkloadMinutes: 2400,
  displayName: "A",
};
const data: Data = {
  employees: [],
  shifts: [shift],
  schedules: [],
  settings: defaults,
};
const s: Schedule = {
  id: "a",
  name: "Escala",
  revision: 1,
  period: "WEEKLY",
  startDate: "2026-12-21",
  endDate: "2026-12-27",
  employees: [p],
  entries: {},
  status: "DRAFT",
  publicNotes: "",
  privateNotes: "",
  days: {},
};
const ds = weeks(s)[0];
ds.forEach(
  (d, i) =>
    (s.entries[key("a", d)] = i < 5 ? snapshot(shift) : { type: "DAY_OFF" }),
);
test("5x2, horas e folgas", () => {
  assert.equal(gross(shift), 600);
  assert.deepEqual(summary(s, p, ds, data), {
    days: 5,
    off: 2,
    hours: "40h líquidas",
    notes: [],
    detail: "",
  });
});
test("Excesso de dias e carga", () => {
  const r = summary(
    { ...s, entries: { ...s.entries, [key("a", ds[5])]: snapshot(shift) } },
    p,
    ds,
    data,
  );
  assert.equal(r.notes.length, 4);
});
test("Intervalo inválido e pendente", () => {
  assert.equal(valid({ ...shift, breakMinutes: 610 }), false);
  assert.equal(
    summary(
      {
        ...s,
        entries: {
          ...s.entries,
          [key("a", ds[0])]: snapshot({ ...shift, breakMinutes: null }),
        },
      },
      p,
      ds,
      data,
    ).hours,
    "50h brutas",
  );
});
test("Bloqueio de lacunas e alerta entre escalas", () => {
  assert.ok(validate({ ...s, entries: {} }, data).errors.length);
  const prev = duplicate(s, "2026-12-14", "b");
  prev.status = "FINALIZED";
  prev.entries[key("a", "2026-12-20")] = snapshot(shift);
  assert.ok(
    summary(s, p, ds, { ...data, schedules: [prev] }).notes.includes(
      "Dias consecutivos",
    ),
  );
});
test("Duplicação e histórico", () => {
  const copy = duplicate(s, "2027-01-01", "b");
  const old = copy.entries[key("a", "2027-01-01")];
  assert.equal(old.startTime, "06:00");
  assert.notEqual(old, s.entries[key("a", ds[0])]);
  assert.equal("notes" in old, false);
  assert.equal(label({ type: "MEDICAL_LEAVE" }, true), "Ausente");
});
test("Páginas semanais de exportação", () => {
  const pages = weeks({ ...s, period: "MONTHLY", startDate: "2026-02-01" });
  assert.deepEqual(
    pages.map((page) => page.length),
    [1, 7, 7, 7, 6],
  );
  assert.equal(new Set(pages.flat()).size, 28);
});

import {
  draft,
  monthlyRange,
  monthlySheet,
  matchPeople,
  parseSheet,
} from "../src/excel";
import { checkImport } from "../src/importValidation";
test("Excel exige um único mês completo em todo o arquivo", () => {
  const feb = dates("2028-02-01", "MONTHLY");
  assert.deepEqual(monthlyRange(feb).days, feb);
  assert.throws(() => monthlyRange(feb.slice(1)), /completo/);
  assert.throws(() => monthlyRange([...feb, "2028-03-01"]), /meses/);
  assert.throws(() => monthlyRange([...feb, "2029-02-01"]), /anos/);
  assert.throws(() => monthlyRange([...feb, feb[0]]), /repetidas/);
  assert.throws(
    () =>
      monthlySheet(
        ["01/01/2027", "01/02/2027"].map((name) => ({
          name,
          rows: [{ 2: name }, { 2: "Luiz folga" }],
        })),
        [],
      ),
    /meses/,
  );
});
test("Excel aceita ano com um zero extra no cabeçalho", () => {
  assert.deepEqual(
    parseSheet([{ 2: "13/01/02027 qua" }, { 2: "Luiz folga" }], []).days,
    ["2027-01-13"],
  );
});
test("Excel do posto associa pela data e nome, preserva turnos e deixa pendentes horários ausentes", () => {
  const parsed = parseSheet(
    [
      {
        1: "horario",
        2: "21/12/2026 seg",
        4: "22/12/2026 ter",
        6: "23/12/2026",
        8: "24/12/2026",
        10: "25/12/2026",
        12: "26/12/2026",
        14: "27/12/2026",
      },
      {
        1: "06 a 16",
        2: "vania trabalha",
        4: "Luiz folga",
        6: "Luiz trabalha",
        8: "Luiz férias",
        10: "Luiz feriado",
        12: "Luiz atestado",
        13: "7 a 12",
        14: "Luiz trabalha",
      },
      { 2: "Luiz folga", 3: "08 a 16", 4: "Vânia trabalha" },
    ],
    [shift],
  );
  const employees = ["Vânia", "Luiz"].map((displayName, i) => ({
    id: String(i),
    name: displayName,
    displayName,
    active: true,
    notes: "",
    position: "",
    phone: "",
    weeklyWorkloadMinutes: null,
  }));
  const mapping = matchPeople(parsed, employees);
  const range = monthlyRange(dates("2026-12-01", "MONTHLY"));
  const s = draft(parsed, range, mapping, employees, "Teste", "new");
  assert.equal(s.status, "DRAFT");
  assert.equal(s.entries["0_2026-12-21"].breakMinutes, 120);
  assert.equal(s.entries["0_2026-12-22"].type, "CUSTOM");
  assert.equal(s.entries["1_2026-12-23"], undefined);
  assert.equal(s.entries["1_2026-12-27"].startTime, "07:00");
  assert.deepEqual(
    [...parsed.entries.values()].map((e) => e.type),
    [
      "WORK",
      "DAY_OFF",
      "VACATION",
      "HOLIDAY",
      "MEDICAL_LEAVE",
      "CUSTOM",
      "DAY_OFF",
      "CUSTOM",
    ],
  );
  assert.throws(() =>
    draft(parsed, range, { ...mapping, luiz: "0" }, employees, "Teste", "new"),
  );
});
test("Excel não aceita turnos duplicados nem horários inválidos", () => {
  const result = parseSheet(
    [
      { 2: "21/12/2026", 4: "22/12/2026" },
      { 2: "Ana folga", 3: "25 a 19", 4: "Ana trabalha" },
      { 1: "06 a 16", 2: "Ana trabalha" },
    ],
    [],
  );
  assert.equal(result.entries.size, 0);
  assert.equal(result.issues.length, 2);
});
import { buildMonth, generateMonth } from "../src/automatic";
import { holidays } from "../src/holidays";
import { work, plus } from "../src/domain";

const ids = ["a", "b", "c", "d"];
const station: Data = {
  ...data,
  employees: ids.map((id) => ({
    id,
    name: id,
    displayName: id,
    active: true,
    position: "Frentista",
    weeklyWorkloadMinutes: null,
    phone: "",
    notes: "",
  })),
  settings: {
    ...defaults,
    opening: defaults.opening.map((day, i) =>
      i ? day : { open: true, start: "07:00", end: "12:00" },
    ),
  },
};
test("Escala automática exige quatro ativos e horários válidos", () => {
  assert.throws(() => buildMonth(station, "2027-01", ids.slice(1)));
  assert.throws(() => buildMonth({ ...station, shifts: [] }, "2027-01", ids));
  assert.throws(() => buildMonth(station, "2027-13", ids));
});
test("Feriados de Sertaneja, Sexta-feira Santa e domingo coincidente", () => {
  assert.equal(holidays(2027)["2027-03-26"], "Sexta-feira Santa");
  assert.match(holidays(2027)["2027-06-13"], /Santo/);
  assert.match(holidays(2027)["2027-12-14"], /Sertaneja/);
});
test("Rodízio de feriados, 5x2 e semanas entre meses e anos", () => {
  const entries: Schedule["entries"] = {};
  const workers = (day: string) =>
    ids.filter((id) => work(entries[key(id, day)]));
  const holidayWorkers: string[] = [];
  for (let i = 0; i < 26; i++) {
    const month =
      2026 +
      Math.floor((i + 11) / 12) +
      "-" +
      String(((i + 11) % 12) + 1).padStart(2, "0");
    const { schedule } = buildMonth(station, month, ids);
    assert.equal(schedule.status, "DRAFT");
    assert.deepEqual(validate(schedule, station).errors, []);
    Object.assign(entries, schedule.entries);
    for (const day of dates(schedule.startDate, "MONTHLY")) {
      if (schedule.days[day]) holidayWorkers.push(workers(day)[0]);
      if (schedule.days[day] || new Date(day).getUTCDay() === 0) {
        assert.equal(workers(day).length, 1, day);
        assert.equal(entries[key(workers(day)[0], day)].startTime, "07:00");
      }
    }
  }
  for (let i = 3; i < holidayWorkers.length; i++)
    assert.equal(new Set(holidayWorkers.slice(i - 3, i + 1)).size, 4);
  for (let mon = "2026-12-07"; mon < "2029-01-22"; mon = plus(mon, 7)) {
    const week = dates(mon, "WEEKLY");
    const owner = workers(week[6])[0];
    assert.ok(!workers(mon).includes(owner), mon);
    assert.ok(!workers(week[4]).includes(owner), mon);
    const count = week.filter((d) => holidays(Number(d.slice(0, 4)))[d]).length;
    for (const id of ids) {
      const off = week.flatMap((day, i) =>
        entries[key(id, day)].type === "DAY_OFF" ? [i] : [],
      );
      assert.equal(off.length, 2, mon + " " + id);
      if (count) continue;
      if (id === owner) assert.deepEqual(off, [0, 4]);
      else assert.ok([1, 2, 3].includes(off[0]) && off[1] === 6);
    }
    for (const [i, day] of week.entries()) {
      const types = ids.map((id) => entries[key(id, day)].type);
      if (!count)
        assert.equal(
          types.filter((t) => t === "DAY_OFF").length,
          [1, 1, 1, 1, 1, 0, 3][i],
        );
      if (holidays(Number(day.slice(0, 4)))[day])
        assert.equal(types.filter((t) => t === "HOLIDAY").length, 3);
    }
    if (!count)
      assert.deepEqual(
        week.map((day) => workers(day).length),
        [3, 3, 3, 3, 3, 4, 1],
      );
  }
});
test("Caixa mantém terça e domingo livres sem alterar os plantões dos frentistas", () => {
  const cashier = {
    ...station.employees[0],
    id: "v",
    position: "Caixa",
    displayName: "Vânia",
  };
  const intermediate = {
    ...shift,
    id: "mid",
    name: "Intermediário",
    startTime: "08:00",
    endTime: "18:00",
  };
  const shifts = [
    shift,
    intermediate,
    { ...shift, id: "late", startTime: "10:00", endTime: "20:00" },
  ];
  const withCashier = {
    ...station,
    shifts,
    employees: [...station.employees, cashier],
  };
  const base = buildMonth({ ...station, shifts }, "2026-04", ids).schedule;
  const { schedule } = buildMonth(withCashier, "2026-04", [...ids, "v"]);
  assert.equal(schedule.employees.length, 5);
  assert.deepEqual(validate(schedule, withCashier).errors, []);
  for (const d of dates(schedule.startDate, "MONTHLY")) {
    const entry = schedule.entries[key("v", d)];
    if (work(entry)) assert.deepEqual(entry, snapshot(intermediate), d);
    const fixed = [0, 2].includes(new Date(d).getUTCDay());
    assert.equal(
      entry.type,
      schedule.days[d]
        ? "HOLIDAY"
        : fixed || d === "2026-04-25"
          ? "DAY_OFF"
          : "WORK",
      d,
    );
    for (const id of ids)
      assert.deepEqual(schedule.entries[key(id, d)], base.entries[key(id, d)]);
  }
  const fallback = buildMonth({ ...withCashier, shifts: [shift] }, "2027-03", [
    ...ids,
    "v",
  ]).schedule.entries[key("v", "2027-03-08")];
  assert.deepEqual(
    [fallback.type, fallback.startTime, fallback.endTime],
    ["CUSTOM", "08:00", "18:00"],
  );
  assert.throws(() => buildMonth(withCashier, "2026-04", ["a", "b", "c", "v"]));
});
test("Março preserva a semana finalizada e gera normalmente de 08 a 31", () => {
  const cashier = {
    ...station.employees[0],
    id: "v",
    position: "Caixa",
    displayName: "Vânia",
  };
  const team = { ...station, employees: [...station.employees, cashier] };
  const selected = [...ids, "v"];
  const generate = (sources: Schedule[]) =>
    buildMonth({ ...team, schedules: sources }, "2027-03", selected).schedule;
  const base = generate([]);
  const source: Schedule = {
    ...base,
    id: "weekly",
    period: "WEEKLY",
    status: "FINALIZED",
    endDate: "2027-03-07",
    days: { "2027-03-04": "Observação" },
    employees: [...base.employees]
      .reverse()
      .map((p, order) => ({ ...p, order })),
    entries: {},
  };
  for (const day of dates(source.startDate, "WEEKLY"))
    for (const id of selected) {
      const k = key(id, day);
      source.entries[k] = { ...base.entries[k] };
    }
  source.entries[key("v", "2027-03-01")] = {
    type: "CUSTOM",
    startTime: "08:00",
    endTime: "18:00",
    breakMinutes: 60,
    color: "#123456",
  };
  source.entries[key("a", "2027-03-02")] = { type: "VACATION" };
  const original = structuredClone(source);
  const result = generate([source]);
  assert.deepEqual(result.employees, source.employees);
  assert.equal(result.days["2027-03-04"], "Observação");
  assert.equal(result.status, "DRAFT");
  for (const [k, v] of Object.entries(base.entries))
    assert.deepEqual(result.entries[k], source.entries[k] ?? v);
  assert.deepEqual(source, original);
  assert.deepEqual(generate([{ ...source, status: "DRAFT" }]), base);
  assert.throws(() => generate([source, source]), /duas escalas/);
  assert.throws(() => generate([{ ...source, entries: {} }]), /Falta/);
  assert.throws(
    () => generate([{ ...source, employees: source.employees.slice(1) }]),
    /mesma equipe/,
  );
});
test("Abril respeita as folgas reais de março, inclusive trocas manuais", () => {
  const march = buildMonth(station, "2027-03", ids).schedule;
  march.status = "FINALIZED";
  const [ezequias, rafael, roberto, luiz] = ids;
  function setRest(day: string, rest: string) {
    for (const id of ids)
      march.entries[key(id, day)] =
        id === rest ? { type: "DAY_OFF" } : snapshot(shift);
  }
  setRest("2027-03-29", luiz);
  setRest("2027-03-30", roberto);
  setRest("2027-03-31", rafael);
  for (const id of ids)
    march.entries[key(id, "2027-03-26")] =
      id === rafael ? snapshot(shift) : { type: "HOLIDAY" };
  const april = () =>
    generateMonth({ ...station, schedules: [march] }, "2027-04", ids);
  const { schedule, historicalDays } = april();
  assert.deepEqual(historicalDays, ["2027-03-29", "2027-03-30", "2027-03-31"]);
  assert.equal(schedule.entries[key(ezequias, "2027-04-01")].type, "DAY_OFF");
  assert.equal(schedule.entries[key(luiz, "2027-04-02")].type, "DAY_OFF");
  assert.deepEqual(
    ids.filter((id) => work(schedule.entries[key(id, "2027-04-04")])),
    [luiz],
  );
  assert.ok(work(schedule.entries[key(roberto, "2027-04-21")]));
  setRest("2027-03-29", ezequias);
  assert.ok(work(april().schedule.entries[key(ezequias, "2027-04-04")]));
  setRest("2027-03-29", rafael);
  assert.throws(april, /5x2/);
  march.status = "DRAFT";
  setRest("2027-03-29", luiz);
  assert.equal(april().usingDraft, true);
  assert.ok(work(april().schedule.entries[key(luiz, "2027-04-04")]));
});
test("Viradas consecutivas mantêm duas folgas por semana", () => {
  const history: Schedule[] = [];
  const entries: Schedule["entries"] = {};
  for (let n = 0; n < 36; n++) {
    const month =
      2026 + Math.floor(n / 12) + "-" + String((n % 12) + 1).padStart(2, "0");
    const { schedule } = buildMonth(station, month, ids, history);
    schedule.status = "FINALIZED";
    history.push(schedule);
    Object.assign(entries, schedule.entries);
  }
  for (let d = "2026-01-05"; d <= "2028-12-25"; d = plus(d, 7)) {
    for (const id of ids)
      assert.equal(
        dates(d, "WEEKLY").filter(
          (day) => entries[key(id, day)].type === "DAY_OFF",
        ).length,
        2,
        d,
      );
  }
});

test("O editor completa só o início do mês com registros finalizados", () => {
  const may: Schedule = {
    ...s,
    period: "MONTHLY",
    startDate: "2027-05-01",
    endDate: "2027-05-31",
  };
  const april: Schedule = {
    ...may,
    id: "april",
    startDate: "2027-04-01",
    endDate: "2027-04-30",
    status: "FINALIZED",
    entries: { [key("a", "2027-04-30")]: snapshot(shift) },
  };
  const previous = previousWeekDays(may, [
    {
      ...april,
      id: "draft",
      status: "DRAFT",
      entries: { [key("a", "2027-04-30")]: { type: "DAY_OFF" } },
    },
    april,
  ]);
  assert.deepEqual(
    previous.map((x) => x.day),
    dates("2027-04-26", "WEEKLY").slice(0, 5),
  );
  assert.equal(previous[4].entryFor("a")?.type, "WORK");
  assert.equal(previous[4].entryFor("b"), undefined);
  assert.equal(previous[0].entryFor("a"), undefined);
  assert.deepEqual(weeks(may).at(-1), ["2027-05-31"]);
  assert.equal(weeks(may).flat().length, 31);
  assert.equal(
    previousWeekDays({ ...may, startDate: "2027-06-01" }, [])[0].day,
    "2027-05-31",
  );
  assert.equal(
    previousWeekDays({ ...may, startDate: "2027-03-01" }, []).length,
    0,
  );
  assert.equal(previousWeekDays({ ...may, period: "WEEKLY" }, []).length, 0);
});

test("Arquivo considera o fim da escala, inclusive na virada do ano", () => {
  const crossing = { ...s, startDate: "2026-12-28", endDate: "2027-01-03" };
  for (const status of ["FINALIZED", "DRAFT"] as const) {
    const item = { ...crossing, status };
    assert.equal(isArchived(item, "2026-12-27"), false);
    assert.equal(isArchived(item, "2027-01-03"), false);
    assert.equal(isArchived(item, "2027-01-04"), true);
  }
});
test("Excel confere 5x2, folgas do caixa, plantões e duplicidade mensal", () => {
  const cashier = {
    ...station.employees[0],
    id: "v",
    position: "Caixa",
    displayName: "Vânia",
  };
  const local = { ...station, employees: [...station.employees, cashier] };
  const { schedule } = buildMonth(local, "2027-02", [...ids, "v"]);
  assert.deepEqual(checkImport(structuredClone(schedule), local), []);
  for (const status of ["FINALIZED", "DRAFT"] as const) {
    const existing = { ...local, schedules: [{ ...schedule, status }] };
    assert.throws(() => checkImport(schedule, existing), /Já existe/);
    assert.throws(() => buildMonth(existing, "2027-02", ids), /Já existe/);
  }
  const bad = structuredClone(schedule);
  bad.entries[key("v", "2027-02-02")] = snapshot(shift);
  for (const id of ids) bad.entries[key(id, "2027-02-07")] = snapshot(shift);
  const issues = checkImport(bad, local).join(" ");
  assert.match(issues, /caixa/);
  assert.match(issues, /um frentista/);
  assert.match(issues, /5x2/);
  assert.match(issues, /07:00/);
});
test("Excel preserva um mês gerado, inclusive feriados e virada da semana", () => {
  const history: Schedule[] = [];
  for (let n = 0; n < 24; n++) {
    const month =
      2027 + Math.floor(n / 12) + "-" + String((n % 12) + 1).padStart(2, "0");
    const { schedule } = buildMonth(station, month, ids, history);
    assert.deepEqual(
      checkImport(structuredClone(schedule), {
        ...station,
        schedules: history,
      }),
      [],
      month,
    );
    schedule.status = "FINALIZED";
    history.push(schedule);
  }
});

import { changeVacations, vacationLabels } from "../src/vacations";
test("Férias incluem os dois limites e podem atravessar meses e anos", () => {
  const period = { start: "2027-12-30", end: "2028-01-03" };
  const oneDay = { start: "2028-01-04", end: "2028-01-04" };
  const periods = changeVacations([oneDay], undefined, period);
  assert.deepEqual(periods, [period, oneDay]);
  assert.deepEqual(vacationLabels(periods, "2027-12-27", "2028-01-02"), [
    "30/12 a 02/01",
  ]);
  assert.deepEqual(vacationLabels(periods, "2028-01-03", "2028-01-09"), [
    "03/01",
    "04/01",
  ]);
  assert.deepEqual(vacationLabels(periods, "2028-01-05", "2028-01-11"), []);
  assert.deepEqual(changeVacations(periods, period), [oneDay]);
  const edited = { ...period, end: "2028-01-01" };
  assert.deepEqual(changeVacations(periods, period, edited), [edited, oneDay]);
  assert.throws(() => changeVacations([edited], period, oneDay), /alterado/);
  assert.throws(
    () =>
      changeVacations(periods, undefined, {
        start: period.end,
        end: oneDay.end,
      }),
    /existem/,
  );
  assert.throws(
    () =>
      changeVacations([], undefined, { start: "2027-02-29", end: period.end }),
    /válidas/,
  );
  assert.throws(
    () =>
      changeVacations([], undefined, { start: period.end, end: period.start }),
    /válidas/,
  );
});
test("Férias agendadas não mudam equipe, turnos, folgas ou rodízio do caixa e frentistas", () => {
  const cashier = {
    ...station.employees[0],
    id: "v",
    position: "Caixa",
    displayName: "Vânia",
  };
  const before = { ...station, employees: [...station.employees, cashier] };
  const selected = [...ids, "v"];
  const original = buildMonth(before, "2027-05", selected).schedule;
  const after = {
    ...before,
    employees: before.employees.map((p) => ({
      ...p,
      vacations: [{ start: "2027-04-26", end: "2027-06-02" }],
    })),
  };
  const result = buildMonth(after, "2027-05", selected).schedule;
  assert.deepEqual(result, original);
  assert.deepEqual(validate(original, after), validate(original, before));
  assert.deepEqual(checkImport(result, after), []);
  assert.equal(Object.keys(result.entries).length, 155);
});

test("Geração mensal exige o mês imediatamente anterior, inclusive quando começa na segunda", () => {
  const march = buildMonth(station, "2027-03", ids).schedule;
  const onlyMarch = { ...station, schedules: [march] };
  assert.equal(
    generateMonth(onlyMarch, "2027-04", ids).schedule.startDate,
    "2027-04-01",
  );
  assert.throws(
    () => generateMonth(onlyMarch, "2027-05", ids),
    /abril de 2027/,
  );
  assert.throws(
    () => generateMonth(onlyMarch, "2027-11", ids),
    /outubro de 2027/,
  );
  assert.throws(
    () => generateMonth(station, "2027-03", ids),
    /fevereiro de 2027/,
  );
  assert.throws(() => generateMonth(onlyMarch, "2027-03", ids), /Já existe/);
  delete march.entries[key(ids[0], "2027-03-31")];
  assert.throws(() => generateMonth(onlyMarch, "2027-04", ids), /31\/03\/2027/);
});
test("Janeiro exige dezembro do ano anterior e aceita o histórico arquivado", () => {
  const december = buildMonth(station, "2026-12", ids).schedule;
  december.status = "FINALIZED";
  assert.throws(
    () => generateMonth(station, "2027-01", ids),
    /dezembro de 2026/,
  );
  const january = generateMonth(
    { ...station, schedules: [december] },
    "2027-01",
    ids,
  );
  assert.equal(january.usingDraft, false);
  assert.equal(january.historicalDays.at(-1), "2026-12-31");
});

test("Feriado de 26/03/2027 transfere a folga do plantonista de domingo para sábado", () => {
  const s = buildMonth(station, "2027-03", ids).schedule;
  const week = dates("2027-03-22", "WEEKLY");
  const owner = s.employees.find((p) =>
    work(s.entries[key(p.employeeId, week[6])]),
  )!;
  owner.displayName = "Ezequias";
  const id = owner.employeeId;
  assert.equal(s.entries[key(id, week[4])].type, "HOLIDAY");
  assert.equal(s.entries[key(id, week[5])].type, "DAY_OFF");
  assert.equal(s.entries[key(id, week[0])].type, "DAY_OFF");
  const legacy = structuredClone(s);
  legacy.entries[key(id, week[4])] = { type: "DAY_OFF" };
  legacy.entries[key(id, week[5])] = snapshot(shift);
  assert.equal(summary(legacy, owner, week, station).off, 1);
  assert.match(validate(legacy, station).errors.join(" "), /feriado não conta/);
  assert.ok(checkImport(structuredClone(legacy), station).length);
  const repair = holidayRepair(legacy, week)!;
  assert.deepEqual(repair.entries, s.entries);
  assert.equal(legacy.entries[key(id, week[4])].type, "DAY_OFF");
  assert.equal(holidayRepair(s, week), undefined);
});
