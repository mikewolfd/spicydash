-- Trail USDA-02 · County crop insurance and state food assistance, separate results
-- County crop years and state SNAP months describe different programs and people.
-- Do not divide one by the other or allocate state benefits to counties.
-- USDA Risk Management Agency (RMA) premium subsidies exclude Farm Service Agency
-- Title I ARC/PLC payments, Title II conservation and ad hoc disaster aid.
-- Use RMA's settlement flag. Without it, treat 2025–2026 and later crop
-- years as preliminary. Never add cause_of_loss_monthly across perils or
-- months. Only the annual summary supplies the ratio.
-- Standalone DuckDB example. The site does not execute this file.
LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
CREATE OR REPLACE TEMP TABLE trail_files AS
SELECT t.table_name, list_transform(t.members, lambda m: m.url) AS urls
FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t);
SET VARIABLE rma_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_rma_county_year_summary'))
  FROM trail_files WHERE table_name = 'usda_rma_county_year_summary'
);
SET VARIABLE snap_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_fns_snap_state_monthly'))
  FROM trail_files WHERE table_name = 'usda_fns_snap_state_monthly'
);

-- 1. Named counties. The dollar difference ignores crop damage, revenue and
-- production costs. It cannot measure farm profit. Liability is coverage at risk.
-- Older files lack the flag. The empty branch adds a nullable column
-- by name without adding rows, even if every file predates the flag.
WITH rma AS (
  SELECT * FROM read_parquet(getvariable('rma_urls'), union_by_name = true)
  UNION ALL BY NAME SELECT NULL::BOOLEAN AS is_settled_crop_year WHERE FALSE
), annual AS (
  SELECT county_fips, county_name, state_abbr, commodity_year,
         coalesce(is_settled_crop_year, commodity_year <= 2024) AS is_settled_crop_year,
         subsidy_amount_usd, liability_amount_usd, producer_paid_premium_usd,
         total_premium_usd, indemnity_amount_usd
  FROM rma
  WHERE NOT is_residual_all_other_county AND right(county_fips, 3) <> '999'
), history AS (
  SELECT *,
         count(*) OVER decade AS rows_in_window,
         count(DISTINCT commodity_year) FILTER (
           is_settled_crop_year AND total_premium_usd > 0 AND indemnity_amount_usd IS NOT NULL
         ) OVER decade AS n_years,
         sum(indemnity_amount_usd) OVER decade AS claims,
         sum(total_premium_usd) OVER decade AS premiums
  FROM annual
  WINDOW decade AS (PARTITION BY county_fips ORDER BY commodity_year RANGE BETWEEN 9 PRECEDING AND CURRENT ROW)
)
SELECT state_abbr, county_fips, county_name, commodity_year,
       CASE WHEN is_settled_crop_year THEN 'settled' ELSE 'preliminary' END AS settlement_status,
       subsidy_amount_usd, liability_amount_usd, producer_paid_premium_usd,
       total_premium_usd, indemnity_amount_usd,
       CASE WHEN is_settled_crop_year AND total_premium_usd > 0 AND liability_amount_usd IS NOT NULL
            THEN indemnity_amount_usd - producer_paid_premium_usd END AS indemnity_minus_producer_premium,
       CASE WHEN is_settled_crop_year AND total_premium_usd > 0
            THEN indemnity_amount_usd / total_premium_usd END AS loss_ratio,
       n_years,
       CASE WHEN is_settled_crop_year AND n_years = 10 AND rows_in_window = 10
            THEN claims / nullif(premiums, 0) END AS loss_ratio_10yr_rolling
FROM history
ORDER BY state_abbr, county_fips, commodity_year DESC;

-- 2. State months as reported. Keep separate Nutrition Assistance Program
-- block grants visible. The ERS SNAP policy history stops at 202012.
-- Authorized storefront counts cannot tell us SNAP redemption dollars.
SELECT state_fips, state_abbr, report_month_date, fiscal_year, program_status,
       CASE WHEN program_status = 'snap_active' THEN persons_participating END AS persons_participating,
       CASE WHEN program_status = 'snap_active' THEN benefits_cost_usd END AS benefits_cost_usd
FROM read_parquet(getvariable('snap_urls'))
WHERE state_fips <> '00'
ORDER BY state_abbr, report_month_date DESC;
