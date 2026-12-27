import type JSZip from "jszip";
import {
  absences,
  dates,
  key,
  member,
  plus,
  snapshot,
  valid,
  type Entry,
  type Period,
  type Person,
  type Schedule,
  type Shift,
} from "./domain";

const normalize = (s: string) =>
  s
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
type Row = Record<number, string>;
export type Sheet = { name: string; rows: Row[] };

// Read only worksheet text and cached values. Never follow external relationships.
export async function readExcel(file: File): Promise<Sheet[]> {
  if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024)
    throw Error("Escolha uma planilha .xlsx de até 5 MB.");
  const { default: Zip } = await import("jszip");
  const zip = await Zip.loadAsync(await file.arrayBuffer());
  let budget = 20 * 1024 * 1024;
  async function xml(path: string) {
    const part = zip.file(path);
    if (!part) throw Error("Estrutura do Excel incompleta.");
    const text = await new Promise<string>((resolve, reject) => {
      const stream = (
        part as typeof part & {
          internalStream(
            type: "uint8array",
          ): JSZip.JSZipStreamHelper<Uint8Array>;
        }
      ).internalStream("uint8array");
      const decoder = new TextDecoder();
      let value = "";
      stream
        .on("data", (chunk) => {
          budget -= chunk.length;
          if (budget < 0) {
            stream.pause();
            reject(Error("Planilha muito grande."));
            return;
          }
          value += decoder.decode(chunk, { stream: true });
        })
        .on("error", reject)
        .on("end", () => resolve(value + decoder.decode()))
        .resume();
    });
    if (/<!DOCTYPE/i.test(text)) throw Error("XML não suportado.");
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (doc.querySelector("parsererror")) throw Error("XML inválido.");
    return doc;
  }
  const book = await xml("xl/workbook.xml");
  const rels = await xml("xl/_rels/workbook.xml.rels");
  const strings = zip.file("xl/sharedStrings.xml")
    ? Array.from(
        (await xml("xl/sharedStrings.xml")).querySelectorAll("si"),
        (n) => n.textContent ?? "",
      )
    : [];
  const sheets: Sheet[] = [];
  for (const sheet of book.querySelectorAll("sheet")) {
    const id = sheet.getAttribute("r:id");
    const path = Array.from(rels.querySelectorAll("Relationship"))
      .find((r) => r.getAttribute("Id") === id)
      ?.getAttribute("Target")
      ?.replace(/^\/?xl\//, "");
    if (!path?.startsWith("worksheets/")) continue;
    const doc = await xml("xl/" + path);
    const rows: Row[] = [];
    for (const row of doc.querySelectorAll("sheetData row")) {
      const values: Row = {};
      for (const cell of row.querySelectorAll("c")) {
        const letters = cell.getAttribute("r")?.match(/^[A-Z]+/)?.[0];
        if (!letters) continue;
        const col = Array.from(letters).reduce(
          (n, c) => n * 26 + c.charCodeAt(0) - 64,
          0,
        );
        const raw = cell.querySelector("v")?.textContent ?? "";
        const type = cell.getAttribute("t");
        const text =
          type === "s"
            ? strings[Number(raw)]
            : type === "inlineStr"
              ? cell.querySelector("is")?.textContent
              : raw;
        if (text?.trim()) values[col] = text.trim();
      }
      if (Object.keys(values).length) rows.push(values);
    }
    sheets.push({ name: sheet.getAttribute("name") || "Planilha", rows });
  }
  if (!sheets.length) throw Error("Nenhuma aba encontrada.");
  return sheets;
}

