-- Trail USDA-07: Rural disinvestment and farm broadband gaps — Census of Agriculture farm internet
-- adoption paired with ERS RUCA/FAR frontier ZIP remoteness, USDA RD ReConnect broadband awards,
-- and peer civic voting-access context from the dad_data (eavs-clc) catalog.
-- Example query for DuckDB. The site does not run or read this file.
-- Resolves live Parquet URLs from current SpicyGov and dad_data catalog pointers (no hardcoded release hashes).
INSTALL httpfs; LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
SET VARIABLE dad_pointer_release = (
  SELECT release_id
  FROM read_json('https://dad.spicygov.ai/ddk-catalogs/eavs-clc/current.json')
);
SET VARIABLE coa_county_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_coa_county_core'
);
SET VARIABLE coa_state_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_coa_state_series'
);
SET VARIABLE ruca_zip_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_ers_ruca_2020_zips'
);
SET VARIABLE far_zip_urls = (
  SELECT list_transform(t.members, m -> m.url)
  FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t)
  WHERE t.table_name = 'usda_ers_far_2020_zips'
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

WITH state_codes AS (
  SELECT DISTINCT state_fips, state_abbr
  FROM read_parquet(getvariable('coa_state_urls'))
  WHERE state_fips <> '00'
),
farm_broadband AS (
  SELECT
    county_geo_key,
    county_fips_2020,
    state_fips,
    county_name,
    max(CASE WHEN metric_code = 'farm_operations_count' AND NOT is_suppressed THEN value_num END) AS farms_2022,
    max(CASE WHEN metric_code = 'internet_access_ops_count' AND NOT is_suppressed THEN value_num END) AS farms_with_internet,
    max(CASE WHEN metric_code = 'internet_broadband_ops_count' AND NOT is_suppressed THEN value_num END) AS farms_with_broadband
  FROM read_parquet(getvariable('coa_county_urls'))
  WHERE census_year = 2022
    AND metric_code IN ('farm_operations_count', 'internet_access_ops_count', 'internet_broadband_ops_count')
  GROUP BY county_geo_key, county_fips_2020, state_fips, county_name
),
state_frontier_zips AS (
  SELECT
    r.state_abbr,
    count(*) AS total_zips,
    count(*) FILTER (WHERE r.primary_ruca >= 7) AS rural_small_town_zips,
    count(*) FILTER (WHERE f.far_level_1) AS far_level_1_zips,
    count(*) FILTER (WHERE f.far_level_4) AS far_level_4_zips
  FROM read_parquet(getvariable('ruca_zip_urls')) AS r
  LEFT JOIN read_parquet(getvariable('far_zip_urls')) AS f
    ON f.zcta5 = r.zcta5
  GROUP BY r.state_abbr
),
reconnect_awards AS (
  SELECT
    tx.recipient_state_code AS state_abbr,
    count(DISTINCT a.award_key) AS rd_reconnect_awards,
    sum(tx.federal_action_obligation) AS rd_reconnect_obligations_usd
  FROM read_parquet(getvariable('awards_urls')) AS a
  JOIN read_parquet(getvariable('tx_urls')) AS tx
    ON tx.award_key = a.award_key
   AND tx.awarding_agency_code = a.awarding_agency_code
  WHERE a.awarding_agency_code = '012'
    AND lower(coalesce(tx.raw_cells_json, '')) LIKE '%reconnect%'
  GROUP BY tx.recipient_state_code
)
SELECT
  fb.county_geo_key,
  fb.county_fips_2020,
  sc.state_abbr,
  fb.county_name,
  round(fb.farms_2022) AS farms_2022,
  round(fb.farms_with_internet) AS farms_with_internet,
  round(fb.farms_with_broadband) AS farms_with_broadband,
  round(100.0 * fb.farms_with_broadband / nullif(fb.farms_2022, 0), 1) AS broadband_farm_share_pct,
  sz.rural_small_town_zips AS state_rural_zips,
  sz.far_level_4_zips AS state_most_remote_far4_zips,
  coalesce(ra.rd_reconnect_awards, 0) AS state_rd_reconnect_awards,
  round(coalesce(ra.rd_reconnect_obligations_usd, 0) / 1e6, 2) AS state_rd_reconnect_m_usd,
  getvariable('dad_pointer_release') AS dad_data_eavs_clc_peer_release
FROM farm_broadband AS fb
LEFT JOIN state_codes AS sc
  ON sc.state_fips = fb.state_fips
LEFT JOIN state_frontier_zips AS sz
  ON sz.state_abbr = sc.state_abbr
LEFT JOIN reconnect_awards AS ra
  ON ra.state_abbr = sc.state_abbr
WHERE fb.farms_2022 >= 100
ORDER BY broadband_farm_share_pct ASC NULLS LAST, fb.farms_2022 DESC
LIMIT 50;
