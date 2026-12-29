import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCommitteeVideos, buildHearingVideos } from '../dossiers/archetypes/meetingVideos.ts';
import { indexMeetingVideos, isSameRecordingTitle, pickHearingMeetings, type VideoTables } from './meetingVideos.ts';

const WHOLE = 'youtube:aaaaaaaaaaa';
const PART_10 = 'youtube:bbbbbbbbbbb';
const PART_2 = 'youtube:ccccccccccc';
const CLIP = 'youtube:ddddddddddd';
const GONE = 'youtube:eeeeeeeeeee';

const TABLES: VideoTables = {
  recordings: [
    { video_key: CLIP, event_ids: [1, 3], recording_scope: 'excerpt' },
    { video_key: 'senate:banking100126', event_ids: [1], recording_scope: 'unknown' },
    { video_key: WHOLE, event_ids: [1], recording_scope: 'full' },
    { video_key: PART_10, event_ids: [2], recording_scope: 'full' },
    { video_key: PART_2, event_ids: [2], recording_scope: 'full' },
    { video_key: GONE, event_ids: [2], recording_scope: 'full' },
  ],
  matches: [
    { package_id: 'CHRG-2', video_key: null, url: 'https://www.senate.gov/isvp/?comm=intel&filename=intel101717', recording_scope: 'full', status: 'decided' },
    { package_id: 'CHRG-9', video_key: null, url: null, recording_scope: 'unknown', status: 'decided' },
    { package_id: 'CHRG-8', video_key: WHOLE, url: null, recording_scope: 'full', status: 'conflicting' },
  ],
  videos: [
    { video_key: WHOLE, title: 'Hearing on\nbanks', duration_seconds: 8040, available: true },
    { video_key: PART_10, title: 'Markup Part 10', duration_seconds: 60, available: true },
    { video_key: PART_2, title: 'Markup Part 2', duration_seconds: 0, available: true },
    { video_key: GONE, title: 'Markup Part 1', available: false },
  ],
  meetings: [
    { event_id: 1, title: 'Banks', meeting_date: new Date('2026-10-01'), transcripts: [{ package_id: 'CHRG-1' }, { package_id: null }] },
    { event_id: 2, title: 'Member Day', meeting_date: new Date('2026-03-25'), transcripts: [] },
    { event_id: 3, title: 'Housing: the next “step”', meeting_date: new Date('2026-03-26'), transcripts: null },
    { event_id: 4, title: 'Member Day', meeting_date: new Date('2026-03-25'), transcripts: [] },
  ],
};

test('whole recordings come first, and clips only when there is nothing else', () => {
  const { byEvent } = indexMeetingVideos(TABLES);
  assert.deepEqual(byEvent.get('1'), [{ key: WHOLE, title: 'Hearing on banks', seconds: 8040 }, { key: 'senate:banking100126' }]);
  assert.deepEqual(byEvent.get('2')?.map(({ key }) => key), [PART_2, PART_10], 'parts in order, without the one that is gone');
  assert.deepEqual(byEvent.get('3'), [{ key: CLIP, isClip: true }]);
});

test('a hearing that was posted twice shows one recording, and the parts of a long one all stay', () => {
  const same: [string, string][] = [
    ['Hearing Entitled: Oversight of the Export-Import Bank', 'Oversight of the Export-Import Bank (EventID=119074)'],
    ['“The USAID Betrayal”', 'The USAID Betrayal'],
    ['Subcommittee Hearing on “Reforming FEMA: Works for..."', 'Reforming FEMA: Works for Americans'],
    ['Challenges for Financial Institutions', 'Challenges for Financial... (EventID=119001)'],
  ];
  for (const [a, b] of same) assert.ok(isSameRecordingTitle(a, b) && isSameRecordingTitle(b, a), a);
  const different: [string, string][] = [
    ['Markup of Several Bills Part 1', 'Markup of Several Bills Part 10'],
    ['Markup of Several Bills', 'Markup of Several Bills, Day 2'],
    ['Full Committee Oversight Hearing', 'The USAID Betrayal'],
    ['Hearing', 'Hearing on Rural Broadband'],
    ['', ''],
  ];
  for (const [a, b] of different) assert.equal(isSameRecordingTitle(a, b), false, `${a} / ${b}`);
  const { byEvent } = indexMeetingVideos({
    ...TABLES,
    recordings: [PART_10, PART_2].map((video_key) => ({ video_key, event_ids: [7], recording_scope: 'full' })),
    videos: [
      { video_key: PART_10, title: 'A Review of Budgets (EventID=119074)', available: true },
      { video_key: PART_2, title: 'Hearing Entitled: A Review of Budgets', available: true },
    ],
  });
  assert.deepEqual(byEvent.get('7'), [{ key: PART_2, title: 'Hearing Entitled: A Review of Budgets' }]);
});

test('a printed hearing gets the recordings of its meeting, or of the only one with its date and title', () => {
  const found = pickHearingMeetings(indexMeetingVideos(TABLES), [
    { package_id: 'CHRG-1' },
    { package_id: 'CHRG-2' },
    { package_id: 'CHRG-3', title: 'HOUSING: THE NEXT “STEP”', held_date: '2026-03-26', congress: 119 },
    { package_id: 'CHRG-4', title: 'Member Day', held_date: '2026-03-25', congress: 119 },
    { package_id: 'CHRG-8' },
    { package_id: 'CHRG-9' },
  ]);
  assert.deepEqual([...found].map(([id, { eventId, videos }]) => [id, eventId, videos[0].key]), [
    ['CHRG-1', '1', WHOLE],
    ['CHRG-2', undefined, 'senate:intel101717'],
    ['CHRG-3', '3', CLIP],
  ]);
});

