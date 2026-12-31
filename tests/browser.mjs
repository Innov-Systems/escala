import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "msedge", headless: true });
const p = await browser.newPage();
p.setDefaultTimeout(16000);
const click = (name) => p.getByText(name, { exact: true }).first().click();
p.on("pageerror", (e) => console.error(e.message));
try {
  await p.goto("http://127.0.0.1:3000/login");
  await p.locator("[name=email]").fill("admin@example.test");
  await p.locator("[name=password]").fill("Prime-Local-2026");
  await click("Entrar");
  await p.getByText("Posto Atlântic · Local").waitFor();
  await click("Funcionários");
  for (const name of ["Ezequias", "Rafael", "Roberto", "Luiz", "Vânia"]) {
    const employee = p.getByRole("button", { name: "Excluir " + name, exact: true });
    if (await employee.count()) continue;
    await click("Cadastrar funcionário");
    await p.locator("dialog [name=name]").fill(name);
    await p.locator("dialog [name=displayName]").fill(name);
    await click("Salvar");
    await employee.waitFor();
  }
  await click("Escalas");
  await click("Gerar escala mensal");
  await p.locator("dialog").waitFor();
  assert.equal(await p.getByText("Nova escala", { exact: true }).count(), 0);
  await p.keyboard.press("Escape");
  // Preserve coverage of the legacy editor via its direct URL.
  await p.goto("http://127.0.0.1:3000/escalas/nova");
  await p.locator("[name=name]").fill("Teste do navegador");
  await p.locator("[name=period]").selectOption("BIWEEKLY");
  await click("Criar e abrir editor");
  await p.getByText("Escala criada!", { exact: true }).waitFor();
  await p.locator(".swal2-confirm").click();
  await click("Selecionar vários dias");
  for (const el of await p.locator("button[aria-pressed]").all())
    await el.click();
  await click("Aplicar em 70");
  await p
    .getByText(/Abertura ·/)
    .last()
    .click();
  await click("Finalizar");
  await click("Confirmar");
  await p.getByText("Escala finalizada!", { exact: true }).waitFor();
  await p.locator(".swal2-confirm").click();
  await p.getByText("Reabrir para editar").waitFor();
  await p.reload();
  await click("Exportar");
  for (const fmt of ["PNG", "PDF"]) {
    await p.locator("dialog select").first().selectOption(fmt);
    await click("Gerar " + fmt);
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      click(fmt === "PNG" ? "Baixar PNG 1" : "Baixar PDF"),
    ]);
    const buf = await readFile(await download.path());
    console.log(download.suggestedFilename(), buf.length);
    if (fmt === "PNG") assert.equal(buf.readUInt32BE(16), 2880);
    else
      assert.equal(buf.toString("latin1").match(/\/Type \/Page\b/g)?.length, 2);
  }
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 375, height: 810 });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.setViewportSize({ width: 1280, height: 800 });
  await click("Escalas");
  const card = p
    .locator("article")
    .filter({ hasText: "Teste do navegador" })
    .first();
  await card.locator("..").locator("summary").click();
  await card.getByText("Excluir").click();
  await click("Cancelar");
  await card.getByText("Excluir").click();
  await click("Sim, excluir");
  await p.getByText("Escala excluída!", { exact: true }).waitFor();
  await p.locator(".swal2-confirm").click();
  await click("Horários");
  await click("Novo horário");
  await p.locator("dialog [name=name]").fill("Especial");
  await p.locator("[name=startTime]").fill("07:00");
  await p.locator("[name=endTime]").fill("12:00");
  await p.locator("[name=breakMinutes]").fill("10");
  await click("Salvar");
  await p.getByText("Horário cadastrado!").waitFor();
  await p.locator(".swal2-confirm").click();
  await p.getByText(/4h50 líquidas/).waitFor();
  await p.getByRole("button", { name: "Excluir Especial" }).first().click();
  await click("Sim, excluir");
  await p.getByText("Horário excluído!").waitFor();
  await p.getByText(/4h50 líquidas/).waitFor({ state: "hidden" });
  console.log("Fluxo concluído");
} catch (e) {
  console.error((await p.locator("body").innerText()).slice(0, 500));
  throw e;
} finally {
  await browser.close();
}
