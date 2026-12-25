import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NAME_NOT_SHOWN, shownFilerName } from './organizationNames.ts';

describe('shownFilerName', () => {
  it('shows companies, campaigns and governments', () => {
    for (const name of ['Lumen', 'AT&T Services', 'SHLB Coalition', 'Alaska Power & Telephone Company', 'Public Knowledge', 'Council Bluffs Community Schools', 'Club for Growth', 'State of Maine', '']) {
      assert.equal(shownFilerName(name), name);
    }
  });

  it('leaves out names that could be a private person', () => {
    for (const name of ['Jane Sample', 'Mary-Ann Q. Example', 'John Doe, President']) assert.equal(shownFilerName(name), NAME_NOT_SHOWN);
  });
});
