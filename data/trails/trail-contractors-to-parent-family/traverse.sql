-- Multi-hop DDK Federation Route (1 hop)
-- spicygov.sam-entities -> spicyentities.entity-identifiers
INSTALL httpfs; LOAD httpfs;
SELECT
  t0."uei" AS hop_1_from_1,
  t1."source_identifier" AS hop_1_to_1,
  count(*) AS matching_rows
FROM read_parquet('https://data.spicygov.ai/generations/sam-entities/cefabb0dcf8dcc2b3b8ba929a3d3bb7dac0b18fd62a3c4bcd5552cdce18b9b82/sam_entities.parquet') AS t0
JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v42-39c25a2dd540/entity_identifiers.parquet') AS t1
  ON t0."uei" = t1."source_identifier"
WHERE t1."entity_kind" = 'organization'
  AND t1."source_system" = 'sam'
GROUP BY ALL
ORDER BY matching_rows DESC
LIMIT 25;
