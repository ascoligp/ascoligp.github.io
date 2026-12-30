// Fake phone in a real browser. Headless Edge or Chrome gets a phone screen, a touch screen and
// motion sensor events over the DevTools protocol, with Node built-ins only. It checks that the
// touch strip, the pedals and tilt steering reach the game, and saves screenshots in out/phone.
// Run: node tools/phone/browser.mjs          checks and screenshots
//      node tools/phone/browser.mjs --show   opens the emulated phone to drive by hand:
//                                            W and S are the pedals, the mouse position turns the phone.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const orientation = createRequire(import.meta.url)("./pose.cjs");
const root = fileURLToPath(new URL("../../", import.meta.url));
const show = process.argv.includes("--show");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = [
  process.env.BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
assert(browser, "No Edge or Chrome found. Set BROWSER to the executable.");

// First line that matches, from a stream of a child process.
const line = (stream, pattern) => new Promise((done, fail) => {
  let text = "";
  stream.on("data", (d) => {
    const m = (text += d).match(pattern);
    if (m) done(m[1]);
  });
  setTimeout(() => fail(Error("No " + pattern + " in:\n" + text)), 20000);
});
const server = spawn(process.execPath, ["scripts/serve.mjs", "--source"], { cwd: root, env: { ...process.env, PORT: "0" } });
const profile = await mkdtemp(join(tmpdir(), "ascoli-phone-"));
const edge = spawn(browser, [
  ...(show ? [] : ["--headless=new"]), "--remote-debugging-port=0", "--user-data-dir=" + profile,
  "--no-first-run", "--no-default-browser-check", "--enable-unsafe-swiftshader", "--window-size=880,520", "about:blank",
]);
let failed = false;
try {
  const [site, debug] = await Promise.all([
    line(server.stdout, /(http:\S+)/), line(edge.stderr, /DevTools listening on ws:\/\/([^/]+)/)]);
  const pages = await (await fetch("http://" + debug + "/json")).json();
  const socket = new WebSocket(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => (socket.onopen = r));
  const waiting = new Map();
  let serial = 0;
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (!waiting.has(m.id)) return;
    const [done, fail] = waiting.get(m.id);
    waiting.delete(m.id);
    m.error ? fail(Error(m.error.message)) : done(m.result);
  };
  const send = (method, params = {}) => new Promise((done, fail) => {
    waiting.set(++serial, [done, fail]);
    socket.send(JSON.stringify({ id: serial, method, params }));
  });
  const page = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (expression, seconds = 120) => {
    for (let i = 0; i < seconds * 10; i++) {
      if (await page(expression)) return;
      await sleep(100);
    }
    throw Error("Timed out: " + expression);
  };
  const screen = (width, height) => send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 2, mobile: true,
    screenOrientation: width > height ? { type: "landscapePrimary", angle: 90 } : { type: "portraitPrimary", angle: 0 },
  });
  const shot = async (name) => {
    await mkdir(join(root, "out/phone"), { recursive: true });
    await writeFile(join(root, "out/phone", name + ".png"), Buffer.from((await send("Page.captureScreenshot")).data, "base64"));
  };
  // Fingers on the glass, by name. Each call sends the full set, as a touch screen does.
  const fingers = new Map();
  let nextFinger = 0;
  // The page handles the event a moment after the browser accepts it.
  const touch = async (type, touchPoints = [...fingers.values()]) => {
    await send("Input.dispatchTouchEvent", { type, touchPoints });
    // Pointer moves may be coalesced until the next render on software WebGL.
    await page("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
  };
  const centre = (selector, at = 0.5) => page(`(() => { const r = document.querySelector(${JSON.stringify(selector)})
    .getBoundingClientRect(); return [r.left + r.width * ${at}, r.top + r.height / 2]; })()`);
  const place = async (name, selector, at) => {
    const [x, y] = await centre(selector, at);
    fingers.set(name, { x, y, id: fingers.get(name)?.id ?? nextFinger++ });
  };
  const down = async (name, selector, at) => {
    await place(name, selector, at);
    await touch("touchStart");
  };
  const move = async (name, selector, at) => {
    await place(name, selector, at);
    await touch("touchMove");
  };
  // A touchEnd names the finger that leaves the glass.
  const up = async (name) => {
    const finger = fingers.get(name);
    fingers.delete(name);
    await touch("touchEnd", [finger]);
  };
  const tap = async (selector) => {
    await down("tap", selector);
    await up("tap");
    await sleep(150);
  };
  // Place of the knob along its travel in the strip: 0 at the left end, 50 at the centre.
  const knob = () => page(`(() => { const s = document.querySelector("#strip").getBoundingClientRect(), k = document
    .querySelector("#strip i").getBoundingClientRect(); return (k.left - s.left - s.width / 2 + k.width / 2) / (s.width - k.width) * 100 + 50; })()`);
  const held = (key) => page(`document.querySelector('[data-key=${key}]').classList.contains("held")`);
  // The phone held still at a pose for a while, as 60 sensor events a second.
  const hold = async (pitch, wheel, seconds) => {
    const e = orientation(pitch, wheel);
    for (let i = 0; i < seconds * 60; i++) {
      await page(`dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: 0, beta: ${e.beta}, gamma: ${e.gamma} }))`);
      await sleep(16);
    }
  };
  const started = async () => {
    await until(`!!document.querySelector("[data-act=tyre]")`);
    await tap("[data-act=tyre]");
    await until(`document.querySelector("#count").textContent !== ""`);
  };
  const go = () => until(`document.querySelector("#count").textContent === ""`, 20);

  await send("Page.enable");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await screen(390, 844);
  await send("Page.navigate", { url: site });
  await until(`document.readyState === "complete" && !!document.querySelector("[data-act=tilt]")`);

  if (show) {
    await screen(844, 390);
    await page(`(() => {
      let wheel = 0;
      addEventListener("mousemove", (e) => (wheel = (e.clientX / innerWidth - 0.5) * 90));
      setInterval(() => {
        const b = Math.asin(Math.sin(wheel * Math.PI / 180) * Math.sin(1)) * 180 / Math.PI;
        dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: 0, beta: b, gamma: -57 }));
      }, 16);
    })()`);
    console.log("Emulated phone open. Close the browser window to stop.");
    await new Promise((r) => edge.on("exit", r));
  } else {
    assert(await page(`matchMedia("(pointer:coarse)").matches`), "The page does not see a touch screen");
    await shot("1-menu-portrait");
    await screen(844, 390);
    await sleep(300);
    await shot("2-menu-landscape");

    // Touch strip and pedals, in Esperta so that only the driver steers.
    await page(`localStorage.setItem("cento27-game", JSON.stringify({ mode: 1, assist: 2, gearbox: 0 })); location.reload()`);
    await until(`document.readyState === "complete" && !!document.querySelector("[data-act=start]")`);
    await tap("[data-act=start]");
    await started();
    await go();
    assert(Math.abs((await knob()) - 50) < 0.5);
    await down("left", "#strip", 0.5);
    assert(Math.abs((await knob()) - 50) < 0.5, "A thumb on the centre of the strip steers");
    await down("right", "[data-key=go]");
    assert(await held("go"), "GAS does not answer a second finger");
    // Accelerate in a straight line. Holding 80% across the strip for
    // 2.5 seconds on the grid puts the car into the barrier.
    await until(`+document.querySelector("#kmh").textContent > 20`,20);
    assert((await page(`+document.querySelector("#kmh").textContent`)) > 20, "The car does not accelerate");
    await move("left", "#strip", 0.8);
    assert(Math.abs((await knob()) - 80) < 1, "The knob does not follow the thumb: " + (await knob()));
    await shot("3-race-strip");
    await move("right", "[data-key=stop]");
    assert((await held("stop")) && !(await held("go")), "The thumb does not slide from GAS to BRAKE");
    await up("right");
    assert(!(await held("stop")));
    await up("left");
    assert(Math.abs((await knob()) - 50) < 0.5, "The strip does not let go");

    // Long presses must not start selection or steal the other contact.
    await down("left", "#strip", 0.15);
    await down("right", "[data-key=go]");
    await sleep(700);
    assert(await page(`(() => {
      const gas = document.querySelector("[data-key=go]");
      return !window.getSelection().toString() && ["contextmenu", "selectstart", "dragstart"].every(type =>
        !gas.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })));
    })()`), "Long press can open a menu or select text");
    assert(await held("go") && (await knob()) < 20);
    await touch("touchCancel", []);
    fingers.clear();
    assert(!(await held("go")) && Math.abs((await knob()) - 50) < 0.5, "Cancelled touches remain active");

    // Drop the end event entirely. The next live finger list must free the strip.
    const orphan = x => page(`(() => {
      const target = document.querySelector("#strip");
      const t = new Touch({ identifier: 999, target, clientX: ${x} });
      target.dispatchEvent(new TouchEvent("touchstart", {
        bubbles: true, cancelable: true, touches: [t], changedTouches: [t]
      }));
    })()`);
    await orphan(0);
    assert((await knob()) < 1);
    await orphan(800);
    assert((await knob()) > 99, "A reused touch ID blocks steering");
    await down("left", "#strip", 0.9);
    assert(Math.abs((await knob()) - 90) < 1, "A missing touchend blocks steering");
    await down("right", "[data-key=go]");
    await up("left");
    assert(await held("go"), "Releasing steering also releases GAS");
    await tap("[data-act=pause]");
    assert(await page('document.querySelector("#modal").open') && !(await held("go")), "Pause while holding GAS");
    await up("right");
    await tap("#inside [data-act=menu]");

    // Tilt steering: an upright phone, held 8° off level during the countdown.
    await tap("[data-act=tilt]");
    assert(await page(`!!document.querySelector("[data-act=sensitivity]")`), "No sensitivity setting with tilt steering on");
    await shot("4-menu-tilt");
    await tap("[data-act=start]");
    await started();
    while (await page(`document.querySelector("#count").textContent !== ""`)) await hold(85, 8, 0.2);
    await hold(85, 8, 0.3);
    assert(Math.abs((await knob()) - 50) < 0.5, "The hold of the countdown is not straight ahead");
    await hold(85, 8 + 26, 0.5);
    assert((await knob()) > 99, "26° of wheel is not full lock at medium sensitivity");
    await shot("5-race-tilt");
    await hold(85, 8 - 13, 0.5);
    const half = await knob();
    assert(half > 5 && half < 45, "Half the angle to the left gives " + half);
    await hold(100, 8 - 13, 0.5);
    assert(Math.abs((await knob()) - half) < 2, "Leaning the phone past vertical changes the steering");
    await hold(40, 8 - 13, 0.5);
    assert(Math.abs((await knob()) - half) < 2, "Leaning the phone back changes the steering");
    await tap("[data-act=pause]");
    await tap("#inside [data-act=resume]");
    await hold(85, 20, 0.3);
    assert(Math.abs((await knob()) - 50) < 0.5, "The hold on resuming is not straight ahead");
    await tap("[data-act=pause]");
    await tap("#inside [data-act=menu]");
    await screen(390, 844);
    await sleep(300);
    await shot("6-menu-tilt-portrait");

    // Sequential gearbox: a third finger works the paddles while the strip and GAS are held.
    const gear = () => page(`document.querySelector("#gear").textContent`);
    await tap("[data-act=gearbox]");
    await shot("7-menu-sequential-portrait");
    await tap("[data-act=tilt]");
    await screen(844, 390);
    await tap("[data-act=start]");
    await started();
    await go();
    await down("left", "#strip", 0.5);
    await down("right", "[data-key=go]");
    await until(`+document.querySelector("#kmh").textContent >= 70`,20);
    assert.equal(await gear(), "1", "The car leaves first gear by itself");
    await tap("[data-act=upshift]");
    assert.equal(await gear(), "2", "The + paddle does not shift up under two held fingers");
    await shot("8-race-sequential");
    await move("right", "[data-key=stop]");
    await until(`+document.querySelector("#kmh").textContent < 70`,20);
    await tap("[data-act=downshift]");
    assert.equal(await gear(), "1", "The − paddle does not shift down");
    await up("right");
    await up("left");
    await screen(390, 844);
    await sleep(300);
    await shot("9-race-sequential-portrait");
    await tap("[data-act=pause]");
    await tap("#inside [data-act=menu]");
    console.log("Fake phone OK: strip, sliding pedals, tilt steering and shift paddles reach the game. Screenshots in out/phone/");
  }
  socket.close();
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  server.kill();
  edge.kill();
  await sleep(500);
  await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}
process.exit(+failed);
