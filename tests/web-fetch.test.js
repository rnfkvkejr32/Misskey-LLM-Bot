import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { Readable } from 'node:stream';
import ipaddr from 'ipaddr.js';
import { readPageFields } from '../web-page.js';

// As in the vision tests, load only the production functions under test. Neither
// bot's startup, login, environment loader nor a real DNS or HTTP client runs.
function fixture(discord, lookup, get) {
  const file = new URL(discord ? '../discord-bot/bot.js' : '../bot.js', import.meta.url);
  const source = readFileSync(file, 'utf8');
  function section(start, end) {
    const i = source.indexOf(start);
    const j = source.indexOf(end, i + start.length);
    assert.ok(i >= 0 && j > i, 'Missing source section: ' + start);
    return source.slice(i, j);
  }
  const helpers = discord
    ? section('function normalizeHost(', 'function normalizeFixedHttpBaseUrl(') +
      section('function collapseWhitespace(', 'function parseIdSet(')
    : section('function collapseWhitespace(', 'function cutForMisskey(') +
      section('function truncateForContext(', 'function parseSearchCommand(');
  const web = section(discord ? 'function ipv4ToBigInt(' : 'function isBlockedHostname(',
    'async function enrichSearchResultsWithPages(');
  return vm.runInNewContext(helpers + web + '\nfetchWebPage', {
    config: {
      webFetchBlockedCidrs: [], webFetchMaxRedirects: 2, webFetchTimeoutMs: 1000,
      webFetchMaxBytes: 256, webFetchMaxCharsPerPage: 128, searchMaxTitleChars: 10,
      searchMaxUrlChars: 2048, webFetchUserAgent: 'offline-test',
    },
    dns: { lookup }, axios: { get }, Buffer, TextDecoder, URL, http, https, net,
    setTimeout, clearTimeout, ipaddr, readPageFields,
  });
}

const publicRecord = {address:'1.1.1.1', family:4};
const privateRecord = {address:'10.0.0.1', family:4};
for (const bot of ['Misskey', 'Discord']) {
  const setup = (...args) => fixture(bot === 'Discord', ...args);
  test(bot + ' rejects a mixed DNS response before making a request', async () => {
    const fetch = setup(async () => [publicRecord, privateRecord], assert.fail);
    await assert.rejects(fetch('https://example.test/'), /non-public/);
  });
  test(bot + ' pins the address, disables automatic redirects and validates the next host', async () => {
    const hosts = [];
    let requests = 0;
    const fetch = setup(async host => {
      hosts.push(host);
      return [host === 'first.test' ? publicRecord : privateRecord];
    }, async (url, options) => {
      requests++;
      assert.equal(options.maxRedirects, 0);
      assert.equal(options.proxy, false);
      const address = await new Promise((resolve, reject) =>
        options.httpsAgent.options.lookup('first.test', {}, (err, ip) => err ? reject(err) : resolve(ip)));
      assert.equal(address, publicRecord.address);
      return {status: 302, headers:{location:'https://second.test/'}, data:Readable.from([])};
    });
    await assert.rejects(fetch('https://first.test/'), /non-public/);
    assert.deepEqual(hosts, ['first.test','second.test']);
    assert.equal(requests, 1);
  });
  test(bot + ' limits streamed page bytes and the final text', async () => {
    const fetch = setup(async () => [publicRecord], async () => ({
      status:200, headers:{'content-type':'text/html; charset=utf-8'},
      data:Readable.from(['<article>', 'a'.repeat(300), '</article>']),
    }));
    const page = await fetch('https://example.test/');
    assert.equal(page.bytesRead, 256);
    assert.equal(page.streamTruncated, true);
    assert.equal(page.text.length, 128);
    assert.ok(page.text.endsWith('…'));
  });
}
