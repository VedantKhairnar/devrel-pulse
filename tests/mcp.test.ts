import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createPulseServer } from '../src/mcp.js';
import { makeMockFetch, NOW } from './helpers.js';

async function connect(opts?: Parameters<typeof makeMockFetch>[0]) {
  const server = createPulseServer({ fetchFn: makeMockFetch(opts), now: () => NOW });
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return { client, close: () => client.close() };
}

const textOf = (res: { content?: unknown }) => ((res.content as { type: string; text: string }[])[0] as { text: string }).text;

test('MCP lists both tools', async () => {
  const { client, close } = await connect();
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ['repo_health', 'repo_playbook']);
  await close();
});

test('MCP repo_health returns metrics with statuses (fixture fetch)', async () => {
  const { client, close } = await connect();
  const res = await client.callTool({ name: 'repo_health', arguments: { repo: 'https://github.com/acme/widget' } });
  assert.ok(!res.isError);
  const body = JSON.parse(textOf(res));
  assert.equal(body.repo.fullName, 'acme/widget');
  assert.equal(body.metrics.length, 8);
  const bus = body.metrics.find((m: { key: string }) => m.key === 'bus_factor');
  assert.equal(bus.status, 'problem');
  assert.ok(body.needsAttention.includes('bus_factor'));
  await close();
});

test('MCP repo_playbook: all, one metric, and for a repo', async () => {
  const { client, close } = await connect();
  const all = JSON.parse(textOf(await client.callTool({ name: 'repo_playbook', arguments: {} })));
  assert.equal(all.length, 8);
  const one = JSON.parse(textOf(await client.callTool({ name: 'repo_playbook', arguments: { metric: 'bus_factor' } })));
  assert.equal(one.id, 'bus_factor');
  assert.ok(one.steps.length >= 3);
  const forRepo = JSON.parse(textOf(await client.callTool({ name: 'repo_playbook', arguments: { repo: 'acme/widget' } })));
  assert.equal(forRepo.plays[0].id, 'bus_factor');
  await close();
});

test('MCP reports tool errors instead of crashing', async () => {
  const { client, close } = await connect();
  const bad = await client.callTool({ name: 'repo_health', arguments: { repo: 'not a repo' } });
  assert.equal(bad.isError, true);
  assert.match(textOf(bad), /owner\/repo/);
  const missing = await client.callTool({ name: 'repo_health', arguments: { repo: 'acme/missing' } });
  assert.equal(missing.isError, true);
  assert.match(textOf(missing), /Not found/);
  await close();
});
