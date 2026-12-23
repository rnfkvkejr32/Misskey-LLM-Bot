import test from 'node:test';
import assert from 'node:assert/strict';
import { Client, GatewayIntentBits, Partials, Events, ChannelType, AttachmentBuilder } from 'discord.js';
import axios from 'axios';
import FormData from 'form-data';

test('Discord client can be constructed for DM events without logging in', async () => {
  const client = new Client({
    intents: [GatewayIntentBits.DirectMessages, GatewayIntentBits.MessageContent],
    partials: [Partials.Channel],
  });
  try {
    assert.equal(client.isReady(), false);
    assert.equal(Events.MessageCreate, 'messageCreate');
    assert.ok(Events.ClientReady && Events.Error);
    assert.equal(ChannelType.DM, 1);
    assert.equal(new AttachmentBuilder(Buffer.from('test'), {name:'sample.png'}).name, 'sample.png');
  } finally {
    await client.destroy();
  }
});

test('Discord upload payload remains multipart with the new Axios adapter', async () => {
  const form = new FormData();
  form.append('file', Buffer.from('sample'), {filename:'test.png', contentType:'image/png'});
  const result = await axios.post('https://example.invalid/predict/upload', form, {
    headers: form.getHeaders(),
    adapter: async config => {
      assert.match(config.headers.get('content-type'), /^multipart\/form-data; boundary=/);
      assert.equal(config.data, form);
      return {status: 200, data: 'ok', headers: {}, config};
    },
  });
  assert.equal(result.data, 'ok');
});
