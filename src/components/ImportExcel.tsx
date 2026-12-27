import { useRef, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  absences,
  date,
  key,
  label,
  periods,
  snapshot,
  work,
  type Entry,
} from "@/domain";
import {
  draft,
  matchPeople,
  parseSheet,
  importOptions,
  readExcel,
  type Parsed,
  type Sheet,
} from "@/excel";
import { importDrafts, newId } from "@/firebase";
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
  const [sheets, setSheets] = useState<Sheet[]>([]),
    [sheet, setSheet] = useState(0),
    [parsed, setParsed] = useState<Parsed>();
  const [mapping, map] = useState<Record<string, string>>({}),
    [choices, changeChoices] = useState<Record<string, string>>({}),
    [index, select] = useState(0),
    [name, rename] = useState("");
  const options = parsed ? importOptions(parsed.days) : [],
    range = options[index];
  const multiple = range?.parts.length > 1;
  function choose(list: Sheet[], i: number) {
    setSheet(i);
    changeChoices({});
    setParsed(undefined);
    setError("");
    select(0);
    rename("");
    try {
      const result = parseSheet(list[i].rows, data.shifts);
      if (!importOptions(result.days).length)
        throw Error(
          "Não encontrei uma semana completa com datas consecutivas.",
        );
      setParsed(result);
      map(matchPeople(result, data.employees));
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof RangeError)
          ? e.message
          : "Confira as datas da planilha.",
      );
    }
  }
  async function load(f?: File) {
    if (!f || busy) return;
    setBusy(true);
    setSheets([]);
    setParsed(undefined);
    setError("");
    setFilename(f.name);
    try {
      const list = await readExcel(f);
      setSheets(list);
      choose(list, 0);
    } catch {
      setError(
        "Não foi possível ler o arquivo. Use um .xlsx de até 5 MB, sem senha.",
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
  const title = range
    ? "Escala " + date(range.start, "dd/MM") + " a " + date(range.days.at(-1)!)
    : "";
  const overlap =
    range &&
    data.schedules.some(
      (s) => s.startDate <= range.days.at(-1)! && s.endDate >= range.start,
    );
  async function save() {
    if (!parsed || !range || !mapped || busy) return;
    setBusy(true);
    try {
      const drafts = range.parts.map((part) =>
        draft(
          { ...parsed, entries },
          part,
          mapping,
          data.employees,
          multiple
            ? (name.trim() || "Escala") +
                " · " +
                date(part.start, "dd/MM") +
                " a " +
                date(part.days.at(-1)!)
            : name.trim() || title,
          newId(),
        ),
      );
      await saveScheduleChange(
        () => importDrafts(drafts),
        refresh,
        multiple
          ? drafts.length + " escalas semanais importadas!"
          : "Escala importada!",
        () => {
          close();
          if (!multiple) router.push("/escalas/" + drafts[0].id);
        },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Confira as associações.");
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
            Use o modelo do posto, com uma coluna de horário ao lado de cada
            data e registros como “Luiz trabalha” ou “Luiz folga”. O arquivo é
            lido no navegador.
          </p>
        )}
        {sheets.length > 1 && (
          <label>
            Aba
            <select
              disabled={busy}
              value={sheet}
              onChange={(e) => choose(sheets, Number(e.target.value))}
            >
              {sheets.map((s, i) => (
                <option key={i} value={i}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        {range && parsed && (
          <>
            <div className="grid">
              <label>
                {multiple ? "Prefixo dos nomes" : "Nome da escala"}
                <input
                  disabled={busy}
                  maxLength={120}
                  value={name}
                  placeholder={multiple ? "Escala" : title}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <label>
                Período a importar
                <select
                  disabled={busy}
                  value={index}
                  onChange={(e) => select(Number(e.target.value))}
                >
                  {options.map((r, i) => (
                    <option key={i} value={i}>
                      {r.parts.length > 1
                        ? "Todas as semanas"
                        : periods[r.period]}{" "}
                      · {date(r.start)} a {date(r.days.at(-1)!)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {multiple && (
              <p>
                Serão criados <b>{range.parts.length} rascunhos semanais</b>{" "}
                para as {range.days.length} datas. Cada nome incluirá o período
                da semana.
              </p>
            )}
            {range.days.length < parsed.days.length && (
              <p className="warn">
                Somente os {range.days.length} dias selecionados serão
                importados. A aba contém {parsed.days.length} datas.
              </p>
            )}
            {overlap && (
              <p className="warn">
                Já há escalas neste período. A importação criará novos registros
                sem substituir os existentes. Confira as datas para evitar
                duplicidades.
              </p>
            )}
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
              {values.filter(work).length} turnos ·{" "}
              {values.filter((e) => e?.type === "DAY_OFF").length} folgas ·{" "}
              {pending} {pending === 1 ? "pendência" : "pendências"}
            </b>
            <div className={css.preview}>
              <table>
                <thead>
                  <tr>
                    <th>Data</th>
                    {people.map(([id, n]) => (
                      <th key={id}>
                        {data.employees.find((p) => p.id === mapping[id])
                          ?.displayName || n}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {range.days.map((d) => (
                    <tr key={d}>
                      <td>{date(d, "dd/MM")}</td>
                      {people.map(([id, n]) => {
                        const cell = key(id, d);
                        const e = parsed.entries.get(cell);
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
              Horários iguais aos de um único turno ativo usam o intervalo
              cadastrado. Os demais ficam personalizados, sem intervalo
              definido. Complete as pendências no editor antes de finalizar.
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
              disabled={!mapped || busy}
              onClick={save}
            >
              {multiple
                ? "Importar " + range.parts.length + " semanas"
                : "Confirmar importação"}
            </button>
          )}
          {busy && <span role="status">Processando…</span>}
        </footer>
      </div>
    </Modal>
  );
}
