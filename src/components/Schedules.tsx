import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { date, periods, type Schedule } from "@/domain";
import { commit } from "@/firebase";
import { confirmChange, saveScheduleChange, showProblem } from "@/alerts";
import { Modal, useStore } from "./Shell";
import Create from "./Create";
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
export default function Schedules() {
  const { data, refresh } = useStore(),
    [month, m] = useState(""),
    [year, y] = useState(""),
    [status, set] = useState(""),
    [copy, dup] = useState<Schedule>();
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
  const list = data.schedules
    .filter(
      (s) =>
        (!month || month === s.startDate.slice(5, 7)) &&
        s.startDate.startsWith(year) &&
        (!status || status === s.status),
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  return (
    <>
      <header>
        <h1>Escalas</h1>
        <div className="row">
          <ImportExcel />
          <Link className="btn primary" href="/escalas/nova">
            <Plus size={16} />
            Nova escala
          </Link>
        </div>
      </header>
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
          {[...new Set(data.schedules.map((s) => s.startDate.slice(0, 4)))].map(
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
      {!list.length && <section>Nenhuma escala encontrada.</section>}
      {list.map((s) => (
        <article key={s.id} className={css.card}>
          <header>
            <h2>
              <Link href={"/escalas/" + s.id}>{s.name}</Link>
            </h2>
            <span className={s.status === "DRAFT" ? "badge" : "badge green"}>
              {s.status === "DRAFT" ? "Rascunho" : "Finalizada"}
            </span>
          </header>
          <p>
            {date(s.startDate)} a {date(s.endDate)} · {periods[s.period]} ·{" "}
            {s.employees.length} participantes
          </p>
          <small>
            Criada em{" "}
            {s.createdAt
              ?.toDate()
              .toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}{" "}
            · Atualizada em{" "}
            {s.updatedAt
              ?.toDate()
              .toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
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
      {copy && (
        <Modal title="Usar como modelo" close={() => dup(undefined)}>
          <Create source={copy} close={() => dup(undefined)} />
        </Modal>
      )}
    </>
  );
}
