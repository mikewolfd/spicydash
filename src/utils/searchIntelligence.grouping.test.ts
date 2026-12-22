import assert from 'node:assert/strict';
import test from 'node:test';
import type { LiveSearchMatch } from '../types/entities.ts';
import { rankAndDedupeSearchMatches } from './searchIntelligence.ts';

test('P5 ranks Supreme Court and Georgetown University #1 and groups same-name SAM.gov registrations', () => {
  const scMatches: LiveSearchMatch[] = [
    {
      key: 'Supreme Court',
      archetype: 'atlas-concept',
      archetypeLabel: 'Policy topic',
      engineGroup: 'legal-policy',
      title: 'Supreme Court',
      subtitle: 'CRS Legislative Subject Terms',
      catalog: 'refspec',
    },
    {
      key: 'org:ohio',
      archetype: 'corporate-family',
      archetypeLabel: 'SAM.gov registrant',
      engineGroup: 'organizations',
      title: 'Supreme Court of Ohio',
      subtitle: 'UEI RKBVM1DEMS69 · OH · 1 linked record',
      catalog: 'spicyentities',
    },
    {
      key: 'org:6c6ab6a741ef4ab8',
      archetype: 'court',
      archetypeLabel: 'Court',
      engineGroup: 'organizations',
      title: 'Supreme Court of the United States',
      subtitle: 'Short name “Supreme Court” · 141 linked records',
      catalog: 'spicyentities',
    },
  ];
  const rankedSc = rankAndDedupeSearchMatches('supreme court', scMatches);
  assert.equal(rankedSc[0].key, 'org:6c6ab6a741ef4ab8');
  assert.equal(rankedSc[0].archetype, 'court');

  const guMatches: LiveSearchMatch[] = [
    {
      key: 'org:sam1',
      archetype: 'corporate-family',
      archetypeLabel: 'SAM.gov registrant',
      engineGroup: 'organizations',
      title: 'Georgetown University',
      subtitle: 'Federal contractor (SAM.gov) · UEI TF2CMKY1HMX9 · DC · 1 linked record',
      catalog: 'spicyentities',
    },
    {
      key: 'org:sam2',
      archetype: 'corporate-family',
      archetypeLabel: 'SAM.gov registrant',
      engineGroup: 'organizations',
      title: 'Georgetown University',
      subtitle: 'Federal contractor (SAM.gov) · UEI ZJEJMZ7MZ1F7 · DC · No linked public records found',
      catalog: 'spicyentities',
    },
    {
      key: 'org:sam3',
      archetype: 'corporate-family',
      archetypeLabel: 'SAM.gov registrant',
      engineGroup: 'organizations',
      title: 'Georgetown University',
      subtitle: 'Federal contractor (SAM.gov) · UEI HYNALLQ5HNL4 · DC · No linked public records found',
      catalog: 'spicyentities',
    },
    {
      key: 'org:d96dad9ec8acc521',
      archetype: 'hospital-research',
      archetypeLabel: 'College or university',
      engineGroup: 'organizations',
      title: 'Georgetown University',
      subtitle: 'EIN 530196603 · DC · 82 linked records',
      catalog: 'spicyentities',
    },
  ];
  const rankedGu = rankAndDedupeSearchMatches('georgetown university', guMatches);
  assert.equal(rankedGu.length, 1);
  assert.equal(rankedGu[0].key, 'org:d96dad9ec8acc521');
  assert.equal(rankedGu[0].archetype, 'hospital-research');
  assert.equal(rankedGu[0].groupedSamRegistrations?.length, 3);
  assert.match(rankedGu[0].subtitle, /\+3 SAM\.gov registrations/);
});
