import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import {
  getFirestore,
  connectFirestoreEmulator,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  runTransaction,
  type Transaction,
  serverTimestamp,
  setDoc,
  deleteDoc,
} from "firebase/firestore";
import {
  defaults,
  checkMonthlyAvailability,
  clock,
  endedSchedules,
  type Schedule,
  type Data,
  type Shift,
  type Person,
} from "./domain";
export const local =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_EMULATORS === "true";
export const configured =
  local ||
  Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  );
const fresh = !getApps().length;
const app = fresh
  ? initializeApp({
      apiKey: local
        ? "demo-key"
        : process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "unconfigured",
      projectId: local
        ? "demo-prime"
        : process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "unconfigured",
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    })
  : getApp();
export const auth = getAuth(app);
auth.languageCode = "pt-BR";
const db = getFirestore(app);
if (local && fresh) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}
const general = doc(db, "settings/general");
export const newId = () => doc(collection(db, "schedules")).id;
const audit = () => ({ updatedAt: serverTimestamp() });
export async function loadData(): Promise<Data> {
  const initial = await getDoc(general);
  if (!initial.exists())
    await runTransaction(db, async (tx) => {
      if ((await tx.get(general)).exists()) return;
      tx.set(general, {
        ...defaults,
        ...audit(),
        createdAt: serverTimestamp(),
      });
      ["Abertura", "Intermediário", "Fechamento"].forEach((name, i) => {
        const ref = doc(collection(db, "shifts"));
        tx.set(ref, {
          id: ref.id,
          name,
          startTime: ["06:00", "08:00", "10:00"][i],
          endTime: ["16:00", "18:00", "20:00"][i],
          color: ["#1763d5", "#16a34a", "#ea710b"][i],
          breakMinutes: null,
          notes: "",
          active: true,
          ...audit(),
          createdAt: serverTimestamp(),
        });
      });
    });
  const list = async <T>(path: string) =>
    (await getDocs(collection(db, path))).docs.map((x) => x.data() as T);
  const [settings, employees, shifts, items] = await Promise.all([
    initial.exists() ? initial : getDoc(general),
    list<Person>("employees"),
    list<Shift>("shifts"),
    list<Schedule>("schedules"),
  ]);
  const schedules = items
    .sort((a, b) => b.createdAt!.toMillis() - a.createdAt!.toMillis())
    .map((s) => ({ ...s, entries: {} }));
  return {
    settings: settings.data() as Data["settings"],
    employees: employees
      .filter((x) => !x.deletedAt)
      .sort((a, b) => a.name.localeCompare(b.name)),
    shifts: shifts.sort((a, b) => a.startTime.localeCompare(b.startTime)),
    schedules,
  };
}
export async function hydrate(s: Schedule) {
  const rows = await getDocs(collection(db, "schedules", s.id, "entries"));
  return {
    ...s,
    entries: Object.fromEntries(rows.docs.map((x) => [x.id, x.data()])),
  } as Schedule;
}
export const saveSettings = (v: Data["settings"]) =>
  setDoc(general, { ...v, ...audit() }, { merge: true });
export function saveItem(v: Person | Shift, create = false) {
  return setDoc(
    doc(db, "displayName" in v ? "employees" : "shifts", v.id),
    { ...v, ...audit(), ...(create ? { createdAt: serverTimestamp() } : {}) },
    { merge: true },
  );
}
export function removeItem(v: Person | Shift, data: Data) {
  const ref = doc(db, "displayName" in v ? "employees" : "shifts", v.id);
  return "displayName" in v &&
    data.schedules.some((s) => s.employees.some((p) => p.employeeId === v.id))
    ? setDoc(
        ref,
        { deletedAt: serverTimestamp(), active: false, ...audit() },
        { merge: true },
      )
    : deleteDoc(ref);
}
export async function commit(s: Schedule, old?: Schedule, remove = false) {
  const ref = doc(db, "schedules", s.id);
  if (!old && s.period === "MONTHLY") {
    // Também confere as escalas antigas, criadas com IDs aleatórios.
    const existing = await getDocs(
      query(collection(db, "schedules"), where("startDate", "==", s.startDate)),
    );
    checkMonthlyAvailability(
      existing.docs.map((doc) => doc.data() as Schedule),
      s.startDate.slice(0, 7),
    );
  }
  const revision = s.revision + 1;
  await runTransaction(db, async (tx) => {
    const head = await tx.get(ref);
    if (!old && s.period === "MONTHLY" && head.exists())
      throw Error(
        "Já existe uma escala mensal para este mês. Atualize a lista de escalas.",
      );
    if ((head.data()?.revision ?? 0) !== s.revision)
      throw Error("Conflito de versão");
    writeSchedule(tx, s, old, remove, head.data()?.createdAt);
  });
  return { ...s, revision };
}

export const monthlyId = (start: string) => "mensal-" + start.slice(0, 7);

export async function deleteEndedSchedules(
  month: string,
  schedules: Schedule[],
) {
  if (
    !schedules.length ||
    endedSchedules(month, schedules, clock().today).length !== schedules.length
  )
    throw Error("Período inválido");
  await runTransaction(db, async (tx) => {
    const heads = await Promise.all(
      schedules.map((s) => tx.get(doc(db, "schedules", s.id))),
    );
    for (const [i, head] of heads.entries()) {
      const current = head.data(),
        s = schedules[i];
      if (
        !current ||
        current.revision !== s.revision ||
        current.startDate !== s.startDate ||
        current.endDate !== s.endDate
      )
        throw Error("Escala alterada");
    }
    for (const s of schedules) writeSchedule(tx, s, s, true);
  });
}

function writeSchedule(
  tx: Transaction,
  s: Schedule,
  old?: Schedule,
  remove = false,
  createdAt?: Schedule["createdAt"],
) {
  const ref = doc(db, "schedules", s.id);
  const revision = s.revision + 1;
  const { entries, ...meta } = s;
  if (remove) tx.delete(ref);
  else
    tx.set(ref, {
      ...meta,
      revision,
      ...audit(),
      createdAt: createdAt ?? serverTimestamp(),
    });
  for (const id of Object.keys(old?.entries ?? {}))
    if (remove || !entries[id]) tx.delete(doc(ref, "entries", id));
  if (!remove)
    for (const [id, e] of Object.entries(entries)) {
      const before = old?.entries[id];
      if (before && JSON.stringify(before) === JSON.stringify(e)) continue;
      tx.set(doc(ref, "entries", id), {
        ...e,
        id,
        employeeId: id.slice(0, -11),
        date: id.slice(-10),
        createdAt: before
          ? ((before as { createdAt?: unknown }).createdAt ?? serverTimestamp())
          : serverTimestamp(),
        ...audit(),
      });
    }
}
