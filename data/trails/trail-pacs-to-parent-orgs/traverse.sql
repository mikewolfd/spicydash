-- Multi-hop DDK Federation Route (1 hop)
-- spicygov.fec-committees -> spicyentities.entity-identifiers
INSTALL httpfs; LOAD httpfs;
SELECT
  t0."committee_id" AS hop_1_from_1,
  t1."source_identifier" AS hop_1_to_1,
  count(*) AS matching_rows
FROM read_parquet('https://data.spicygov.ai/generations/fec-committees/61b910949547b9bfa7e23c3a6029a2a52fc72a40983277c135488b95e51635ca/fec_committees.parquet') AS t0
JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v42-39c25a2dd540/entity_identifiers.parquet') AS t1
  ON t0."committee_id" = t1."source_identifier"
WHERE t1."entity_kind" = 'organization'
  AND t1."source_system" = 'fec_committee'
GROUP BY ALL
ORDER BY matching_rows DESC
LIMIT 25;
