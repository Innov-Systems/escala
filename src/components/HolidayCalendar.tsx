import { useState } from "react";
import { clock, date } from "@/domain";
import { holidayCalendar } from "@/holidays";
import css from "./HolidayCalendar.module.css";

export default function HolidayCalendar() {
  const current = Number(clock().today.slice(0, 4));
  const [year, setYear] = useState(current);
  return (
    <section aria-label="Feriados do ano">
      <header className={css.heading}>
        <div>
          <h2>Feriados do ano</h2>
          <small>Calendário das escalas · Sertaneja, PR</small>
        </div>
        <select
          aria-label="Ano dos feriados"
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
        >
          {Array.from({ length: 11 }, (_, i) => (
            <option key={i}>{current + i}</option>
          ))}
        </select>
      </header>
      <ul className={css.list}>
        {holidayCalendar(year).map(({ day, name, local }) => (
          <li key={day}>
            <time dateTime={day}>{date(day, "dd/MM")}</time>
            <div>
              {name}
              <small>{date(day, "EEEE")}</small>
            </div>
            <span className={"badge " + (local ? css.local : css.national)}>
              {local ? "Municipal" : "Nacional"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
