-- Trail USDA-06: County livestock concentration (large-tier shares and deterministic [bounds_lb, bounds_ub]
-- on (D)-suppressed counties) paired with USDA NRCS conservation awards and EPA TRI releases.
-- Example query for DuckDB. The site does not run or read this file.
-- Resolves live Parquet URLs from the current SpicyGov catalog pointer (no hardcoded release hashes).
-- Caveats:
--   1. Suppressed (D) county headcounts keep value_num = NULL and report Yi et al. (2021) deterministic
--      [bounds_lb, bounds_ub] only when is_derived_bound = true.
--   2. State-level suppressed_county_share from usda_coa_suppression_ledger is always shown alongside
--      county concentration so missing-not-at-random (D) gaps stay visible.
INSTALL httpfs; LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
SET VARIABLE coa_livestock_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_coa_livestock_concentration'
);
SET VARIABLE coa_state_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_coa_state_series'
);
SET VARIABLE coa_suppression_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_coa_suppression_ledger'
);
SET VARIABLE awards_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usaspending_awards'
);
SET VARIABLE tx_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usaspending_transactions'
);
SET VARIABLE tri_fac_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'epa_tri_facilities'
);
SET VARIABLE tri_rel_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'epa_tri_releases'
);

WITH state_codes AS (
  SELECT DISTINCT state_fips, state_abbr
  FROM read_parquet(getvariable('coa_state_urls'))
  WHERE state_fips <> '00'
),
livestock_2022 AS (
  SELECT
    county_geo_key,
    county_fips_2020,
    state_fips,
    county_name,
    species,
    max(large_tier_threshold_desc) AS large_tier_threshold,
    max(CASE WHEN metric_code = 'inventory_head' THEN value_num END) AS inventory_head,
    max(CASE WHEN metric_code = 'inventory_head' THEN is_suppressed END) AS inventory_is_suppressed_d,
    max(CASE WHEN metric_code = 'inventory_head' AND is_derived_bound THEN bounds_lb END) AS inventory_bounds_lb,
    max(CASE WHEN metric_code = 'inventory_head' AND is_derived_bound THEN bounds_ub END) AS inventory_bounds_ub,
    max(CASE WHEN metric_code = 'large_tier_head_share_pct' THEN value_num END) AS large_tier_head_share_pct
  FROM read_parquet(getvariable('coa_livestock_urls'))
  WHERE census_year = 2022
    AND species IN ('cattle_on_feed', 'hogs_pigs', 'broilers', 'cattle_milk_cows')
  GROUP BY county_geo_key, county_fips_2020, state_fips, county_name, species
),
state_suppression AS (
  SELECT
    state_fips,
    commodity_group AS species,
    max(suppressed_county_share) AS state_suppressed_county_share
  FROM read_parquet(getvariable('coa_suppression_urls'))
  WHERE census_year = 2022
  GROUP BY state_fips, commodity_group
),
nrcs_state_awards AS (
  SELECT
    tx.recipient_state_code AS state_abbr,
    count(DISTINCT a.award_key) AS nrcs_award_count,
    sum(tx.federal_action_obligation) AS nrcs_obligations_usd
  FROM read_parquet(getvariable('awards_urls')) AS a
  JOIN read_parquet(getvariable('tx_urls')) AS tx
    ON tx.award_key = a.award_key
   AND tx.awarding_agency_code = a.awarding_agency_code
  WHERE a.awarding_agency_code = '012'
    AND (
      lower(coalesce(tx.raw_cells_json, '')) LIKE '%natural resources conservation%'
      OR lower(coalesce(tx.raw_cells_json, '')) LIKE '%eqip%'
      OR lower(coalesce(tx.raw_cells_json, '')) LIKE '%ewp%'
    )
  GROUP BY tx.recipient_state_code
),
tri_county AS (
  SELECT
    f.state AS state_abbr,
    upper(trim(f.county)) AS county_upper,
    sum(r.total_releases) AS tri_total_releases_lbs
  FROM read_parquet(getvariable('tri_fac_urls')) AS f
  JOIN read_parquet(getvariable('tri_rel_urls')) AS r
    ON r.reporting_year = f.reporting_year
   AND r.tri_facility_id = f.tri_facility_id
  WHERE r.unit_of_measure = 'Pounds'
  GROUP BY f.state, upper(trim(f.county))
)
SELECT
  l.county_geo_key,
  l.county_fips_2020,
  sc.state_abbr,
  l.county_name,
  l.species,
  l.large_tier_threshold,
  round(l.inventory_head) AS inventory_head,
  l.inventory_is_suppressed_d,
  round(l.inventory_bounds_lb) AS inventory_bounds_lb,
  round(l.inventory_bounds_ub) AS inventory_bounds_ub,
  round(l.large_tier_head_share_pct, 1) AS large_tier_head_share_pct,
  round(100.0 * s.state_suppressed_county_share, 1) AS state_suppressed_county_share_pct,
  round(coalesce(t.tri_total_releases_lbs, 0), 1) AS county_tri_releases_lbs,
  coalesce(n.nrcs_award_count, 0) AS state_nrcs_awards,
  round(coalesce(n.nrcs_obligations_usd, 0) / 1e6, 2) AS state_nrcs_obligations_m_usd
FROM livestock_2022 AS l
LEFT JOIN state_codes AS sc
  ON sc.state_fips = l.state_fips
LEFT JOIN state_suppression AS s
  ON s.state_fips = l.state_fips AND s.species = l.species
LEFT JOIN tri_county AS t
  ON t.state_abbr = sc.state_abbr AND t.county_upper = upper(trim(l.county_name))
LEFT JOIN nrcs_state_awards AS n
  ON n.state_abbr = sc.state_abbr
ORDER BY coalesce(l.inventory_head, l.inventory_bounds_ub, 0) DESC, l.county_geo_key
LIMIT 50;
