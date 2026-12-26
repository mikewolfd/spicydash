import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../../test/domSetup';
import type { RecordList } from '../../types/recordLists';
import { forgetSiteFiles } from '../../utils/siteData';
import type { PageSearchProps } from '../PageToolbar';
import { RecordTypeView } from './RecordTypeView';

const SEARCH: PageSearchProps = {
  queryInput: '', onQueryChange: () => undefined, onSubmitSearch: () => undefined, onOpenInsight: () => undefined,
  onOpenTopic: () => undefined, onOpenArchetype: () => undefined, insights: [], topics: [],
};
const LIST: RecordList = {
  order: 'Newest first',
  records: Array.from({ length: 30 }, (_, i) => ({ key: `gao-26-${i}`, title: i === 29 ? 'Farm loans' : `Report ${i}`, detail: `GAO-26-${i}` })),
  total: 57_000,
};

async function openType(response: () => Response) {
  globalThis.fetch = (async () => response()) as typeof fetch;
  const { render, screen, waitFor } = await import('@testing-library/react');
  render(<RecordTypeView archetype="gao-report" onGoHome={() => undefined} {...SEARCH} />);
  await waitFor(() => assert.ok(screen.getByLabelText(/Find one by name/)));
  return screen;
}

describe('the page of a record type', () => {
  beforeEach(() => {
    installTestDom();
    forgetSiteFiles();
  });
  afterEach(uninstallTestDom);

  it('says how much it lists, and finds a record by a word that is further down', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const screen = await openType(() => mockJsonResponse(LIST));
    assert.ok(screen.getByText('30 of 57,000 GAO reports. Newest first.'));
    assert.equal(screen.getByRole('link', { name: /Report 0/ }).getAttribute('href'), '#/entity/gao-report/gao-26-0');
    assert.ok(!screen.queryByText('Farm loans'));
    fireEvent.change(screen.getByLabelText(/Find one by name/), { target: { value: 'farm' } });
    assert.ok(screen.getByText('Farm loans'));
    assert.equal(screen.getByRole('link', { name: /whole site/ }).getAttribute('href'), '#/search?q=farm');
  });

  it('says that a list of people is not whole, and where to find the others', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const people = { order: 'Most connected first', records: [{ key: 'person:1', title: 'Doe Jane', detail: '' }], hasMore: true };
    const screen = await openType(() => mockJsonResponse(people));
    assert.ok(screen.getByText(/^This list holds 1 .*, and there are more\./));
    fireEvent.change(screen.getByLabelText(/Find one by name/), { target: { value: 'gorsky' } });
    assert.equal(screen.getByRole('link', { name: /names of all people/ }).getAttribute('href'), '#/entities');
  });

  it('opens a record that is not on the list by its number', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const screen = await openType(() => mockJsonResponse(LIST));
    fireEvent.change(screen.getByLabelText(/Find one by name/), { target: { value: 'GAO-14-5' } });
    assert.equal(screen.getByRole('link', { name: 'Open GAO-14-5' }).getAttribute('href'), '#/entity/gao-report/gao-14-5');
  });

  it('still finds records of a type without a list', async () => {
    const screen = await openType(() => new Response('', { status: 404 }));
    assert.ok(!screen.queryByRole('alert'));
  });
});
