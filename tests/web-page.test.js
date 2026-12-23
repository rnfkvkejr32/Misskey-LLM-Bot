import test from 'node:test';
import assert from 'node:assert/strict';
import { readPageFields } from '../web-page.js';

test('preserves Korean text, entity decoding and metadata priority', () => {
  const fields = readPageFields(`
    <title>fallback</title><meta name="twitter:title" content="alternative">
    <meta property="og:title" content="한글 &amp; HTML">
    <meta property="og:description" content="second"><meta name="description" content="요약">
    <main>문서 <strong>내용</strong> &lt;예시&gt;</main>`);
  assert.deepEqual(fields, {title: '한글 & HTML', text: '요약\n문서 내용 <예시>'});
});

test('omits page controls, navigation and non-content elements', () => {
  const elements = ['script','style','noscript','svg','canvas','iframe','form','button',
    'select','textarea','template','nav','footer','aside'];
  const markup = elements.map(tag => '<' + tag + '>skip</' + tag + '>').join('');
  assert.deepEqual(readPageFields('<body>' + markup + '<p>keep</p>'), {title:'', text:'keep'});
});

test('prefers substantial article content and falls back to the body for short articles', () => {
  const long = '문'.repeat(1000);
  assert.equal(readPageFields('<article>' + long + '</article>extra').text, long);
  assert.equal(readPageFields('<article>short</article> extra').text, 'short extra');
});

test('preserves role and class selection order, even when nested in main content', () => {
  const body = '본문'.repeat(550);
  for (const attr of ['role="main"', 'class="other entry-content"', 'id="content"']) {
    assert.equal(readPageFields('<div ' + attr + '>' + body + '</div>trailer').text, body);
  }
});

test('handles empty and incomplete HTML without fetching referenced resources', () => {
  assert.deepEqual(readPageFields(''), {title:'', text:''});
  assert.deepEqual(readPageFields('<title>Title</title><img src="/x"><p>Hi <b>there'),
    {title:'Title', text:'Hi there'});
});
