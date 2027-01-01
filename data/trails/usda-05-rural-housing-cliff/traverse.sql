-- Trail USDA-05 · Rural housing exits and community anchor fragility
-- Section 515 rural rental loans, Housing Act of 1949, 42 U.S.C. § 1485(a)
-- https://www.govinfo.gov/content/pkg/USCODE-2024-title42/html/USCODE-2024-title42-chap8A-subchapIII-sec1485.htm
-- Rural Housing Service (RHS) Public Data Dictionary, April 2016, p. 2
-- https://www.sc.egov.usda.gov/data/files/MFH_Section_515/ActiveProjects/USDA-RUR.PDF#page=2
-- RHS Program Exit Data Dictionary, May 2023, p. 2
-- https://www.sc.egov.usda.gov/data/files/MFH/USDA%20Multifamily%20Housing%20Program%20Exit%20Data_Data%20Dictionary-May%202023.pdf#page=2
--
-- These are leads for checking community stability. Ownership changes do not
-- establish hospital closure, debt or insolvency. For hospital loans, check USDA
-- Rural Development Community Facilities (Assistance Listing Number, ALN 10.766)
-- and borrower financial statements. State context must not be summed by county.
-- Section 515/514 exit dates estimate final loan payoff. Verify restrictive-use
-- provisions and Section 521 rental assistance separately. No tenant details.
-- Standalone DuckDB example. The site does not execute this file.
LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
CREATE OR REPLACE TEMP TABLE trail_files AS
SELECT t.table_name, list_transform(t.members, lambda m: m.url) AS urls
FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t);
SET VARIABLE exits_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_rd_mfh_program_exits'))
  FROM trail_files WHERE table_name = 'usda_rd_mfh_program_exits'
);
SET VARIABLE typology_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usda_ers_county_typology_2025'))
  FROM trail_files WHERE table_name = 'usda_ers_county_typology_2025'
);
SET VARIABLE chows_urls = (
  SELECT coalesce(first(urls), error('Pending publication: cms_provider_chows'))
  FROM trail_files WHERE table_name = 'cms_provider_chows'
);
SET VARIABLE enroll_urls = (
  SELECT coalesce(first(urls), error('Pending publication: cms_provider_enrollments'))
  FROM trail_files WHERE table_name = 'cms_provider_enrollments'
);
SET VARIABLE reports_urls = (
  SELECT coalesce(first(urls), error('Pending publication: hospital_cost_reports'))
  FROM trail_files WHERE table_name = 'hospital_cost_reports'
);

-- County housing by projected exit period. Count one record per property in
-- the latest snapshot and preserve unmatched county classifications.
WITH latest AS (
  SELECT DISTINCT snapshot_date, project_mfis_id, county_fips, state_abbr, program_type,
         exit_cohort, total_units, is_unstacked_profit_motivated_expiring
  FROM read_parquet(getvariable('exits_urls'))
  QUALIFY snapshot_date = max(snapshot_date) OVER ()
), housing AS (
  SELECT snapshot_date, county_fips, state_abbr, program_type, exit_cohort,
         count(*) AS properties, sum(total_units) AS units,
         sum(CASE WHEN is_unstacked_profit_motivated_expiring THEN total_units
                  WHEN NOT is_unstacked_profit_motivated_expiring THEN 0 END) AS for_profit_units_without_tax_credits
  FROM latest
  WHERE exit_cohort IN ('2026_2030', '2031_2035') AND county_fips <> '00000'
    AND program_type IN ('514', '515')
  GROUP BY ALL
), typology AS (
  SELECT coalesce(county_fips_2022, county_fips) AS county_key, max(county_name) AS county_name,
         string_agg(DISTINCT attribute_code, ', ' ORDER BY attribute_code)
           FILTER (value_sentinel = 'numeric' AND value_num = 1) AS active_typology_flags
  FROM read_parquet(getvariable('typology_urls'))
  WHERE geo_vintage = '2022_modern'
  GROUP BY county_key
)
SELECT h.*, t.county_name, t.active_typology_flags
FROM housing h LEFT JOIN typology t ON t.county_key = h.county_fips
ORDER BY h.state_abbr, h.county_fips, h.program_type, h.exit_cohort;

-- State context only. Exclude provider numbers mapped to multiple states.
-- A cost report is a filing, not an outstanding balance. Keep the two
-- reporting periods visible and leave unknown state coverage blank.
WITH provider_state AS (
  SELECT ccn, min(state) AS state_abbr
  FROM read_parquet(getvariable('enroll_urls'))
  WHERE ccn IS NOT NULL AND state IS NOT NULL
  GROUP BY ccn HAVING count(DISTINCT state) = 1
), changes AS (
  SELECT s.state_abbr, count(DISTINCT c.chow_id) AS hospital_ownership_changes,
         min(c.effective_date) AS first_change, max(c.effective_date) AS last_change
  FROM read_parquet(getvariable('chows_urls')) c JOIN provider_state s USING (ccn)
  WHERE c.provider_type = 'hospital'
  GROUP BY s.state_abbr
), reports AS (
  SELECT s.state_abbr, count(DISTINCT h.report_id) AS hospital_cost_reports,
         min(h.fiscal_end) AS first_fiscal_end, max(h.fiscal_end) AS last_fiscal_end
  FROM read_parquet(getvariable('reports_urls')) h JOIN provider_state s USING (ccn)
  GROUP BY s.state_abbr
)
SELECT * FROM changes FULL OUTER JOIN reports USING (state_abbr)
ORDER BY state_abbr;
