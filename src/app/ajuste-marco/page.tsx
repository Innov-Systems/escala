"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/components/Shell";
import { commit, hydrate } from "@/firebase";
import { date, key, label, work, type Schedule, type Member } from "@/domain";

const day = (n: number) => "2027-03-" + String(n).padStart(2, "0");
const cell = (s: Schedule, p: Member, n: number) =>
  s.entries[key(p.employeeId, day(n))];
const sunday = [7, 14, 21, 28];

function prepare(schedules: Schedule[]) {
  const matches = schedules.filter(
    (s) =>
      s.startDate === day(1) && s.endDate === day(31) && s.period === "MONTHLY",
  );
  if (matches.length !== 1)
    throw Error("Confira a escala mensal de março de 2027.");
  const original = matches[0];
  const team = original.employees.filter((p) =>
    ["Luiz", "Ezequias", "Rafael", "Roberto"].includes(p.displayName),
  );
  if (team.length !== 4 || original.employees.length !== 5)
    throw Error("Confira os participantes de março.");
  const owner = (s: Schedule, n: number) => {
    const people = s.employees.filter((p) => work(cell(s, p, n)));
    if (people.length !== 1 || !team.includes(people[0]))
      throw Error("Confira o plantão de " + date(day(n)));
    return people[0];
  };
  const [first, second, third, last] = sunday.map((n) => owner(original, n));
  if (first.displayName !== "Roberto" || second !== first)
    throw Error(
      "O plantão de Roberto já não se repete nos domingos 07 e 14/03. Nenhuma alteração necessária.",
    );
  const free = team.filter((p) => ![first, third, last].includes(p));
  if (free.length !== 1)
    throw Error("Confira também os plantões de 21 e 28/03.");
  const sub = free[0];
  const entries = { ...original.entries };
  const changes: { n: number; a: string; b: string }[] = [];
  for (let n = 8; n <= 14; n++) {
    const a = cell(original, first, n),
      b = cell(original, sub, n);
    if (!a || !b) throw Error("Semana incompleta.");
    if (work(a) === work(b)) continue;
    if (a.type !== "DAY_OFF" && b.type !== "DAY_OFF")
      throw Error("Confira as ausências em " + date(day(n)));
    entries[key(first.employeeId, day(n))] = b;
    entries[key(sub.employeeId, day(n))] = a;
    changes.push({ n, a: label(b), b: label(a) });
  }
  const next = { ...original, entries };
  if (
    changes.length !== 4 ||
    ![8, 12, 14].every((d) => changes.some((c) => c.n === d)) ||
    !changes.some((c) => c.n >= 9 && c.n <= 11) ||
    !work(cell(next, first, 8)) ||
    !work(cell(next, first, 12)) ||
    new Set(sunday.map((d) => owner(next, d))).size !== 4
  )
    throw Error("Confira as folgas de 08 a 14/03 antes de alterar.");
  const april = schedules.find(
    (s) => s.startDate === "2027-04-01" && s.period === "MONTHLY",
  );
  const repeated =
    april && work(april.entries[key(last.employeeId, "2027-04-04")]);
  return {
    original,
    next,
    changes,
    sub,
    owners: sunday.map((d) => owner(next, d).displayName),
    repeated,
  };
}

export default function MarchCorrection() {
  const { data, refresh } = useStore();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (process.env.NODE_ENV !== "development") return null;
  let plan: ReturnType<typeof prepare>;
  try {
    plan = prepare(data.schedules);
  } catch (e) {
    return (
      <section>{e instanceof Error ? e.message : "Confira a escala."}</section>
    );
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      await commit(plan.next, plan.original);
    } catch {
      setError(
        "Não foi possível salvar. Recarregue e confira se a escala foi alterada.",
      );
      setBusy(false);
      return;
    }
    try {
      const saved = await hydrate(plan.next);
      if (
        Object.keys(plan.next.entries).some(
          (k) => label(plan.next.entries[k]) !== label(saved.entries[k]),
        )
      )
        throw Error();
      await refresh();
      router.push("/escalas/" + plan.original.id);
    } catch {
      setError(
        "Alteração enviada. Reabra a escala para conferir os registros.",
      );
    }
  }
  return (
    <section className="stack">
      <h1>Rodízio de março de 2027</h1>
      <p>
        Domingos após a troca ·{" "}
        {plan.owners
          .map((name, i) => date(day(sunday[i]), "dd/MM") + " " + name)
          .join(" · ")}
      </p>
      <p>
        Somente os horários abaixo serão alterados. A primeira semana e a
        situação da escala serão preservadas.
      </p>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Roberto</th>
            <th>{plan.sub.displayName}</th>
          </tr>
        </thead>
        <tbody>
          {plan.changes.map((c) => (
            <tr key={c.n}>
              <td>{date(day(c.n), "EEE dd/MM")}</td>
              <td>{c.a}</td>
              <td>{c.b}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {plan.repeated && (
        <p className="warn">
          Confira também o domingo de 04/04. O plantonista é o mesmo de 28/03.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy} onClick={save}>
        {busy ? "Salvando…" : "Aplicar trocas em março"}
      </button>
    </section>
  );
}
