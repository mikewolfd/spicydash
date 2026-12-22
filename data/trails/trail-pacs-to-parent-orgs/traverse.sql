-- Political committees and the connected organization recorded for each one in FEC data.
-- Example query for DuckDB. The site does not run or read this file.
-- A connected organization can be a company, a union or a trade group, but also a joint
-- fundraising committee, so it is not always a parent. Only links marked current are listed.
-- Every table is pinned to a published release, so the result does not change between runs.
INSTALL httpfs; LOAD httpfs;

SELECT
  c.committee_id,
  c.name AS committee_name,
  c.committee_type_full AS committee_type,
  o.canonical_name AS connected_organization
FROM read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/projected_relationships.parquet') AS r
JOIN read_parquet('https://data.spicygov.ai/generations/fec-committees/574e1344d9521f9401c38524bf5e37a60c0c9a7e15ed626112b904a037c343df/fec_committees.parquet') AS c
  ON c.committee_id = r.subject_identifier
JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/organizations.parquet') AS o
  ON o.org_id = r.object_entity_id
WHERE r.relationship_type = 'connected_organization'
  AND r.subject_system = 'fec_committee'
  AND r.is_current
ORDER BY connected_organization, committee_name, c.committee_id;
