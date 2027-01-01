import HolidayCalendar from "./HolidayCalendar";
import VacationButton, { VacationStatus } from "./Vacation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import Swal from "sweetalert2";
import { showSuccess } from "@/alerts";
import {
  formatPhone,
  maskPhone,
  hoursInput,
  workloadMinutes,
} from "@/employeeFields";
import { valid, gross, duration, type Shift, type Person } from "@/domain";
import { saveItem, removeItem, newId } from "@/firebase";
import { Modal, useStore } from "./Shell";
import css from "./Catalog.module.css";
type Item = Shift | Person;
async function changeItem(
  write: () => Promise<unknown>,
  refresh: () => Promise<void>,
  success: string,
  close?: () => void,
) {
  try {
    await write();
  } catch {
    await Swal.fire({
      target:
        document.querySelector<HTMLDialogElement>("dialog[open]") ??
        document.body,
      icon: "error",
      title: "Não foi possível salvar a alteração",
      text: "Verifique a conexão e tente novamente.",
      confirmButtonText: "Fechar",
      confirmButtonColor: "#003DA5",
    });
    return;
  }
  close?.();
  try {
    await refresh();
    showSuccess(success);
  } catch {
    void Swal.fire({
      icon: "warning",
      title: "Alteração salva",
      text: "Recarregue a página para atualizar a lista.",
      confirmButtonText: "Fechar",
      confirmButtonColor: "#003DA5",
    });
  }
}
export function Times({ item }: { item?: Partial<Shift> }) {
  return (
    <div className="grid">
      <label>
        Entrada
        <input
          type="time"
          required
          name="startTime"
          defaultValue={item?.startTime}
        />
      </label>
      <label>
        Saída
        <input
          type="time"
          required
          name="endTime"
          defaultValue={item?.endTime}
        />
      </label>
      <label>
        Intervalo (minutos)
        <input
          type="number"
          min="0"
          name="breakMinutes"
          defaultValue={item?.breakMinutes ?? ""}
          placeholder="Não informado"
        />
      </label>
    </div>
  );
}
export function readTimes(f: HTMLFormElement) {
  const d = new FormData(f);
  return {
    startTime: String(d.get("startTime")),
    endTime: String(d.get("endTime")),
    breakMinutes: d.get("breakMinutes") ? Number(d.get("breakMinutes")) : null,
  };
}
function Edit({
  item,
  shifts,
  close,
}: {
  item?: Item;
  shifts: boolean;
  close: () => void;
}) {
  const { refresh } = useStore();
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<Person & Shift & { weeklyHours: string }>({
    defaultValues:
      item && "displayName" in item
        ? {
            ...item,
            phone: formatPhone(item.phone),
            weeklyHours: hoursInput(item.weeklyWorkloadMinutes),
          }
        : (item ?? { active: true, color: "#003da5", weeklyHours: "" }),
  });
  return (
    <Modal
      title={
        (item ? "Editar " : "Cadastrar ") + (shifts ? "horário" : "funcionário")
      }
      close={close}
    >
      <form
        onSubmit={handleSubmit(async (v, event) => {
          const base = {
            id: item?.id || newId(),
            name: v.name.trim(),
            notes: v.notes,
            active: v.active,
          };
          const minutes = shifts ? null : workloadMinutes(v.weeklyHours);
          if (minutes === undefined)
            return toast.error(
              "Informe uma carga semanal maior que zero e de até 168 horas, por exemplo, 44 ou 40,5.",
            );
          if (
            !shifts &&
            v.phone.replace(/\D/g, "").length >
              (v.phone.startsWith("+55") ? 13 : 11)
          )
            return toast.error("Confira o telefone e o DDD.");
          const value = shifts
            ? { ...base, color: v.color, ...readTimes(event!.target) }
            : {
                ...base,
                displayName: v.displayName.trim(),
                position: v.position,
                phone: v.phone.replace(/\D/g, ""),
                weeklyWorkloadMinutes: minutes,
              };
          if (!base.name || ("displayName" in value && !value.displayName))
            return toast.error("Preencha os nomes.");
          if ("color" in value && !valid(value))
            return toast.error(
              "A saída deve ser após a entrada. Confira também o intervalo.",
            );
          const subject = shifts ? "Horário" : "Funcionário";
          return changeItem(
            () => saveItem(value, !item),
            refresh,
            item ? `${subject} atualizado!` : `${subject} cadastrado!`,
            close,
          );
        })}
      >
        <label>
          {shifts ? "Nome do turno" : "Nome completo"}
          <input required maxLength={100} {...register("name")} />
        </label>
        {shifts ? (
          <>
            <Times item={item as Shift} />
            <label>
              Cor
              <input type="color" {...register("color")} />
            </label>
          </>
        ) : (
          <div className="grid">
            <label>
              Nome na escala
              <input required maxLength={45} {...register("displayName")} />
            </label>
            <label>
              Cargo
              <input {...register("position")} />
            </label>
            <label>
              Telefone
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="(43) 99999-9999"
                onInput={(e) => maskPhone(e.currentTarget)}
                {...register("phone")}
              />
            </label>
            <label>
              Carga semanal (horas)
              <input
                type="text"
                inputMode="decimal"
                placeholder="Opcional · Ex.: 44"
                {...register("weeklyHours")}
              />
            </label>
          </div>
        )}
        <label>
          Observações internas
          <textarea {...register("notes")} />
        </label>
        <label className="check">
          <input type="checkbox" {...register("active")} />
          Ativo
        </label>
        <button className="primary" disabled={isSubmitting}>
          Salvar
        </button>
      </form>
    </Modal>
  );
}
export default function Catalog({ shifts = false }: { shifts?: boolean }) {
  const { data, refresh } = useStore(),
    [q, search] = useState(""),
    [status, filter] = useState(""),
    [edit, set] = useState<Item | null | undefined>(() =>
      !shifts &&
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).has("novo")
        ? null
        : undefined,
    );
  const subject = shifts ? "Horário" : "Funcionário";
  const items: Item[] = shifts ? data.shifts : data.employees;
  async function confirmRemoval(item: Item) {
    const result = await Swal.fire({
      icon: "warning",
      title: shifts ? "Excluir horário?" : "Excluir funcionário?",
      text: `Excluir ${item.name}? As escalas existentes serão preservadas.`,
      showCancelButton: true,
      cancelButtonText: "Cancelar",
      confirmButtonText: "Sim, excluir",
      confirmButtonColor: "#DC2626",
      focusCancel: true,
      reverseButtons: true,
    });
    if (result.isConfirmed)
      await changeItem(
        () => removeItem(item, data),
        refresh,
        `${subject} excluído!`,
      );
  }
  const rows = items.filter(
    (v) =>
      (!status || String(v.active) === status) &&
      (v.name + " " + ("displayName" in v ? v.displayName : ""))
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  return (
    <>
      <header>
        <div>
          <h1>{shifts ? "Horários" : "Funcionários"}</h1>
          <p>
            {shifts
              ? "Defina turnos, intervalos e cores."
              : "Gerencie a equipe do posto."}
          </p>
        </div>
        <button className="primary" onClick={() => set(null)}>
          <Plus size={17} />
          {shifts ? "Novo horário" : "Cadastrar funcionário"}
        </button>
      </header>
      <section className={shifts ? css.shifts : undefined}>
        <header>
          <input
            type="search"
            aria-label="Buscar por nome"
            placeholder="Buscar por nome"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Situação"
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">Todas as situações</option>
            <option value="true">Ativos</option>
            <option value="false">Inativos</option>
          </select>
        </header>
        {!rows.length && <p>Nenhum resultado.</p>}
        {rows.map((v) => (
          <div key={v.id} className={css.line}>
            <div>
              <b>
                {"color" in v && <i style={{ background: v.color }} />}
                {v.name}
              </b>
              <p>
                {"color" in v
                  ? v.startTime +
                    " às " +
                    v.endTime +
                    " · " +
                    duration(gross(v)) +
                    " brutas · " +
                    (v.breakMinutes == null
                      ? "Líquidas pendentes"
                      : duration(gross(v) - v.breakMinutes) + " líquidas")
                  : [
                      v.displayName,
                      v.position,
                      formatPhone(v.phone),
                      v.weeklyWorkloadMinutes
                        ? duration(v.weeklyWorkloadMinutes)
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
              </p>
              {"displayName" in v && <VacationStatus person={v} />}
            </div>
            <div className="row">
              <button
                title={v.active ? "Desativar" : "Ativar"}
                className={v.active ? "green" : ""}
                onClick={() =>
                  changeItem(
                    () => saveItem({ ...v, active: !v.active }),
                    refresh,
                    v.active ? `${subject} desativado!` : `${subject} ativado!`,
                  )
                }
              >
                {v.active ? "Ativo" : "Inativo"}
              </button>
              {"displayName" in v && <VacationButton person={v} />}
              <button onClick={() => set(v)}>
                <Pencil size={15} />
                Editar
              </button>
              <button
                className="danger"
                aria-label={"Excluir " + v.name}
                onClick={() => confirmRemoval(v)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        ))}
      </section>
      {shifts && <HolidayCalendar />}
      {edit !== undefined && (
        <Edit
          shifts={shifts}
          item={edit ?? undefined}
          close={() => set(undefined)}
        />
      )}
    </>
  );
}
