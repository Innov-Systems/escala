import { useState } from "react";
import {
  addMonths,
  differenceInCalendarDays,
  format,
  getDaysInMonth,
  parseISO,
} from "date-fns";
import Swal from "sweetalert2";
import {
  Pencil,
  Trash2,
  Palmtree,
  ChevronLeft,
  ChevronRight,
  CalendarCheck,
  Info,
} from "lucide-react";
import { clock, date, type Person, type Vacation } from "@/domain";
import { saveVacation } from "@/firebase";
import { showProblem, showSuccess } from "@/alerts";
import { Modal, useStore } from "./Shell";
import css from "./Vacation.module.css";

export function VacationStatus({ person }: { person: Person }) {
  const today = clock().today;
  const next = person.vacations?.find((p) => p.end >= today);
  if (!next) return null;
  return (
    <span className={css.badge}>
      {next.start <= today ? "Em férias" : "Férias agendadas"} ·{" "}
      {date(next.start)} a {date(next.end)}
    </span>
  );
}

export default function VacationButton({ person }: { person: Person }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        aria-label={"Férias de " + person.name}
        onClick={() => setOpen(true)}
      >
        <Palmtree size={16} />
        Férias
      </button>
      {open && <VacationDialog person={person} close={() => setOpen(false)} />}
    </>
  );
}

function VacationDialog({
  person,
  close,
}: {
  person: Person;
  close: () => void;
}) {
  const { refresh } = useStore();
  const [editing, edit] = useState<Vacation>();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const today = clock().today;
  const [month, setMonth] = useState(today.slice(0, 7));
  const [choosingEnd, setChoosingEnd] = useState(false);
  const first = parseISO(month + "-01");
  const duration =
    start && end
      ? differenceInCalendarDays(parseISO(end), parseISO(start)) + 1
      : 0;
  function pick(day: string) {
    if (choosingEnd && start && day >= start) {
      setEnd(day);
      setChoosingEnd(false);
    } else {
      setStart(day);
      setEnd("");
      setChoosingEnd(true);
    }
  }
  function select(period?: Vacation) {
    edit(period);
    setMonth((period?.start ?? today).slice(0, 7));
    setChoosingEnd(false);
    setStart(period?.start ?? "");
    setEnd(period?.end ?? "");
  }
  async function save(original?: Vacation, next?: Vacation) {
    if (busy) return;
    if (!next && original) {
      const confirmation = await Swal.fire({
        target:
          document.querySelector<HTMLDialogElement>("dialog[open]") ??
          document.body,
        titleText: "Excluir agendamento?",
        text:
          date(original.start) +
          " a " +
          date(original.end) +
          ". Os horários da escala serão mantidos.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Excluir agendamento",
        cancelButtonText: "Voltar",
        focusCancel: true,
        confirmButtonColor: "#dc2626",
      });
      if (!confirmation.isConfirmed) return;
    }
    setBusy(true);
    try {
      await saveVacation(person.id, original, next);
    } catch (e) {
      setBusy(false);
      await showProblem(
        "Não foi possível salvar as férias",
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Verifique a conexão e tente novamente.",
      );
      return;
    }
    close();
    try {
      await refresh();
      showSuccess(
        !next
          ? "Agendamento excluído!"
          : original
            ? "Férias atualizadas!"
            : "Férias agendadas!",
      );
    } catch {
      await showProblem(
        "Alteração salva",
        "Atualize a página para ver as férias.",
        "warning",
      );
    }
  }
  return (
    <Modal
      title={"Férias · " + person.name}
      close={() => {
        if (!busy) close();
      }}
    >
      <div className={css.notice}>
        <Info size={17} />
        Os horários e as folgas ficam na escala para quem fizer a cobertura.
      </div>
      {person.vacations?.map((period) => (
        <div key={period.start} className={css.period}>
          <b>
            {date(period.start)} a {date(period.end)}
          </b>
          <button
            disabled={busy}
            onClick={() => select(period)}
            aria-label={"Editar férias de " + date(period.start)}
          >
            <Pencil size={15} />
          </button>
          <button
            disabled={busy}
            className="danger"
            onClick={() => save(period)}
            aria-label={"Excluir férias de " + date(period.start)}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!start || !end || duration < 1) return;
          void save(editing, { start, end });
        }}
      >
        <div className={css.top}>
          <h3>{editing ? "Editar período" : "Novo período"}</h3>
          <span aria-live="polite">
            {duration > 0
              ? duration + (duration === 1 ? " dia" : " dias")
              : choosingEnd
                ? "Escolha o último dia"
                : "Escolha o primeiro dia"}
          </span>
        </div>
        <div className={css.fields}>
          {["Início das férias", "Último dia"].map((text, i) => (
            <button
              type="button"
              key={text}
              disabled={busy || (i === 1 && !start)}
              aria-pressed={choosingEnd === Boolean(i)}
              onClick={() => {
                setChoosingEnd(Boolean(i) && !!start);
                setMonth(((i ? end || start : start) || today).slice(0, 7));
              }}
            >
              <small>{text}</small>
              {(i ? end : start) ? date(i ? end : start) : "Selecionar data"}
            </button>
          ))}
        </div>
        <div className={css.calendar}>
          <div className={css.top}>
            <button
              type="button"
              aria-label="Mês anterior"
              onClick={() => setMonth(format(addMonths(first, -1), "yyyy-MM"))}
            >
              <ChevronLeft size={17} />
            </button>
            <strong aria-live="polite">
              {date(month + "-01", "MMMM 'de' yyyy")}
            </strong>
            <button
              type="button"
              aria-label="Próximo mês"
              onClick={() => setMonth(format(addMonths(first, 1), "yyyy-MM"))}
            >
              <ChevronRight size={17} />
            </button>
          </div>
          <div className={css.days}>
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
              <small key={d}>{d}</small>
            ))}
            {Array.from({ length: getDaysInMonth(first) }, (_, i) => {
              const day = month + "-" + String(i + 1).padStart(2, "0");
              return (
                <button
                  type="button"
                  key={day}
                  disabled={busy}
                  style={{
                    gridColumnStart: i === 0 ? first.getDay() + 1 : undefined,
                  }}
                  aria-label={date(day, "EEEE, dd/MM/yyyy")}
                  aria-current={day === today ? "date" : undefined}
                  aria-pressed={day === start || day === end}
                  className={day > start && day < end ? css.range : undefined}
                  onClick={() => pick(day)}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>
        <button className="primary" disabled={busy || !duration}>
          <CalendarCheck size={17} />
          {busy
            ? "Salvando…"
            : editing
              ? "Salvar alterações"
              : "Agendar férias"}
        </button>
        {editing && (
          <button type="button" disabled={busy} onClick={() => select()}>
            Cancelar edição
          </button>
        )}
      </form>
    </Modal>
  );
}
