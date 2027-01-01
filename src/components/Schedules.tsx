import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays, ChevronDown, Archive } from "lucide-react";
import { clock, isArchived, date, periods, type Schedule } from "@/domain";
import { commit } from "@/firebase";
import { confirmChange, saveScheduleChange, showProblem } from "@/alerts";
import { Modal, useStore } from "./Shell";
import Create from "./Create";
import Automatic from "./Automatic";
import ImportExcel from "./ImportExcel";
import Export from "./Export";
import { validate } from "@/validate";
import css from "./Schedules.module.css";
export function Finalize({ s }: { s: Schedule }) {
  const { data, refresh } = useStore();
  async function finalize() {
    const { errors, warnings } = validate(s, data);
    if (errors.length)
      return showProblem("Complete a escala", errors.join("\n"), "warning");
    const message = warnings.length
      ? s.name +
        " · " +
        warnings.length +
        " alerta(s). " +
        warnings.slice(0, 3).join(" • ") +
        " Confirma mesmo assim?"
      : s.name;
    if (await confirmChange("Finalizar escala?", message, "Confirmar"))
      await saveScheduleChange(
        () => commit({ ...s, status: "FINALIZED" }, s),
        refresh,
        "Escala finalizada!",
      );
  }
  return (
    <button className="primary" onClick={finalize}>
      Finalizar
    </button>
  );
}
export default function Schedules({
  archived = false,
}: {
  archived?: boolean;
}) {
  const { data, refresh } = useStore(),
    [month, m] = useState(""),
    [year, y] = useState(""),
    [status, set] = useState(""),
    [copy, dup] = useState<Schedule>();
  const [today, setToday] = useState(() => clock().today);
  useEffect(() => {
    const update = () => setToday(clock().today);
    const timer = window.setInterval(update, 60000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  async function remove(s: Schedule) {
    if (
      await confirmChange(
        "Excluir escala?",
        "A escala “" +
          s.name +
          "” e todos os seus registros serão excluídos permanentemente.",
        "Sim, excluir",
        true,
      )
    )
      await saveScheduleChange(
        () => commit(s, s, true),
        refresh,
        "Escala excluída!",
      );
  }
  const visible = data.schedules.filter(
    (s) => isArchived(s, today) === archived,
  );
  const list = visible
    .filter(
      (s) =>
        (!month || month === s.startDate.slice(5, 7)) &&
        s.startDate.startsWith(year) &&
        (!status || status === s.status),
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const months = new Map<string, Schedule[]>();
  for (const schedule of list) {
    const key = schedule.startDate.slice(0, 7);
    const group = months.get(key);
    if (group) group.push(schedule);
    else months.set(key, [schedule]);
  }
  return (
    <>
      <header>
        <h1>Escalas</h1>
        <div className="row">
          <ImportExcel />
          <Automatic />
        </div>
      </header>
      <nav className={css.tabs} aria-label="Período das escalas">
        <Link href="/escalas" aria-current={!archived ? "page" : undefined}>
          <CalendarDays size={16} aria-hidden="true" />
          Atuais e futuras
        </Link>
        <Link
          href="/escalas/arquivadas"
          aria-current={archived ? "page" : undefined}
        >
          <Archive size={16} aria-hidden="true" />
          Arquivadas
        </Link>
      </nav>
      <div className="row">
        <select aria-label="Mês de início" onChange={(e) => m(e.target.value)}>
          <option value="">Todos os meses</option>
          {Array.from({ length: 12 }, (_, i) =>
            String(i + 1).padStart(2, "0"),
          ).map((n) => (
            <option key={n} value={n}>
              {date("2026-" + n + "-01", "MMMM")}
            </option>
          ))}
        </select>
        <select aria-label="Ano" onChange={(e) => y(e.target.value)}>
          <option value="">Todos os anos</option>
          {[...new Set(visible.map((s) => s.startDate.slice(0, 4)))].map(
            (a) => (
              <option key={a}>{a}</option>
            ),
          )}
        </select>
        <select aria-label="Situação" onChange={(e) => set(e.target.value)}>
          <option value="">Todas as situações</option>
          <option value="FINALIZED">Finalizada</option>
          <option value="DRAFT">Rascunho</option>
        </select>
      </div>
      {!list.length && (
        <section>
          {visible.length
            ? "Nenhuma escala encontrada com esses filtros."
            : archived
              ? "Nenhuma escala arquivada."
              : "Nenhuma escala atual ou futura."}
        </section>
      )}
      {(archived ? [...months].reverse() : [...months]).map(
        ([key, schedules]) => (
          <details key={key} className={css.month}>
            <summary>
              <CalendarDays size={21} aria-hidden="true" />
              <span className={css.title}>
                {date(key + "-01", "MMMM 'de' yyyy")}
              </span>
              <span className={css.count}>
                {schedules.length}{" "}
                {schedules.length === 1 ? "escala" : "escalas"}
              </span>
              <ChevronDown size={19} aria-hidden="true" />
            </summary>
            {schedules.map((s) => (
              <article key={s.id} className={css.card}>
                <header>
                  <h2>
                    <Link href={"/escalas/" + s.id}>{s.name}</Link>
                  </h2>
                  <span
                    className={s.status === "DRAFT" ? "badge" : "badge green"}
                  >
                    {s.status === "DRAFT" ? "Rascunho" : "Finalizada"}
                  </span>
                </header>
                <p>
                  {date(s.startDate)} a {date(s.endDate)} · {periods[s.period]}{" "}
                  · {s.employees.length} participantes
                </p>
                <small>
                  Criada em{" "}
                  {s.createdAt?.toDate().toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}{" "}
                  · Atualizada em{" "}
                  {s.updatedAt?.toDate().toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}
                </small>
                <div className="row">
                  <Link className="btn" href={"/escalas/" + s.id}>
                    Ver e editar
                  </Link>
                  <button onClick={() => dup(s)}>Duplicar</button>
                  <Export s={s} />
                  {s.status === "DRAFT" && <Finalize s={s} />}
                  <button className="danger" onClick={() => remove(s)}>
                    Excluir
                  </button>
                </div>
              </article>
            ))}
          </details>
        ),
      )}
      {copy && (
        <Modal title="Usar como modelo" close={() => dup(undefined)}>
          <Create source={copy} close={() => dup(undefined)} />
        </Modal>
      )}
    </>
  );
}
