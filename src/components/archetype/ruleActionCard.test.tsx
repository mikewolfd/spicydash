import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import { installTestDom, uninstallTestDom } from '../../test/domSetup.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';
import { DossierLead } from './DossierLead.tsx';
import { DossierStatsStrip } from './DossierStatsStrip.tsx';
import { RuleActionCard } from './RuleActionCard.tsx';
import { RuleLegalPostureBanner } from './RuleLegalPostureBanner.tsx';

const spec = ALL_ARCHETYPES.find((a) => a.id === 'federal-rule')!;

before(() => {
  installTestDom();
});

after(() => {
  uninstallTestDom();
});

afterEach(async () => {
  const { cleanup } = await import('@testing-library/react');
  cleanup();
});

describe('federal rule posture banner, action card, and primary comment CTA', () => {
  it('renders RuleLegalPostureBanner with alert role for repeal warnings and links', async () => {
    const { render, screen } = await import('@testing-library/react');
    render(
      <RuleLegalPostureBanner
        banner={{
          tone: 'err',
          badgeLabel: 'Later repeal or change',
          heading: 'Warning: later rulemaking repeals this rule',
          message: 'Later actions recorded: 2025-21792.',
          links: [{ label: 'Check 42 CFR Part 483 on eCFR.gov', href: 'https://www.ecfr.gov/current/title-42/part-483' }],
        }}
      />
    );
    assert.ok(screen.getByRole('alert'));
    assert.match(screen.getByRole('alert').textContent ?? '', /2025-21792/);
    assert.equal(screen.getByRole('link', { name: /Check 42 CFR Part 483/ }).getAttribute('href'), 'https://www.ecfr.gov/current/title-42/part-483');
  });

  it('renders RuleActionCard with state filter, phased compliance dates, and Comment ID links', async () => {
    const { fireEvent, render, screen } = await import('@testing-library/react');
    render(
      <RuleActionCard
        card={{
          rin: '0938-AV40',
          documentNumber: '2025-06008',
          frCitation: '90 FR 15000',
          docketId: 'CMS-2024-0345',
          postureLabel: 'Check current status',
          postureTone: 'info',
          effectiveDate: '2025-06-14',
          commentCloseDate: '2026-02-02',
          commentPeriodOpen: true,
          phasedComplianceDates: [
            { label: 'Effective date', date: '2025-06-14' },
            { label: 'Phase-in date', date: '2026-01-01' },
          ],
          ecfrUrl: 'https://www.ecfr.gov/current/title-42/part-422',
          regulationsUrl: 'https://www.regulations.gov/docket/CMS-2024-0345',
          totalComments: 1200,
          commenters: [
            {
              organization: 'California Hospital Association',
              commentId: 'CMS-2024-0345-1',
              postedDate: '2025-01-10',
              url: 'https://www.regulations.gov/comment/CMS-2024-0345-1',
              state: 'CA',
            },
            {
              organization: 'Texas Hospital Association',
              commentId: 'CMS-2024-0345-2',
              postedDate: '2025-01-11',
              url: 'https://www.regulations.gov/comment/CMS-2024-0345-2',
              state: 'TX',
            },
          ],
          stateOptions: ['CA', 'TX'],
          caveat: 'Organizations and exact Comment IDs only.',
        }}
      />
    );
    assert.ok(screen.getByText('California Hospital Association'));
    assert.ok(screen.getByText('Texas Hospital Association'));
    fireEvent.change(screen.getByLabelText('Filter organizational commenters by state'), { target: { value: 'CA' } });
    assert.ok(screen.getByText('California Hospital Association'));
    assert.ok(screen.queryByText('Texas Hospital Association') === null);
  });

  it('promotes open Regulations.gov comment CTA and suppresses Ask AI who commented when inline comments exist', async () => {
    const { render, screen } = await import('@testing-library/react');
    const dossier: LiveArchetypeDossier = {
      key: '2025-21792',
      archetype: 'federal-rule',
      archetypeLabel: spec.label,
      engineGroup: spec.engineGroup,
      title: 'Staffing Repeal IFR',
      subtitle: 'CMS · Document 2025-21792',
      catalogSources: ['spicygov'],
      servingTable: 'federal_register_documents',
      rollupMode: 'legal',
      supportsParentRollup: false,
      conflictCount: 0,
      plainSummary: 'This is an interim final rule from CMS.',
      whyItMatters: '',
      identifiers: [{ label: 'Document number', value: '2025-21792', system: 'federal_register' }],
      externalLinks: [
        { label: 'Submit comment on Regulations.gov', url: 'https://www.regulations.gov/docket/CMS-2025-0412', primary: true },
        { label: 'Read the full text in the Federal Register', url: 'https://www.federalregister.gov/d/2025-21792' },
      ],
      stats: [],
      relationships: [],
      tables: [
        {
          id: 'rule-commenters',
          title: 'Public comments and top organizational commenters',
          subtitle: 'Deduplicated organizational commenters.',
          sourceTable: 'comments',
          columns: [{ key: 'organization', label: 'Organization' }],
          rows: [{ id: 'c1', cells: { organization: 'AHA' } }],
        },
      ],
      ddkTables: [],
    };
    render(
      <DossierLead
        archetype="federal-rule"
        dossier={dossier}
        primaryJumpTargetId="rule-commenters"
        primaryJumpLabel="View comments"
      />
    );
    const commentLink = screen.getByRole('link', { name: /Submit comment on Regulations\.gov/ });
    assert.match(commentLink.className, /\bbg-accent\b/);
    const jumpBtn = screen.getByRole('button', { name: 'View comments' });
    assert.doesNotMatch(jumpBtn.className, /\bbg-accent\b/);
    assert.ok(screen.queryByRole('button', { name: /Ask AI who commented/ }) === null);
  });

  it('preserves "Not in 2024 log" and "0 (2024 only)" inside DossierStatsStrip', async () => {
    const { render, screen } = await import('@testing-library/react');
    const dossier: LiveArchetypeDossier = {
      key: '0938-AV74',
      archetype: 'federal-rule',
      archetypeLabel: spec.label,
      engineGroup: spec.engineGroup,
      title: 'GUARD Model',
      subtitle: 'CMS',
      catalogSources: ['spicygov'],
      servingTable: 'oira_reviews',
      rollupMode: 'legal',
      supportsParentRollup: false,
      conflictCount: 0,
      plainSummary: '',
      whyItMatters: '',
      identifiers: [],
      stats: [
        {
          label: 'Meetings with outside groups',
          value: 'Not in 2024 log',
          coverage: { state: 'not_covered', reason: 'outside', coveredRange: '2024' },
          plainNote: 'Meeting log covers 2024 only.',
          stafferNote: 'oira_meetings by rin.',
        },
        {
          label: 'Prior meetings',
          value: '0 (2024 only)',
          coverage: { state: 'confirmed_empty', reason: 'none' },
          plainNote: 'Zero in 2024.',
          stafferNote: 'oira_meetings by rin.',
        },
      ],
      relationships: [],
      tables: [],
      ddkTables: [],
    };
    render(<DossierStatsStrip dossier={dossier} onJumpToRelationships={() => undefined} />);
    assert.ok(screen.getByText('Not in 2024 log'));
    assert.ok(screen.getByText('0 (2024 only)'));
    assert.ok(screen.queryByText('Not covered') === null);
  });
});
