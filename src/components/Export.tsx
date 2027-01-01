import ScheduleName from "./ScheduleName";
import { useState, useRef } from "react";
import { toast } from "react-toastify";
import { Download, MessageCircle, Share2 } from "lucide-react";
import { whatsappLink } from "@/whatsapp";
import { clock, color, date, key, label, weeks, type Schedule } from "@/domain";
import { Modal, useStore } from "./Shell";
import css from "./Export.module.css";
const options = {
  legend: "Legenda",
  notes: "Observações públicas",
  colors: "Cores",
  name: "Nome do estabelecimento",
};
function download(file: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function Sheet({
  s,
  ds,
  page,
  count,
  opts,
}: {
  s: Schedule;
  ds: string[];
  page: number;
  count: number;
  opts: Record<string, boolean>;
}) {
  const { data } = useStore();
  const entries = s.employees.flatMap((p) =>
    ds.map((d) => s.entries[key(p.employeeId, d)]),
  );
  const palette = new Map(
    entries.filter(Boolean).map((e) => [label(e, true), color(e, true)]),
  );
  const ink = (c: string) => (opts.colors ? c : "#64748b");
  return (
    <div
      className={css.sheet}
      style={{
        borderColor: ink("#ffcd00"),
        color: opts.colors ? "#002b73" : "black",
      }}
    >
      <header>
        <div>
          {opts.name && <strong>{data.settings.name}</strong>}
          <h1>Escala de Trabalho</h1>
        </div>
        <b>
          {date(ds[0])} a {date(ds.at(-1)!)}
        </b>
      </header>
      <table>
        <thead>
          <tr>
            <th>Funcionário</th>
            {ds.map((d) => (
              <th key={d}>
                {date(d, "EEE")}
                <br />
                {date(d, "dd/MM")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {s.employees.map((p) => (
            <tr key={p.employeeId}>
              <td>
                <ScheduleName
                  person={p}
                  start={ds[0]}
                  end={ds.at(-1)!}
                  shared
                  colors={opts.colors}
                />
              </td>
              {ds.map((d) => {
                const e = s.entries[key(p.employeeId, d)];
                return (
                  <td
                    key={d}
                    style={{
                      backgroundColor: opts.colors
                        ? color(e, true) + "18"
                        : "white",
                      borderBottom: "3px solid " + ink(color(e, true)),
                    }}
                  >
                    {label(e, true)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {opts.legend && (
        <div className="row">
          {[...palette].map(([text, c]) => (
            <span key={text} style={{ borderLeft: "8px solid " + ink(c) }}>
              {text}
            </span>
          ))}
        </div>
      )}
      {opts.notes && (
        <div>
          {s.publicNotes}
          {ds
            .filter((d) => s.days[d])
            .map((d) => (
              <div key={d}>
                {date(d, "dd/MM")} · {s.days[d]}
              </div>
            ))}
        </div>
      )}
      <footer>
        Emitida em {date(clock().today)} · {page} / {count}
      </footer>
    </div>
  );
}
function Panel({
  s,
  close,
  share,
}: {
  s: Schedule;
  close: () => void;
  share: boolean;
}) {
  const [fmt, format] = useState(share ? "PDF" : "PNG"),
    [week, select] = useState(""),
    [id, person] = useState(""),
    [opts, set] = useState<Record<string, boolean>>({
      legend: true,
      notes: true,
      colors: true,
      name: true,
    }),
    [files, ready] = useState<File[]>([]),
    [busy, working] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const groups = weeks(s).filter((_, i) => week === "" || Number(week) === i);
  const { data } = useStore();
  const recipient =
    share && id ? data.employees.find((p) => p.id === id) : undefined;
  const link =
    recipient &&
    whatsappLink(
      recipient.phone,
      recipient.displayName,
      groups[0][0],
      groups.at(-1)!.at(-1)!,
      opts.name ? data.settings.name : "",
    );
  const [blocked, setBlocked] = useState(false);
  async function sendToWhatsapp() {
    if (!link || busy) return;
    // Reserve the tab during the click, before asynchronous file generation.
    const tab = window.open("about:blank", "_blank");
    if (tab) {
      tab.opener = null;
      tab.document.body.textContent = "Preparando sua escala…";
    }
    const attachments = files.length ? files : await generate();
    if (!attachments?.length || !ref.current) {
      tab?.close();
      return;
    }
    attachments.forEach(download);
    setBlocked(!tab || tab.closed);
    if (tab && !tab.closed) tab.location.replace(link);
  }
  async function generate() {
    working(true);
    try {
      await document.fonts.ready;
      const { toBlob } = await import("html-to-image");
      const pdf =
        fmt === "PDF"
          ? new (await import("jspdf")).jsPDF({
              orientation: "landscape",
              format: "a4",
              unit: "mm",
            })
          : null;
      const result: File[] = [];
      const slug = s.employees
        .find((p) => p.employeeId === id)
        ?.displayName.normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-");
      const prefix = "escala-posto-atlantic-" + (slug ? slug + "-" : "");
      for (const [i, node] of Array.from(ref.current!.children).entries()) {
        const el = node as HTMLElement,
          w = el.scrollWidth,
          h = el.scrollHeight;
        const ratio = Math.min(3, Math.sqrt(12500000 / (w * h)), 15000 / h);
        const blob = await toBlob(el, {
          width: w,
          height: h,
          pixelRatio: ratio,
          backgroundColor: "#ffffff",
          skipFonts: true,
        });
        if (!blob) throw Error();
        const ds = groups[i];
        if (pdf) {
          if (i) pdf.addPage();
          const scale = Math.min(275 / w, 188 / h);
          pdf.addImage(
            new Uint8Array(await blob.arrayBuffer()),
            "PNG",
            (297 - w * scale) / 2,
            10,
            w * scale,
            h * scale,
            undefined,
            "FAST",
          );
        } else
          result.push(
            new File(
              [blob],
              prefix +
                date(ds[0], "dd-MM-yyyy") +
                "-a-" +
                date(ds.at(-1)!, "dd-MM-yyyy") +
                ".png",
              { type: "image/png" },
            ),
          );
      }
      if (pdf)
        result.push(
          new File(
            [pdf.output("blob")],
            prefix + date(groups[0][0], "MMMM-yyyy") + ".pdf",
            { type: "application/pdf" },
          ),
        );
      ready(result);
      return result;
    } catch {
      toast.error(
        "Falha ao gerar. Tente uma semana ou um funcionário por vez.",
      );
    } finally {
      working(false);
    }
  }
  const can =
    files.length > 0 &&
    typeof navigator !== "undefined" &&
    navigator.canShare?.({ files });
  return (
    <Modal
      title={share ? "Compartilhar escala" : "Exportar escala"}
      close={close}
    >
      <div className={css.panel}>
        <fieldset
          className="stack"
          disabled={busy}
          onChange={() => {
            ready([]);
            setBlocked(false);
          }}
        >
          <div className="grid">
            <label>
              Formato
              <select value={fmt} onChange={(e) => format(e.target.value)}>
                <option>PNG</option>
                <option>PDF</option>
              </select>
            </label>
            <label>
              Período
              <select value={week} onChange={(e) => select(e.target.value)}>
                <option value="">Escala completa</option>
                {weeks(s).map((d, i) => (
                  <option value={i} key={i}>
                    Semana {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Funcionários
              <select value={id} onChange={(e) => person(e.target.value)}>
                <option value="">Todos</option>
                {s.employees.map((p) => (
                  <option key={p.employeeId} value={p.employeeId}>
                    {p.displayName}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row">
            {Object.entries(options).map(([k, v]) => (
              <label key={k} className="check">
                <input
                  type="checkbox"
                  checked={opts[k]}
                  onChange={(e) => set({ ...opts, [k]: e.target.checked })}
                />
                {v}
              </label>
            ))}
          </div>
        </fieldset>
        <p>
          Pré-visualização · Confira se as observações públicas podem ser
          compartilhadas.
        </p>
        <div className={css.preview}>
          <div ref={ref}>
            {groups.map((ds, i) => (
              <Sheet
                key={i}
                s={{
                  ...s,
                  employees: s.employees.filter(
                    (p) => !id || p.employeeId === id,
                  ),
                }}
                ds={ds}
                page={i + 1}
                count={groups.length}
                opts={opts}
              />
            ))}
          </div>
        </div>
        {share && id && (
          <div className={css.contact}>
            {link ? (
              <>
                <div>
                  <b>
                    {recipient?.displayName} · {recipient?.phone}
                  </b>
                  <p>
                    O download começa ao abrir a conversa. Anexe{" "}
                    {fmt === "PNG" && groups.length > 1
                      ? "as imagens das semanas"
                      : "o arquivo"}{" "}
                    e confirme o envio no WhatsApp.
                  </p>
                  {blocked && (
                    <p role="alert">
                      O navegador bloqueou a nova aba.{" "}
                      <a href={link} target="_blank" rel="noopener noreferrer">
                        Abrir conversa
                      </a>
                    </p>
                  )}
                </div>
                <button
                  className={css.whatsapp}
                  disabled={busy}
                  onClick={sendToWhatsapp}
                >
                  <MessageCircle size={18} />
                  Enviar pelo WhatsApp
                </button>
              </>
            ) : (
              <p>
                Para abrir a conversa no WhatsApp, cadastre um telefone
                brasileiro válido com DDD em Funcionários.
              </p>
            )}
          </div>
        )}
        <footer>
          {!files.length ? (
            <button
              disabled={busy}
              className="primary"
              onClick={() => generate()}
            >
              {busy ? "Gerando…" : "Gerar " + fmt}
            </button>
          ) : (
            <>
              {files.map((f, i) => (
                <button key={f.name} onClick={() => download(f)}>
                  Baixar {fmt} {files.length > 1 ? i + 1 : ""}
                </button>
              ))}
              {files.length > 1 && (
                <button
                  onClick={async () => {
                    try {
                      const zip = new (await import("jszip")).default();
                      files.forEach((f) => zip.file(f.name, f));
                      download(
                        new File(
                          [await zip.generateAsync({ type: "blob" })],
                          "escalas.zip",
                        ),
                      );
                    } catch {
                      toast.error("Baixe as imagens individualmente.");
                    }
                  }}
                >
                  Baixar ZIP
                </button>
              )}
              {can ? (
                <button
                  className="primary"
                  onClick={() =>
                    navigator
                      .share({ files, title: "Escala de Trabalho" })
                      .catch(() => toast.info("Compartilhamento cancelado."))
                  }
                >
                  Compartilhar arquivo
                </button>
              ) : (
                !link && (
                  <p>
                    Baixe o arquivo para enviar pelo WhatsApp neste navegador.
                  </p>
                )
              )}
            </>
          )}
        </footer>
      </div>
    </Modal>
  );
}
export default function Export({ s }: { s: Schedule }) {
  const [mode, set] = useState("");
  return (
    <>
      <button onClick={() => set("export")}>
        <Download size={16} />
        Exportar
      </button>
      <button onClick={() => set("share")}>
        <Share2 size={16} />
        Compartilhar
      </button>
      {mode && <Panel s={s} close={() => set("")} share={mode === "share"} />}
    </>
  );
}
