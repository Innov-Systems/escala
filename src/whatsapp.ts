import { date } from "./domain";

export function whatsappLink(
  phone: string | undefined,
  name: string,
  start: string,
  end: string,
  station: string,
) {
  const number = phone?.replace(/[\s().-]/g, "");
  const national = number?.match(
    /^(?:\+?55)?([1-9]\d(?:9\d{8}|[2-5]\d{7}))$/,
  )?.[1];
  if (!national) return null;
  const message = [
    `Olá, ${name}! 👋`,
    `Segue sua escala de trabalho de ${date(start)} a ${date(end)}.`,
    station && `⛽ ${station}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return `https://wa.me/55${national}?text=${encodeURIComponent(message)}`;
}
