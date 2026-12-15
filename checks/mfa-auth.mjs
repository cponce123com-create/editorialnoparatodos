// Solo para cuentas y secretos ficticios del esquema de pruebas.
import { totpCode } from "./totp.js";
import { readFile, writeFile } from "node:fs/promises";
export async function finishQaMfa(page) {
  await page.locator("form[data-mfa]").first().waitFor();
  const state = await page.evaluate(() => api("session").then((x) => x.user));
  const file = process.env.MFA_TEST_FILE || "/tmp/npt-mfa-test.json";
  let info;
  if (!state.totpEnabled) {
    await page.fill(
      'form[data-mfa="start"] [name="current"]',
      process.env.SUPERADMIN_PASSWORD,
    );
    await page.click('form[data-mfa="start"] button');
    await page.locator('form[data-mfa="confirm"]').waitFor();
    const qr = page.locator("dialog img.authQr");
    await qr.waitFor();
    await qr.evaluate((img) => img.decode());
    const manual = page.locator("dialog code.authKey");
    if (await manual.isVisible())
      throw Error("La clave manual debe estar oculta");
    await page
      .getByText("Configurar con clave manual", { exact: true })
      .click();
    await manual.waitFor();
    const secret = await manual.textContent();
    const counter = Math.floor(Date.now() / 30000);
    await page.fill('form[data-mfa="confirm"] [name="code"]', totpCode(secret));
    await page.click('form[data-mfa="confirm"] button');
    await page
      .getByText("Guarda tus códigos de respaldo", { exact: true })
      .waitFor();
    info = { secret, counter };
  } else {
    info = JSON.parse(await readFile(file, "utf8"));
    while (Math.floor(Date.now() / 30000) <= info.counter)
      await new Promise((r) => setTimeout(r, 1000));
    info.counter = Math.floor(Date.now() / 30000);
    await page.fill(
      'form[data-mfa="verify"] [name="code"]',
      totpCode(info.secret),
    );
    await page.click('form[data-mfa="verify"] button');
  }
  await writeFile(file, JSON.stringify(info), { mode: 0o600 });
  await page.locator(".commandDesk").waitFor();
  await page.keyboard.press("Escape");
}
