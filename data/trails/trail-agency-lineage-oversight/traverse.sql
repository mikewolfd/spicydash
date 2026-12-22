-- Agencies that were replaced, the agency that followed each one, and how often each
-- appears in the congressional witness directory.
-- Example query for DuckDB. The site does not run or read this file.
-- An empty count means that agency has no entry in the witness directory, not zero testimony.
-- Every table is pinned to a published release, so the result does not change between runs.
INSTALL httpfs; LOAD httpfs;

WITH registry AS (
  SELECT resource_iri, name
  FROM read_parquet('https://data.spicygov.ai/refspec/releases/2b7f751c01d9d2312b93505d13a81cc17f6a200e2e8038e69b9359e9125aca2e/agency-registry-view/tables/agency-registry-organizations.parquet')
),
succession AS (
  SELECT resource_iri, unnest(current_successors) AS successor_iri
  FROM read_parquet('https://data.spicygov.ai/refspec/releases/2b7f751c01d9d2312b93505d13a81cc17f6a200e2e8038e69b9359e9125aca2e/agency-registry-view/tables/agency-registry-organizations.parquet')
),
testimony AS (
  SELECT a.resource_iri, w.appearance_count
  FROM read_parquet('https://data.spicygov.ai/ddk-catalogs/refspec/data/d46383b55f39fd5d608fd013759508e7a4905d02846b928571d908cb704d6c85/agency-anchors.parquet') AS a
  JOIN read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/c190b3e667fdb0d2e2a0624575b38ad38fc28760937706c88f85fcc906815b1a/organizations.parquet') AS w
    ON w.anchor = a.anchor
)
SELECT
  earlier.name AS former_agency,
  before_change.appearance_count AS former_agency_witness_appearances,
  later.name AS current_agency,
  after_change.appearance_count AS current_agency_witness_appearances
FROM succession AS s
JOIN registry AS earlier
  ON earlier.resource_iri = s.resource_iri
LEFT JOIN registry AS later
  ON later.resource_iri = s.successor_iri
LEFT JOIN testimony AS before_change
  ON before_change.resource_iri = s.resource_iri
LEFT JOIN testimony AS after_change
  ON after_change.resource_iri = s.successor_iri
ORDER BY former_agency, current_agency;
