-- Trail USDA-02: Uncapped RMA federal crop insurance subsidies vs. 58-year FNS SNAP issuance,
-- active SNAP retailer store mix stratified by RUCA metro/rural band, and ERS SNAP Policy rules.
-- Example query for DuckDB. The site does not run or read this file.
-- Resolves live Parquet URLs from the current SpicyGov catalog pointer (no hardcoded release hashes).
-- Caveats:
--   1. insured_acres in usda_rma_county_year_summary counts strictly Acres-unit policies (never clams/trees).
--   2. County code 999 ("All Other Counties") is excluded from county rankings via NOT is_residual_all_other_county.
--   3. usda_ers_snap_policy ends in December 2020 (year_month <= '202012'); never extrapolate post-2020 rules.
--   4. Puerto Rico, American Samoa and CNMI operate NAP block grants (program_status = 'not_applicable_nap_block_grant').
INSTALL httpfs; LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
SET VARIABLE rma_summary_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_rma_county_year_summary'
);
SET VARIABLE snap_monthly_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_fns_snap_state_monthly'
);
SET VARIABLE snap_retailer_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_fns_snap_retailers'
);
SET VARIABLE ruca_tract_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_ers_ruca_2020_tracts'
);
SET VARIABLE snap_policy_urls = (
  SELECT list_transform(t.members, lambda m: m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_ers_snap_policy'
);

WITH rma_recent AS (
  SELECT
    state_fips,
    state_abbr,
    sum(subsidy_amount_usd) AS rma_subsidy_5yr_usd,
    sum(total_premium_usd) AS rma_total_premium_5yr_usd,
    sum(producer_paid_premium_usd) AS rma_producer_premium_5yr_usd,
    sum(indemnity_amount_usd) AS rma_indemnity_5yr_usd,
    sum(net_farmer_benefit_usd) AS rma_net_farmer_benefit_5yr_usd,
    sum(insured_acres) AS rma_insured_acres_only_5yr,
    sum(indemnity_amount_usd) / nullif(sum(total_premium_usd), 0) AS rma_loss_ratio_5yr_weighted
  FROM read_parquet(getvariable('rma_summary_urls'))
  WHERE commodity_year BETWEEN 2021 AND 2025
    AND NOT is_residual_all_other_county
  GROUP BY state_fips, state_abbr
),
snap_recent AS (
  SELECT
    state_fips,
    state_abbr,
    max(program_status) AS program_status,
    sum(benefits_cost_usd) FILTER (WHERE program_status = 'snap_active') AS snap_benefits_5yr_usd,
    avg(persons_participating) FILTER (WHERE program_status = 'snap_active') AS snap_avg_monthly_persons
  FROM read_parquet(getvariable('snap_monthly_urls'))
  WHERE fiscal_year BETWEEN 2021 AND 2025
    AND state_fips <> '00'
  GROUP BY state_fips, state_abbr
),
county_ruca_band AS (
  SELECT
    county_fips_2023 AS county_fips,
    CASE
      WHEN median(primary_ruca) <= 3 THEN 'metro'
      WHEN median(primary_ruca) <= 6 THEN 'micropolitan'
      ELSE 'rural_small_town'
    END AS ruca_band
  FROM read_parquet(getvariable('ruca_tract_urls'))
  WHERE county_fips_2023 IS NOT NULL AND primary_ruca IS NOT NULL
  GROUP BY county_fips_2023
),
retailer_mix AS (
  SELECT
    r.state_fips,
    count(*) AS active_snap_stores,
    count(*) FILTER (WHERE b.ruca_band = 'rural_small_town') AS rural_snap_stores,
    count(*) FILTER (WHERE b.ruca_band = 'rural_small_town' AND r.store_type_group = 'dollar_combo_other') AS rural_dollar_combo_stores,
    count(*) FILTER (WHERE b.ruca_band = 'rural_small_town' AND r.store_type_group IN ('supermarket', 'super_store', 'grocery')) AS rural_grocery_stores
  FROM read_parquet(getvariable('snap_retailer_urls')) AS r
  LEFT JOIN county_ruca_band AS b
    ON b.county_fips = r.county_fips
  WHERE r.county_fips <> '00000'
  GROUP BY r.state_fips
),
policy_2020_end AS (
  SELECT
    state_fips,
    bbce_flag AS bbce_as_of_202012,
    bbce_income_limit_pct_fpl AS bbce_fpl_limit_202012,
    series_end_month
  FROM read_parquet(getvariable('snap_policy_urls'))
  WHERE year_month = '202012'
)
SELECT
  coalesce(s.state_abbr, r.state_abbr) AS state_abbr,
  s.program_status,
  round(r.rma_subsidy_5yr_usd / 1e6, 2) AS rma_subsidy_5yr_m_usd,
  round(r.rma_indemnity_5yr_usd / 1e6, 2) AS rma_indemnity_5yr_m_usd,
  round(r.rma_loss_ratio_5yr_weighted, 3) AS rma_loss_ratio_5yr_weighted,
  round(s.snap_benefits_5yr_usd / 1e6, 2) AS snap_benefits_5yr_m_usd,
  round(s.snap_avg_monthly_persons) AS snap_avg_monthly_persons,
  m.active_snap_stores,
  m.rural_snap_stores,
  m.rural_dollar_combo_stores,
  m.rural_grocery_stores,
  p.bbce_as_of_202012,
  p.bbce_fpl_limit_202012,
  p.series_end_month AS ers_snap_policy_cap
FROM snap_recent AS s
FULL OUTER JOIN rma_recent AS r
  ON r.state_fips = s.state_fips
LEFT JOIN retailer_mix AS m
  ON m.state_fips = coalesce(s.state_fips, r.state_fips)
LEFT JOIN policy_2020_end AS p
  ON p.state_fips = coalesce(s.state_fips, r.state_fips)
ORDER BY rma_subsidy_5yr_m_usd DESC NULLS LAST, state_abbr
LIMIT 60;
