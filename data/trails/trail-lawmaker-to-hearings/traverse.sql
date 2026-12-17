-- Multi-hop DDK Federation Route (1 hop)
-- congressional-tech.members -> spicyentities.person-crosswalk
INSTALL httpfs; LOAD httpfs;
SELECT
  t0."bioguide_id" AS hop_1_from_1,
  t1."bioguide_id" AS hop_1_to_1,
  count(*) AS matching_rows
FROM read_parquet('https://congressional-data.spicygov.ai/viewer-publications/releases/8170b55d47167f7e158068b094ef9791db7edf5f3ff7eb47dd9fd37dadf0f067/members.parquet') AS t0
JOIN read_parquet('https://data.spicygov.ai/spicyentities/releases/seed-v42-39c25a2dd540/person_crosswalk.parquet') AS t1
  ON t0."bioguide_id" = t1."bioguide_id"
GROUP BY ALL
ORDER BY matching_rows DESC
LIMIT 25;
