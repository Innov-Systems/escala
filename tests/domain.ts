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
  assert.equal(pages.length, 4);
  assert.equal(new Set(pages.flat()).size, 28);
});

import {
  draft,
  importOptions,
  matchPeople,
  parseSheet,
  ranges,
} from "../src/excel";
test("Importação de 63 dias inclui a semana de março e mantém fevereiro separado como opção", () => {
  const days = [
    ...dates("2027-01-01", "MONTHLY").slice(3),
    ...dates("2027-02-01", "MONTHLY"),
    ...dates("2027-03-01", "WEEKLY"),
  ];
  const [all, month, ...weeks] = importOptions(days);
  assert.equal(all.parts.length, 9);
  assert.deepEqual(
    all.parts.flatMap((part) => part.days),
    days,
  );
  assert.equal(all.parts.at(-1)?.days.at(-1), "2027-03-07");
  assert.deepEqual(month.days, dates("2027-02-01", "MONTHLY"));
  assert.equal(weeks.length, 9);
  assert.equal(importOptions(month.days)[0].period, "MONTHLY");
  assert.equal(
    importOptions(days.slice(1)).some((r) => r.parts.length > 1),
    false,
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
  const range = ranges(parsed.days)[0];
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
test("Excel seleciona quinzena na virada de ano e janeiro completo entre blocos", () => {
  const days = dates("2026-12-21", "BIWEEKLY");
  assert.deepEqual(
    ranges(days).map((r) => r.period),
    ["BIWEEKLY", "WEEKLY", "WEEKLY"],
  );
  const jan = dates("2027-01-01", "MONTHLY");
  assert.deepEqual(ranges([...days.slice(7, 11), ...jan])[0].days, jan);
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
