import { plus } from "./domain";

// Páscoa gregoriana pelo algoritmo de Meeus/Jones/Butcher.
function easter(year: number) {
  const floor = Math.floor;
  const a = year % 19,
    b = floor(year / 100),
    c = year % 100;
  const f = floor((b + 8) / 25);
  const h = (19 * a + b - floor(b / 4) - floor((b - f + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * floor(c / 4) - h - (c % 4)) % 7;
  const m = floor((a + 11 * h + 22 * l) / 451);
  return plus(year + "-03-22", h + l - 7 * m);
}

// Calendário nacional e datas locais de Sertaneja (PR).
// https://www.turismo.pr.gov.br/Pagina/Datas-Civis-e-Dias-de-Padroeiros
const municipal = {
  "06-13": "Santo Antônio · Sertaneja",
  "12-14": "Aniversário de Sertaneja",
};

export function holidayCalendar(year: number) {
  return Object.entries(holidays(year))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, name]) => ({
      day,
      name,
      local: Object.hasOwn(municipal, day.slice(5)),
    }));
}

export function holidays(year: number): Record<string, string> {
  const fixed = {
    "01-01": "Confraternização Universal",
    "04-21": "Tiradentes",
    "05-01": "Dia do Trabalho",
    ...municipal,
    "09-07": "Independência do Brasil",
    "10-12": "Nossa Senhora Aparecida",
    "11-02": "Finados",
    "11-15": "Proclamação da República",
    "11-20": "Consciência Negra",
    "12-25": "Natal",
  };
  return {
    ...Object.fromEntries(
      Object.entries(fixed).map(([day, name]) => [year + "-" + day, name]),
    ),
    [plus(easter(year), -2)]: "Sexta-feira Santa",
  };
}
