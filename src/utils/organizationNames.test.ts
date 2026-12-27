import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NAME_NOT_SHOWN, isOrganizationParty, shownFilerName } from './organizationNames.ts';

// Every person's name here is made up.
describe('shownFilerName', () => {
  it('shows companies, campaigns and governments', () => {
    for (const name of [
      'Lumen', 'AT&T', 'T-Mobile', 'Amazon.com', 'AT&T Services', 'SHLB Coalition', 'Alaska Power & Telephone Company', 'Public Knowledge',
      'Council Bluffs Community Schools', 'Club for Growth', 'State of Maine', 'Acme Towers, LLC', 'The Center for Rural Phones, Inc.',
      'City of Springfield, Massachusetts', 'National Association of Broadcasters (NAB)', 'Teamsters Union, Local 12', '',
      'CenturyLink', 'USTelecom', 'Maryland', 'Ericsson', 'City of Albert Lea', 'Springfield County Superintendent of Schools', 'NCTA – The Internet & Television Association', 'CenturyLink of Florida, Inc.', 'Funds For Learning, LLC',
      'Cellco Partnership d/b/a Verizon Wireless', 'Ohio 988 Fee Report', 'St. Joseph County Schools', 'George Example University', 'John Example Photography, LLC',
    ]) assert.equal(shownFilerName(name), name);
  });

  it('leaves out names that could be a private person', () => {
    for (const name of [
      'Jane Sample', 'Mary-Ann Q. Example', 'John Doe, President', 'JaneSample', 'jane.sample', 'jane@example.com', 'janesample85',
      'Jane Sample 3rd', 'Jane Sample, 12 Main Street', 'Jane Power', 'Jane A. Church', 'Jane Sample, Consumer', 'Jane Sample Amateur Radio',
      'Jane', 'janesample', 'ezrasample', 'Springfield County Comptroller Pat Sample', 'Janesample', 'J.Sample', 'J.Q.Sample', 'JSample', 'Jane Power Sample', 'Town Council Member Pat Sample', 'The Law Office of Jane Sample',
    ]) assert.equal(shownFilerName(name), NAME_NOT_SHOWN, name);
  });

  it('leaves out couples', () => {
    for (const name of ['John & Jane Sample', 'John Sample & Jane Example', 'John&Jane Sample', 'John&Jane', 'J & J Sample', 'John & Jane Church', 'John & Jane Sample Family Trust']) {
      assert.equal(shownFilerName(name), NAME_NOT_SHOWN, name);
    }
  });

  it('leaves out a person named with an employer, a town or a cause', () => {
    for (const name of [
      'Jane Sample of Ohio', 'Jane Sample for the public', 'Jane the Example', 'Jane Sample for Acme Wireless', 'Jane Sample, Acme Wireless, LLC',
      'Jane Sample - Springfield School District', 'Acme Wireless (Jane Sample)', 'Acme Wireless, Jane Sample',
      'Jane Sample Acme County Schools', 'Jane Sample Acme Drone LLC', 'Ezra Sample Acme Media', 'SAMPLE JANE Public Services District', 'Jane Sample and Acme Community Schools', 'Jane Sample d/b/a Acme Wireless',
      'STATE OF MAINE V. PAT SAMPLE',
    ]) assert.equal(shownFilerName(name), NAME_NOT_SHOWN, name);
  });
});

describe('isOrganizationParty', () => {
  it('names organizations in court cases and comments, and no person beside them', () => {
    for (const name of ['Natural Resources Defense Council, Inc.', 'Department of Health and Human Services', 'United States of America', 'U.S. Department of Labor, et al.', 'Southern Example Law Center',
      'Kansas, State of', 'Centers for Medicare & Medicaid Services', 'Chamber of Commerce of the United States of America', 'Bureau of Alcohol, Tobacco, Firearms and Explosives',
      'American Federation of Government Employees, AFL-CIO', 'Executive Office for Immigration Review', 'Office of the Comptroller of the Currency', 'Mayor and City Council of Baltimore',
      'Grand Canyon Trust', 'Springfield Chamber of Commerce', 'People of the State of California', 'Interior Board of Land Appeals', 'Bureau of Land Management, The', 'Prime Healthcare Services - Shasta, LLC',
      'AMALGAMATED TRANSIT UNION, LOCAL 256', 'Dept of Health & Human Services', 'Trinity Lutheran Church', 'Pipeline Safety Trust', 'Merit Systems Protection Board', "Air Line Pilots Association, Int'l", 'Air-Conditioning, Heating, and Refrigeration Institute (AHRI)',
    ]) {
      assert.ok(isOrganizationParty(name), name);
    }
    for (const name of ['Jane Church', 'Zed Church', 'Zed Chamber', 'United States of America ex rel Zelda Q. Sample', 'Example Market, Inc. d/b/a Corner Mart (a/k/a Zelda Sample)', 'Trust Reviewer Zelda Sample', 'United States ex. rel. Zelda Sample', 'Zed Sample Trust', 'Sample, Zed', 'John & Jane Sample', 'Jane Sample, Acme School District', 'Jane Sample of the City of Springfield']) assert.ok(!isOrganizationParty(name), name);
  });
});
