import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRepo } from '../src/analyze.js';
import { renderHtml } from '../src/report/html.js';
import { makeMockFetch, NOW } from './helpers.js';

test('HTML report is self-contained, escaped and complete', async () => {
  const r = await analyzeRepo({ owner: 'acme', repo: 'widget', now: NOW, fetchFn: makeMockFetch(), npmPackage: 'widget' });
  const html = renderHtml(r);
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<svg[^>]*aria-label="Cumulative stars over time"/);
  assert.match(html, /Show HN: Widget/);
  assert.match(html, /What to do next/);
  assert.match(html, /id="play-bus_factor"/);
  assert.match(html, /How this was measured/);
  // description contains "<widget> & more": must be escaped
  assert.ok(html.includes('A &lt;widget&gt; toolkit &amp; more'));
  assert.ok(!html.includes('<widget>'));
  // no external resources: no scripts, no stylesheets, no remote images
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /<link\b/i);
  assert.doesNotMatch(html, /<img\b/i);
  assert.doesNotMatch(html, /src="https?:/i);
});

test('HTML report shows warnings when data is missing', async () => {
  const r = await analyzeRepo({ owner: 'acme', repo: 'widget', now: NOW, fetchFn: makeMockFetch({ rateLimitAfter: 1 }), hn: false });
  const html = renderHtml(r);
  assert.match(html, /Some data could not be collected/);
  assert.match(html, /No data/);
});

test('JSON report round-trips', async () => {
  const r = await analyzeRepo({ owner: 'acme', repo: 'widget', now: NOW, fetchFn: makeMockFetch(), hn: false });
  const back = JSON.parse(JSON.stringify(r));
  assert.equal(back.schemaVersion, 1);
  assert.equal(back.results.length, 8);
});
