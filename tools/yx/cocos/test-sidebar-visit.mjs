import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Only replace Creator's build-time constant. Both imports run the shared adapter.
registerHooks({
  resolve(name, context, next) {
    if (name !== "cc/env") return next(name, context);
    const target = new URL(context.parentURL).searchParams.get("target");
    return {
      shortCircuit: true,
      url: `data:text/javascript,export const BYTEDANCE=${target === "tt"}`,
    };
  },
});
const asset = process.env.YX_SIDEBAR_ASSET || "./adapters/SidebarVisit.ts";
const { createSidebarVisit: create } = await import(`${asset}?target=tt`);
const { createSidebarVisit: web } = await import(`${asset}?target=web`);

function fake() {
  const checks = [],
    opens = [],
    probes = [],
    listeners = new Set();
  const host = {
    canIUse(name) {
      probes.push(name);
      return true;
    },
    checkScene(opts) {
      checks.push(opts);
    },
    navigateToScene(opts) {
      opens.push(opts);
    },
    onShow(fn) {
      listeners.add(fn);
    },
    offShow(fn) {
      assert.equal(listeners.delete(fn), true);
    },
  };
  return {
    host,
    checks,
    opens,
    probes,
    listeners,
    show: (event) => listeners.forEach((fn) => fn(event)),
  };
}
async function enable(visit, fake) {
  const promise = visit.check();
  assert.equal(fake.checks.at(-1).scene, "sidebar");
  fake.checks.at(-1).success({ isExist: true, errMsg: "checkScene:ok" });
  assert.equal(await promise, true);
}

test("Web never accesses tt, even if injected; ByteDance without tt stays hidden", async () => {
  const f = fake();
  globalThis.tt = f.host;
  try {
    for (const visit of [web(), web(f.host)]) {
      assert.equal(await visit.check(), false);
      assert.equal(await visit.open(), "unavailable");
      visit.dispose();
    }
    assert.equal(
      f.listeners.size + f.probes.length + f.checks.length + f.opens.length,
      0,
    );
    const visit = create(); // real default global lookup on the ByteDance target
    await enable(visit, f);
    visit.dispose();
  } finally {
    delete globalThis.tt;
  }
  assert.equal(await create().check(), false);
  assert.equal(await create().open(), "unavailable");
});

test("functions plus both canIUse probes when present; neither alone enables navigation", async () => {
  for (const change of [
    { checkScene: undefined },
    { navigateToScene: undefined },
    { canIUse: (name) => name !== "checkScene" },
    { canIUse: (name) => name !== "navigateToScene" },
    {
      canIUse() {
        throw Error("unavailable bridge");
      },
    },
  ]) {
    const f = fake(),
      visit = create(Object.assign(f.host, change));
    assert.equal(await visit.check(), false);
    assert.equal(await visit.open(), "unavailable");
    assert.deepEqual([f.checks.length, f.opens.length], [0, 0]);
    visit.dispose();
  }
  const f = fake(),
    visit = create(f.host);
  await enable(visit, f);
  assert.deepEqual(f.probes, ["checkScene", "navigateToScene"]);
  delete f.host.canIUse; // fallback: callable APIs still require positive checkScene
  await enable(visit, f);
  delete f.host.navigateToScene;
  assert.equal(await visit.open(), "unavailable");
  visit.dispose();
});

test("only a fresh, strictly true isExist unlocks the click; pending checks are shared", async () => {
  const f = fake(),
    visit = create(f.host);
  assert.equal(await visit.open(), "unavailable");
  for (const result of [
    undefined,
    {},
    { isExist: "true" },
    { isExist: false },
  ]) {
    await enable(visit, f);
    const count = f.checks.length,
      probe = visit.check();
    assert.equal(visit.check(), probe);
    assert.equal(f.checks.length, count + 1);
    assert.equal(await visit.open(), "unavailable");
    f.checks.at(-1).success(result);
    f.checks.at(-1).success({ isExist: true }); // late contradictory callback
    assert.equal(await probe, false);
    assert.equal(await visit.open(), "unavailable");
  }
  const probe = visit.check();
  f.checks.at(-1).fail({ errMsg: "checkScene:fail" });
  assert.equal(await probe, false);
  f.host.checkScene = () => {
    throw Error("bridge gone");
  };
  assert.equal(await visit.check(), false);
  assert.equal(f.opens.length, 0);
  visit.dispose();
});

