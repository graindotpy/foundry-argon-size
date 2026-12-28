/**
 * Live test of [Grainserver] Argon Bar Size on a private Foundry v14 instance managed by FoundryKeeper's fk-live tool
 * (Adam-PC: ~/Documents/FoundryKeeper/live-test-v14). Needs no LegendKeeper access.
 *
 *   node tests/live/run-live.mjs [instance=ab1]
 *
 * Creates the instance on first use (a copy of the test world, with the FoundryKeeper module removed so nothing
 * talks to LegendKeeper), links this checkout and Argon's two modules in, holds the instance's test lock, runs the
 * checks in a headless Chrome as GM user claude2, then stops the server again.
 *
 * Env: FK_LIVE_HOME (default live-test-v14), FOUNDRY_USER (default claude2), HEADED=1,
 *      KEEP_UP=1 (leave the server running), SHOTS (screenshot folder, default <FK_LIVE_HOME>/argon-size-shots),
 *      ARGON (folder with Argon's modules, default <FK_LIVE_HOME>/argon-test-modules).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, lstatSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODULE_DIR = resolve(HERE, "../..");
const HOME = resolve(process.env.FK_LIVE_HOME ?? join(homedir(), "Documents/FoundryKeeper/live-test-v14"));
const FK = join(HOME, "repo/tools/live/fk-live.mjs");
const NAME = process.argv[2] ?? "ab1";
const INST = join(HOME, "instances", NAME);
const SHOTS = resolve(process.env.SHOTS ?? join(HOME, "argon-size-shots"));
const USER = process.env.FOUNDRY_USER ?? "claude2";
const ARGON = resolve(process.env.ARGON ?? join(HOME, "argon-test-modules"));
const MOD = "grainserver-argon-size";
const win = process.platform === "win32";

const fk = (...args) => {
  const r = spawnSync(process.execPath, [FK, ...args], { stdio: "inherit", env: { ...process.env, FK_LIVE_HOME: HOME } });
  if (r.status !== 0) throw new Error(`fk-live ${args.join(" ")} failed (${r.status})`);
};
function link(target, at) {
  try { if (lstatSync(at)) rmSync(at, { recursive: false, force: true }); } catch {}
  symlinkSync(resolve(target), at, win ? "junction" : "dir");
}

// 1. Instance: create once.
if ( !existsSync(join(INST, "instance.json")) ) fk("init", NAME);
const meta = JSON.parse(readFileSync(join(INST, "instance.json"), "utf8"));
const URL_ = `http://127.0.0.1:${meta.port}`;

// 2. Lock (same format as fk-live, so `fk-live down` and the idle timer respect it).
const lockFile = join(INST, "test.lock");
const lockText = () => `argon size live test pid ${process.pid} ${new Date().toISOString()}\n`;
try { writeFileSync(lockFile, lockText(), { flag: "wx" }); }
catch (e) {
  if (e.code !== "EEXIST") throw e;
  const pid = Number(/pid (\d+)/.exec(readFileSync(lockFile, "utf8"))?.[1]);
  let alive = false; try { process.kill(pid, 0); alive = true; } catch {}
  if (alive) { console.error(`instance ${NAME} is in use: ${readFileSync(lockFile, "utf8")}`); process.exit(1); }
  writeFileSync(lockFile, lockText());
}
let cleaned = false;
const cleanUp = () => {
  if ( cleaned ) return; cleaned = true;
  rmSync(lockFile, { force: true });
  if ( process.env.KEEP_UP ) { console.log(`KEEP_UP set: server left running (stop with fk-live stop ${NAME})`); return; }
  try { fk("stop", NAME); } catch (e) { console.error(e.message); }
};
process.on("exit", cleanUp);
process.on("SIGINT", () => process.exit(130));

// 3. Swap FoundryKeeper out for this module and Argon.
const fkLink = join(INST, "Data/modules/foundrykeeper");
try { if (lstatSync(fkLink)) rmSync(fkLink, { recursive: false, force: true }); } catch {}
link(MODULE_DIR, join(INST, "Data/modules", MOD));
for ( const id of ["enhancedcombathud", "enhancedcombathud-dnd5e"] ) link(join(ARGON, id), join(INST, "Data/modules", id));

// 4. Run.
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
};

let browser;
try {
  fk("start", NAME);
  mkdirSync(SHOTS, { recursive: true });
  const { chromium } = await import(pathToFileURL(join(HOME, "node_modules/playwright-core/index.mjs")).href);
  browser = await chromium.launch({ channel: "chrome", headless: !process.env.HEADED,
    args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  const errors = [];
  const others = new Set();
  let phase = "login";
  page.on("pageerror", e => /argon-size/.test(e.stack ?? "") ? errors.push(`[${phase}] ${e.stack}`) : others.add(String(e)));
  page.on("console", m => { if ( ["error", "warning"].includes(m.type()) && /argon-size/i.test(`${m.text()} ${m.location().url}`) ) errors.push(`[${phase}] ${m.text()}`); });

  const shot = name => page.screenshot({ path: join(SHOTS, `${name}.png`) });
  const login = async () => {
    await page.goto(`${URL_}/join`);
    await page.selectOption('select[name="userid"], select[name="userId"]', { label: USER });
    await page.click('button[name="join"]');
    await page.waitForFunction(() => window.game?.ready === true, null, { timeout: 120000 });
    await page.waitForFunction(() => !canvas.loading, null, { timeout: 60000 });
    await page.waitForTimeout(1000);
  };
  const setModule = async on => {
    await page.evaluate(async ({ MOD, on }) => {
      const conf = foundry.utils.deepClone(game.settings.get("core", "moduleConfiguration"));
      await game.settings.set("core", "moduleConfiguration", { ...conf, foundrykeeper: false, enhancedcombathud: true, "enhancedcombathud-dnd5e": true, [MOD]: on });
    }, { MOD, on });
    await page.waitForTimeout(1000);
    await login();
  };
  const argon = values => page.evaluate(async values => {
    for ( const [k, v] of Object.entries(values) ) await game.settings.set("enhancedcombathud", k, v);
  }, values);
  const settle = () => page.waitForTimeout(700);
  /** Show Argon for the test character and wait for the bar to be drawn. */
  const showBar = async () => {
    await page.evaluate(async () => { await ui.ARGON.bind(null); ui.ARGON.bind(game.actors.getName("AS Hero")); });
    await page.waitForFunction(() => ui.ARGON.element?.isConnected && !ui.ARGON.element.classList.contains("ech-fitting")
      && ui.ARGON.element.querySelector(".action-element"), null, { timeout: 30000 });
    await settle();
  };
  const setSize = async size => { await page.evaluate(({ MOD, size }) => game.settings.set(MOD, "size", size), { MOD, size }); await settle(); };
  const sidebar = async open => { await page.evaluate(open => ui.sidebar.toggleExpanded(open), open); await page.waitForTimeout(1200); };
  /** Where the bar is on screen, how big its buttons are, and what of Foundry's own interface it covers. */
  const measure = () => page.evaluate(() => {
    const rect = e => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; };
    const bar = ui.ARGON.element.querySelector(".ech-bar");
    const b = rect(bar);
    const covers = [...document.querySelectorAll("#scene-controls, #players-active, #players-inactive, #chat-message, #chat-controls, #sidebar-tabs, #sidebar-content")].filter(e => {
      const r = e.getBoundingClientRect();
      return r.width && r.height && getComputedStyle(e).visibility !== "hidden" && r.left < b.right - 1 && r.right > b.left + 1 && r.top < b.bottom - 1 && r.bottom > b.top + 1;
    }).map(e => e.id);
    const button = [...bar.querySelectorAll(".action-hud .action-element")].find(e => e.offsetWidth);
    // A bar that stretches the interface would carry the sidebar off the screen, out of its own way.
    const whole = rect(document.getElementById("interface"));
    const tabs = rect(document.getElementById("sidebar-tabs"));
    const side = rect(document.getElementById("sidebar-content"));
    const stretched = whole.right > innerWidth + 1 || tabs.right > innerWidth + 1;
    return { ...b, width: b.right - b.left, height: b.bottom - b.top, tabs: tabs.left, side: side.left, stretched, clear: !covers.length && !stretched, button: Math.round(button.getBoundingClientRect().width * 10) / 10, covers,
      inWindow: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight };
  });
  const near = (a, b, by = 1.5) => Math.abs(a - b) <= by;
  /**
   * Select tokens on a scene of their own and follow, frame by frame, the tallest drawer (skills, conditions...) that can
   * be seen while the bar comes up: from no selection, going from one token to another, and with a drawer left open.
   */
  const selectTokens = () => page.evaluate(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const before = canvas.scene;
    const scene = await Scene.create({ name: "AS Scene", width: 1000, height: 1000, padding: 0 });
    await scene.view();
    const actor = game.actors.getName("AS Hero");
    const at = async x => (await actor.getTokenDocument({ x, y: 300, actorLink: true })).toObject();
    const made = await scene.createEmbeddedDocuments("Token", [await at(300), await at(600)]);
    await wait(500);
    canvas.tokens.activate();
    const drawers = () => [...document.querySelectorAll(".ability-menu .collapsible-panel")].filter(e => getComputedStyle(e).visibility !== "hidden").map(e => Math.round(e.getBoundingClientRect().height));
    const follow = async token => {
      const heights = [];
      let on = true;
      const frame = () => { if ( !on ) return; const now = drawers(); if ( now.length ) heights.push(Math.max(...now)); requestAnimationFrame(frame); };
      token.object.control({ releaseOthers: true });
      requestAnimationFrame(frame);
      await wait(2000);
      on = false;
      return { frames: heights.length, tallest: Math.max(...heights), openFrames: heights.filter(h => h > 1).length, end: heights.at(-1), shown: ui.ARGON._token === token.object };
    };
    await ui.ARGON.bind(null);
    canvas.tokens.releaseAll();
    await wait(500);
    const none = !document.querySelector(".ability-menu");
    const fromNone = await follow(made[0]);
    const toAnother = await follow(made[1]);
    document.querySelector(".ability-toggle .ability-title").click();
    await wait(500);
    const leftOpen = await follow(made[0]);
    document.querySelector(".ability-toggle .ability-title").click();
    await wait(500);
    canvas.tokens.releaseAll();
    await wait(500);
    await before?.view();
    await scene.delete();
    return { none, fromNone, toAnother, leftOpen };
  });
  const staysShut = d => d.shown && d.frames > 10 && d.tallest <= 1;

  await login();
  phase = "fixtures";
  const removeFixtures = () => page.evaluate(async () => { for ( const d of [...game.scenes, ...game.actors].filter(d => d.name.startsWith("AS ")) ) await d.delete(); });
  await removeFixtures();
  await page.evaluate(async () => {
    const items = [
      ...["Longsword", "Dagger", "Longbow"].map(name => ({ name, type: "weapon", img: "icons/svg/sword.svg", system: { equipped: true, quantity: 1,
        activities: { asattack00000000: { _id: "asattack00000000", type: "attack", activation: { type: "action" } } } } })),
      ...Array.from({ length: 36 }, (_, i) => ({ name: `Test Spell ${i + 1}`, type: "spell", img: "icons/svg/fire.svg", system: { level: i % 6, method: "spell", prepared: 1,
        activities: { asspell000000000: { _id: "asspell000000000", type: "utility", activation: { type: i % 5 ? "action" : "bonus" } } } } })),
      ...Array.from({ length: 6 }, (_, i) => ({ name: `Test Potion ${i + 1}`, type: "consumable", img: "icons/svg/tankard.svg", system: { quantity: 2,
        activities: { aspotion00000000: { _id: "aspotion00000000", type: "utility", activation: { type: "action" } } } } }))
    ];
    await Actor.create({ name: "AS Hero", type: "character", img: "icons/svg/mystery-man.svg", items,
      system: { attributes: { hp: { value: 30, max: 40 } }, spells: Object.fromEntries([1, 2, 3, 4, 5].map(l => [`spell${l}`, { value: 2, override: 3 }])) } });
  });

  phase = "Argon alone";
  await setModule(false);
  await argon({ styleOnboarding: true, hudStyle: "fantasy", barScale: 1, barAlign: "center" });
  await page.evaluate(() => { for ( const d of document.querySelectorAll("dialog.ech-onboarding") ) foundry.applications.instances.get(d.id)?.close(); });
  await sidebar(false);
  await showBar();
  const plain = await measure();
  await shot("1-argon-alone");
  console.log("Argon alone", JSON.stringify(plain));
  console.log("Argon alone, selecting tokens", JSON.stringify(await selectTokens()));

  phase = "module on";
  await setModule(true);
  const info = await page.evaluate(MOD => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return { foundry: game.version, dnd5e: game.system.version, active: game.modules.get(MOD)?.active, title: game.modules.get(MOD)?.title,
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown", modules: game.modules.filter(m => m.active).map(m => `${m.id} ${m.version}`) };
  }, MOD);
  console.log("versions", JSON.stringify(info));
  check("module active", info.active === true);
  check("title has the [Grainserver] prefix", info.title === "[Grainserver] Argon Bar Size", info.title);

  await sidebar(false);
  await showBar();
  const first = await measure();
  // Text doesn't widen quite evenly, so the whole bar can be a few pixels off.
  check("the bar starts at one and a half times its size", near(first.button, plain.button * 1.5) && near(first.width, plain.width * 1.5, 12) && first.inWindow && first.clear, JSON.stringify(first));
  await shot("2-150-percent");
  await setSize(100);
  const same = await measure();
  check("at 100% the bar is exactly Argon's own", ["left", "top", "right", "bottom", "button"].every(k => near(same[k], plain[k], 1)), JSON.stringify(same));
  await setSize(200);
  const double = await measure();
  await shot("3-200-percent");
  check("at 200% the bar is bigger again, without being drawn anew", double.button > first.button && double.inWindow && double.clear, JSON.stringify(double));

  phase = "sidebar";
  await setSize(300);
  const wide = await measure();
  await shot("4-300-percent");
  check("at 300% it fills the room there is and covers nothing", wide.button >= double.button && wide.inWindow && wide.clear, JSON.stringify(wide));
  await sidebar(true);
  const narrow = await measure();
  await shot("5-300-percent-sidebar-open");
  check("with the sidebar open it stops short of it", narrow.tabs < wide.tabs && narrow.right <= narrow.side && narrow.inWindow && narrow.clear, JSON.stringify(narrow));
  await sidebar(false);
  check("closing the sidebar gives the room back", near((await measure()).width, wide.width, 3));
  for ( const size of [250, 300] ) {
    await page.setViewportSize({ width: 1366, height: 768 });
    await setSize(size);
    const tight = await measure();
    check(`at ${size}% on a 1366x768 screen Foundry's interface stays where it was`, tight.inWindow && tight.clear, JSON.stringify(tight));
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await settle();

  phase = "trays";
  /** Click every button that opens a tray, with the mouse, and check the tray that opens. */
  const trays = async label => {
    const count = await page.evaluate(() => {
      const buttons = ui.ARGON.components.main.flatMap(p => p._buttons ?? []).filter(b => b.panel && b.element.offsetWidth);
      buttons.forEach((b, i) => { b.element.dataset.asTray = i; b.panel.element.dataset.asPanel = i; });
      return buttons.length;
    });
    const got = [];
    for ( let i = 0; i < count; i++ ) {
      await page.click(`[data-as-tray="${i}"]`);
      await page.mouse.move(5, 5);
      await page.waitForTimeout(500);
      got.push(await page.evaluate(i => {
        const tray = document.querySelector(`[data-as-panel="${i}"]`);
        const bar = ui.ARGON.element.querySelector(".ech-bar").getBoundingClientRect();
        const r = tray.getBoundingClientRect();
        const item = [...tray.querySelectorAll(".feature-element")].find(e => e.offsetWidth)?.getBoundingClientRect().width;
        const button = document.querySelector(`[data-as-tray="${i}"]`).getBoundingClientRect().width;
        return { open: tray.classList.contains("show"), above: r.bottom <= bar.top + 1, inWindow: r.top >= 0 && r.left >= 0 && r.right <= innerWidth,
          overBar: r.left >= bar.left - 2 && r.right <= bar.right + 2, item: Math.round(item), button: Math.round(button),
          size: [Math.round(r.width), Math.round(r.height)], sideways: tray.scrollWidth > tray.clientWidth + 1 };
      }, i));
      if ( i < 3 ) await shot(`6-tray-${label}-${i}`);
      await page.evaluate(() => ui.ARGON.closePanels());
      await page.waitForTimeout(300);
    }
    check(`${label}: every tray opens above the bar, inside the window and at the bar's size`, count > 0 && got.every(t => t.open && t.above && t.inWindow && t.overBar && !t.sideways && near(t.item, t.button)), JSON.stringify(got));
  };
  /** Open each drawer (skills, conditions...) and check it stays in the window. */
  const drawers = async label => {
    const tabs = page.locator(".ability-toggle .ability-title");
    const got = [];
    for ( let i = 0; i < await tabs.count(); i++ ) {
      await tabs.nth(i).click();
      await page.waitForTimeout(600);
      got.push(await page.evaluate(() => {
        const open = [...document.querySelectorAll(".ability-menu .collapsible-panel")].filter(e => e.getBoundingClientRect().height > 5);
        const r = open[0]?.getBoundingClientRect();
        return { open: open.length, top: Math.round(r?.top), height: Math.round(r?.height), scrolls: open[0]?.scrollHeight > open[0]?.clientHeight };
      }));
      if ( !i ) await shot(`7-drawer-${label}`);
      await tabs.nth(i).click();
      await page.waitForTimeout(600);
      got.at(-1).closed = await page.evaluate(() => ![...document.querySelectorAll(".ability-menu .collapsible-panel")].some(e => e.getBoundingClientRect().height > 5));
    }
    check(`${label}: every drawer opens inside the window and closes again`, got.length > 0 && got.every(d => d.open === 1 && d.top >= 0 && d.height > 50 && d.closed), JSON.stringify(got));
  };
  await setSize(150);
  await trays("150%");
  await drawers("150%");
  await setSize(300);
  await trays("300%");
  await drawers("300%");

  phase = "selecting tokens";
  await setSize(150);
  const selecting = await selectTokens();
  check("selecting a token with none selected keeps the drawers shut", selecting.none && staysShut(selecting.fromNone), JSON.stringify(selecting.fromNone));
  check("so does going from one token to another", staysShut(selecting.toAnother), JSON.stringify(selecting.toAnother));
  check("a drawer left open is still open on the next token", selecting.leftOpen.shown && selecting.leftOpen.end > 50, JSON.stringify(selecting.leftOpen));
  await showBar();
  await setSize(300);

  phase = "small screen";
  await page.setViewportSize({ width: 1366, height: 768 });
  await sidebar(true);
  const small = await measure();
  await shot("8-small-screen-sidebar-open");
  check("on a 1366x768 screen with the sidebar open it covers nothing", small.inWindow && small.clear, JSON.stringify(small));
  await sidebar(false);
  await trays("small screen");
  await drawers("small screen");

  phase = "big screen";
  await page.setViewportSize({ width: 2560, height: 1440 });
  await sidebar(true);
  await setSize(200);
  const big = await measure();
  await shot("9-big-screen");
  check("on a 2560x1440 screen it reaches 200% with the sidebar open", near(big.button, plain.button * 2) && big.inWindow && big.clear, JSON.stringify(big));
  await page.setViewportSize({ width: 1920, height: 1080 });
  await sidebar(false);

  phase = "placing";
  await setSize(200);
  await argon({ barAlign: "left" });
  await settle();
  const left = await measure();
  check("docked left it stays in the window", left.inWindow && !left.stretched && left.left < 120, JSON.stringify(left));
  await argon({ barPosition: { x: 0.9, y: 0.6 }, barAlign: "custom" });
  await settle();
  const custom = await measure();
  await shot("10-own-position");
  check("in a spot of your own it stays in the window", custom.inWindow && !custom.stretched && custom.right > 1850, JSON.stringify(custom));
  // Argon only shows the handle while its bar is being edited.
  await page.locator(".ech-custom-edit").first().click();
  await settle();
  const editing = await measure();
  const handle = page.locator(".ech-custom-move").first();
  if ( await handle.count() ) {
    const from = await handle.boundingBox();
    const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 100, y - 150, { steps: 8 }); await settle();
    const held = await measure();
    await page.mouse.up(); await settle();
    const dropped = await measure();
    check("dragging moves it with the mouse and it stays where it's dropped", near(held.left, Math.max(8, editing.left - 100), 3) && near(held.bottom, editing.bottom - 150, 3)
      && near(dropped.left, held.left, 3) && near(dropped.bottom, held.bottom, 3), JSON.stringify({ editing, held, dropped }));
  } else check("the bar has its move handle", false);
  await page.locator(".ech-custom-edit").first().click();
  await settle();
  await argon({ barAlign: "center" });

  phase = "minimise";
  await page.evaluate(() => ui.ARGON.toggleMinimize(true)); await settle();
  const mini = await measure();
  await page.evaluate(() => ui.ARGON.toggleMinimize(false)); await settle();
  const back = await measure();
  check("minimising still shrinks it, and it comes back", mini.height < 100 && near(back.width, double.width, 3), JSON.stringify({ mini, back }));

  phase = "settings";
  const form = await page.evaluate(async MOD => {
    const app = game.settings.sheet;
    await app.render({ force: true });
    await new Promise(r => setTimeout(r, 500));
    app.changeTab?.(MOD, "categories");
    const input = app.element.querySelector(`[name="${MOD}.size"]`);
    return { label: input?.closest(".form-group")?.querySelector("label")?.textContent.trim(), tag: input?.tagName, value: input?.value };
  }, MOD);
  await page.waitForTimeout(300);
  await shot("11-settings");
  await page.evaluate(async MOD => {
    const app = game.settings.sheet;
    app.element.querySelector(`[name="${MOD}.size"]`).value = 120;
    app.element.querySelector('button[type="submit"]').click();
    await new Promise(r => setTimeout(r, 1000));
    await app.close();
  }, MOD);
  await settle();
  const saved = await measure();
  check("the settings screen has a slider, and saving it resizes the bar", form.label === "Compact bar size (%)" && form.tag === "RANGE-PICKER" && near(saved.button, plain.button * 1.2), JSON.stringify({ form, button: saved.button }));

  phase = "classic";
  await argon({ hudStyle: "classic" });
  await showBar();
  const classic = () => page.evaluate(() => [...ui.ARGON.element.querySelectorAll(".portrait-hud, .action-element, .ability-menu")].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); }));
  await setSize(100);
  const before = await classic();
  await setSize(300);
  const after = await classic();
  check("Argon's Classic style isn't touched", before.length > 3 && JSON.stringify(before) === JSON.stringify(after), `${before.length} parts compared`);

  phase = "clean up";
  await setSize(150);
  await page.evaluate(() => ui.ARGON.bind(null));
  await removeFixtures();
  check("no errors or warnings from the module", !errors.length, errors.join("\n"));
  if ( others.size ) console.log("other page errors (not from this module):", [...others].join(" | "));
  await page.evaluate(() => game.logOut?.());
} catch (e) {
  check("run finished", false, e.stack);
} finally {
  await browser?.close().catch(() => {});
}
const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} checks passed`);
process.exitCode = passed === results.length ? 0 : 1;
