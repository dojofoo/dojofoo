import { spawn } from "node:child_process";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { expect } from "@playwright/test";
import { createServer } from "vite";

// Use the same CLI with a second, empty library on the same browser page.
export async function checkMounts({ cli, browser, url, env, scratch, port }) {
  const empty = "http://127.0.0.1:" + port;
  const proxy = target => ({ target, changeOrigin: true, rewrite: path => path.slice(path.indexOf("/api/")) });
  const root = resolve(import.meta.dirname, "..");
  const server = await createServer({ configFile: false, root, envDir: false,
    resolve: { alias: { "dojo-client": resolve(env.ROAM_PLUGIN || root, "dist") }, dedupe: ["react", "react-dom"] },
    server: { host: "127.0.0.1", port: 0, hmr: false, proxy: { "/Ada/api/": proxy(url), "/Grace/api/": proxy(empty) } } });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const ui = spawn(process.execPath, [cli, "ui", "--no-open", "--no-portless", "--port", port], {
    cwd: scratch, stdio: "ignore", env: Object.assign({}, env, { DOJOFOO_HOME: join(scratch, "empty"), DOJO_PROJECT_ROOT: scratch }),
  });
  try {
    await server.listen();
    await expect.poll(() => fetch(empty + "/api/health").then(r => r.ok, () => false), { timeout: 15000 }).toBe(true);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(server.resolvedUrls.local[0] + "test/mounts.html");
    const first = page.getByRole("region", { name: "Ada" });
    const second = page.getByRole("region", { name: "Grace" });
    const course = first.getByRole("link", { name: /^Touch typing/ });
    await expect(course).toHaveAttribute("href", /^\/Ada\/learn\//, { timeout: 15000 });
    await second.getByText("Explore courses", { exact: true }).click({ timeout: 5000 });
    await expect(second.getByRole("button", { name: "Details Touch typing" })).toBeVisible();
    await expect(course).toBeVisible();
    expect(await page.evaluate(() => history.scrollRestoration)).toBe("auto");
    await first.getByRole("button", { name: "Collapse sidebar" }).click();
    await first.getByRole("link", { name: "Explore", exact: true }).hover();
    await expect(page.getByRole("tooltip")).toHaveText("Explore");
    await expect(second.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();
    await first.getByRole("button", { name: "Expand sidebar" }).click();
    await course.focus();
    await page.keyboard.press("Alt+k");
    await expect(first.getByRole("dialog")).toBeVisible();
    await expect(second.getByRole("dialog")).toBeHidden();
    await page.keyboard.press("Escape");
    for (const [host, name] of [[first, "Ada"], [second, "Grace"]]) {
      await host.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
      await host.getByText("Settings", { exact: true }).click({ timeout: 5000 });
    }
    const theme = host => host.getByRole("radio", { name: "OpenClaw" });
    await theme(first).click({ timeout: 5000 });
    await expect(theme(first)).toBeChecked();
    await expect(theme(second)).not.toBeChecked();
    const mode = host => host.getByRole("switch", { name: "Dark mode" });
    await mode(first).click();
    await expect(mode(first)).toBeChecked();
    await expect(mode(second)).not.toBeChecked();
    for (const host of [first, second]) await expect(host.getByText("export", { exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => "MonacoEnvironment" in window)).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    await page.close();
    await server.close();
    if (ui.exitCode === null && ui.signalCode === null) {
      const stopped = once(ui, "exit");
      ui.kill();
      await stopped;
    }
  }
}
