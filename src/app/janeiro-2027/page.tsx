"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/components/Shell";
import { hydrate, commit, monthlyId } from "@/firebase";
import { generateMonth, finalizedWeeks } from "@/automatic";
import {
  key,
  dates,
  date,
  label,
  snapshot,
  type Schedule,
  type Data,
} from "@/domain";
import { validate } from "@/validate";

async function prepare(data: Data) {
  const month = "2027-01";
  if (
    data.schedules.some(
      (s) => s.period === "MONTHLY" && s.startDate === "2027-01-01",
    )
  )
    throw Error("Já existe uma escala mensal de janeiro de 2027.");
  const weeks = finalizedWeeks(data.schedules, month).filter(
    (w) => w.startDate >= "2027-01-04",
  );
  const days = dates("2027-01-01", "MONTHLY");
  if (
    weeks.length !== 4 ||
    weeks.some(
      (s, i) =>
        s.startDate !== days[3 + i * 7] || s.endDate !== days[9 + i * 7],
    )
  )
    throw Error("Confira as quatro semanas finalizadas de 04 a 31/01.");
  const people = weeks[0].employees;
  const times = new Map([
    ["luiz", "06:00"],
    ["roberto", "06:00"],
    ["ezequias", "10:00"],
    ["rafael", "10:00"],
    ["vania", "08:00"],
  ]);
  const names = people.map((p) =>
    p.displayName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase(),
  );
  if (
    people.length !== 5 ||
    new Set(names).size !== 5 ||
    names.some((n) => !times.has(n))
  )
    throw Error("Confira os nomes dos cinco participantes.");
  const { schedule } = generateMonth(
    data,
    month,
    people.map((p) => p.employeeId),
    await Promise.all(weeks.map(hydrate)),
  );
  people.forEach((p, i) => {
    const name = names[i];
    const shifts = data.shifts.filter(
      (t) =>
        t.active &&
        t.startTime === times.get(name) &&
        t.endTime ===
          (
            { "06:00": "16:00", "08:00": "18:00", "10:00": "20:00" } as Record<
              string,
              string
            >
          )[t.startTime],
    );
    if (shifts.length !== 1) throw Error("Confira o turno de " + p.displayName);
    schedule.entries[key(p.employeeId, days[0])] = { type: "DAY_OFF" };
    schedule.entries[key(p.employeeId, days[1])] = snapshot(shifts[0]);
    schedule.entries[key(p.employeeId, days[2])] =
      name === "rafael"
        ? {
            type: "CUSTOM",
            startTime: "07:00",
            endTime: "12:00",
            breakMinutes: null,
            color: "#003da5",
          }
        : { type: "DAY_OFF" };
  });
  const { errors } = validate(schedule, data);
  if (errors.length || Object.keys(schedule.entries).length !== 155)
    throw Error("Confira os registros das semanas finalizadas.");
  return schedule;
}
export default function January() {
  const { data, refresh } = useStore();
  const router = useRouter();
  const [draft, setDraft] = useState<Schedule>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    let active = true;
    prepare(data)
      .then((s) => {
        if (active) setDraft(s);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [data]);
  if (process.env.NODE_ENV !== "development") return null;
  if (error) return <section role="alert">{error}</section>;
  if (!draft)
    return <section>Conferindo as quatro semanas de janeiro…</section>;
  return (
    <section className="stack">
      <h1>Janeiro de 2027</h1>
      <p>
        De 01 a 03/01, horários da imagem. De 04 a 31/01, cópia das quatro
        semanas finalizadas. Os originais serão mantidos.
      </p>
      <button
        className="primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const id = monthlyId(draft.startDate);
          try {
            await commit({ ...draft, id });
          } catch {
            setError(
              "Confira a conexão e a lista de escalas antes de tentar novamente.",
            );
            return;
          }
          try {
            await refresh();
          } finally {
            router.push("/escalas/" + id);
          }
        }}
      >
        {busy ? "Salvando…" : "Criar rascunho de janeiro"}
      </button>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Dia</th>
              {draft.employees.map((p) => (
                <th key={p.employeeId}>{p.displayName}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dates(draft.startDate, draft.period).map((d) => (
              <tr key={d}>
                <td>{date(d, "dd/MM")}</td>
                {draft.employees.map((p) => (
                  <td key={p.employeeId}>
                    {label(draft.entries[key(p.employeeId, d)])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
