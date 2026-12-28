import assert from 'node:assert/strict';
import test from 'node:test';
import { connectionDetail } from './connectionDetail.ts';

test('the note on a connection reads as words, and codes that say nothing are left out', () => {
  const cases: [string | null, string | null][] = [
    ['tax_year=2024;total_cash_usd=9000;grant_count=1;filing_id=202543189349305969', '$9,000 in tax year 2024'],
    ['tax_year=2021;total_cash_usd=218432;grant_count=3;filing_id=1', '$218,432 in tax year 2021, 3 grants'],
    ['payer_domain=fec_committee;source_cycle=2026;total_usd=1111377.64;tx_count=20', '$1,111,378 in the 2026 election cycle, 20 payments'],
    ['filing_year=2026;dedup_basis=x;selected_filings=124;activities=160;dedup_spend_usd=8240000.00;issues=AGR,BUD', '124 lobbying filings in 2026 reporting $8,240,000 in all'],
    ['year=2020;comment_count=2;docket_count=1;match=exact_name+state;rins=1557-AE34', '2 comments in 2020'],
    ['state=CO;year=2017;filings=18', '18 filings in 2017, CO'],
    ['5% OR GREATER DIRECT OWNERSHIP INTEREST;pct=33.00', '33% owned'],
    ['5% OR GREATER INDIRECT OWNERSHIP INTEREST;pct=100.00;flags=HOLDING|CHAIN_HOME_OFFICE', '100% owned'],
    ['{"fraction_owned":0.567251}', '56.7% owned'],
    ['{"documents":"REGULATORY_FILING","sources":"FULLY_CORROBORATED"}', null],
    ['schedule=A;owner_type=DE;code=E;range=>=75%;control=true', '75% or more owned'],
    ['schedule=A;code=A;range=5%-10%;control=true|schedule=A;code=E;range=>=75%;control=true', null],
    ['role=custodian;series=S000007547|role=custodian;series=S000007549', 'Custodian'],
    ['degree_levels=jd;degree_details=J.D.;degree_year=1954', 'J.D., 1954'],
    ['chow_type=CH;provider_type=snf;ccn=015331', 'Nursing home'],
    ['part=II;kind=related_organization;section=501(c)(3)', null],
    ['title (inferred) Ranking Member; rank 1', 'Ranking Member'],
    ['rank 14', null],
    ['Chief Executive Officer', 'Chief Executive Officer'],
    ['Attorney Advisor ; ; Senate Finance Committee', 'Attorney Advisor; Senate Finance Committee'],
    ['CHIEF FINANCIAL OFFICER [NA]', 'Chief Financial Officer, a political appointment to a senior staff job'],
    ['UNITED STATES MARSHAL, MASSACHUSETTS [PAS]', 'United States Marshal, Massachusetts, a post that needs Senate confirmation'],
    // Real rows, whose values hold semicolons or stop inside a word.
    [
      'conviction_summary=Federal convictions: three counts of honest services wire fraud; one count of paying a gratuity to a public official; and one count of conspiracy to commit hone',
      'Federal convictions: three counts of honest services wire fraud; one count of paying a gratuity to a public official; and one count of conspiracy to commit…',
    ],
    [
      'conviction_summary=On or about January 29, 2009, Hanson made false or misleading statements to the U.S. Government in the course of an investigation. Specifically, in relation to ',
      'On or about January 29, 2009, Hanson made false or misleading statements to the U.S. Government in the course of an investigation. Specifically, in relation to…',
    ],
    [
      'conviction_summary=Federal convictions: three counts of honest services wire fraud; one count of paying a gratuity to a public official; and one count of conspiracy to commit honest services fraud.',
      'Federal convictions: three counts of honest services wire fraud; one count of paying a gratuity to a public official; and one count of conspiracy to commit honest services fraud.',
    ],
    ['conviction_summary=Violation of one count of 18 USC 1341; sentenced to two years of probation', 'Violation of one count of 18 USC 1341; sentenced to two years of probation'],
    ['jurisdiction=CA-FED;role=in_house_lobbyist;position=President', 'Registered with the Government of Canada'],
    ['jurisdiction=CA-FED;role=consultant_lobbyist;former_poh:Director, Space Division / Industry, Science and Technology Canada', 'Registered with the Government of Canada, formerly Director, Space Division / Industry, Science and Technology Canada'],
    ['role=custodian;;', 'Custodian'],
    ['  ', null],
    [null, null],
  ];
  for (const [raw, words] of cases) assert.equal(connectionDetail(raw), words, String(raw));
});
