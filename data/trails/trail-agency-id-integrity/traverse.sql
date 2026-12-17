-- Multi-hop DDK Federation Route (1 hop)
-- spicyregs.agency-stats -> spicyentities.entity-identifiers
INSTALL httpfs; LOAD httpfs;
SELECT
  t0."agency_code" AS hop_1_from_1,
  t1."source_identifier" AS hop_1_to_1,
  count(*) AS matching_rows
FROM read_parquet('https://data.spicy-regs.dev/agency_stats.parquet') AS t0
JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v42-39c25a2dd540/entity_identifiers.parquet') AS t1
  ON t0."agency_code" = t1."source_identifier"
WHERE t1."entity_kind" = 'organization'
  AND t1."source_system" = 'regulations_gov_agency'
GROUP BY ALL
ORDER BY matching_rows DESC
LIMIT 25;
