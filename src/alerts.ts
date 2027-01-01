import Swal from "sweetalert2";

export async function confirmChange(
  title: string,
  text: string,
  action: string,
  destructive = false,
) {
  const result = await Swal.fire({
    icon: destructive ? "warning" : "question",
    titleText: title,
    text,
    showCancelButton: true,
    cancelButtonText: "Cancelar",
    confirmButtonText: action,
    confirmButtonColor: destructive ? "#dc2626" : "#003DA5",
    focusCancel: true,
    reverseButtons: true,
  });
  return result.isConfirmed;
}

export function showProblem(
  title: string,
  text: string,
  icon: "error" | "warning" = "error",
) {
  return Swal.fire({
    target:
      document.querySelector<HTMLDialogElement>("dialog[open]") ??
      document.body,
    titleText: title,
    text,
    icon,
    confirmButtonText: "Fechar",
    confirmButtonColor: "#003DA5",
  });
}

export function notifyAutosave() {
  if (Swal.isVisible() || document.querySelector("dialog[open]")) return;
  void Swal.fire({
    toast: true,
    position: "bottom-end",
    icon: "success",
    titleText: "Alterações salvas",
    showConfirmButton: false,
    timer: 1400,
    returnFocus: false,
  });
}

export async function saveScheduleChange(
  write: () => Promise<unknown>,
  refresh: () => Promise<void>,
  success: string,
  onSaved?: () => void,
) {
  try {
    await write();
  } catch (e) {
    await showProblem(
      "Não foi possível salvar a escala",
      e instanceof Error &&
        (e.message.startsWith("Já existe uma escala mensal") ||
          e.message.startsWith("A escala anterior mudou"))
        ? e.message
        : "Confira a conexão e verifique se a escala foi alterada em outra sessão.",
    );
    return;
  }
  try {
    await refresh();
  } catch {
    await showProblem(
      "Alteração salva",
      "Recarregue a página para atualizar as escalas.",
      "warning",
    );
    return;
  }
  onSaved?.();
  showSuccess(success);
}

export function showSuccess(title: string) {
  void Swal.fire({
    icon: "success",
    titleText: title,
    confirmButtonText: "Fechar",
    confirmButtonColor: "#003DA5",
    timer: 2200,
    timerProgressBar: true,
  });
}
