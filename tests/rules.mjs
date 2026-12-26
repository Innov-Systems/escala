import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from "@firebase/rules-unit-testing";
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";
import test from "node:test";
test("Dois administradores compartilham o posto e os demais usuários são bloqueados", async () => {
  const rules = readFileSync("firestore.rules", "utf8");
  const env = await initializeTestEnvironment({
    projectId: "demo-prime-test",
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules,
    },
  });
  try {
    await env.clearFirestore();
    const admins = [
      "2pVhj1mYDBTYCAAlR40hPOI9VnW2",
      "bKKrmbC4aeMJ8Fbpi4SgRKx36wM2",
    ].map((uid) => env.authenticatedContext(uid).firestore());
    const path = "schedules/a/entries/b_2026-12-21";
    for (const ctx of [
      env.unauthenticatedContext(),
      env.authenticatedContext("externo", { email: "externo@example.test" }),
    ]) {
      const db = ctx.firestore();
      for (const p of [
        "settings/general",
        "employees/b",
        "shifts/c",
        "schedules/a",
        path,
      ]) {
        await assertFails(getDoc(doc(db, p)));
        await assertFails(setDoc(doc(db, p), { name: "x" }));
      }
    }
    for (const owner of admins) {
      for (const [path, fields] of [
        ["employees/b", { id: "b", displayName: "Teste", active: true }],
        [
          "shifts/c",
          {
            id: "c",
            active: true,
            startTime: "06:00",
            endTime: "16:00",
            breakMinutes: null,
            color: "#003da5",
          },
        ],
        [
          "settings/general",
          {
            opening: Array(7).fill({ open: true }),
            limit: 5,
            minutes: 2640,
            minimum: 1,
          },
        ],
      ]) {
        await assertSucceeds(
          setDoc(doc(owner, path), {
            ...fields,
            name: "Teste",
            updatedAt: serverTimestamp(),
          }),
        );
        for (const db of admins) await assertSucceeds(getDoc(doc(db, path)));
      }
      await assertSucceeds(
        setDoc(doc(owner, "schedules/a"), {
          id: "a",
          name: "Teste",
          period: "WEEKLY",
          startDate: "2026-12-21",
          endDate: "2026-12-27",
          status: "DRAFT",
          revision: 1,
          employees: [],
          updatedAt: serverTimestamp(),
        }),
      );
      await assertSucceeds(
        setDoc(doc(owner, path), {
          employeeId: "b",
          date: "2026-12-21",
          id: "b_2026-12-21",
          type: "DAY_OFF",
          updatedAt: serverTimestamp(),
        }),
      );
      await assertFails(setDoc(doc(owner, path), { type: "INVALID" }));
      await assertFails(getDoc(doc(owner, "secret/x")));
      for (const db of admins) await assertSucceeds(getDoc(doc(db, path)));
      await assertSucceeds(deleteDoc(doc(owner, path)));
      await assertSucceeds(deleteDoc(doc(owner, "schedules/a")));
    }
  } finally {
    await env.cleanup();
  }
});
