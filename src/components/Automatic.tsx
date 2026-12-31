import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import { clock, dates, date, label, key, work, type Schedule } from "@/domain";
import {
  finalizedWeeks,
  generationSources,
  generateMonth,
  isCashier,
  isAttendant,
} from "@/automatic";
import { commit, hydrate, monthlyId } from "@/firebase";
import { saveScheduleChange } from "@/alerts";
import { Modal, useStore } from "./Shell";
import css from "./Automatic.module.css";

export default function Automatic() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="primary" onClick={() => setOpen(true)}>
        <CalendarPlus size={16} />
        Gerar escala mensal
      </button>
      {open && <Generator close={() => setOpen(false)} />}
    </>
  );
}

function Generator({ close }: { close: () => void }) {
  const { data, refresh } = useStore();
  const router = useRouter();
  const people = data.employees.filter((p) => p.active);
  const attendants = people.filter(isAttendant);
  const cashiers = people.filter(isCashier);
  const currentMonth = clock().today.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [year, monthNumber] = month.split("-");
  const currentYear = Number(currentMonth.slice(0, 4));
  const years = new Set(
    Array.from({ length: 16 }, (_, i) => currentYear - 5 + i),
  );
  for (const schedule of data.schedules)
    years.add(Number(schedule.startDate.slice(0, 4)));
  const [ids, setIds] = useState(() =>
    [...attendants, ...cashiers].map((p) => p.id),
  );
  const [busy, setBusy] = useState(false);
  const sources = useMemo(
    () => generationSources(data.schedules, month),
    [data.schedules, month],
  );
  const preserved = finalizedWeeks(sources, month);
  const [loaded, setLoaded] = useState<{
    sources: Schedule[];
    weeks?: Schedule[];
  }>();
  useEffect(() => {
    if (!sources.length) return;
    let active = true;
    Promise.all(sources.map(hydrate))
      .then((weeks) => {
        if (active) setLoaded({ sources, weeks });
      })
      .catch(() => {
        if (active) setLoaded({ sources });
      });
    return () => {
      active = false;
    };
  }, [sources]);
  const loading = sources.length > 0 && loaded?.sources !== sources;
  let result;
  let error;
  try {
    if (!loading) {
      if (sources.length && !loaded?.weeks)
        throw Error(
          "Não foi possível carregar as escalas finalizadas. Reabra o gerador para tentar novamente.",
        );
      result = generateMonth(
        data,
        month,
        ids,
        sources.length ? loaded?.weeks : [],
      );
    }
  } catch (e) {
    error = e instanceof Error ? e.message : "Não foi possível gerar a escala.";
  }
  const s = result?.schedule;
  const overlap =
    s &&
    data.schedules.some(
      (other) =>
        !sources.includes(other) &&
        other.startDate <= s.endDate &&
        other.endDate >= s.startDate,
    );
  const sunday = data.settings.opening[0];
  return (
    <Modal
      title="Gerar escala mensal"
      close={() => {
        if (!busy) close();
      }}
    >
      <form
        className={css.generator}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!s || busy) return;
          setBusy(true);
          const id = monthlyId(s.startDate);
          await saveScheduleChange(
            () => commit({ ...s, id }),
            refresh,
            "Escala gerada em rascunho!",
            () => {
              close();
              router.push("/escalas/" + id);
            },
          );
          setBusy(false);
        }}
      >
        <div className={css.period}>
          <label>
            Mês da escala
            <select
              disabled={busy}
              value={monthNumber}
              onChange={(e) => setMonth(year + "-" + e.target.value)}
            >
              {Array.from({ length: 12 }, (_, i) => {
                const number = String(i + 1).padStart(2, "0");
                const name = date(year + "-" + number + "-01", "MMMM");
                return (
                  <option key={number} value={number}>
                    {name[0].toUpperCase() + name.slice(1)}
                  </option>
                );
              })}
            </select>
          </label>
          <label>
            Ano
            <select
              disabled={busy}
              value={year}
              onChange={(e) => setMonth(e.target.value + "-" + monthNumber)}
            >
              {[...years]
                .sort((a, b) => a - b)
                .map((y) => (
                  <option key={y}>{y}</option>
                ))}
            </select>
          </label>
        </div>
        {[attendants, cashiers].map((group) => {
          const cashier = group === cashiers;
          if (cashier && !group.length) return null;
          return (
            <fieldset key={cashier ? "cashier" : "attendant"} disabled={busy}>
              <legend>
                {cashier
                  ? "Caixa · Folgas fixas na terça e no domingo"
                  : `Frentistas (${group.filter((p) => ids.includes(p.id)).length}/4)`}
              </legend>
              <div className="row">
                {group.map((p) => (
                  <label key={p.id}>
                    <input
                      type="checkbox"
                      checked={ids.includes(p.id)}
                      onChange={(e) =>
                        setIds(
                          e.target.checked
                            ? [...ids, p.id]
                            : ids.filter((id) => id !== p.id),
                        )
                      }
                    />
                    {p.displayName}
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
        {loading && <div role="status">Carregando escalas finalizadas…</div>}
        {error && (
          <div className="warn" role="alert">
            {error}
          </div>
        )}
        {s && (
          <>
            {result?.historicalDays.length ? (
              <div className={css.duties}>
                Folgas já consideradas nesta semana:{" "}
                {result.historicalDays.map((d) => date(d, "dd/MM")).join(", ")}.
              </div>
            ) : null}
            {preserved.length > 0 && (
              <div className={css.duties}>
                <strong>Semanas finalizadas preservadas</strong>
                {preserved.map((source) => (
                  <div key={source.id}>
                    {date(
                      source.startDate < s.startDate
                        ? s.startDate
                        : source.startDate,
                      "dd/MM",
                    )}{" "}
                    a{" "}
                    {date(
                      source.endDate > s.endDate ? s.endDate : source.endDate,
                      "dd/MM",
                    )}{" "}
                    · {source.name}
                  </div>
                ))}
                <small>
                  Os horários e as folgas serão copiados. As escalas originais
                  permanecerão intactas.
                </small>
              </div>
            )}
            <small>
              Quem trabalha no domingo folga na segunda e na sexta da mesma
              semana. Os demais frentistas folgam no domingo e em um dia de
              terça a quinta, em rodízio. Os feriados dão descanso adicional sem
              substituir as folgas.
            </small>
            <strong>
              Domingos e feriados · {sunday.start} às {sunday.end}
            </strong>
            <div className={css.duties}>
              {dates(s.startDate, s.period)
                .filter((d) => s.days[d] || date(d, "i") === "7")
                .map((d) => (
                  <div key={d}>
                    <span>
                      {date(d, "dd/MM")} · {s.days[d] || "Domingo"}
                    </span>
                    <b>
                      {
                        s.employees.find((p) =>
                          work(s.entries[key(p.employeeId, d)]),
                        )?.displayName
                      }
                    </b>
                  </div>
                ))}
            </div>
            {overlap && (
              <div className="warn">
                Já existe escala neste período. O novo rascunho será criado
                separadamente.
              </div>
            )}
            {!!result?.warnings.length && (
              <div className="warn">
                {result.warnings.map((msg) => (
                  <div key={msg}>{msg}</div>
                ))}
              </div>
            )}
            <details>
              <summary>Conferir todos os dias</summary>
              <div className={css.preview}>
                <table>
                  <thead>
                    <tr>
                      <th>Dia</th>
                      {s.employees.map((p) => (
                        <th key={p.employeeId}>{p.displayName}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {dates(s.startDate, s.period).map((d) => (
                      <tr key={d}>
                        <td>{date(d, "EEE dd/MM")}</td>
                        {s.employees.map((p) => (
                          <td key={p.employeeId}>
                            {label(s.entries[key(p.employeeId, d)])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <small>
              Confira as datas municipais, os turnos e os intervalos antes de
              finalizar no editor.
            </small>
          </>
        )}
        <button className="primary" disabled={!s || busy}>
          {busy ? "Gerando…" : "Criar rascunho mensal"}
        </button>
      </form>
    </Modal>
  );
}
