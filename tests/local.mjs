import { readFileSync } from "node:fs";
const credentials = {
  email: "admin@example.test",
  password: "Prime-Local-2026",
  returnSecureToken: true,
};
const send = async (method) =>
  (
    await fetch(
      "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:" +
        method +
        "?key=demo-key",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(credentials),
      },
    )
  ).json();
let user = await send("signUp");
if (!user.localId) user = await send("signInWithPassword");
if (!user.localId) throw Error("Falha ao configurar a conta local");
const content = readFileSync("firestore.rules", "utf8").replace(
  /request\.auth\.uid in \[[^\]]+\]/,
  "request.auth.uid == '" + user.localId + "'",
);
const response = await fetch(
  "http://127.0.0.1:8080/emulator/v1/projects/demo-prime:securityRules",
  {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer owner",
    },
    body: JSON.stringify({ rules: { files: [{ content }] } }),
  },
);
if (!response.ok) throw Error(await response.text());
console.log("Conta disponível no emulador", credentials.email);
