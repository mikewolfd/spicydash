import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  makeWidgetParamPrefix,
  preserveWidgetParamsOnHash,
  readHashQueryParams,
} from '../hooks/useUrlWidgetParams.ts';

describe('useUrlWidgetParams (M3)', () => {
  it('builds short collision-free prefixes for distinct tables', () => {
    const a = makeWidgetParamPrefix('agency-oira-rules', 'tb');
    const b = makeWidgetParamPrefix('agency-eo-orders', 'tb');
    assert.ok(a.startsWith('tb_'));
    assert.ok(b.startsWith('tb_'));
    assert.notEqual(a, b);
    assert.ok(a.endsWith('_'));
  });

  it('preserves tb_* and tr_* params when route state updates in place', () => {
    const prev =
      '#/entity/federal-agency/DOD?role=committee&tb_agency_oira_rules_s=date&tb_agency_oira_rules_d=asc&tr_t=trace&tr_to=Boeing';
    const next = '#/entity/federal-agency/DOD?role=all';
    const merged = preserveWidgetParamsOnHash(next, prev);
    const params = readHashQueryParams(merged);
    assert.equal(params.get('role'), 'all');
    assert.equal(params.get('tb_agency_oira_rules_s'), 'date');
    assert.equal(params.get('tb_agency_oira_rules_d'), 'asc');
    assert.equal(params.get('tr_t'), 'trace');
    assert.equal(params.get('tr_to'), 'Boeing');
  });

  it('leaves next hash untouched when no widget params exist', () => {
    assert.equal(
      preserveWidgetParamsOnHash('#/search?q=pfizer', '#/search?q=epa'),
      '#/search?q=pfizer'
    );
  });
});
