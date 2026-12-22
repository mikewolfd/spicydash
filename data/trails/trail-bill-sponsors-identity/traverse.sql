-- Who sponsored the most bills in the congressional hearing archive.
-- Example query for DuckDB. The site does not run or read this file.
-- The archive holds the bills its hearing records refer to, not every bill introduced,
-- so bills_in_this_archive is not a career total.
-- Every table is pinned to a published release, so the result does not change between runs.
INSTALL httpfs; LOAD httpfs;

SELECT
  i.person_id,
  p.canonical_name AS sponsor_name,
  b.sponsor_bioguide_id AS bioguide_id,
  count(DISTINCT b.bill_id) AS bills_in_this_archive
FROM read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/c190b3e667fdb0d2e2a0624575b38ad38fc28760937706c88f85fcc906815b1a/bills.parquet') AS b
JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/entity_identifiers.parquet') AS i
  ON i.source_identifier = b.sponsor_bioguide_id
 AND i.entity_kind = 'person'
 AND i.source_system = 'bioguide'
JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/people.parquet') AS p
  ON p.person_id = i.person_id
GROUP BY i.person_id, p.canonical_name, b.sponsor_bioguide_id
ORDER BY bills_in_this_archive DESC, sponsor_name
LIMIT 25;
