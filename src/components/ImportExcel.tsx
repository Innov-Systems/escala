import ScheduleName from "./ScheduleName";
import { useRef, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  absences,
  date,
  key,
  label,
  checkMonthlyAvailability,
  snapshot,
  work,
  type Entry,
  type Schedule,
} from "@/domain";
import { draft, matchPeople, monthlySheet, readExcel } from "@/excel";
import { commit, monthlyId } from "@/firebase";
import { checkImport } from "@/importValidation";
import { saveScheduleChange } from "@/alerts";
import { Modal, useStore } from "./Shell";
import css from "./ImportExcel.module.css";

export default function ImportExcel() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>
        <FileSpreadsheet size={17} />
        Importar Excel
      </button>
      {open && <Importer close={() => setOpen(false)} />}
    </>
  );
}
function Importer({ close }: { close: () => void }) {
  const { data, refresh } = useStore();
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false),
    [drag, setDrag] = useState(false),
    [error, setError] = useState(""),
    [filename, setFilename] = useState("");
  const [source, setSource] = useState<ReturnType<typeof monthlySheet>>();
  const parsed = source?.parsed,
    range = source?.range;
  const [mapping, map] = useState<Record<string, string>>({}),
    [choices, changeChoices] = useState<Record<string, string>>({}),
    [name, rename] = useState("");
  async function load(f?: File) {
    if (!f || busy) return;
    setBusy(true);
    setSource(undefined);
    changeChoices({});
    rename("");
    setError("");
    setFilename(f.name);
    try {
      const result = monthlySheet(await readExcel(f), data.shifts);
      checkMonthlyAvailability(data.schedules, result.range.start.slice(0, 7));
      setSource(result);
      map(matchPeople(result.parsed, data.employees));
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof RangeError)
          ? e.message
          : "Confira o arquivo e as datas da planilha.",
      );
    } finally {
      setBusy(false);
    }
  }
  const replacements = new Map<string, Entry>([
    ...data.shifts
      .filter((s) => s.active)
      .map((s) => [s.id, snapshot(s)] as const),
    ...(Object.keys(absences) as (keyof typeof absences)[]).map(
      (type) => [type, { type }] as const,
    ),
  ]);
  const entries = new Map(parsed?.entries);
  for (const [cell, value] of Object.entries(choices)) {
    const e = replacements.get(value);
    if (e) entries.set(cell, e);
  }
  const people = parsed ? [...parsed.people] : [];
  const ids = people.map(([id]) => mapping[id]);
  const mapped = ids.every(Boolean) && new Set(ids).size === ids.length;
  const values =
    parsed && range
      ? people.flatMap(([id]) => range.days.map((d) => entries.get(key(id, d))))
      : [];
  const pending = values.filter((e) => !e).length;
  const issues =
    parsed?.issues.filter((x) => range?.days.includes(x.slice(0, 10))) || [];
  const title = range ? "Escala de " + date(range.start, "MMMM 'de' yyyy") : "";
  let candidate: Schedule | undefined;
  let problems: string[] = [];
  if (range && parsed && mapped && !pending) {
    try {
      const s = draft(
        { ...parsed, entries },
        range,
        mapping,
        data.employees,
        name.trim() || title,
        monthlyId(range.start),
      );
      s.publicNotes = data.settings.notes;
      problems = checkImport(s, data);
      if (!problems.length) candidate = s;
    } catch (e) {
      problems = [e instanceof Error ? e.message : "Confira os registros."];
    }
  }
  const preview = candidate ? Object.values(candidate.entries) : values;
  async function save() {
    if (!candidate || busy) return;
    const s = candidate;
    setBusy(true);
    try {
      await saveScheduleChange(
        () => commit(s),
        refresh,
        "Escala mensal importada!",
        () => {
          close();
          router.push("/escalas/" + s.id);
        },
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Importar Excel"
      close={() => {
        if (!busy) close();
      }}
    >
      <div className={css.panel}>
        <input
          hidden
          ref={file}
          type="file"
          accept=".xlsx"
          onChange={(e) => {
            void load(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button
          className={css.drop}
          data-drag={drag}
          disabled={busy}
          onClick={() => file.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void load(e.dataTransfer.files[0]);
          }}
        >
          <Upload size={22} />
          {filename || "Arraste a planilha aqui ou clique para selecionar"}
          <small>
            {filename ? "Trocar arquivo" : "Excel .xlsx · até 5 MB"}
          </small>
        </button>
        {!filename && (
          <p>
            Envie apenas um mês completo por arquivo, do primeiro ao último dia.
            Use o modelo do posto, com uma coluna de horário ao lado de cada
            data e registros como “Luiz trabalha” ou “Luiz folga”. O arquivo é
            lido no navegador.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {range && parsed && (
          <>
            <div className="grid">
              <label>
                Nome da escala
                <input
                  disabled={busy}
                  maxLength={120}
                  value={name}
                  placeholder={title}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <label>
                Período mensal
                <input
                  readOnly
                  value={date(range.start) + " a " + date(range.days.at(-1)!)}
                />
              </label>
            </div>
            <h3>Confira os funcionários</h3>
            <div className="grid">
              {people.map(([id, n]) => (
                <label key={id}>
                  {n}
                  <select
                    disabled={busy}
                    value={mapping[id]}
                    onChange={(e) => map({ ...mapping, [id]: e.target.value })}
                  >
                    <option value="">Selecionar funcionário</option>
                    {data.employees
                      .filter((p) => p.active)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
              ))}
            </div>
            {!mapped && (
              <p role="alert">
                Associe cada nome a um funcionário ativo diferente.
              </p>
            )}
            <b>
              {preview.filter(work).length} turnos ·{" "}
              {preview.filter((e) => e?.type === "DAY_OFF").length} folgas ·{" "}
              {pending} {pending === 1 ? "pendência" : "pendências"}
            </b>
            {pending > 0 && (
              <p role="alert" className="warn">
                Complete todas as pendências na tabela antes de importar.
              </p>
            )}
            {problems.length > 0 && (
              <div role="alert" className="warn">
                <strong>Confira a escala antes de importar</strong>
                <ul className={css.errors}>
                  {problems.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className={css.preview}>
              <table>
                <thead>
                  <tr>
                    <th>Data</th>
                    {people.map(([id, n]) => {
                      const person = candidate?.employees.find(
                        (p) => p.employeeId === mapping[id],
                      );
                      return (
                        <th key={id}>
                          {person ? (
                            <ScheduleName
                              person={person}
                              start={range.start}
                              end={range.days.at(-1)!}
                            />
                          ) : (
                            data.employees.find((p) => p.id === mapping[id])
                              ?.displayName || n
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {range.days.map((d) => (
                    <tr key={d}>
                      <td>{date(d, "dd/MM")}</td>
                      {people.map(([id, n]) => {
                        const cell = key(id, d);
                        const e = parsed.entries.has(cell)
                          ? (candidate?.entries[key(mapping[id], d)] ??
                            parsed.entries.get(cell))
                          : undefined;
                        return (
                          <td
                            key={id}
                            className={!entries.has(cell) ? "warn" : undefined}
                          >
                            {e ? (
                              label(e)
                            ) : (
                              <select
                                disabled={busy}
                                aria-label={n + " " + date(d)}
                                value={choices[cell] || ""}
                                onChange={(event) =>
                                  changeChoices({
                                    ...choices,
                                    [cell]: event.target.value,
                                  })
                                }
                              >
                                <option value="">Pendente</option>
                                {[...replacements].map(([value, option]) => (
                                  <option key={value} value={value}>
                                    {option.shiftName
                                      ? option.shiftName + " · "
                                      : ""}
                                    {label(option)}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {issues.length > 0 && (
              <details className="warn" open>
                <summary>
                  Observações do arquivo original ({issues.length})
                </summary>
                {issues.map((x, i) => (
                  <p key={i}>
                    {date(x.slice(0, 10))}
                    {x.slice(10)}
                  </p>
                ))}
              </details>
            )}
            <small>
              Use os turnos ativos nos dias comuns e o horário de domingo nos
              plantões. Para indicar um feriado adicional, escreva “feriado”
              após a data.
            </small>
          </>
        )}
        <footer>
          <button disabled={busy} onClick={close}>
            Cancelar
          </button>
          {range && (
            <button
              className="primary"
              disabled={!candidate || busy}
              onClick={save}
            >
              Confirmar importação
            </button>
          )}
          {busy && <span role="status">Processando…</span>}
        </footer>
      </div>
    </Modal>
  );
}
