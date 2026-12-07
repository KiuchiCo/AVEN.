import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderNotificationEmail } from '../dist/email/email-templates.js';
import { serverLanguage, serverText, serverTextLanguages } from '../dist/email/server-text.js';

const item = { workspaceName: 'Acme', actorName: 'Lee', message: 'assigned you “Ship it”', href: '/workspace/tasks/1', createdAt: new Date() };
const render = (language, count = 1) => renderNotificationEmail({ recipientName: 'Sam', items: Array.from({ length: count }, () => item), webBaseUrl: 'https://app.test', language });

test('all four languages exist, an unknown or empty language is English, and every sentence differs from the English one', () => {
  assert.deepEqual([...serverTextLanguages].sort(), ['de', 'en', 'es', 'fr']);
  for (const value of [null, undefined, '', 'xx', 'EN']) assert.equal(serverLanguage(value), 'en');
  const en = render('en', 2);
  for (const language of ['de', 'es', 'fr']) {
    const mail = render(language, 2);
    assert.notEqual(mail.subject, en.subject, `${language} subject`);
    for (const line of ['You have 2 new updates', 'Open your Inbox', 'email notifications are on']) assert.ok(!mail.text.includes(line), `${language} text must not keep “${line}”`);
    assert.ok(!mail.html.includes('Open your Inbox') && !mail.html.includes('Change this in Settings'), `${language} html`);
    assert.match(mail.subject, /2/); assert.match(mail.text, /Sam/); assert.ok(mail.text.includes('https://app.test/workspace/inbox'), 'links are kept');
  }
});

test('English output is exactly what it was; the overflow line and singular forms exist in every language', () => {
  assert.equal(render('en').subject, 'AVEN: 1 new update in Acme');
  assert.equal(render(undefined, 3).subject, 'AVEN: 3 new updates in Acme');
  for (const language of serverTextLanguages) {
    const many = renderNotificationEmail({ recipientName: '', items: Array.from({ length: 25 }, () => item), webBaseUrl: 'https://app.test', language });
    assert.match(many.text, /5/, `${language}: the “and 5 more” line`);
    assert.notEqual(serverText(language).updates(1), serverText(language).updates(2), `${language}: singular differs from plural`);
  }
});

test('what a member wrote is escaped in every language, and the reminder sentences carry the title and date', () => {
  for (const language of serverTextLanguages) {
    const evil = '<img src=x onerror=alert(1)>';
    const mail = renderNotificationEmail({ recipientName: evil, items: [{ ...item, actorName: evil }], webBaseUrl: 'https://app.test', language });
    assert.ok(!mail.html.includes('<img'), `${language} html is escaped`);
    for (const key of ['reminderOverdue', 'reminderDue']) {
      const line = serverText(language)[key]('Refund policy', '2027-01-31');
      assert.ok(line.includes('Refund policy') && line.includes('2027-01-31'), `${language} ${key}`);
      assert.ok(!serverText(language)[key]('X', null).includes('null'));
    }
  }
  assert.notEqual(serverText('de').reminderDue('A', null), serverText('en').reminderDue('A', null));
});
