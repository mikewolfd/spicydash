-- Agencies with rulemaking dockets that also appear in the congressional witness directory,
-- most witness appearances first.
-- Example query for DuckDB. The site does not run or read this file.
-- The docket count and the witness count are separate facts: this does not say that a witness
-- spoke about a rule. agencies_matched is the full number of matches; 25 are shown.
-- Every table is pinned to a published release, so the result does not change between runs.
INSTALL httpfs; LOAD httpfs;

SELECT
  r.name AS agency_name,
  w.display_name AS witness_organization,
  w.appearance_count AS witness_appearances,
  s.docket_count,
  count(*) OVER () AS agencies_matched
FROM read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/organization_crosswalk.parquet') AS o
JOIN read_parquet('https://data.spicygov.ai/generations/agency-stats/277b557a33aa2aa8a54d963942300bd61439cc1bfc5cf8e51c5b3486e786afb8/agency_stats.parquet') AS s
  ON s.agency_code = o.agency_code
JOIN read_parquet('https://data.spicygov.ai/refspec/releases/2b7f751c01d9d2312b93505d13a81cc17f6a200e2e8038e69b9359e9125aca2e/agency-registry-view/tables/agency-registry-organizations.parquet') AS r
  ON r.slug = o.agency_id
JOIN read_parquet('https://data.spicygov.ai/ddk-catalogs/refspec/data/d46383b55f39fd5d608fd013759508e7a4905d02846b928571d908cb704d6c85/agency-anchors.parquet') AS a
  ON a.resource_iri = r.resource_iri
JOIN read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/c190b3e667fdb0d2e2a0624575b38ad38fc28760937706c88f85fcc906815b1a/organizations.parquet') AS w
  ON w.anchor = a.anchor
WHERE s.docket_count > 0
ORDER BY w.appearance_count DESC, r.name
LIMIT 25;
