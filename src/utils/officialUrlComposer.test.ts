import test from 'node:test';
import assert from 'node:assert/strict';
import {
  composeExistingCommentsUrl,
  composeOfficialSourceLink,
  composeOpenCommentUrl,
  composeRegulationsDocketUrl,
  composeSubmitCommentUrl,
  parseExecutiveOrderRenditions,
} from './officialUrlComposer';

test('composeSubmitCommentUrl vs composeExistingCommentsUrl cleanly separate leaving a comment from reading existing comments', () => {
  assert.equal(
    composeRegulationsDocketUrl('EPA-HQ-OW-2022-0128', '2040-AG12'),
    'https://www.regulations.gov/docket/EPA-HQ-OW-2022-0128'
  );
  assert.equal(
    composeRegulationsDocketUrl('RM22-7-000'),
    'https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=RM22-7-000'
  );
  assert.equal(
    composeRegulationsDocketUrl(undefined, '2040-AG12'),
    'https://www.regulations.gov/search?filter=2040-AG12'
  );

  // Regulations.gov with documentId: submit -> /commenton/{docId}, existing -> /docket/{docketId}/comments
  const regOpen = {
    docketId: 'EPA-R06-OAR-2026-3301',
    documentId: 'EPA-R06-OAR-2026-3301-0001',
    closesDate: 'Jan 14, 2027',
    commentCount: 412,
    regulationsUrl: 'https://www.regulations.gov/',
  };
  assert.equal(
    composeSubmitCommentUrl(regOpen),
    'https://www.regulations.gov/commenton/EPA-R06-OAR-2026-3301-0001'
  );
  assert.equal(
    composeExistingCommentsUrl(regOpen),
    'https://www.regulations.gov/docket/EPA-R06-OAR-2026-3301/comments'
  );

  // Regulations.gov without documentId: submit -> /docket/{docketId}/document (where Comment button lives), existing -> /comments
  const regDocketOnly = {
    docketId: 'EPA-HQ-OW-2022-0128',
    rin: '2040-AG12',
    closesDate: 'Dec 27, 2026',
    commentCount: 6420,
    regulationsUrl: 'https://www.regulations.gov/',
  };
  assert.equal(
    composeOpenCommentUrl(regDocketOnly),
    'https://www.regulations.gov/docket/EPA-HQ-OW-2022-0128/document'
  );
  assert.equal(
    composeExistingCommentsUrl(regDocketOnly),
    'https://www.regulations.gov/docket/EPA-HQ-OW-2022-0128/comments'
  );

  // FERC docket: submit -> FERC eComment form (QuickComment.aspx) even if regulationsUrl mistakenly stored eLibrary;
  // existing -> FERC eLibrary docket sheet
  const fercOpen = {
    docketId: 'RM22-7-000',
    closesDate: 'Dec 27, 2026',
    commentCount: 6420,
    regulationsUrl:
      'https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=RM22-7-000',
  };
  assert.equal(
    composeSubmitCommentUrl(fercOpen),
    'https://ferconline.ferc.gov/QuickComment.aspx'
  );
  assert.equal(
    composeExistingCommentsUrl(fercOpen),
    'https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=RM22-7-000'
  );
});

