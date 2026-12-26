import { useState } from "react";
import { useForm } from "react-hook-form";
import { ChevronDown, Pencil, Save } from "lucide-react";
import { showSuccess } from "@/alerts";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  signOut,
  updatePassword,
} from "firebase/auth";
import { toast } from "react-toastify";
import { auth, saveSettings } from "@/firebase";
import { useStore, attempt } from "./Shell";
import css from "./Settings.module.css";
const fields = {
  minimum: "Mínimo por dia",
  perShift: "Mínimo por turno ativo (0 desliga)",
  work: "Dias de trabalho esperados",
  off: "Folgas esperadas",
  minutes: "Carga semanal (minutos)",
  limit: "Limite de dias consecutivos",
};
export default function Settings() {
  const { data, user, refresh } = useStore();
  const [isEditing, setIsEditing] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm({ defaultValues: data.settings });
  return (
    <>
      <h1>Configurações</h1>
      <section>
        <details open className={css.panel}>
          <summary>
            <h2>Estabelecimento</h2>
            <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <form
            onSubmit={handleSubmit(async (v) => {
              if (!isEditing || isSubmitting) return;
              if (
                !v.name.trim() ||
                v.opening.some((d) => d.open && d.start >= d.end)
              )
                return toast.error(
                  "Confira o nome e os horários de funcionamento.",
                );
              if (!(await attempt(() => saveSettings(v), ""))) return;
              reset(v);
              setIsEditing(false);
              showSuccess("Configurações salvas!");
              try {
                await refresh();
              } catch {
                toast.warning(
                  "Dados salvos. Recarregue a página para atualizar o painel.",
                );
              }
            })}
          >
            <fieldset
              className={css.fields}
              disabled={!isEditing || isSubmitting}
            >
              <div className="grid">
                <label>
                  Nome
                  <input required {...register("name")} />
                </label>
                <label>
                  Cidade
                  <input required {...register("city")} />
                </label>
                <label>
                  Estado
                  <input required {...register("state")} />
                </label>
              </div>
              <label>
                Observações públicas padrão
                <textarea {...register("notes")} />
              </label>
              <div className={css.group}>
                <h2>Funcionamento</h2>
                <div className={css.hours}>
                  {[
                    "Domingo",
                    "Segunda",
                    "Terça",
                    "Quarta",
                    "Quinta",
                    "Sexta",
                    "Sábado",
                  ].map((d, i) => (
                    <div key={d} className={css.line}>
                      <label className="check">
                        <input
                          type="checkbox"
                          {...register(`opening.${i}.open`)}
                        />
                        {d}
                      </label>
                      <input
                        required
                        type="time"
                        aria-label={"Abertura " + d}
                        {...register(`opening.${i}.start`)}
                      />
                      <input
                        required
                        type="time"
                        aria-label={"Fechamento " + d}
                        {...register(`opening.${i}.end`)}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div className={css.group}>
                <h2>Critérios dos alertas</h2>
                <div className="grid">
                  {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
                    <label key={k}>
                      {fields[k]}
                      <input
                        required
                        type="number"
                        min={k === "limit" || k === "minutes" ? 1 : 0}
                        max={
                          k === "work" || k === "off"
                            ? 7
                            : k === "limit"
                              ? 365
                              : 10080
                        }
                        {...register(k, { valueAsNumber: true })}
                      />
                    </label>
                  ))}
                </div>
              </div>
            </fieldset>
            {isEditing ? (
              <div className={css.actions}>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    reset();
                    setIsEditing(false);
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="primary"
                  disabled={isSubmitting}
                >
                  <Save size={16} aria-hidden="true" />
                  {isSubmitting ? "Salvando…" : "Salvar configurações"}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="primary"
                disabled={isSubmitting}
                onClick={() => setIsEditing(true)}
              >
                <Pencil size={16} aria-hidden="true" />
                Editar configurações
              </button>
            )}
          </form>
        </details>
      </section>
      <section>
        <details className={css.panel}>
          <summary>
            <h2>Minha conta</h2>
            <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <header>
            <p>{user.email}</p>
            <button onClick={() => signOut(auth)}>Encerrar sessão</button>
          </header>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = e.currentTarget,
                d = new FormData(f);
              try {
                await reauthenticateWithCredential(
                  user,
                  EmailAuthProvider.credential(
                    user.email!,
                    String(d.get("old")),
                  ),
                );
                await updatePassword(user, String(d.get("next")));
                f.reset();
                toast.success("Senha alterada.");
              } catch {
                toast.error("Confira a senha atual e a política de senhas.");
              }
            }}
          >
            <div className="grid">
              <label>
                Senha atual
                <input
                  required
                  type="password"
                  name="old"
                  autoComplete="current-password"
                />
              </label>
              <label>
                Nova senha
                <input
                  required
                  type="password"
                  minLength={6}
                  name="next"
                  autoComplete="new-password"
                />
              </label>
            </div>
            <button>Alterar senha</button>
          </form>
        </details>
      </section>
    </>
  );
}
