-- Multi-hop DDK Federation Route (1 hop)
-- congressional-tech.bills -> spicyentities.entity-identifiers
INSTALL httpfs; LOAD httpfs;
SELECT
  t0."sponsor_bioguide_id" AS hop_1_from_1,
  t1."source_identifier" AS hop_1_to_1,
  count(*) AS matching_rows
FROM read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/8170b55d47167f7e158068b094ef9791db7edf5f3ff7eb47dd9fd37dadf0f067/bills.parquet') AS t0
JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v42-39c25a2dd540/entity_identifiers.parquet') AS t1
  ON t0."sponsor_bioguide_id" = t1."source_identifier"
WHERE t1."entity_kind" = 'person'
  AND t1."source_system" = 'bioguide'
GROUP BY ALL
ORDER BY matching_rows DESC
LIMIT 25;
