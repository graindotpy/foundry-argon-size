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
// The other modules that touch this bar or how tokens move, when they're checked out here too.
const SIBLINGS = Object.entries({ "grainserver-monster-notes": "monster-notes-git", "grainserver-monster-prompts": "monster-prompts-git", "grain-token-speed": "token-speed-git" })
  .filter(([, dir]) => existsSync(join(HOME, dir, "module.json")));
for ( const [id, dir] of SIBLINGS ) link(join(HOME, dir), join(INST, "Data/modules", id));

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
  const setModule = async (on, more = {}) => {
    await page.evaluate(async ({ MOD, on, more }) => {
      const conf = foundry.utils.deepClone(game.settings.get("core", "moduleConfiguration"));
      await game.settings.set("core", "moduleConfiguration", { ...conf, foundrykeeper: false, enhancedcombathud: true, "enhancedcombathud-dnd5e": true, [MOD]: on, ...more });
    }, { MOD, on, more: { ...Object.fromEntries(SIBLINGS.map(([id]) => [id, false])), ...more } });
    await page.waitForTimeout(1000);
    await login();
  };
  const argon = values => page.evaluate(async values => {
    for ( const [k, v] of Object.entries(values) ) await game.settings.set("enhancedcombathud", k, v);
  }, values);
  const settle = () => page.waitForTimeout(700);
  /** Show Argon for the test character and wait for the bar to be drawn. */
  const showBar = async (name = "AS Hero") => {
    await page.evaluate(async name => { await ui.ARGON.bind(null); ui.ARGON.bind(game.actors.getName(name)); }, name);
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
    await game.actors.getName("AS Hero").createEmbeddedDocuments("Item", [{ name: "Keen Senses", type: "feat", img: "icons/svg/eye.svg", system: { description: { value: "<p>Always alert.</p>" } } }]);
    // A monster built like Icecrown's Abomination, whose distances are all in range.value with no reach stored: three
    // attacks in Argon's weapon sets, a fourth that doesn't fit, and traits.
    const attack = (name, sort, system, range = {}, kind = "", parts = []) => ({ name, sort, type: "weapon", img: "icons/svg/sword.svg", system: { type: { value: "natural" }, equipped: true, proficient: 1, range: { units: "ft", ...range }, ...system,
      activities: { asattack00000000: { _id: "asattack00000000", type: "attack", activation: { type: "action" }, attack: { type: { value: kind, classification: "" } }, damage: { includeBase: true, parts } } } } });
    const part = (number, denomination, type, bonus = "") => ({ number, denomination, bonus, types: [type] });
    const base = (number, denomination, type) => ({ damage: { base: { number, denomination, types: [type] } } });
    const feat = (name, sort, activity) => ({ name, sort, type: "feat", img: "icons/svg/aura.svg", system: { description: { value: `<p>${name} text.</p>` },
      activities: activity ? { asfeat0000000000: { _id: "asfeat0000000000", ...activity } } : {} } });
    await Actor.create({ name: "AS Abomination", type: "npc", img: "icons/svg/skull.svg", system: { abilities: { str: { value: 20 } }, attributes: { hp: { value: 100, max: 100 } }, details: { cr: 8 } }, items: [
      // Crush has no distance stored at all.
      feat("Multiattack", 1, { type: "utility", activation: { type: "action" } }),
      attack("Cleaver", 2, {}, { value: 10 }, "melee", [part(3, 10, "slashing", "@mod"), part(2, 6, "necrotic")]), attack("Crush", 3, base(2, 6, "bludgeoning")),
      attack("Throw Flesh", 4, {}, { value: 120 }, "ranged", [part(2, 8, "bludgeoning", "@mod"), part(2, 6, "necrotic")]),
      attack("Bile Spit", 5, { ...base(3, 4, "acid"), type: { value: "simpleR" } }, { value: 20 }),
      feat("Reeking Corpse", 6, { type: "save", activation: { type: "" }, save: { ability: ["con"], dc: { calculation: "", formula: "16" } }, range: { units: "self" },
        target: { template: { type: "radius", size: "20", units: "ft" } }, damage: { onSave: "none", parts: [part(4, 6, "poison")] } }),
      feat("Magic Resistance", 6.5),
      feat("Foul Burst", 7, { type: "save", activation: { type: "turnStart" }, save: { ability: ["con"], dc: { calculation: "", formula: "15" } }, range: { units: "self" },
        target: { template: { type: "radius", size: "10", units: "ft" } }, damage: { onSave: "half", parts: [{ number: 2, denomination: 6, types: ["poison"] }] } }),
      feat("Undying Rage", 8, { type: "utility", activation: { type: "special" } })
    ] });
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

  phase = "other features";
  await setSize(150);
  const npcItems = () => page.evaluate(() => ui.ARGON.components.main.at(-1)._buttons?.flatMap(b => b.panel?._buttons ?? []).map(b => b.item.name) ?? []);
  const set = (key, value) => page.evaluate(({ MOD, key, value }) => game.settings.set(MOD, key, value), { MOD, key, value });
  /** Point at an element and read the card that comes up. Then move away and see that it goes. */
  const card = async (locator, shotName) => {
    await locator.hover();
    await page.waitForTimeout(500);
    const read = () => page.evaluate(() => {
      const tip = document.querySelector("#tooltip.active .ech-tooltip");
      if ( !tip ) return null;
      const r = tip.getBoundingClientRect();
      return { title: tip.querySelector("h2")?.textContent.trim(), text: tip.querySelector(".ech-tooltip-description")?.textContent.trim() ?? "",
        rows: Object.fromEntries([...tip.querySelectorAll(".ech-tooltip-details > div")].map(d => [...d.children].map(c => c.textContent.trim()))),
        // The rows before damage share its whole width.
        filled: (() => { const cells = [...tip.querySelectorAll(".ech-tooltip-details > div")].map(d => d.getBoundingClientRect()); return cells.length < 2 || Math.abs(cells.at(-1).right - cells.at(-2).right) < 2; })(),
        damageLines: tip.querySelector(".gs-card-wide")?.getClientRects().length,
        inWindow: r.top >= 0 && r.left >= 0 && r.right <= innerWidth };
    });
    const got = await read();
    if ( shotName ) await shot(shotName);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(500);
    return { ...got, gone: !(await read()) };
  };
  check("a character's bar is unchanged by default", (await page.evaluate(() => ui.ARGON.element.querySelectorAll(".gs-other-features").length)) === 0);
  await showBar("AS Abomination");
  const panels = await page.evaluate(() => ui.ARGON.components.main.map(p => p.label));
  check("the new group comes after Argon's own", panels.slice(0, 4).join() === "DND5E.Action,DND5E.BonusAction,DND5E.Reaction,DND5E.Special" && panels.at(-1) === "GSAS.Other.Panel", panels.join());
  const listed = await npcItems();
  check("it lists the fourth attack and the features Argon leaves out, and nothing else", listed.join() === "Bile Spit,Reeking Corpse,Magic Resistance,Foul Burst", listed.join());
  const withOther = await measure();
  check("the bar with the new button covers nothing", withOther.inWindow && withOther.clear, JSON.stringify(withOther));
  await shot("12-monster");

  phase = "hover";
  const squares = {};
  for ( const [n, name] of [[1, "Cleaver"], [2, "Crush"], [3, "Throw Flesh"]] ) {
    squares[name] = await card(page.locator(`.weapon-sets .set[data-set="${n}"][data-slot="primary"]`), n === 1 ? "13-hover-attack" : null);
  }
  const cardOk = (c, title, range, ...rest) => c.title === title && c.inWindow && c.gone && c.rows?.Range?.includes(range) && rest.every(r => Object.values(c.rows).join("|").includes(r));
  check("pointing at each attack beside the portrait shows its name, range and damage", cardOk(squares.Cleaver, "Cleaver", "10 ft", "3d10 + 5", "Slashing", "2d6", "Necrotic", "+") && cardOk(squares.Crush, "Crush", "5 ft", "2d6 + 5", "Bludgeoning")
    && cardOk(squares["Throw Flesh"], "Throw Flesh", "120 ft", "2d8", "Bludgeoning", "2d6", "Necrotic") && !squares["Throw Flesh"].rows.Range.includes("reach"), JSON.stringify(squares));
  check("damage of two types fits on one line, and the rest fills the line above", squares.Cleaver.damageLines === 1 && squares.Cleaver.filled, JSON.stringify(squares.Cleaver));
  const empty = await card(page.locator('.weapon-sets .set[data-set="2"][data-slot="secondary"]'));
  check("the empty half of a set shows the same attack", empty.title === "Crush", JSON.stringify(empty));
  const main = await card(page.locator(".ech-bar .action-hud .item-button").first());
  check("the big attack button shows its range too", cardOk(main, "Cleaver", "10 ft", "3d10 + 5"), JSON.stringify(main));
  await page.click('.weapon-sets .set[data-set="2"][data-slot="primary"]');
  await settle();
  const second = await card(page.locator(".ech-bar .action-hud .item-button").first());
  check("after picking another set the big button and its card follow", cardOk(second, "Crush", "5 ft", "2d6 + 5"), JSON.stringify(second));
  await page.click('.weapon-sets .set[data-set="1"][data-slot="primary"]');
  await settle();
  const openOther = async () => { await page.locator(".gs-other-features .ech-tray-button").click(); await page.mouse.move(5, 5); await page.waitForTimeout(500); };
  await openOther();
  const traits = {};
  for ( const [i, name] of listed.entries() ) traits[name] = await card(page.locator(".features-container.show .feature-element").nth(i), `14-other-${i}`);
  check("pointing at a passive feature shows its text", traits["Magic Resistance"]?.text === "Magic Resistance text." && traits["Magic Resistance"].gone, JSON.stringify(traits["Magic Resistance"]));
  check("Reeking Corpse, which has no action type, shows what it does", cardOk(traits["Reeking Corpse"] ?? {}, "Reeking Corpse", "Self", "DC 16 Constitution", "4d6", "20"), JSON.stringify(traits["Reeking Corpse"]));
  check("a start-of-turn feature shows its range, area, save and damage", cardOk(traits["Foul Burst"] ?? {}, "Foul Burst", "Self", "DC 15 Constitution", "2d6", "10"), JSON.stringify(traits["Foul Burst"]));
  check("the fourth attack shows its range and damage", cardOk(traits["Bile Spit"] ?? {}, "Bile Spit", "20 ft", "3d4", "Acid"), JSON.stringify(traits["Bile Spit"]));

  phase = "using";
  const messages = await page.evaluate(() => game.messages.size);
  await page.locator(".features-container.show .feature-element").nth(2).click();
  await page.waitForTimeout(1500);
  const posted = await page.evaluate(() => ({ n: game.messages.size, last: game.messages.contents.at(-1)?.content ?? "", title: game.messages.contents.at(-1)?.title ?? "" }));
  check("clicking a passive feature posts its card to chat", posted.n === messages + 1 && /Magic Resistance/.test(posted.last + posted.title), JSON.stringify(posted).slice(0, 200));
  await page.evaluate(n => ChatMessage.deleteDocuments(game.messages.contents.slice(n).map(m => m.id)), messages);
  await openOther();
  await page.locator(".features-container.show .feature-element").nth(2).click({ button: "right" });
  await page.waitForTimeout(1500);
  const sheets = await page.evaluate(async () => { const open = [...foundry.applications.instances.values()].filter(a => a.document?.name === "Magic Resistance"); for ( const a of open ) await a.close(); return open.length; });
  check("right-clicking it opens its sheet", sheets === 1, String(sheets));
  await page.evaluate(() => ui.ARGON.closePanels());
  await openOther();
  await page.locator(".features-container.show .feature-element").nth(1).click();
  await page.waitForTimeout(1500);
  const used = await page.evaluate(async n => {
    const open = [...foundry.applications.instances.values()].filter(a => a.activity?.item?.name === "Reeking Corpse");
    const posted = game.messages.size - n;
    for ( const a of open ) await a.close();
    return { dialogs: open.length, posted };
  }, messages);
  check("clicking Reeking Corpse uses it", used.dialogs + used.posted === 1, JSON.stringify(used));
  await page.evaluate(n => ChatMessage.deleteDocuments(game.messages.contents.slice(n).map(m => m.id)), messages);
  await page.evaluate(() => ui.ARGON.closePanels());
  await trays("monster");
  await page.evaluate(async () => {
    const actor = game.actors.getName("AS Abomination");
    await actor.setFlag("enhancedcombathud", "customSlots", [{ type: "Item", ref: `.Item.${actor.items.getName("Reeking Corpse").id}`, panel: "GrainserverOtherPanel" }]);
  });
  await settle();
  const pin = await card(page.locator(".gs-other-features > .ech-pin .item-button"));
  check("a feature pinned from the tray gets its own button in the group", pin.title === "Reeking Corpse", JSON.stringify(pin));
  await page.evaluate(() => game.actors.getName("AS Abomination").unsetFlag("enhancedcombathud", "customSlots"));

  phase = "Argon's settings";
  await page.evaluate(() => game.settings.set("enhancedcombathud-dnd5e", "showWeaponsItems", true));
  await page.waitForTimeout(1500);
  check("an attack Argon lists under Use Item isn't listed twice", (await npcItems()).join() === "Reeking Corpse,Magic Resistance,Foul Burst", (await npcItems()).join());
  const trayAt = await page.evaluate(() => {
    const button = ui.ARGON.components.main[0]._buttons.find(b => b.type === "consumable");
    button?.element.setAttribute("data-as-use-item", ""); button?.panel.element.setAttribute("data-as-use-items", "");
    return button?.panel._buttons.map(b => b.label);
  });
  if ( trayAt?.length ) {
    await page.click("[data-as-use-item]"); await page.mouse.move(5, 5); await page.waitForTimeout(500);
    const single = await card(page.locator("[data-as-use-items] .feature-element").first(), "15-single-attack");
    check("a single use of an item has a full card as well", single.title?.includes("Cleaver") && single.rows?.Range?.includes("10 ft") && Object.values(single.rows).join().includes("3d10 + 5"), JSON.stringify({ trayAt, single }));
    await page.evaluate(() => ui.ARGON.closePanels());
  } else check("Argon lists the attacks under Use Item", false);
  await page.evaluate(() => game.settings.set("enhancedcombathud-dnd5e", "showWeaponsItems", false));
  await page.waitForTimeout(1500);
  await argon({ showTooltips: false });
  await page.waitForTimeout(1500);
  const off = await card(page.locator('.weapon-sets .set[data-set="1"][data-slot="primary"]'));
  check("with Argon's tooltips switched off there are no cards", !off.title, JSON.stringify(off));
  await argon({ showTooltips: true });
  await page.waitForTimeout(1500);

  phase = "other features setting";
  await set("otherFeatures", "none"); await page.waitForTimeout(1500);
  check("switched off, the group goes", (await npcItems()).length === 0 && (await page.locator(".gs-other-features").count()) === 0);
  await set("otherFeatures", "all"); await page.waitForTimeout(1500);
  await showBar();
  check("set to everyone, a character's passive features show", (await npcItems()).join() === "Keen Senses", (await npcItems()).join());
  await set("otherFeatures", "npc"); await page.waitForTimeout(1500);
  check("set back, a character's bar is as it was", (await npcItems()).length === 0);

  phase = "movement";
  await setSize(150);
  await page.evaluate(async () => {
    const npc = (name, speeds) => ({ name, type: "npc", img: "icons/svg/mystery-man.svg", system: { attributes: { hp: { value: 100, max: 100 }, movement: { units: "ft", speeds } } },
      items: ["Bite", "Claw", "Tail"].map(name => ({ name, type: "weapon", img: "icons/svg/sword.svg", system: { equipped: true, activities: { asattack00000000: { _id: "asattack00000000", type: "attack", activation: { type: "action" } } } } })) });
    await Actor.createDocuments([npc("AS Wyrm", { walk: "40", fly: "80", swim: "40" }), npc("AS Ghoul", { walk: "30" }), npc("AS Elemental", { walk: "30", fly: "30", swim: "90", burrow: "20", climb: "30" })]);
    const scene = await Scene.create({ name: "AS Scene", width: 2000, height: 1000, padding: 0 });
    await scene.view();
    const at = async (name, x, as = name) => (await game.actors.getName(name).getTokenDocument({ name: as, x, y: 300, actorLink: false })).toObject();
    await scene.createEmbeddedDocuments("Token", [await at("AS Wyrm", 300), await at("AS Wyrm", 600, "AS Wyrm 2"), await at("AS Ghoul", 900), await at("AS Elemental", 1200)]);
    canvas.tokens.activate();
  });
  await page.waitForTimeout(1000);
  /** Select a token, and wait for its bar. */
  const select = async name => {
    await page.evaluate(name => canvas.scene.tokens.getName(name).object.control({ releaseOthers: true }), name);
    await page.waitForFunction(name => ui.ARGON._token?.document?.name === name && ui.ARGON.element?.isConnected && !ui.ARGON.element.classList.contains("ech-fitting")
      && ui.ARGON.element.querySelector(".action-element"), name, { timeout: 30000 });
    await settle();
  };
  const moves = () => page.evaluate(() => {
    const bar = ui.ARGON.element.querySelector(".ech-bar").getBoundingClientRect();
    const group = document.querySelectorAll(".gs-movement");
    const buttons = [...document.querySelectorAll(".gs-move")];
    const boxes = buttons.map(e => e.getBoundingClientRect());
    const others = [...document.querySelectorAll(".ech-hero .weapon-set, .ech-hero .button-hud-button, .portrait-hud .portrait-stat-block")].map(e => e.getBoundingClientRect()).filter(r => r.width);
    return { groups: group.length, ids: buttons.map(b => b.dataset.movementAction).join(), on: buttons.filter(b => b.getAttribute("aria-pressed") === "true").map(b => b.dataset.movementAction).join(),
      tips: buttons.map(b => b.dataset.tooltipText).join(), width: Math.round(boxes[0]?.width), pictures: buttons.every(b => { const i = b.querySelector("img"); return !i || i.naturalWidth > 0; }),
      inBar: boxes.every(r => r.top >= bar.top && r.bottom <= bar.bottom && r.left >= bar.left && r.right <= bar.right),
      free: boxes.every((r, i) => ![...others, ...boxes.filter((_, j) => j !== i)].some(o => o.left < r.right - 1 && o.right > r.left + 1 && o.top < r.bottom - 1 && o.bottom > r.top + 1)) };
  });
  const actionOf = name => page.evaluate(name => canvas.scene.tokens.getName(name)._source.movementAction, name);
  const press = async id => { await page.locator(`.gs-move[data-movement-action="${id}"]`).click(); await settle(); };
  const fits = m => m.groups === 1 && m.inBar && m.free && m.pictures && near(m.width, 39);

  await select("AS Wyrm");
  const wyrm = await moves();
  const wyrmBar = await measure();
  await shot("16-movement-walking");
  check("a wyrm's bar has a button for each way it moves, with walking lit", fits(wyrm) && wyrm.ids === "walk,fly,swim" && wyrm.on === "walk" && wyrmBar.inWindow && wyrmBar.clear, JSON.stringify(wyrm));
  check("they name the speed", /^Walk\S* 40 ft,Fly\S* 80 ft,Swim\S* 40 ft$/.test(wyrm.tips), wyrm.tips);
  await press("fly");
  const flying = await moves();
  await shot("17-movement-flying");
  check("one click makes it fly, and the button lights up", (await actionOf("AS Wyrm")) === "fly" && flying.on === "fly" && fits(flying), JSON.stringify(flying));
  check("the next move of the token is a flight", (await page.evaluate(() => canvas.scene.tokens.getName("AS Wyrm").object._getDragMovementAction())) === "fly");
  check("another token of the same monster keeps walking", !(await actionOf("AS Wyrm 2")));
  await page.mouse.move(5, 5); await settle();
  check("no tooltip is left behind after a click", (await page.locator("#tooltip.active").count()) === 0);
  await select("AS Wyrm 2");
  const other = (await moves()).on;
  await select("AS Wyrm");
  check("each token's bar shows its own way of moving", other === "walk" && (await moves()).on === "fly", other);
  await press("walk");
  check("and it can be set back to walking", (await actionOf("AS Wyrm")) === "walk" && (await moves()).on === "walk");
  await page.evaluate(() => canvas.scene.tokens.getName("AS Wyrm").update({ movementAction: "crawl" })); await settle();
  const crawling = await moves();
  await page.evaluate(() => canvas.scene.tokens.getName("AS Wyrm").update({ movementAction: null })); await settle();
  const reset = await moves();
  check("picked in the token's own menu, the bar follows", crawling.ids === "walk,fly,swim,crawl" && crawling.on === "crawl" && fits(crawling) && reset.ids === "walk,fly,swim" && reset.on === "walk", JSON.stringify({ crawling, reset }));
  await page.evaluate(() => canvas.scene.tokens.getName("AS Wyrm").actor.toggleStatusEffect("grappled", { active: true })); await page.waitForTimeout(1200);
  const held = await moves();
  await page.evaluate(() => canvas.scene.tokens.getName("AS Wyrm").actor.toggleStatusEffect("grappled", { active: false })); await page.waitForTimeout(1200);
  const freed = await moves();
  check("a grappled wyrm keeps its buttons, which say 0 ft", held.ids === "walk,fly,swim" && /Fly\S* 0 ft/.test(held.tips) && freed.tips === wyrm.tips, JSON.stringify({ held: held.tips, freed: freed.tips }));
  await page.evaluate(async () => {
    const combat = await Combat.create({ scene: canvas.scene.id, active: true });
    await combat.createEmbeddedDocuments("Combatant", [{ tokenId: canvas.scene.tokens.getName("AS Wyrm").id, sceneId: canvas.scene.id, initiative: 10 }]);
    await combat.startCombat();
  });
  await settle(); await select("AS Wyrm");
  await press("fly");
  const fight = await moves();
  const own = await page.evaluate(() => ({ shown: ui.ARGON.components.movement.visible, img: ui.ARGON.components.movement.element.querySelector("img")?.getAttribute("src"), max: ui.ARGON.components.movement.movementMax }));
  const fightBar = await measure();
  await shot("18-movement-in-combat");
  check("in a fight it works too, and Argon's own movement bar follows", fits(fight) && fight.on === "fly" && own.shown && /wing/.test(own.img) && own.max === 16 && fightBar.clear, JSON.stringify({ fight, own }));
  await page.evaluate(() => game.combat.delete()); await settle();
  await select("AS Elemental");
  const many = await moves();
  await shot("19-movement-five-ways");
  check("five ways to move fit in the bar", fits(many) && many.ids === "walk,fly,swim,burrow,climb", JSON.stringify(many));
  await select("AS Ghoul");
  check("a monster that only walks gets no buttons", (await moves()).groups === 0);

  phase = "classic";
  await argon({ hudStyle: "classic" });
  await showBar("AS Abomination");
  await select("AS Wyrm");
  check("nor movement buttons on Classic", (await page.locator(".gs-movement").count()) === 0);
  await showBar("AS Abomination");
  check("the Classic bar gets no new group", (await page.locator(".gs-other-features").count()) === 0);
  await showBar();
  const classic = () => page.evaluate(() => [...ui.ARGON.element.querySelectorAll(".portrait-hud, .action-element, .ability-menu")].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); }));
  await setSize(100);
  const before = await classic();
  await setSize(300);
  const after = await classic();
  check("Argon's Classic style isn't touched", before.length > 3 && JSON.stringify(before) === JSON.stringify(after), `${before.length} parts compared`);

  if ( SIBLINGS.length ) {
    phase = "with the other modules";
    await argon({ hudStyle: "fantasy" });
    await setSize(150);
    await setModule(true, Object.fromEntries(SIBLINGS.map(([id]) => [id, true])));
    // Logging in again opens the world's active scene.
    await page.evaluate(async () => { await game.scenes.getName("AS Scene").view(); canvas.tokens.activate(); });
    await sidebar(false);
    await select("AS Wyrm");
    await press("walk");
    const walking = (await moves()).on;
    await press("fly");
    const together = await moves();
    const bar = await measure();
    const active = await page.evaluate(ids => ids.filter(id => game.modules.get(id)?.active), SIBLINGS.map(([id]) => id));
    await shot("20-with-other-modules");
    check(`works with ${active.join(", ")}`, active.length === SIBLINGS.length && walking === "walk" && together.on === "fly" && fits(together) && bar.clear, JSON.stringify(together));
    await setModule(true);
  }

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
