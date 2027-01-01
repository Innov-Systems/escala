import { holidayRepair } from "@/restDays";
import ScheduleName from "./ScheduleName";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { parseISO, isWeekend } from "date-fns";
import { toast } from "react-toastify";
import { ArrowLeft, Undo2, Redo2 } from "lucide-react";
import Link from "next/link";
import { commit } from "@/firebase";
import {
  key,
  member,
  weeks,
  previousWeekDays,
  label,
  clock,
  isArchived,
  date,
  color,
  absences,
  snapshot,
  valid,
  type Entry,
  type Schedule,
} from "@/domain";
import { summary, validate } from "@/validate";
import {
  confirmChange,
  saveScheduleChange,
  notifyAutosave,
  showProblem,
} from "@/alerts";
import { Modal, useStore } from "./Shell";
import { Times, readTimes } from "./Catalog";
import { Finalize } from "./Schedules";
import Export from "./Export";
import css from "./Editor.module.css";
export default function Editor() {
  const { id } = useParams(),
    { data } = useStore();
  const source = data.schedules.find((x) => x.id === id);
  return source ? (
    <Grid key={source.id + source.status} source={source} />
  ) : (
    <p>Escala não encontrada.</p>
  );
}
function Grid({ source }: { source: Schedule }) {
  const { data, dirtyRef, update, refresh } = useStore();
  const [s, set] = useState(source),
    saved = useRef(source),
    latest = useRef(source),
    busy = useRef(false),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [state, status] = useState("Salvo"),
    [past, back] = useState<Schedule[]>([]),
    [future, forward] = useState<Schedule[]>([]);
  const [targets, pick] = useState<string[]>([]),
    [custom, toggle] = useState(false),
    [bulk, multi] = useState(false),
    [day, edit] = useState("");
  const previous = previousWeekDays(s, data.schedules);
  const archived = isArchived(s, clock().today);
  const locked = s.status === "FINALIZED";
  const available = data.shifts.filter((x) => x.active),
    extra = data.employees.filter(
      (x) => x.active && !s.employees.some((p) => p.employeeId === x.id),
    );
  const { errors, warnings } = validate(s, data);
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    const protect = () => {
      if (dirtyRef.current) {
        window.history.forward();
        toast.info("Aguarde o salvamento antes de voltar.");
      }
    };
    window.addEventListener("popstate", protect);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("popstate", protect);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirtyRef]);
  async function ask({
    msg,
    run,
    action,
    destructive,
  }: {
    msg: string;
    run: () => void;
    action: string;
    destructive?: boolean;
  }) {
    if (await confirmChange(msg, "", action, destructive)) run();
  }
  async function flush() {
    if (busy.current) return;
    busy.current = true;
    try {
      while (dirtyRef.current) {
        const next = latest.current;
        if (!next.name.trim()) {
          status("Informe o nome para salvar");
          break;
        }
        const result = await commit(
          { ...next, revision: saved.current.revision },
          saved.current,
        );
        saved.current = result;
        update(result);
        if (next === latest.current) {
          dirtyRef.current = false;
          status("Salvo");
          notifyAutosave();
        }
      }
    } catch {
      status("Falha");
      void showProblem(
        "Falha no salvamento automático",
        "Confira a conexão ou conflito com outra sessão. Mantenha esta aba aberta.",
      );
    } finally {
      busy.current = false;
    }
  }
  function apply(next: Schedule) {
    latest.current = next;
    set(next);
    dirtyRef.current = true;
    status("Salvando…");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 650);
  }
  function change(values: Partial<Schedule>) {
    if (locked) return;
    back([...past.slice(-59), s]);
    forward([]);
    apply({ ...s, ...values });
  }
  function fill(ids: string[], value?: Entry) {
    const entries = { ...s.entries };
    for (const id of ids) {
      if (value) entries[id] = value;
      else delete entries[id];
    }
    change({ entries });
    pick([]);
    toggle(false);
    multi(false);
  }
  function reorder(i: number, j: number) {
    const employees = s.employees.slice();
    employees.splice(j, 0, ...employees.splice(i, 1));
    change({ employees: employees.map((p, order) => ({ ...p, order })) });
  }
  function remove(id: string) {
    const entries = { ...s.entries };
    for (const k in entries) if (k.startsWith(id + "_")) delete entries[k];
    change({
      entries,
      employees: s.employees
        .filter((p) => p.employeeId !== id)
        .map((p, order) => ({ ...p, order })),
    });
    pick([]);
  }
  return (
    <>
      <header>
        <div>
          <h1>{s.name || "Editar escala"}</h1>
          <p>
            {date(s.startDate)} a {date(s.endDate)} ·{" "}
            {locked ? "Finalizada" : "Rascunho"} · {state}
          </p>
        </div>
        <div className="row">
          <Link
            className="btn"
            href={archived ? "/escalas/arquivadas" : "/escalas"}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {archived ? "Voltar para arquivadas" : "Voltar para escalas"}
          </Link>
          {state === "Falha" && (
            <button onClick={flush}>Tentar salvar novamente</button>
          )}
          {state === "Salvo" && (
            <>
              <Export s={s} />
              {locked ? (
                <button
                  className="primary"
                  onClick={() =>
                    ask({
                      msg: "Voltar para rascunho? A escala sairá da visão de hoje até ser finalizada novamente.",
                      action: "Reabrir",
                      run: () =>
                        saveScheduleChange(
                          () => commit({ ...source, status: "DRAFT" }, source),
                          refresh,
                          "Escala reaberta!",
                        ),
                    })
                  }
                >
                  Reabrir para editar
                </button>
              ) : (
                <Finalize s={source} />
              )}
            </>
          )}
        </div>
      </header>
      <section>
        <details>
          <summary>Nome e observações</summary>
          <div className="stack">
            <label>
              Nome
              <input
                disabled={locked}
                value={s.name}
                onChange={(e) => change({ name: e.target.value })}
              />
            </label>
            <label>
              Observações públicas
              <textarea
                disabled={locked}
                value={s.publicNotes}
                onChange={(e) => change({ publicNotes: e.target.value })}
              />
            </label>
            <label>
              Observações privadas
              <textarea
                disabled={locked}
                value={s.privateNotes}
                onChange={(e) => change({ privateNotes: e.target.value })}
              />
            </label>
          </div>
        </details>
        {!locked && (
          <div className="row">
            <button
              disabled={!past.length}
              onClick={() => {
                forward([s, ...future]);
                back(past.slice(0, -1));
                apply(past.at(-1)!);
              }}
            >
              <Undo2 size={16} />
              Desfazer
            </button>
            <button
              disabled={!future.length}
              onClick={() => {
                back([...past, s]);
                forward(future.slice(1));
                apply(future[0]);
              }}
            >
              <Redo2 size={16} />
              Refazer
            </button>
            <select
              aria-label="Adicionar funcionário"
              value=""
              onChange={(e) =>
                change({
                  employees: [
                    ...s.employees,
                    member(
                      extra.find((x) => x.id === e.target.value)!,
                      s.employees.length,
                    ),
                  ],
                })
              }
            >
              <option disabled value="">
                Adicionar funcionário
              </option>
              {extra.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.displayName}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                multi(!bulk);
                pick([]);
              }}
            >
              {bulk ? "Cancelar seleção" : "Selecionar vários dias"}
            </button>
            {bulk && (
              <button
                className="primary"
                disabled={!targets.length}
                onClick={() => multi(false)}
              >
                Aplicar em {targets.length}
              </button>
            )}
            <button
              className="danger"
              onClick={() =>
                ask({
                  action: "Limpar escala",
                  destructive: true,
                  msg: "Limpar todos os horários e situações?",
                  run: () => change({ entries: {} }),
                })
              }
            >
              Limpar escala
            </button>
          </div>
        )}
        <div className={css.legend}>
          {available.map((t) => (
            <span key={t.id} style={{ borderColor: t.color }}>
              {t.name} · {label(snapshot(t))}
            </span>
          ))}
        </div>
        {[...errors, ...warnings].length > 0 && (
          <details className="warn">
            <summary>
              {errors.length} impedimento(s) · {warnings.length} alerta(s)
            </summary>
            {[...errors, ...warnings].map((v, i) => (
              <p key={i}>{v}</p>
            ))}
          </details>
        )}
        <small>
          Conferência orientativa. Clique no dia para anotar ou marcar feriado.
        </small>
      </section>
      {weeks(s).map((ds, i) => {
        const repair = locked ? undefined : holidayRepair(s, ds);
        return (
          <section key={i} className={css.week}>
            <header>
              <h2>
                Semana {i + 1} ·{" "}
                {date(
                  i === 0 && previous.length ? previous[0].day : ds[0],
                  "dd/MM",
                )}{" "}
                a {date(ds.at(-1)!, "dd/MM")}
              </h2>
              {repair && (
                <button
                  onClick={async () => {
                    if (
                      await confirmChange(
                        "Ajustar folgas do feriado?",
                        repair.message,
                        "Aplicar ajustes",
                      )
                    )
                      change({ entries: repair.entries });
                  }}
                >
                  Ajustar folgas do feriado
                </button>
              )}
            </header>
            <div className={css.table}>
              <table>
                <thead>
                  <tr>
                    <th>Funcionário</th>
                    {i === 0 &&
                      previous.map(({ day }) => (
                        <th
                          key={day}
                          scope="col"
                          className={css.previous}
                          title="Mês anterior · Somente leitura"
                        >
                          {date(day, "EEE dd/MM")}
                        </th>
                      ))}
                    {ds.map((d) => (
                      <th
                        key={d}
                        className={
                          d === clock().today
                            ? css.today
                            : isWeekend(parseISO(d))
                              ? css.weekend
                              : ""
                        }
                      >
                        <button onClick={() => edit(d)}>
                          {date(d, "EEE dd")}
                          {s.days[d] ? " •" : ""}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.employees.map((p, j) => (
                    <tr key={p.employeeId}>
                      <td>
                        <ScheduleName
                          person={p}
                          start={
                            i === 0 && previous.length ? previous[0].day : ds[0]
                          }
                          end={ds.at(-1)!}
                        />
                        {!locked && (
                          <div>
                            <button
                              aria-label="Subir"
                              disabled={!j}
                              onClick={() => reorder(j, j - 1)}
                            >
                              ↑
                            </button>
                            <button
                              aria-label="Descer"
                              disabled={j === s.employees.length - 1}
                              onClick={() => reorder(j, j + 1)}
                            >
                              ↓
                            </button>
                            <button
                              aria-label="Remover"
                              onClick={() =>
                                ask({
                                  action: "Remover",
                                  destructive: true,
                                  msg:
                                    "Remover " +
                                    p.displayName +
                                    " da escala inteira?",
                                  run: () => remove(p.employeeId),
                                })
                              }
                            >
                              ×
                            </button>
                          </div>
                        )}
                      </td>
                      {i === 0 &&
                        previous.map(({ day, entryFor }) => {
                          const entry = entryFor(p.employeeId);
                          return (
                            <td
                              key={day}
                              className={css.previous}
                              title={
                                entry
                                  ? "Mês anterior · Somente leitura"
                                  : "Sem registro finalizado para este dia"
                              }
                            >
                              <span style={{ borderLeftColor: color(entry) }}>
                                {entry ? label(entry) : "—"}
                              </span>
                            </td>
                          );
                        })}
                      {ds.map((d) => {
                        const k = key(p.employeeId, d),
                          v = s.entries[k],
                          c = color(v);
                        return (
                          <td key={d}>
                            <button
                              className={css.cell}
                              aria-label={
                                p.displayName + " " + date(d) + " " + label(v)
                              }
                              aria-pressed={targets.includes(k)}
                              disabled={locked}
                              style={{
                                background: c + "14",
                                borderLeft: "4px solid " + c,
                              }}
                              onClick={() =>
                                pick(
                                  bulk
                                    ? targets.includes(k)
                                      ? targets.filter((a) => a !== k)
                                      : [...targets, k]
                                    : [k],
                                )
                              }
                            >
                              {label(v)}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <details>
              <summary>
                Resumo semanal
                {i === 0 && previous.length > 0 ? " · somente dias do mês" : ""}
              </summary>
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      {[
                        "Funcionário",
                        "Trabalho",
                        "Folgas",
                        "Horas",
                        "Conferência",
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {s.employees.map((p) => {
                      const r = summary(s, p, ds, data);
                      return (
                        <tr key={p.employeeId}>
                          <td>{p.displayName}</td>
                          <td>{r.days} dias</td>
                          <td>{r.off}</td>
                          <td>{r.hours}</td>
                          <td>
                            {r.notes.join(" · ") || "Sem alertas"}{" "}
                            <small>{r.detail}</small>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
        );
      })}
      {day && (
        <Modal title={date(day)} close={() => edit("")}>
          <label>
            Observação pública do dia
            <textarea
              disabled={locked}
              value={s.days[day] || ""}
              onChange={(e) =>
                change({ days: { ...s.days, [day]: e.target.value } })
              }
            />
          </label>
          <footer>
            {!locked && (
              <button
                onClick={() => {
                  const d = day;
                  edit("");
                  ask({
                    action: "Marcar feriado",
                    msg: "Substituir todos os horários deste dia por feriado?",
                    run: () =>
                      fill(
                        s.employees.map((p) => key(p.employeeId, d)),
                        { type: "HOLIDAY" },
                      ),
                  });
                }}
              >
                Marcar feriado para todos
              </button>
            )}
            <button onClick={() => edit("")}>Concluir</button>
          </footer>
        </Modal>
      )}
      {!bulk && targets.length > 0 && (
        <Modal
          title="Definir horário ou situação"
          close={() => {
            pick([]);
            toggle(false);
          }}
        >
          {custom ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const v = readTimes(e.currentTarget);
                if (!valid(v))
                  return showProblem(
                    "Horário inválido",
                    "Confira os horários e o intervalo.",
                    "warning",
                  );
                fill(targets, { ...v, type: "CUSTOM", color: "#003da5" });
              }}
            >
              <Times item={s.entries[targets[0]]} />
              <button className="primary">Aplicar horário</button>
            </form>
          ) : (
            <div className={css.menu}>
              {available.map((t) => (
                <button
                  key={t.id}
                  style={{ borderLeft: "6px solid " + t.color }}
                  onClick={() => fill(targets, snapshot(t))}
                >
                  {t.name} · {label(snapshot(t))}
                </button>
              ))}
              {(Object.keys(absences) as (keyof typeof absences)[]).map(
                (type) => (
                  <button
                    key={type}
                    style={{ borderLeft: "6px solid " + color({ type }) }}
                    onClick={() => fill(targets, { type })}
                  >
                    {absences[type]}
                  </button>
                ),
              )}
              <button onClick={() => toggle(true)}>
                Horário personalizado
              </button>
              <button onClick={() => fill(targets)}>Limpar seleção</button>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
