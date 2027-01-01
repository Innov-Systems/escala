import ScheduleName from "./ScheduleName";
import { useState, useEffect } from "react";
import Automatic from "./Automatic";
import Link from "next/link";
import { Users, Clock, CalendarDays, Coffee, UserPlus } from "lucide-react";
import { useStore } from "./Shell";
import { clock, date, key, label, work, type Schedule } from "@/domain";
import { validate } from "@/validate";
import css from "./Dashboard.module.css";
export default function Dashboard() {
  const { data } = useStore(),
    [{ today, time }, set] = useState(clock);
  useEffect(() => {
    const timer = setInterval(() => set(clock()), 30000);
    return () => clearInterval(timer);
  }, []);
  const all = data.schedules,
    current = all.filter(
      (s) =>
        s.status === "FINALIZED" && s.startDate <= today && s.endDate >= today,
    );
  const seen = new Set<string>();
  const rows = current.flatMap((s) =>
    s.employees
      .filter((p) => {
        if (seen.has(p.employeeId)) return false;
        seen.add(p.employeeId);
        return true;
      })
      .map((p) => {
        const e = s.entries[key(p.employeeId, today)];
        const now = work(e) && time >= e.startTime! && time < e.endTime!;
        return {
          p,
          e,
          now,
          status: now
            ? "No horário previsto"
            : work(e)
              ? time < e.startTime!
                ? "Escalado"
                : "Turno encerrado"
              : label(e),
        };
      }),
  );
  const cards = [
    [
      "Funcionários ativos",
      data.employees.filter((x) => x.active).length,
      Users,
    ],
    ["Escalados hoje", rows.filter((x) => work(x.e)).length, Clock],
    [
      "De folga hoje",
      rows.filter((x) => x.e?.type === "DAY_OFF").length,
      Coffee,
    ],
    ["Escalas criadas", all.length, CalendarDays],
  ] as const;
  function list(items: Schedule[]) {
    return items.length ? (
      items.map((s) => (
        <Link key={s.id} href={"/escalas/" + s.id}>
          {s.name}
          <small>
            {date(s.startDate)} ·{" "}
            {s.status === "DRAFT" ? "Rascunho" : "Finalizada"}
          </small>
        </Link>
      ))
    ) : (
      <p>Nenhuma escala neste período.</p>
    );
  }
  const alerts = all
    .filter((s) => s.endDate >= today)
    .map((s) => ({ s, ...validate(s, data) }))
    .filter((r) => r.errors.length + r.warnings.length);
  return (
    <>
      <header>
        <div>
          <h1>Visão geral</h1>
          <p>
            {date(today, "EEEE, dd 'de' MMMM")} · {time}
          </p>
        </div>
        <div className="row">
          <Link className="btn" href="/funcionarios?novo=1">
            <UserPlus size={16} />
            Cadastrar funcionário
          </Link>
          <Automatic />
        </div>
      </header>
      <div className={css.cards}>
        {cards.map(([title, n, Icon], i) => (
          <article key={title}>
            <Icon />
            <strong>{n}</strong>
            {title}
            {i === 1 && (
              <small>
                {rows.filter((r) => r.now).length} no horário previsto
              </small>
            )}
          </article>
        ))}
      </div>
      <section>
        <header>
          <h2>Escala de hoje</h2>
          <Link href="/escalas">Ver escalas →</Link>
        </header>
        {!current.length ? (
          <p>Nenhuma escala finalizada para hoje.</p>
        ) : (
          <div className="scroll">
            {current.length > 1 && (
              <p className="warn">
                Há sobreposição. Para cada pessoa, exibimos a escala criada mais
                recentemente.
              </p>
            )}
            <table>
              <thead>
                <tr>
                  <th>Funcionário</th>
                  <th>Horário</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ p, e, now, status }) => (
                  <tr key={p.employeeId}>
                    <td>
                      <ScheduleName person={p} start={today} end={today} />
                    </td>
                    <td>{work(e) ? label(e) : "—"}</td>
                    <td>
                      <span className={now ? "badge green" : "badge"}>
                        {status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className={css.lists}>
        <section>
          <h2>Próximas escalas</h2>
          {list(
            all
              .filter((s) => s.startDate > today)
              .sort((a, b) => a.startDate.localeCompare(b.startDate))
              .slice(0, 4),
          )}
        </section>
        <section>
          <h2>Últimas criadas</h2>
          {list(all.slice(0, 4))}
        </section>
        <section>
          <h2>Alertas</h2>
          {alerts.length ? (
            alerts.map(({ s, errors, warnings }) => (
              <Link key={s.id} href={"/escalas/" + s.id}>
                {s.name}
                <small>
                  {errors.length} impedimentos · {warnings.length} alertas
                </small>
              </Link>
            ))
          ) : (
            <p>Sem alertas atuais.</p>
          )}
        </section>
      </div>
    </>
  );
}
