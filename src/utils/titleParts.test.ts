import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortenTitle, splitLongTitle } from './titleParts.ts';

const MEDICARE =
  'Medicare Program: Hospital Outpatient Prospective Payment and Ambulatory Surgical Center Payment Systems; and Quality Reporting Programs; including the Hospital Outpatient Quality Reporting Program; Prior Authorization; and Notices of Closure of Teaching Hospitals';

const read = (title: string) => {
  const { heading, others } = splitLongTitle(title);
  assert.equal(heading + others.map((o) => o.joint + o.text).join(''), title, 'no word is lost');
  return [heading, ...others.map((o) => o.text)];
};

test('a long title is split at its semicolons and keeps every word', () => {
  assert.deepEqual(read(MEDICARE), [
    'Medicare Program: Hospital Outpatient Prospective Payment and Ambulatory Surgical Center Payment Systems',
    'Quality Reporting Programs; including the Hospital Outpatient Quality Reporting Program',
    'Prior Authorization',
    'Notices of Closure of Teaching Hospitals',
  ]);
});

test('a start that says too little takes in the next part', () => {
  assert.deepEqual(read('Medicare and Medicaid Programs; Changes to the Physician Fee Schedule for Calendar Year 2027; Request for Information'), [
    'Medicare and Medicaid Programs; Changes to the Physician Fee Schedule for Calendar Year 2027',
    'Request for Information',
  ]);
});

test('short titles, titles without semicolons and semicolons in brackets stay whole', () => {
  for (const title of [
    'Airworthiness Directives; The Boeing Company Airplanes',
    'Medicare and Medicaid Programs; Cutting Administrative Requirements for Excellence in Patient Care',
    'To amend title XVIII of the Social Security Act to provide for coverage of certain services, and for other purposes',
    'Notice of a Meeting of the Advisory Committee on Several Subjects (Open to the Public; Registration Required)',
  ]) {
    assert.deepEqual(read(title), [title]);
  }
});

test('a link shows the first part of a long title and counts the others', () => {
  assert.deepEqual(shortenTitle(MEDICARE), {
    text: 'Medicare Program: Hospital Outpatient Prospective Payment and Ambulatory Surgical Center Payment Systems',
    more: 3,
  });
  assert.deepEqual(shortenTitle('Brake System Safety Standards'), { text: 'Brake System Safety Standards', more: 0 });
  assert.deepEqual(shortenTitle(`${MEDICARE.slice(0, 140)}…`), { text: 'Medicare Program: Hospital Outpatient Prospective Payment and Ambulatory Surgical Center Payment Systems…', more: 0 });
  const { text } = shortenTitle(`To amend ${'the Social Security Act and '.repeat(12)}for other purposes`);
  assert.ok(text.length <= 180 && text.endsWith('…'));
});
