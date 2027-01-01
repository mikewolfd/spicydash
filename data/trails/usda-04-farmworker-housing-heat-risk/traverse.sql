-- Trail USDA-04 · Preserving rural rentals and farm labor housing
-- Section 515 finances rural rentals under 42 U.S.C. § 1485. Section 514
-- serves domestic farm labor as defined in 42 U.S.C. § 1484(f)(3).
-- For vacancies, eligible active farmworker households have first priority,
-- followed by retired or disabled farmworkers, with local workers first.
-- Since 2018, qualifying H-2A workers can be in the active group.
-- See 7 CFR Part 3560 Subpart L (off-farm), Subpart M (on-farm),
-- § 3560.11 and the off-farm tenant priorities in § 3560.577.
-- https://www.law.cornell.edu/uscode/text/42/1484
-- https://www.rd.usda.gov/sites/default/files/WA_Rural_Developments_JUL_2018.pdf
--
-- H-2A is a separate labor program. Employer housing obligations under
-- 20 CFR § 655.122(d) do not establish tenancy or Section 514 eligibility.
-- A parallel county housing squeeze is a question to investigate. When Labor
-- Department data arrive, examine certified jobs by worksite county, including
-- contractor worksites on Addendum B. Never infer residents from job counts.
-- Tenant data below 11 households stay withheld. No tenant data are used.
-- Standalone DuckDB example. The site does not execute this file.
LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
CREATE OR REPLACE TEMP TABLE trail_files AS
SELECT t.table_name, list_transform(t.members, lambda m: m.url) AS urls
FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t);
SET VARIABLE rd_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_rd_mfh_active_projects'))
  FROM trail_files WHERE table_name = 'usda_rd_mfh_active_projects'
);
SET VARIABLE poverty_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_ers_poverty_area_2025'))
  FROM trail_files WHERE table_name = 'usda_ers_poverty_area_2025'
);
SET VARIABLE perils_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_rma_cause_of_loss_monthly'))
  FROM trail_files WHERE table_name = 'usda_rma_cause_of_loss_monthly'
);

-- 1. Keep the two housing programs separate. Count each active property once
-- in the latest snapshot. Authorized Section 521 rental assistance (RA) units
-- cannot establish occupancy or when restrictive-use provisions expire.
WITH properties AS (
  SELECT DISTINCT snapshot_date, project_mfis_id, state_abbr, county_fips, county_name,
         program_type, total_units, rental_assistance_units
  FROM read_parquet(getvariable('rd_urls'))
  QUALIFY snapshot_date = max(snapshot_date) OVER ()
), housing AS (
  SELECT county_fips, state_abbr, program_type, snapshot_date, max(county_name) AS county_name,
         count(*) AS properties, sum(total_units) AS units,
         sum(rental_assistance_units) AS reported_authorized_ra_units,
         count(*) FILTER (rental_assistance_units IS NULL) AS properties_missing_ra
  FROM properties
  WHERE program_type IN ('514', '515') AND county_fips <> '00000'
  GROUP BY county_fips, state_abbr, program_type, snapshot_date
), poverty AS (
  SELECT county_fips_2022 AS county_fips, count(is_persistent_poverty) AS tracts_assessed,
         count(*) FILTER (is_persistent_poverty) AS persistent_poverty_tracts
  FROM read_parquet(getvariable('poverty_urls'))
  WHERE NOT upstream_erratum_flag AND county_fips_2022 IS NOT NULL
  GROUP BY county_fips_2022
)
SELECT h.*, p.tracts_assessed, p.persistent_poverty_tracts
FROM housing h LEFT JOIN poverty p USING (county_fips)
ORDER BY program_type, units DESC, county_fips;

-- 2. Separate crop-peril exposure only. Monthly causes are non-additive
-- across perils and months. These flags describe reported crop losses,
-- excluding the open 2025–2026 crop years. Specialty crops covered by the
-- Farm Service Agency Noninsured Crop Disaster Assistance Program (NAP)
-- can be missing. For human heat and smoke, use NOAA wet bulb globe
-- temperature (WBGT) and EPA Air Quality System (AQS) PM2.5 at worksites.
SELECT DISTINCT county_fips, commodity_year, month_of_loss, cause_of_loss_desc
FROM read_parquet(getvariable('perils_urls'))
WHERE commodity_year <= 2024 AND NOT is_residual_all_other_county
  AND regexp_matches(cause_of_loss_desc, 'heat|drought|fire', 'i')
ORDER BY county_fips, commodity_year, month_of_loss, cause_of_loss_desc;
