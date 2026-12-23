import assert from 'node:assert/strict';
import test from 'node:test';
import { endSentence, readableMember, readerProse, spellOutMoney } from './readerText.ts';

test('amounts and dates in a sentence are written out', () => {
  assert.equal(
    readerProse('It spent $7.01T by 2026-02-24, up from $44.6K.'),
    'It spent $7.01 trillion by Feb 24, 2026, up from $44,600.'
  );
  assert.equal(spellOutMoney('$3.30B and $88M'), '$3.30 billion and $88 million');
});

test('codes that hold a date or an amount are left alone', () => {
  assert.equal(readerProse('File cbo-2026-02-24 and /docs/2026-02-24'), 'File cbo-2026-02-24 and /docs/2026-02-24');
  assert.equal(spellOutMoney('$5Billing'), '$5Billing');
});

test('a sentence ends in one stop, even after "Co."', () => {
  assert.equal(endSentence('It owns part of Eli Lilly & Co.'), 'It owns part of Eli Lilly & Co.');
  assert.equal(endSentence('It owns part of Pfizer'), 'It owns part of Pfizer.');
  assert.equal(readerProse('It owns part of Eli Lilly & Co..'), 'It owns part of Eli Lilly & Co.');
  assert.equal(readerProse('and so on...'), 'and so on...');
});

test('a member is named the way people say it', () => {
  assert.equal(readableMember('Rep. Arrington, Jodey C. [R-TX-19]'), 'Rep. Jodey C. Arrington, a Texas Republican');
  assert.equal(readableMember('Sen. King, Angus S., Jr. [I-ME]'), 'Sen. Angus S. King, Jr., a Maine independent');
  assert.equal(readableMember('Environmental Protection Agency'), 'Environmental Protection Agency');
});
