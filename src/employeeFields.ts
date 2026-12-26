export function formatPhone(value = "") {
  const digits = value.replace(/\D/g, "");
  const international =
    digits.startsWith("55") &&
    (value.trimStart().startsWith("+") ||
      (digits.length > 11 && !value.trimStart().startsWith("(")));
  const national = international ? digits.slice(2) : digits;
  const local = national.slice(0, national[2] === "9" ? 11 : 10);
  const prefix = international ? "+55 " : "";
  if (!local) return "";
  if (local.length <= 2) return prefix + "(" + local;
  const split = local.length > 10 ? 7 : 6;
  const end = local.slice(split);
  return (
    prefix +
    "(" +
    local.slice(0, 2) +
    ") " +
    local.slice(2, split) +
    (end ? "-" + end : "")
  );
}

export function maskPhone(input: HTMLInputElement) {
  const raw = input.value;
  const cursor = input.selectionStart ?? raw.length;
  const remaining = raw.slice(cursor).replace(/\D/g, "").length;
  input.value = formatPhone(raw);
  let pos = input.value.length;
  for (let n = remaining; n && pos > 0;) {
    if (/\d/.test(input.value[--pos])) n--;
  }
  input.setSelectionRange(pos, pos);
}

export function hoursInput(minutes?: number | null) {
  return minutes == null
    ? ""
    : String(Number((minutes / 60).toFixed(2))).replace(".", ",");
}

export function workloadMinutes(hours: string) {
  if (!hours.trim()) return null;
  const value = Number(hours.replace(",", "."));
  const minutes = Math.round(value * 60);
  if (!/^\d{1,3}([.,]\d{1,2})?$/.test(hours) || minutes < 1 || value > 168) {
    return undefined;
  }
  return minutes;
}
