import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
registerHooks({
  resolve(name, ctx, next) {
    if (name !== "cc/env") return next(name, ctx);
    return {
      shortCircuit: true,
      url: `data:text/javascript,export const BYTEDANCE=${ctx.parentURL.endsWith("?tt")}`,
    };
  },
});
const { DouyinSidebar: Mobile } = await import("../assets/DouyinSidebar.ts?tt");
const { DouyinSidebar: Web } = await import("../assets/DouyinSidebar.ts?web");

test("sidebar is optional: visible only after host confirms availability; navigation is synchronous and user initiated", async () => {
  let query,
    nav,
    calls = 0;
  globalThis.tt = {
    canIUse: () => true,
    checkScene: (o) => {
      query = o;
    },
    navigateToScene: (o) => {
      calls++;
      nav = o;
    },
  };
  try {
    const web = new Web(),
      m = new Mobile();
    assert.equal(await web.check(), false);
    assert.equal(query, undefined);
    assert.equal(await m.open(), false);
    const c = m.check();
    assert.equal(query.scene, "sidebar");
    query.success({ isExist: true });
    assert.equal(await c, true);
    assert.equal(calls, 0);
    const op = m.open();
    assert.equal(calls, 1);
    assert.equal(nav.scene, "sidebar");
    assert.equal(await m.open(), false);
    nav.success({});
    assert.ok(await op);
    const retry = m.open();
    nav.fail();
    assert.equal(await retry, false);
    assert.equal(await m.open(), false);
    const pending = m.check();
    m.reset();
    query.success({ isExist: true });
    assert.equal(await pending, false);
    assert.equal(m.available, false);
    const no = m.check();
    query.success({ isExist: false });
    assert.equal(await no, false);
  } finally {
    delete globalThis.tt;
  }
});
