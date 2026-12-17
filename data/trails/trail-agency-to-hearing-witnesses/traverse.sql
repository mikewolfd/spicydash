-- Multi-hop DDK Federation Route (3 hops)
-- spicyentities.organization-crosswalk -> refspec.agency-registry-organizations -> refspec.agency-anchors -> congressional-tech.organizations
INSTALL httpfs; LOAD httpfs;
SELECT
  t0."agency_id" AS hop_1_from_1,
  t1."slug" AS hop_1_to_1,
  t1."resource_iri" AS hop_2_from_1,
  t2."resource_iri" AS hop_2_to_1,
  t2."anchor" AS hop_3_from_1,
  t3."anchor" AS hop_3_to_1,
  count(*) AS matching_rows
FROM read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v42-39c25a2dd540/organization_crosswalk.parquet') AS t0
JOIN read_parquet('https://data.spicygov.ai/refspec/releases/2b7f751c01d9d2312b93505d13a81cc17f6a200e2e8038e69b9359e9125aca2e/agency-registry-view/tables/agency-registry-organizations.parquet') AS t1
  ON t0."agency_id" = t1."slug"
JOIN read_parquet('https://data.spicygov.ai/ddk-catalogs/refspec/data/d46383b55f39fd5d608fd013759508e7a4905d02846b928571d908cb704d6c85/agency-anchors.parquet') AS t2
  ON t1."resource_iri" = t2."resource_iri"
JOIN read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/8170b55d47167f7e158068b094ef9791db7edf5f3ff7eb47dd9fd37dadf0f067/organizations.parquet') AS t3
  ON t2."anchor" = t3."anchor"
GROUP BY ALL
ORDER BY matching_rows DESC
LIMIT 25;