test('composeOfficialSourceLink resolves verified working official URLs for federal identifiers', () => {
  assert.equal(
    composeOfficialSourceLink('EPA-HQ-OW-2022-0128')?.url,
    'https://www.regulations.gov/docket/EPA-HQ-OW-2022-0128'
  );
  assert.equal(
    composeOfficialSourceLink('RM22-7-000')?.url,
    'https://elibrary.ferc.gov/eLibrary/docketsheet?docket_number=RM22-7-000'
  );
  assert.equal(
    composeOfficialSourceLink('2040-AG12')?.url,
    'https://www.federalregister.gov/documents/search?conditions%5Bregulation_id_number%5D=2040-AG12'
  );
  assert.equal(
    composeOfficialSourceLink('89 FR 40198')?.url,
    'https://www.federalregister.gov/citation/89-FR-40198'
  );
  assert.equal(
    composeOfficialSourceLink('2023-20219')?.url,
    'https://www.federalregister.gov/d/2023-20219'
  );
  assert.equal(
    composeOfficialSourceLink('H.R. 4182')?.url,
    'https://www.congress.gov/bill/119th-congress/house-bill/4182'
  );
  assert.equal(
    composeOfficialSourceLink('119-hr-4182')?.url,
    'https://www.congress.gov/bill/119th-congress/house-bill/4182'
  );
  assert.equal(
    composeOfficialSourceLink('101st Cong. S. 5')?.url,
    'https://www.congress.gov/bill/101st-congress/senate-bill/5'
  );
  assert.equal(
    composeOfficialSourceLink('CRS-R48211')?.url,
    'https://www.congress.gov/crs-product/R48211'
  );
  // Public Law >= 104th Congress uses GovInfo HTML link service; < 104th uses Congress.gov list (avoids GovInfo 400)
  assert.equal(
    composeOfficialSourceLink('Public Law 119-84')?.url,
    'https://www.govinfo.gov/link/plaw/119/public/84?link-type=html'
  );
  assert.equal(
    composeOfficialSourceLink('116-286', 'Public Law Key')?.url,
    'https://www.govinfo.gov/link/plaw/116/public/286?link-type=html'
  );
  assert.equal(
    composeOfficialSourceLink('95-272', 'Public Law Key')?.url,
    'https://www.congress.gov/public-laws/95th-congress'
  );
  // U.S. Code numeric section uses GovInfo HTML link service; non-numeric ("note") uses Cornell title page
  assert.equal(
    composeOfficialSourceLink('42 U.S.C. § 7401')?.url,
    'https://www.govinfo.gov/link/uscode/42/7401?link-type=html'
  );
  assert.equal(
    composeOfficialSourceLink('5 U.S.C. § 706 (APA)')?.url,
    'https://www.govinfo.gov/link/uscode/5/706?link-type=html'
  );
  assert.equal(
    composeOfficialSourceLink('48 U.S.C. § note')?.url,
    'https://www.law.cornell.edu/uscode/text/48'
  );
  assert.equal(
    composeOfficialSourceLink('69 Stat. 322')?.url,
    'https://www.govinfo.gov/link/statute/69/322'
  );
  assert.equal(
    composeOfficialSourceLink('18 CFR Part 50')?.url,
    'https://www.ecfr.gov/current/title-18/part-50'
  );
  assert.equal(
    composeOfficialSourceLink('S000148')?.url,
    'https://bioguide.congress.gov/search/bio/S000148'
  );
  // FEC uses filtered browse search (auto-selects exact match and never returns a 404 page)
  assert.equal(
    composeOfficialSourceLink('C00000935')?.url,
    'https://www.fec.gov/data/committees/?q=C00000935'
  );
  assert.equal(
    composeOfficialSourceLink('S4OH00219')?.url,
    'https://www.fec.gov/data/candidates/?q=S4OH00219'
  );
  assert.equal(
    composeOfficialSourceLink('0000320193', 'SEC EDGAR CIK')?.url,
    'https://www.sec.gov/edgar/browse/?CIK=0000320193'
  );
  assert.equal(
    composeOfficialSourceLink('74-2891044', 'IRS EIN')?.url,
    'https://projects.propublica.org/nonprofits/search?q=74-2891044'
  );
  // SAM.gov UEI requires explicit UEI/SAM hint or sam: prefix and uses keywordTags
  assert.equal(
    composeOfficialSourceLink('sam:VLY4DQXEQAG8')?.url,
    'https://sam.gov/search/?index=ei&page=1&sort=-relevance&sfm%5BsimpleSearch%5D%5BkeywordRadio%5D=ALL&sfm%5BsimpleSearch%5D%5BkeywordTags%5D%5B0%5D%5Bkey%5D=VLY4DQXEQAG8&sfm%5BsimpleSearch%5D%5BkeywordTags%5D%5B0%5D%5Bvalue%5D=VLY4DQXEQAG8'
  );
  assert.equal(
    composeOfficialSourceLink('K8M2N9P4Q7R1', 'SAM.gov UEI')?.sourceName,
    'SAM.gov'
  );
  assert.equal(
    composeOfficialSourceLink('VLY4DQXEQAG8', 'Record Key'),
    null
  );
  assert.equal(
    composeOfficialSourceLink('1497821034', 'Primary CMS NPI')?.url,
    'https://npiregistry.cms.hhs.gov/provider-view/1497821034'
  );
  assert.equal(
    composeOfficialSourceLink('Apex Energy Corp v. EPA')?.url,
    'https://www.courtlistener.com/?q=Apex%20Energy%20Corp%20v.%20EPA'
  );
  assert.equal(
    composeOfficialSourceLink('EO 14443')?.url,
    'https://www.federalregister.gov/executive-order/14443'
  );
  assert.equal(
    composeOfficialSourceLink('Executive Order 12866')?.url,
    'https://www.federalregister.gov/executive-order/12866'
  );
  assert.equal(composeOfficialSourceLink('N/A'), null);
});

