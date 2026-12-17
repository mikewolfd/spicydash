import assert from 'node:assert/strict';
import test from 'node:test';
import { CIVIC_RECORDS } from '../data/civicGraph';
import { ALL_CIVIC_RECORDS } from '../data/extendedCivicRecords';
import {
  buildActivityFeed,
  computeDaysRemaining,
  countFeedByStream,
  filterFeedByStream,
  formatFeedHeadline,
  parseCivicDate,
} from './activityFeed';

test('parseCivicDate parses readable civic dates accurately', () => {
  assert.ok(parseCivicDate('Dec 04, 2026') > parseCivicDate('Nov 14, 2026'));
  assert.ok(parseCivicDate('Oct 29, 2026') > parseCivicDate('Mar 19, 2026'));
  assert.equal(parseCivicDate('not-a-date'), 0);
});

test('formatFeedHeadline prefixes subject name only when not already mentioned in event title', () => {
  assert.equal(
    formatFeedHeadline('Apex Energy Corp v. EPA', 'Three-Judge Panel Heard Oral Arguments'),
    'Apex Energy Corp v. EPA: Three-Judge Panel Heard Oral Arguments'
  );
  assert.equal(
    formatFeedHeadline(
      'Clean Grid Modernization Act (H.R. 4182)',
      'Voted YES on Clean Grid Modernization Act (H.R. 4182)'
    ),
    'Voted YES on Clean Grid Modernization Act (H.R. 4182)'
  );
});

test('buildActivityFeed sorts newest-first, deduplicates shared milestones, and attaches related context', () => {
  const feed = buildActivityFeed(CIVIC_RECORDS);
  assert.ok(feed.length >= 10);

  for (let i = 1; i < feed.length; i += 1) {
    assert.ok(
      feed[i - 1].timestamp >= feed[i].timestamp,
      `Expected ${feed[i - 1].date} >= ${feed[i].date}`
    );
  }

  const nov14CourtItems = feed.filter(
    (item) => item.date === 'Nov 14, 2026' && item.ddkTable === 'court_dockets'
  );
  assert.equal(nov14CourtItems.length, 1);
  assert.equal(nov14CourtItems[0].primaryRecord.id, 'case-apex-v-epa');
  assert.ok(nov14CourtItems[0].title.includes('Apex Energy Corp v. EPA'));
  const relatedIds = nov14CourtItems[0].relatedRecords.map((r) => r.id);
  assert.ok(relatedIds.includes('epa-agency'));
  assert.ok(relatedIds.includes('apex-energy-corp'));

  // Same-day Senate vote (bill_actions + roll_call_votes) collapses into 1 unified feed entry
  const oct14Votes = feed.filter((item) => item.date === 'Oct 14, 2026');
  assert.equal(oct14Votes.length, 1);

  for (const item of feed) {
    assert.ok(
      item.relatedRecords.length >= 1,
      `Feed item "${item.title}" should include related cross-branch context`
    );
    assert.ok(
      !item.relatedRecords.some((r) => r.id === item.primaryRecord.id),
      'relatedRecords should not duplicate primaryRecord'
    );
  }
});

test('5-stream feed filtering, stream counts, and open public comment countdown work on ALL_CIVIC_RECORDS', () => {
  const feed = buildActivityFeed(ALL_CIVIC_RECORDS, 'Dec 15, 2026');
  const counts = countFeedByStream(feed);

  assert.equal(
    counts.legislation +
      counts.rulemaking +
      counts.courts +
      counts.money +
      counts.oversight,
    counts.all
  );
  assert.ok(counts.legislation >= 1);
  assert.ok(counts.rulemaking >= 1);
  assert.ok(counts.courts >= 1);
  assert.ok(counts.money >= 1);
  assert.ok(counts.oversight >= 1);

  const rulemakingItems = filterFeedByStream(feed, 'rulemaking');
  assert.equal(rulemakingItems.length, counts.rulemaking);
  assert.ok(rulemakingItems.every((i) => i.stream === 'rulemaking'));

  const openCommentItem = feed.find((i) => Boolean(i.openComment));
  assert.ok(openCommentItem, 'Expected at least one open public comment alert in feed');
  assert.equal(openCommentItem?.openComment?.daysRemaining, 12);
  assert.equal(computeDaysRemaining('Dec 27, 2026', 'Dec 15, 2026'), 12);
});
