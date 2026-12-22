-- Parent companies reported for federal contractors, with the number of registered contractors
-- (distinct UEIs) under each one.
-- Example query for DuckDB. The site does not run or read this file.
-- Only a small share of registrants has a reported parent. Pairs flagged as a disagreement
-- between sources are left out. The records span years, so a parent may be a former one.
-- Every table is pinned to a published release, so the result does not change between runs.
INSTALL httpfs; LOAD httpfs;

SELECT
  parent.canonical_name AS parent_company,
  r.object_identifier AS parent_uei,
  count(DISTINCT r.subject_identifier) AS contractors_reporting_this_parent
FROM read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/projected_relationships.parquet') AS r
JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/organizations.parquet') AS parent
  ON parent.org_id = r.object_entity_id
WHERE r.relationship_type = 'ultimate_parent'
  AND NOT r.conflict
  AND EXISTS (
    SELECT 1
    FROM read_parquet('https://data.spicygov.ai/generations/sam-entities/cefabb0dcf8dcc2b3b8ba929a3d3bb7dac0b18fd62a3c4bcd5552cdce18b9b82/sam_entities.parquet') AS s
    WHERE s.uei = r.subject_identifier
  )
GROUP BY parent.canonical_name, r.object_identifier
ORDER BY contractors_reporting_this_parent DESC, parent_company
LIMIT 25;