test("navigate runs on the click stack, only once in flight; success is not a return", async () => {
  const f = fake(),
    visit = create(f.host);
  await enable(visit, f);
  const click = visit.open();
  assert.equal(f.opens.length, 1); // before any await / microtask
  assert.equal(f.opens[0].scene, "sidebar");
  assert.equal(await visit.open(), "busy");
  assert.equal(f.opens.length, 1);
  f.opens[0].success({ errMsg: "navigateToScene:ok" });
  f.opens[0].fail({ errMsg: "late failure" });
  assert.equal(await click, "opened");
  assert.equal(visit.lastShowFromSidebar, null);
  const cancel = visit.open();
  f.opens[1].fail({ errMsg: "navigateToScene:fail cancel" });
  f.opens[1].success({ errMsg: "late success" });
  assert.equal(await cancel, "failed");
  assert.equal(await visit.open(), "unavailable");
  await enable(visit, f);
  f.host.navigateToScene = () => {
    throw Error("platform auth deny");
  };
  assert.equal(await visit.open(), "failed");
  visit.dispose();
});

test("timeouts release locks; old callbacks cannot unlock or settle a newer operation", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fake(),
    visit = create(f.host);
  const probe = visit.check();
  t.mock.timers.tick(3000);
  assert.equal(await probe, false);
  const next = visit.check();
  f.checks[0].success({ isExist: true });
  assert.equal(await visit.open(), "unavailable");
  f.checks[1].success({ isExist: true });
  assert.equal(await next, true);
  const click = visit.open();
  t.mock.timers.tick(3000);
  assert.equal(await click, "failed");
  assert.equal(await visit.open(), "unavailable");
  await enable(visit, f);
  const retry = visit.open();
  f.opens[0].success({});
  assert.equal(await visit.open(), "busy");
  f.opens[1].success({});
  assert.equal(await retry, "opened");
  visit.dispose();
});

test("only the latest onShow top-level field pair indicates a sidebar-card arrival", async () => {
  const f = fake(),
    visit = create(f.host);
  const card = { launch_from: "homepage", location: "sidebar_card" };
  assert.equal(f.listeners.size, 1); // synchronous registration, not after check
  f.show(card);
  assert.equal(visit.lastShowFromSidebar, true);
  assert.equal(await visit.open(), "unavailable");
  for (const [event, expected] of [
    [{ launch_from: "homepage", location: "homepage_expand" }, false],
    [{ launch_from: "other", location: "sidebar_card" }, false],
    [{ scene: "021036", query: card, showFrom: 10 }, null],
    [{ launch_from: "homepage" }, null],
    [{ location: "sidebar_card" }, null],
    [{}, null],
  ]) {
    f.show(card);
    f.show(event);
    assert.equal(visit.lastShowFromSidebar, expected);
  }
  visit.dispose();
  delete f.host.offShow;
  const noObserver = create(f.host);
  assert.equal(f.listeners.size, 0);
  await enable(noObserver, f);
  noObserver.dispose();
});

test("dispose settles both operations, ignores late callbacks and removes only its own listener", async () => {
  const f = fake(),
    visit = create(f.host);
  const [oldListener] = f.listeners;
  const unrelated = () => {};
  f.host.onShow(unrelated);
  await enable(visit, f);
  const click = visit.open(),
    probe = visit.check();
  visit.dispose();
  visit.dispose();
  assert.equal(await click, "unavailable");
  assert.equal(await probe, false);
  assert.deepEqual([...f.listeners], [unrelated]);
  f.checks.at(-1).success({ isExist: true });
  f.opens[0].success({});
  oldListener({ launch_from: "homepage", location: "sidebar_card" });
  assert.equal(visit.lastShowFromSidebar, null);
  assert.equal(await visit.check(), false);
  assert.equal(await visit.open(), "unavailable");
  assert.equal(f.opens.length, 1);
});

test("synchronous host callbacks settle once even if the bridge then throws", async () => {
  const f = fake();
  f.host.checkScene = (opts) => {
    opts.success({ isExist: true });
    throw Error("after success");
  };
  f.host.navigateToScene = (opts) => {
    opts.success({});
    throw Error("after success");
  };
  const visit = create(f.host);
  assert.equal(await visit.check(), true);
  assert.equal(await visit.open(), "opened");
  assert.equal(await visit.open(), "opened");
  visit.dispose();
});
