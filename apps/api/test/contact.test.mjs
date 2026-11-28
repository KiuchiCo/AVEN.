import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseContact } from '../dist/contact/contact-rules.js';
import { renderContactEmail } from '../dist/email/email-templates.js';

const ok = { name: 'Mayu Tanaka', email: 'mayu@example.com', topic: 'enterprise', message: 'We would like to talk about a workspace for forty people.' };

test('a complete enquiry is accepted and cleaned', () => {
  const { spam, message } = parseContact({ ...ok, name: '  Mayu Tanaka ', company: '', message: `${ok.message}\r\nThanks` });
  assert.equal(spam, false);
  assert.deepEqual(message, { name: 'Mayu Tanaka', email: 'mayu@example.com', company: null, topic: 'enterprise', message: `${ok.message}\nThanks` });
  assert.equal(parseContact({ ...ok, topic: 'nonsense' }).message.topic, 'general', 'an unknown topic falls back to general');
});

test('missing, malformed, oversized or header-breaking input is refused with a plain reason', () => {
  assert.throws(() => parseContact({ ...ok, name: '' }), /add your name/);
  assert.throws(() => parseContact({ ...ok, email: 'not-an-address' }), /check your email/);
  assert.throws(() => parseContact({ ...ok, message: 'hi' }), /a little more/);
  assert.throws(() => parseContact({ ...ok, message: 'x'.repeat(5001) }), /at most 5000/);
  assert.throws(() => parseContact({ ...ok, name: 'Mayu\nBcc: someone@example.com' }), /one line/);
  assert.throws(() => parseContact(null), /add your name/);
});

test('the hidden field marks spam without failing, so bots learn nothing', () => {
  assert.equal(parseContact({ ...ok, website: 'http://spam.example' }).spam, true);
});

test('the email escapes everything the sender typed', () => {
  const email = renderContactEmail({ ...ok, name: '<b>Mayu</b>', company: 'A & B', topic: 'enterprise', message: '<script>alert(1)</script>' });
  assert.equal(email.subject, 'Website enquiry: Enterprise');
  assert.ok(!email.html.includes('<script>') && !email.html.includes('<b>Mayu'));
  assert.match(email.html, /A &amp; B/); assert.match(email.text, /From: <b>Mayu<\/b> <mayu@example.com>/);
});
