import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractExecutiveOrderReferences,
  splitExecutiveOrderReferences,
} from './executiveOrderReferences.ts';

function relations(body: string, self: string, notes?: string): Record<string, string> {
  return Object.fromEntries(
    extractExecutiveOrderReferences(body, self, notes).referencedOrders.map((r) => [r.eoNumber, r.relation])
  );
}

// National Archives notes for EO 13771 (2017), as published.
const EO_13771_NOTES =
  'See: EO 12866, September 30, 1993; EO 13777, February 24, 2017 Revoked by: EO 13992, January 20, 2021';

test('"Revoked by EO X" is shown as done to this order, not by it', () => {
  assert.deepEqual(relations('', '13771', EO_13771_NOTES), {
    12866: 'See also',
    13777: 'See also',
    13992: 'Revoked by',
  });
  assert.deepEqual(relations('', '13563', 'Amended by EO 13610; Superseded by EO 14094.'), {
    13610: 'Amended by',
    14094: 'Superseded by',
  });
});

test('a label with no matching badge does not inherit the label before it', () => {
  // EO 13978 was revoked in 2021 and reinstated in 2025: EO 14189 did not revoke it.
  const notes = 'Amends: EO 13934, July 3, 2020 Revoked by: EO 14029, May 14, 2021 Reinstated by: EO 14189, January 29, 2025';
  const refs = extractExecutiveOrderReferences('', '13978', notes).referencedOrders;
  assert.deepEqual(refs.map((r) => [r.eoNumber, r.relation]), [
    ['13934', 'Amends'],
    ['14029', 'Revoked by'],
    ['14189', 'See also'],
  ]);
  assert.equal(refs[2].context, 'Reinstated by: EO 14189, January 29, 2025');
});

test('partial actions are not shown as full ones', () => {
  assert.deepEqual(relations('', '14005', 'Partially revokes: EO 13788, April 18, 2017'), { 13788: 'Revokes in part' });
  assert.deepEqual(relations('', '14324', 'Supersedes: EO 14256, April 2, 2025 (in part) See: EO 14193'), {
    14256: 'See also',
    14193: 'See also',
  });
});

test('a note that says an order amended a later one claims no direction', () => {
  // Published note on EO 13276 (2002); EO 13286 was signed in 2003.
  assert.deepEqual(relations('', '13276', 'Amends: EO 13286, February 28, 2003'), { 13286: 'See also' });
});

test('"as amended by" in the order text is a mention, not an action of this order', () => {
  assert.deepEqual(
    relations('Agencies shall follow Executive Order 12866 of September 30, 1993, as amended by Executive Order 13563.', '14000'),
    { 12866: 'Cites', 13563: 'Cites' }
  );
  assert.deepEqual(relations('Rules issued under Executive Order 12866 are hereby revoked.', '14000'), { 12866: 'Cites' });
});

test('the order text states an action before or after the order it names', () => {
  assert.deepEqual(
    relations(
      'Sec. 3. Revocation. Executive Order 13769 of January 27, 2017 (Protecting the Nation), is hereby revoked. Section 3 of Executive Order 13732 is hereby revoked.',
      '13780'
    ),
    { 13769: 'Revokes', 13732: 'Revokes in part' }
  );
  assert.deepEqual(
    relations('This order supersedes Executive Order 13803 of June 30, 2017 (Reviving the National Space Council), and Executive Order 13906 of February 13, 2020.', '14056'),
    { 13803: 'Supersedes', 13906: 'Supersedes' }
  );
});

test('later orders are separated from the orders this one mentions', () => {
  const { referencedOrders } = extractExecutiveOrderReferences('', '13771', EO_13771_NOTES);
  const { mentioned, later } = splitExecutiveOrderReferences(referencedOrders, '13771');
  assert.deepEqual(mentioned.map((r) => r.eoNumber), ['12866']);
  assert.deepEqual(later.map((r) => r.eoNumber), ['13777', '13992']);
});
