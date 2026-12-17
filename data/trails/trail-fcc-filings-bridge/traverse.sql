-- Multi-hop DDK Federation Route (1 hop)
-- spicygov.fcc-filings -> spicyregs.fcc-filings
INSTALL httpfs; LOAD httpfs;
SELECT
  t0."id_submission" AS hop_1_from_1,
  t1."id_submission" AS hop_1_to_1,
  count(*) AS matching_rows
FROM read_parquet('https://data.spicygov.ai/generations/fcc-filings/90974a9fbbfb16a8a53708b3fa8aea0a96a9d1a140879341130f8ad99d14e4ad/fcc_filings.parquet') AS t0
JOIN read_parquet('https://data.spicy-regs.dev/fcc_filings.parquet') AS t1
  ON t0."id_submission" = t1."id_submission"
GROUP BY ALL
ORDER BY matching_rows DESC
LIMIT 25;