function headerDate(value: string) {
  const m = value.match(/^(\d{1,2})[/-](\d{1,2})[/-]0?(\d{4})(?:\s|$)/);
  if (!m)
    return /^\d{5}$/.test(value)
      ? plus("1899-12-30", Number(value))
      : undefined;
  const iso = m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0");
  return plus(iso, 0) === iso ? iso : undefined;
}
export function parseHours(text: string, shifts: Shift[]): Entry | undefined {
  const m = normalize(text).match(
    /^(\d{1,2})(?::(\d{2}))?\s*h?\s*(?:a|as|[-–])\s*(\d{1,2})(?::(\d{2}))?\s*h?$/,
  );
  if (!m) return;
  const hours = {
    startTime: m[1].padStart(2, "0") + ":" + (m[2] || "00"),
    endTime: m[3].padStart(2, "0") + ":" + (m[4] || "00"),
  };
  if (!valid(hours)) return;
  const matches = shifts.filter(
    (s) =>
      s.active &&
      s.startTime === hours.startTime &&
      s.endTime === hours.endTime,
  );
  return matches.length === 1
    ? snapshot(matches[0])
    : { ...hours, type: "CUSTOM", breakMinutes: null, color: "#003da5" };
}
export function parseSheet(rows: Row[], shifts: Shift[]) {
  const days = new Set<string>(),
    people = new Map<string, string>(),
    entries = new Map<string, Entry>(),
    seen = new Set<string>();
  const issues: string[] = [];
  let columns = new Map<number, string>();
  for (const row of rows) {
    const header = new Map<number, string>();
    for (const [col, value] of Object.entries(row)) {
      const d = headerDate(value);
      if (
        d &&
        (normalize(row[+col - 1] || "") === "horario" ||
          value.includes("/") ||
          value.includes("-"))
      )
        header.set(+col, d);
    }
    if (header.size) {
      columns = header;
      for (const d of columns.values()) days.add(d);
      continue;
    }
    for (const [col, d] of columns) {
      const text = row[col] || "",
        hour = row[col - 1] || "";
      if (!text && !hour) continue;
      const match = text.match(
        /^(.+?)\s+(trabalha|folga|f[eé]rias|atestado|feriado)$/i,
      );
      if (!match) {
        issues.push(d + " · Revisar: " + [hour, text].join(" "));
        continue;
      }
      const name = match[1].trim(),
        id = normalize(name),
        cell = key(id, d);
      if (!people.has(id)) people.set(id, name);
      if (seen.has(cell)) {
        entries.delete(cell);
        issues.push(d + " · " + name + ": registro repetido");
        continue;
      }
      seen.add(cell);
      const status = normalize(match[2]);
      const type = (Object.keys(absences) as (keyof typeof absences)[]).find(
        (k) => normalize(absences[k]) === status,
      );
      const entry = type ? { type } : parseHours(hour, shifts);
      if (type && hour)
        issues.push(d + " · " + name + ": há horário e " + status);
      else if (entry) entries.set(cell, entry);
      else
        issues.push(
          d +
            " · " +
            name +
            ": " +
            (hour ? "horário inválido (" + hour + ")" : "trabalha sem horário"),
        );
    }
  }
  const sorted = [...days].sort();
  if (!people.size || !sorted.length)
    throw Error(
      "Não encontrei pares de horário e data com registros como “Luiz trabalha” ou “Luiz folga”.",
    );
  return { days: sorted, people, entries, issues };
}
export type Parsed = ReturnType<typeof parseSheet>;
export function ranges(days: string[]) {
  const options: { start: string; period: Period; days: string[] }[] = [];
  function add(start: string, period: Period) {
    const range = dates(start, period);
    if (range.every((d) => days.includes(d)))
      options.push({ start, period, days: range });
  }
  for (const d of days) if (d.endsWith("-01")) add(d, "MONTHLY");
  if (days.length === 21) add(days[0], "THREE_WEEKS");
  if (days.length === 14) add(days[0], "BIWEEKLY");
  for (let i = 0; i < days.length; i += 7) add(days[i], "WEEKLY");
  return options;
}
export function importOptions(days: string[]) {
  const periods = ranges(days);
  const options = periods.map((period) => ({ ...period, parts: [period] }));
  const weeks = periods.filter((p) => p.period === "WEEKLY");
  if (weeks.length > 1 && weeks.length * 7 === days.length) {
    const all = { ...weeks[0], days, parts: weeks };
    if (periods.some((p) => p.days.length === days.length)) options.push(all);
    else options.unshift(all);
  }
  return options;
}
export function matchPeople(parsed: Parsed, employees: Person[]) {
  return Object.fromEntries(
    [...parsed.people.keys()].map((id) => {
      const hits = employees.filter(
        (p) =>
          p.active && [p.name, p.displayName].some((s) => normalize(s) === id),
      );
      return [id, hits.length === 1 ? hits[0].id : ""];
    }),
  );
}
export function draft(
  parsed: Parsed,
  range: ReturnType<typeof ranges>[number],
  mapping: Record<string, string>,
  employees: Person[],
  name: string,
  id: string,
): Schedule {
  const entries: Schedule["entries"] = {},
    participants: Schedule["employees"] = [];
  for (const person of parsed.people.keys()) {
    const p = employees.find((e) => e.id === mapping[person] && e.active);
    if (!p || participants.some((m) => m.employeeId === p.id))
      throw Error("Associe cada nome a um funcionário ativo diferente.");
    participants.push(member(p, participants.length));
    for (const d of range.days) {
      const e = parsed.entries.get(key(person, d));
      if (e) entries[key(p.id, d)] = e;
    }
  }
  return {
    id,
    name: name.trim(),
    period: range.period,
    startDate: range.start,
    endDate: range.days.at(-1)!,
    employees: participants,
    entries,
    status: "DRAFT",
    revision: 0,
    days: {},
    privateNotes: "",
    publicNotes: "",
  };
}