test('parseExecutiveOrderRenditions extracts canonical Federal Register & GovInfo links with safe fallbacks', () => {
  const fullJson = JSON.stringify({
    html_url:
      'https://www.federalregister.gov/documents/2026/12/16/2026-25680/establishing-the-national-compact-to-defeat-violent-crime',
    pdf_url:
      'https://www.govinfo.gov/content/pkg/FR-2026-12-16/pdf/2026-25680.pdf',
  });
  assert.deepEqual(
    parseExecutiveOrderRenditions(fullJson, '2026-25680', '14443'),
    {
      htmlUrl:
        'https://www.federalregister.gov/documents/2026/12/16/2026-25680/establishing-the-national-compact-to-defeat-violent-crime',
      pdfUrl:
        'https://www.govinfo.gov/content/pkg/FR-2026-12-16/pdf/2026-25680.pdf',
    }
  );

  // Fallback to permanent FR /d/{docNum} when renditions JSON is missing or untrusted
  assert.deepEqual(
    parseExecutiveOrderRenditions(
      JSON.stringify({ html_url: 'https://evil.example.com/phish' }),
      '2026-25680',
      '14443'
    ),
    {
      htmlUrl: 'https://www.federalregister.gov/d/2026-25680',
      pdfUrl: undefined,
    }
  );

  // Fallback to canonical /executive-order/{eoNum} when only EO number is present (never broken search query)
  assert.deepEqual(parseExecutiveOrderRenditions(null, '', '14443'), {
    htmlUrl: 'https://www.federalregister.gov/executive-order/14443',
    pdfUrl: undefined,
  });
});

test('composeFccProceedingUrl, composeFccFilingUrl, composeCongressBillUrl, and nomination links resolve official destinations', async () => {
  const {
    composeCongressBillUrl,
    composeFccFilingUrl,
    composeFccProceedingUrl,
  } = await import('./officialUrlComposer');

  assert.equal(
    composeFccProceedingUrl('24-30'),
    'https://www.fcc.gov/ecfs/search/search-filings/results?q=(proceedings.name:(%2224-30%22))'
  );
  assert.equal(
    composeOfficialSourceLink('24-30', 'Proceeding')?.url,
    'https://www.fcc.gov/ecfs/search/search-filings/results?q=(proceedings.name:(%2224-30%22))'
  );
  assert.equal(
    composeFccFilingUrl('1011223344'),
    'https://www.fcc.gov/ecfs/filing/1011223344'
  );
  assert.equal(
    composeCongressBillUrl('119-hr-8883', '119')?.url,
    'https://www.congress.gov/bill/119th-congress/house-bill/8883'
  );
  assert.equal(
    composeOfficialSourceLink('H.R. 8883, Test Act', 'Bill 119')?.url,
    'https://www.congress.gov/bill/119th-congress/house-bill/8883'
  );
  assert.equal(
    composeOfficialSourceLink('111-pn-220', 'nomination')?.url,
    'https://www.congress.gov/nomination/111th-congress/220'
  );
  assert.equal(
    composeOfficialSourceLink('119-pn-24-6', 'nomination')?.url,
    'https://www.congress.gov/nomination/119th-congress/24'
  );
  assert.equal(
    composeOfficialSourceLink('Presidential Nomination PN24-6 (119th Congress)', 'nomination')?.url,
    'https://www.congress.gov/nomination/119th-congress/24'
  );
  // Short and long GAO report IDs must both resolve to GAO.gov
  assert.equal(
    composeOfficialSourceLink('GAO-21-24', 'gaoReport')?.url,
    'https://www.gao.gov/products/gao-21-24'
  );
  assert.equal(
    composeOfficialSourceLink('GAO-20-27', 'gaoReport')?.url,
    'https://www.gao.gov/products/gao-20-27'
  );
  assert.equal(
    composeOfficialSourceLink('GAO-19-75')?.url,
    'https://www.gao.gov/products/gao-19-75'
  );
  assert.equal(
    composeOfficialSourceLink('GAO-26-107952')?.url,
    'https://www.gao.gov/products/gao-26-107952'
  );
});

test('guards 5-digit ZIP URLs with explicit ZIP context and supports GovInfo CHRG/CRPT packages', () => {
  // Bare 5-digit numbers (such as LDA lobbyist IDs) must NEVER become Census ZIP links
  assert.equal(composeOfficialSourceLink('12345'), null);
  assert.equal(composeOfficialSourceLink('12345', 'LDA Lobbyist ID'), null);
  assert.equal(composeOfficialSourceLink('43215', 'Record ID'), null);

  // Explicit ZIP prefix or ZIP column label DOES compose a Census ZIP profile link
  assert.equal(
    composeOfficialSourceLink('ZIP 43215')?.url,
    'https://data.census.gov/profile/ZCTA5_43215?g=860XX00US43215'
  );
  assert.equal(
    composeOfficialSourceLink('43215', 'ZIP Code')?.url,
    'https://data.census.gov/profile/ZCTA5_43215?g=860XX00US43215'
  );

  // GovInfo hearing & committee report package IDs compose verified details URLs
  assert.equal(
    composeOfficialSourceLink('CHRG-119hhrg58123')?.url,
    'https://www.govinfo.gov/app/details/CHRG-119hhrg58123'
  );
  assert.equal(
    composeOfficialSourceLink('CRPT-119hrpt412')?.url,
    'https://www.govinfo.gov/app/details/CRPT-119hrpt412'
  );
});


