-- Multi-hop DDK Federation Route (2 hops)
-- spicygov.agency-stats -> spicyregs.agency-stats -> spicyentities.organization-crosswalk
INSTALL httpfs; LOAD httpfs;
SELECT
  t0."agency_code" AS hop_1_from_1,
  t1."agency_code" AS hop_1_to_1,
  t1."agency_code" AS hop_2_from_1,
  t2."agency_code" AS hop_2_to_1,
  count(*) AS matching_rows
FROM read_parquet('https://data.spicygov.ai/generations/agency-stats/2419cf90193bf5632f839b3e037eb6469113e0e9afee70377abf4d261dfa1dad/agency_stats.parquet') AS t0
JOIN read_parquet('https://data.spicy-regs.dev/agency_stats.parquet') AS t1
  ON t0."agency_code" = t1."agency_code"
JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v42-39c25a2dd540/organization_crosswalk.parquet') AS t2
  ON t1."agency_code" = t2."agency_code"
GROUP BY ALL
ORDER BY matching_rows DESC
LIMIT 25;