test('a page says when it has only clips, and nothing when it has no recording', () => {
  assert.equal(buildHearingVideos([]), undefined);
  assert.match(buildHearingVideos([{ key: CLIP, isClip: true }])!.title, /clips/);
  const [item] = buildHearingVideos([{ key: WHOLE, seconds: 8040 }])!.items;
  assert.deepEqual(item, { key: WHOLE, label: 'Recording of the hearing', detail: 'YouTube · 2 hr 14 min' });
});

test('a committee lists its past meetings that have a whole recording', () => {
  const meeting = { title: 'Banks', meeting_date: '2026-10-01', videos: [{ key: WHOLE, seconds: 8040 }] };
  const videos = buildCommitteeVideos(
    [{ ...meeting, meeting_date: '2027-01-10' }, meeting, { ...meeting, videos: [{ key: CLIP, isClip: true }] }, { ...meeting, videos: undefined }],
    '2026-12-23'
  );
  assert.deepEqual(videos?.items, [{ key: WHOLE, label: 'Banks', detail: 'Oct 1, 2026 · 2 hr 14 min' }]);
  assert.equal(buildCommitteeVideos([], '2026-12-23'), undefined);
});

test('dedup is non-transitive, keeps distinct excerpts, preserves multi-segment labels, and prefers longer copies', () => {
  // 1. Non-transitive A/B/C chain: A drops B, B matches C, A does not match C -> keep A and C.
  const chainA = 'youtube:11111111111';
  const chainB = 'youtube:22222222222';
  const chainC = 'youtube:33333333333';
  const chain = indexMeetingVideos({
    ...TABLES,
    recordings: [chainA, chainB, chainC].map((video_key) => ({ video_key, event_ids: [10], recording_scope: 'full' })),
    videos: [
      { video_key: chainA, title: 'Broadband Deployment Costs', available: true },
      { video_key: chainB, title: 'Broadband Deployment Costs and Rural Spectrum Access', available: true },
      { video_key: chainC, title: 'Rural Spectrum Access', available: true },
    ],
  });
  assert.deepEqual(chain.byEvent.get('10')?.map(({ key }) => key), [chainA, chainC]);

  // 2. Excerpt clips sharing a 3-word prefix stay separate; exact duplicate excerpts keep the longer copy.
  const clips = indexMeetingVideos({
    ...TABLES,
    recordings: [chainA, chainB, chainC].map((video_key) => ({ video_key, event_ids: [11], recording_scope: 'excerpt' })),
    videos: [
      { video_key: chainA, title: 'Oversight of Medicare', duration_seconds: 120, available: true },
      { video_key: chainB, title: 'Oversight of Medicare Drug Pricing', duration_seconds: 90, available: true },
      { video_key: chainC, title: 'Oversight of Medicare Drug Pricing', duration_seconds: 300, available: true },
    ],
  });
  assert.deepEqual(
    clips.byEvent.get('11')?.map(({ key, seconds, isClip }) => [key, seconds, isClip]),
    [[chainA, 120, true], [chainC, 300, true]]
  );

  // 3. Common multi-segment hearing labels are kept apart.
  for (const label of [
    'Reconvened', 'Resumed', 'Morning', 'Afternoon', 'Evening',
    'Opening Remarks', 'Closing Remarks', 'Markup', 'Vote', 'Votes',
    'Part II', 'III', 'IV',
  ]) {
    assert.equal(
      isSameRecordingTitle('Oversight of Federal Grants', `Oversight of Federal Grants (${label})`),
      false,
      label
    );
  }
  const segmented = indexMeetingVideos({
    ...TABLES,
    recordings: [chainA, chainB, chainC].map((video_key) => ({ video_key, event_ids: [12], recording_scope: 'full' })),
    videos: [
      { video_key: chainA, title: 'Oversight of Federal Grants', available: true },
      { video_key: chainB, title: 'Oversight of Federal Grants (Reconvened)', available: true },
      { video_key: chainC, title: 'Oversight of Federal Grants (Afternoon)', available: true },
    ],
  });
  assert.equal(segmented.byEvent.get('12')?.length, 3);

  // 4. Meaningfully longer copy (even with EventID) beats a stub; near-equal durations keep the cleaner title.
  const longer = indexMeetingVideos({
    ...TABLES,
    recordings: [chainA, chainB].map((video_key) => ({ video_key, event_ids: [13], recording_scope: 'full' })),
    videos: [
      { video_key: chainA, title: 'A Review of Budgets', duration_seconds: 30, available: true },
      { video_key: chainB, title: 'A Review of Budgets (EventID=119074)', duration_seconds: 3600, available: true },
    ],
  });
  assert.deepEqual(longer.byEvent.get('13'), [{ key: chainB, title: 'A Review of Budgets', seconds: 3600 }]);

  const close = indexMeetingVideos({
    ...TABLES,
    recordings: [chainA, chainB].map((video_key) => ({ video_key, event_ids: [14], recording_scope: 'full' })),
    videos: [
      { video_key: chainA, title: 'A Review of Budgets', duration_seconds: 3600, available: true },
      { video_key: chainB, title: 'A Review of Budgets (EventID=119074)', duration_seconds: 3605, available: true },
    ],
  });
  assert.deepEqual(close.byEvent.get('14'), [{ key: chainA, title: 'A Review of Budgets', seconds: 3600 }]);
});
