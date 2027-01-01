import { useStore } from "./Shell";
import { vacationLabels } from "@/vacations";
import type { Member } from "@/domain";
import css from "./Vacation.module.css";

export default function ScheduleName({
  person,
  start,
  end,
  shared = false,
  colors = true,
}: {
  person: Member;
  start: string;
  end: string;
  shared?: boolean;
  colors?: boolean;
}) {
  const { data } = useStore();
  const employee = data.employees.find((e) => e.id === person.employeeId);
  const labels = vacationLabels(employee?.vacations, start, end);
  if (!labels.length) return <>{person.displayName}</>;
  return (
    <strong className={colors ? css.name : undefined}>
      {person.displayName}
      {labels.map((label) => (
        <small key={label} className={css.label}>
          {shared ? "Cobertura" : "Férias"} · {label}
        </small>
      ))}
    </strong>
  );
}
