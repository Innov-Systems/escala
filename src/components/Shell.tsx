"use client";
import { createContext, useContext, useEffect, useState, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { confirmChange, showProblem } from "@/alerts";
import Image from "next/image";
import {
  CalendarDays,
  Users,
  Clock3,
  LayoutDashboard,
  Settings,
  LogOut,
  Menu,
  Eye,
  EyeOff,
  X,
  Mail,
  LockKeyhole,
  ArrowRight,
} from "lucide-react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { auth, configured, hydrate, loadData, local } from "@/firebase";
import { clock, date, type Data } from "@/domain";
import { ToastContainer, toast } from "react-toastify";
import { useForm } from "react-hook-form";
import css from "./Shell.module.css";
const routes = [
  ["dashboard", "Visão geral", LayoutDashboard],
  ["funcionarios", "Funcionários", Users],
  ["horarios", "Horários", Clock3],
  ["escalas", "Escalas", CalendarDays],
  ["configuracoes", "Configurações", Settings],
] as const;
const Context = createContext<{
  data: Data;
  update: (s: Data["schedules"][number]) => void;
  refresh: () => Promise<void>;
  user: User;
  dirtyRef: React.RefObject<boolean>;
} | null>(null);
export const useStore = () => useContext(Context)!;
export async function attempt(
  fn: () => Promise<unknown>,
  msg = "Alterações salvas",
) {
  try {
    await fn();
    if (msg) toast.success(msg);
    return true;
  } catch {
    toast.error(
      "Operação não concluída. Confira a conexão e recarregue se houver outra edição.",
    );
    return false;
  }
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [notice, notify] = useState("");
  useEffect(() => {
    ref.current?.showModal();
    return toast.onChange((item) => {
      if (
        item.status === "added" &&
        item.type === "error" &&
        typeof item.content === "string"
      )
        notify(item.content);
    });
  }, []);
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}>
      <header>
        <h2>{title}</h2>
        <button aria-label="Fechar" onClick={close} type="button">
          <X size={18} />
        </button>
      </header>
      {children}
      {notice && <p role="alert">{notice}</p>}
    </dialog>
  );
}
export function Confirm({
  message,
  close,
  action,
}: {
  message: string;
  close: () => void;
  action: () => void;
}) {
  return (
    <Modal title="Confirmar ação" close={close}>
      <p>{message}</p>
      <footer>
        <button onClick={close}>Cancelar</button>
        <button className="primary" onClick={action}>
          Confirmar
        </button>
      </footer>
    </Modal>
  );
}
function Login() {
  const [visible, toggle] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<{ email: string; password: string }>();
  return (
    <main className={css.login}>
      <form
        onSubmit={handleSubmit(async (v) => {
          try {
            await signInWithEmailAndPassword(auth, v.email, v.password);
          } catch {
            toast.error(
              "Não foi possível entrar. Confira o e-mail e a senha ou tente novamente mais tarde.",
            );
          }
        })}
      >
        <div className={css.loginHeading}>
          <Image
            src="/logoposto.png"
            alt="Posto Atlântic"
            width={192}
            height={64}
            loading="eager"
          />
          <h1>Prime Escalas</h1>
          <p>Acesso administrativo · Sertaneja, PR</p>
        </div>
        {!configured && (
          <p role="alert">
            Configure o Firebase em .env.local conforme o README e reinicie o
            servidor.
          </p>
        )}
        <div className={css.loginField}>
          <label htmlFor="login-email">E-mail</label>
          <div className={css.control}>
            <Mail size={18} aria-hidden="true" />
            <input
              id="login-email"
              placeholder="seu@email.com"
              required
              type="email"
              autoComplete="username"
              {...register("email")}
            />
          </div>
        </div>
        <div className={css.loginField}>
          <label htmlFor="login-password">Senha</label>
          <div className={css.control}>
            <LockKeyhole size={18} aria-hidden="true" />
            <input
              id="login-password"
              placeholder="Digite sua senha"
              required
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              {...register("password")}
            />
            <button
              type="button"
              aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
              onClick={() => toggle(!visible)}
            >
              {visible ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
        </div>
        <button
          type="submit"
          disabled={isSubmitting || !configured}
          className="primary"
        >
          {isSubmitting ? "Entrando…" : "Entrar"}
          {!isSubmitting && <ArrowRight size={18} aria-hidden="true" />}
        </button>
      </form>
    </main>
  );
}
export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(),
    router = useRouter(),
    dirtyRef = useRef(false);
  const [user, setUser] = useState<User | null>(),
    [data, set] = useState<Data>(),
    [open, show] = useState(false),
    [error, fail] = useState(false);
  async function refresh(previous?: Data) {
    const d = await loadData();
    d.schedules = await Promise.all(
      d.schedules.map((s) => {
        const cached = previous?.schedules.find(
          (x) => x.id === s.id && x.revision === s.revision,
        );
        return cached ? { ...s, entries: cached.entries } : hydrate(s);
      }),
    );
    set(d);
  }
  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u);
        set(undefined);
        fail(false);
        if (u) refresh().catch(() => fail(true));
      }),
    [],
  );
  useEffect(() => {
    show(false);
    if (user === null && path != "/login") router.replace("/login");
    if (user && (path === "/" || path === "/login"))
      router.replace("/dashboard");
  }, [path, user, router]);
  return (
    <>
      <ToastContainer position="bottom-right" autoClose={3500} />
      {user === null ? (
        <Login />
      ) : error ? (
        <main>
          <h2>Acesso indisponível</h2>
          <p>Confira o UID autorizado, as regras e a conexão ao Firebase.</p>
          <button onClick={() => signOut(auth)}>Sair</button>
        </main>
      ) : !user || !data ? (
        <div
          className={css.loading}
          role="status"
          aria-label="Carregando Prime Escalas"
        >
          <span aria-hidden="true" />
        </div>
      ) : (
        <Context.Provider
          value={{
            user,
            data,
            refresh: () => refresh(data),
            dirtyRef,
            update: (s) =>
              set((prev) =>
                prev
                  ? {
                      ...prev,
                      schedules: prev.schedules.map((x) =>
                        x.id === s.id ? s : x,
                      ),
                    }
                  : prev,
              ),
          }}
        >
          <div
            className={css.shell}
            onClickCapture={(e) => {
              if (
                dirtyRef.current &&
                (e.target as HTMLElement).closest("a,[data-exit]")
              ) {
                e.preventDefault();
                e.stopPropagation();
                toast.info("Aguarde o salvamento da escala.");
              }
            }}
          >
            {open && (
              <button
                className={css.mask}
                aria-label="Fechar menu"
                onClick={() => show(false)}
              />
            )}
            <aside className={open ? css.open : ""}>
              <Image
                className={css.sidebarLogo}
                src="/logoposto.png"
                alt="Posto Atlântic"
                width={192}
                height={64}
                loading="eager"
              />
              <small>MENU PRINCIPAL</small>
              {routes.map(([url, title, Icon]) => (
                <Link
                  key={url}
                  href={"/" + url}
                  aria-current={path.startsWith("/" + url) ? "page" : undefined}
                >
                  <Icon size={19} />
                  {title}
                </Link>
              ))}
              <button
                data-exit
                onClick={async () => {
                  const confirmed = await confirmChange(
                    "Sair da conta?",
                    "Você precisará entrar novamente para acessar o Prime Escalas.",
                    "Sim, sair",
                  );
                  if (!confirmed) return;
                  try {
                    await signOut(auth);
                  } catch {
                    await showProblem(
                      "Não foi possível sair da conta",
                      "Tente novamente.",
                    );
                  }
                }}
              >
                <LogOut size={18} />
                Sair da conta
              </button>
            </aside>
            <div className={css.body}>
              <header>
                <button aria-label="Menu" onClick={() => show(true)}>
                  <Menu />
                </button>
                <b>
                  {data.settings.name}
                  {local ? " · Local" : ""}
                </b>
                <span>{date(clock().today, "EEE, dd MMM yyyy")}</span>
                <strong>AD</strong>
              </header>
              <main>{children}</main>
            </div>
          </div>
        </Context.Provider>
      )}
    </>
  );
}
