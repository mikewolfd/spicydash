import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, uninstallTestDom } from '../test/domSetup';
import {
  makeWidgetParamPrefix,
  preserveWidgetParamsOnHash,
  readHashQueryParams,
  useUrlWidgetParam,
  writeHashQueryParams,
} from './useUrlWidgetParams';

describe('widget parameter names (M3)', () => {
  it('keeps short table ids readable', () => {
    assert.equal(makeWidgetParamPrefix('agency-oira-rules', 'tb'), 'tb_agency_oira_rules_');
    assert.equal(makeWidgetParamPrefix('agency-eo-orders', 'tb'), 'tb_agency_eo_orders_');
  });

  it('gives different prefixes to ids that share their first 20 characters', () => {
    const cards = makeWidgetParamPrefix('provider-open-payments', 'tb');
    const table = makeWidgetParamPrefix('provider-open-payments-table', 'tb');
    assert.equal('provider-open-payments'.slice(0, 20), 'provider-open-payments-table'.slice(0, 20));
    assert.notEqual(cards, table);
    assert.equal(makeWidgetParamPrefix('provider-open-payments', 'tb'), cards);
    assert.ok(cards.length <= 'tb_'.length + 20 + 1 + 5 + 1);
  });

  it('preserves tb_* and tr_* params when route state updates in place', () => {
    const prev =
      '#/entity/federal-agency/DOD?role=committee&tb_agency_oira_rules_s=date&tb_agency_oira_rules_d=asc&tr_t=trace&tr_to=Boeing';
    const next = '#/entity/federal-agency/DOD?role=all';
    const params = readHashQueryParams(preserveWidgetParamsOnHash(next, prev));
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

describe('useUrlWidgetParam', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  function FilterBox({ paramKey }: { paramKey: string }) {
    const [value, setValue] = useUrlWidgetParam(paramKey, '');
    return (
      <input aria-label="Filter" value={value} onChange={(e) => setValue(e.target.value)} />
    );
  }

  async function readBox(): Promise<string> {
    const { screen } = await import('@testing-library/react');
    return (screen.getByLabelText('Filter') as HTMLInputElement).value;
  }

  it('writes the value to the address and reads it back after a reload', async () => {
    const { render, fireEvent, screen, cleanup } = await import('@testing-library/react');
    window.location.hash = '#/dashboard/federal-budget?q=debt';
    render(<FilterBox paramKey="tb_awards_f" />);
    fireEvent.change(screen.getByLabelText('Filter'), { target: { value: 'navy' } });

    assert.equal(window.location.hash, '#/dashboard/federal-budget?q=debt&tb_awards_f=navy');

    cleanup();
    render(<FilterBox paramKey="tb_awards_f" />);
    assert.equal(await readBox(), 'navy');
  });

  it('follows Back, including to an entry that has no value', async () => {
    const { render, act } = await import('@testing-library/react');
    window.location.hash = '#/dashboard/federal-budget?tb_awards_f=navy';
    render(<FilterBox paramKey="tb_awards_f" />);
    assert.equal(await readBox(), 'navy');

    await act(async () => {
      window.history.replaceState(null, '', '#/dashboard/federal-budget');
      window.dispatchEvent(new Event('popstate'));
    });
    assert.equal(await readBox(), '');
  });

  it('reads the new value when the same component is reused for another table', async () => {
    const { render } = await import('@testing-library/react');
    window.location.hash = '#/dashboard/federal-budget?tb_awards_f=navy&tb_leases_f=ohio';
    const { rerender } = render(<FilterBox paramKey="tb_awards_f" />);
    rerender(<FilterBox paramKey="tb_leases_f" />);
    assert.equal(await readBox(), 'ohio');
  });

  it('removes a parameter when its value is cleared', () => {
    window.location.hash = '#/search?q=epa&tr_f=EPA';
    writeHashQueryParams({ tr_f: null });
    assert.equal(window.location.hash, '#/search?q=epa');
  });
});
