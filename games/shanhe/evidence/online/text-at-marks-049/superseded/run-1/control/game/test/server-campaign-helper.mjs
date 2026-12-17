import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { SITES, buildReason, recruitReason, forecast, attackReason, canAttack } from '../assets/Rules.ts';

/** HTTP client and planner only. Never calls mutating Rules or injects server state. */
export async function serverPlayer(base, existingToken) {
  const request = async (path, { method = 'GET', body, token = existingToken, headers = {} } = {}) => {
    const response = await fetch(`${base}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  if (!existingToken) {
    const session = await request('/api/session', { method: 'POST', body: {} });
    assert.equal(session.status, 201, JSON.stringify(session.body)); existingToken = session.body.token;
  }
  const client = {
    token: existingToken, state: null, request,
    async poll() {
      const result = await request('/api/state'); assert.equal(result.status, 200, JSON.stringify(result.body));
      client.state = result.body; return result.body;
    },
    async action(command, { actionId = randomUUID(), expectedRevision = client.state.revision, ok = true } = {}) {
      const result = await request('/api/action', { method: 'POST', body: { actionId, expectedRevision, command } });
      if (result.body.state) client.state = result.body.state;
      if (ok) { assert.equal(result.status, 200, JSON.stringify(result.body)); assert.equal(result.body.ok, true, result.body.message); }
      return result;
    },
  };
  await client.poll(); return client;
}

export async function completeServerCampaign(client, observe = async () => {}) {
  const campaign = () => client.state.campaign;
  const action = (action, extra = {}) => client.action({ type: 'campaign', action, ...extra });
  async function waitFor(predicate) {
    for (let count = 0; !predicate(); count++) {
      assert.ok(count < 2000, `HTTP campaign stalled at day ${campaign().day}`);
      await action('day');
    }
  }
  async function upgrade(id, target) {
    while (campaign().buildings[id] < target) {
      await waitFor(() => !buildReason(campaign(), id));
      await action('build', { id });
      await waitFor(() => campaign().construction === null);
    }
  }
  async function train(id, count) {
    await waitFor(() => !recruitReason(campaign(), id, count));
    await action('recruit', { id, count });
  }
  async function conquer(site) {
    await waitFor(() => !attackReason(campaign(), site.id));
    await observe(client, site);
    await client.action({ type: 'attack', siteId: site.id, tactic: 'steady' });
    assert.equal(campaign().lastBattle.won, true, site.id);
  }
  await upgrade('farm', 2); await upgrade('lumber', 2);
  for (const site of SITES.filter(site => site.region === 0)) {
    while (forecast(campaign(), site.id, 'steady').ratio < 1.25) await train('militia', 3);
    await conquer(site);
  }
  await action('policy', { region: 0, policy: 'civil' });
  await upgrade('warehouse', 1); await upgrade('hall', 2);
  for (const [id, level] of [
    ['farm', 3], ['lumber', 3], ['quarry', 3], ['mine', 2], ['market', 2], ['homes', 2],
    ['archery', 1], ['warehouse', 2], ['hall', 3], ['warehouse', 3], ['hall', 4],
    ['farm', 4], ['mine', 3], ['market', 3], ['homes', 4], ['workshop', 4], ['archery', 2],
  ]) await upgrade(id, level);
  for (const site of SITES.filter(site => site.region > 0)) {
    assert.equal(canAttack(campaign(), site.id), true);
    for (const [id, target] of Object.entries({ archer: 18, siege: 15 + site.region * 14 })) {
      if (campaign().army[id] < target) await train(id, target - campaign().army[id]);
    }
    while (forecast(campaign(), site.id, 'steady').ratio < 1.18) await train('siege', 3);
    await conquer(site);
    if (site.kind === 'city') await action('policy', { region: site.region, policy: 'civil' });
  }
  assert.equal(campaign().won, true);
  assert.equal(campaign().battles, 42);
  assert.equal(Object.keys(campaign().owned).length, 42);
  assert.equal(client.state.archives.length, 1);
  return client.state.archives[0];
}
