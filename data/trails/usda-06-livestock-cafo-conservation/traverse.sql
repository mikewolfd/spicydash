-- Trail USDA-06 · Livestock concentration and recovery of withheld (D) ranges
-- National Agricultural Statistics Service (NASS) farm size brackets differ
-- from the Large concentrated animal feeding operation (CAFO) thresholds in
-- 40 CFR § 122.23(b)(4). Animal type, weight and waste handling matter.
-- Broiler counts measure birds sold during the year. Cattle, hogs, layers
-- and turkeys use inventory on census day. Keep those measures separate.
--
-- Live animal production (NAICS 112) is outside the ordinary EPCRA § 313
-- Toxics Release Inventory industry list. The 2018 FARM Act covers a separate
-- animal-waste air reporting provision. For Clean Water Act compliance use
-- EPA ECHO National Pollutant Discharge Elimination System (NPDES) CAFO
-- permits and enforcement records, with verified facility identifiers.
-- USAspending agency 012 obligations lack EQIP practice detail. Use Natural
-- Resources Conservation Service (NRCS) RCA practice codes for conservation:
-- 366 anaerobic digester, 359 waste treatment lagoon, 313 waste storage,
-- 340 cover crop and 391 riparian forest buffer. Neither source is joined here.
-- Standalone DuckDB example. The site does not execute this file.
LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
CREATE OR REPLACE TEMP TABLE trail_files AS
SELECT t.table_name, list_transform(t.members, lambda m: m.url) AS urls
FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t);
SET VARIABLE livestock_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_coa_livestock_concentration'))
  FROM trail_files WHERE table_name = 'usda_coa_livestock_concentration'
);
SET VARIABLE suppression_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_coa_suppression_ledger'))
  FROM trail_files WHERE table_name = 'usda_coa_suppression_ledger'
);

-- Retain each agricultural geography even if there is no county FIPS code.
-- Keep (D) unknown, (Z) below reporting precision and missing bounds distinct.
WITH livestock AS (
  SELECT county_geo_key, county_fips_2020, state_fips, county_name, census_year, species,
         large_tier_threshold_desc, metric_code, value_sentinel,
         coalesce(is_suppressed, false) OR upper(coalesce(value_sentinel, '')) IN ('D', '(D)') AS withheld,
         CASE WHEN upper(coalesce(value_sentinel, '')) NOT IN ('Z', '(Z)') THEN value_num END AS value_num,
         is_derived_bound, bounds_lb, bounds_ub
  FROM read_parquet(getvariable('livestock_urls'))
  WHERE census_year = 2022
), counts AS (
  SELECT *, withheld AND is_derived_bound AND bounds_lb >= 0 AND bounds_ub >= bounds_lb AS has_bounds
  FROM livestock
  WHERE metric_code = CASE WHEN species = 'broilers' THEN 'sales_head' ELSE 'inventory_head' END
), shares AS (
  SELECT county_geo_key, census_year, species, large_tier_threshold_desc,
         CASE WHEN NOT withheld THEN value_num END AS large_tier_share_pct,
         value_sentinel AS share_status
  FROM livestock WHERE metric_code = 'large_tier_head_share_pct'
), ledger AS (
  SELECT state_fips, census_year, commodity_group AS species,
         round(100 * suppressed_county_share, 1) AS state_counties_withheld_pct
  FROM read_parquet(getvariable('suppression_urls')) WHERE census_year = 2022
)
SELECT c.county_geo_key, c.county_fips_2020, c.state_fips, c.county_name, c.census_year, c.species,
       c.metric_code AS count_basis, c.value_sentinel AS count_status,
       CASE WHEN NOT c.withheld THEN c.value_num END AS published_count,
       CASE WHEN c.has_bounds THEN c.bounds_lb END AS recovered_lower_bound,
       CASE WHEN c.has_bounds THEN c.bounds_ub END AS recovered_upper_bound,
       coalesce(s.large_tier_threshold_desc, c.large_tier_threshold_desc) AS nass_size_bracket,
       s.large_tier_share_pct, s.share_status, l.state_counties_withheld_pct
FROM counts c
LEFT JOIN shares s USING (county_geo_key, census_year, species)
LEFT JOIN ledger l ON l.state_fips = c.state_fips AND l.census_year = c.census_year AND l.species = c.species
ORDER BY c.species, c.state_fips, c.county_geo_key;
