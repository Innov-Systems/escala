import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { saveScheduleChange, showProblem } from "@/alerts";
import {
  clock,
  dates,
  date,
  member,
  duplicate,
  periods,
  type Period,
  type Schedule,
} from "@/domain";
import { commit, newId, monthlyId } from "@/firebase";
import { useStore } from "./Shell";
import css from "./Create.module.css";
export default function Create({
  source,
  close,
}: {
  source?: Schedule;
  close?: () => void;
}) {
  const { data, refresh } = useStore(),
    router = useRouter();
  const active = data.employees.filter((p) => p.active);
  const {
    register,
    handleSubmit,
    watch,
    formState: { isSubmitting },
  } = useForm<{
    name: string;
    period: Period;
    day: string;
    month: string;
    publicNotes: string;
  }>({
    defaultValues: {
      name: source ? source.name + " (cópia)" : "",
      period: source?.period || "WEEKLY",
      day: clock().today,
      month: clock().today.slice(0, 7),
      publicNotes: data.settings.notes,
    },
  });
  const [ids, set] = useState(active.map((p) => p.id));
  const period = watch("period"),
    monthly = period === "MONTHLY",
    start = monthly ? watch("month") + "-01" : watch("day");
  const end = /^[1-9]\d{3}-\d\d-\d\d$/.test(start)
    ? dates(start, period).at(-1)
    : undefined;
  return (
    <section className={css.create}>
      <header>
        <h1>{source ? "Duplicar escala" : "Nova escala"}</h1>
      </header>
      <form
        onSubmit={handleSubmit(async (v) => {
          if (!v.name.trim() || !end || (!source && !ids.length))
            return showProblem(
              "Confira a escala",
              "Informe nome, período e participantes.",
              "warning",
            );
          const id =
            (source?.period ?? period) === "MONTHLY"
              ? monthlyId(start)
              : newId();
          const s: Schedule = source
            ? { ...duplicate(source, start, id), name: v.name.trim() }
            : {
                id,
                name: v.name.trim(),
                startDate: start,
                endDate: end,
                status: "DRAFT",
                period,
                employees: active.filter((x) => ids.includes(x.id)).map(member),
                entries: {},
                revision: 0,
                days: {},
                publicNotes: v.publicNotes,
                privateNotes: "",
              };
          await saveScheduleChange(
            () => commit(s),
            refresh,
            source ? "Escala duplicada!" : "Escala criada!",
            () => {
              close?.();
              router.push("/escalas/" + id);
            },
          );
        })}
      >
        <label>
          Nome da escala
          <input
            required
            maxLength={120}
            placeholder="Ex. Equipe de pista"
            {...register("name")}
          />
        </label>
        <div className="grid">
          <label>
            Período
            <select {...register("period")} disabled={!!source}>
              {Object.entries(periods).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {monthly ? (
            <label key="m">
              Mês e ano
              <input type="month" required {...register("month")} />
            </label>
          ) : (
            <label key="d">
              Data inicial
              <input type="date" required {...register("day")} />
            </label>
          )}
        </div>
        {end && <p>Até {date(end)}</p>}
        {source ? (
          <p>
            Os participantes e horários serão copiados por posição no período.
            Dias excedentes do mês de origem serão descartados.
          </p>
        ) : (
          <>
            <fieldset>
              <legend>Participantes ({ids.length})</legend>
              {active.length === 0 && (
                <p>Cadastre funcionários ativos para continuar.</p>
              )}
              {active.map((p) => (
                <label className="check" key={p.id}>
                  <input
                    type="checkbox"
                    checked={ids.includes(p.id)}
                    onChange={(e) =>
                      set(
                        e.target.checked
                          ? [...ids, p.id]
                          : ids.filter((id) => id !== p.id),
                      )
                    }
                  />
                  {p.name}
                </label>
              ))}
            </fieldset>
            <label>
              Observações públicas
              <textarea {...register("publicNotes")} />
            </label>
          </>
        )}
        <button className="primary" disabled={isSubmitting}>
          Criar e abrir editor
        </button>
      </form>
    </section>
  );
}
