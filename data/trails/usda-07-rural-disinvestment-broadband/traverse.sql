-- Trail USDA-07 · Rural commuting patterns by census tract, 2020
-- The published Census American Community Survey (ACS) county and district
-- files contain population and income only. Household internet subscriptions
-- require B28002. Until that table is available, report tract context alone.
-- Rural-Urban Commuting Area (RUCA) codes measure travel to work. They cannot
-- establish broadband, voter access or HRSA FORHP Medicare rural eligibility.
--
-- ZIP Code Tabulation Areas (ZCTAs) can drop PO Box and General Delivery ZIPs,
-- erasing Indian Country and frontier voters from a ZIP-based denominator.
-- USAspending ReConnect grant addresses can point to a recipient headquarters
-- county rather than the funded service area. Neither is a coverage measure.
-- For service availability check FCC Broadband Data Collection (BDC) locations
-- against statutory 100/20 and 25/3 Mbps thresholds under 47 U.S.C. § 1702.
-- Check jurisdiction boundaries first. In 10+ states elections can operate
-- below or outside county FIPS, including municipal subdivisions (cousub),
-- independent cities and Alaska election districts. Do not assign votes here.
-- Standalone DuckDB example. The site does not execute this file.
LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
CREATE OR REPLACE TEMP TABLE trail_files AS
SELECT t.table_name, list_transform(t.members, lambda m: m.url) AS urls
FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t);
SET VARIABLE tracts_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_ers_ruca_2020_tracts'))
  FROM trail_files WHERE table_name = 'usda_ers_ruca_2020_tracts'
);

-- Retain the published tract identifier, vintage and unclassified tracts.
-- No ZIP, farm, grant, election or county-level proxy is used.
SELECT t.*,
       CASE WHEN primary_ruca BETWEEN 1 AND 3 THEN 'Metropolitan'
            WHEN primary_ruca BETWEEN 4 AND 6 THEN 'Micropolitan'
            WHEN primary_ruca BETWEEN 7 AND 9 THEN 'Small town'
            WHEN primary_ruca = 10 THEN 'Rural'
            ELSE 'Unclassified' END AS commuting_context
FROM read_parquet(getvariable('tracts_urls')) t
ORDER BY county_fips_2023, primary_ruca;
