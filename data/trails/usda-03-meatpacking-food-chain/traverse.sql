-- Trail USDA-03 · Meatpacking federal procurement, lobbying and chemical releases (FSIS MPI, OSHA and WHD pending)
-- Pending: USDA Food Safety and Inspection Service meat, poultry and egg
-- inspection directory (FSIS MPI), Occupational Safety and Health Administration
-- (OSHA) inspections and Wage and Hour Division (WHD) cases. This cannot
-- establish plant throughput, worker safety, violations or human exposure.
-- USAspending only covers the agencies and fiscal years in the release.
-- A broad agency 012 search also includes Rural Development loan face values,
-- even for repaid loans. Restrict procurement to contract actions here.
-- Name matches are leads only. Keep organization amounts out of chemical rows.
-- Standalone DuckDB example. The site does not execute this file.
LOAD httpfs;

SET VARIABLE spicygov_manifest_url = (
  SELECT 'https://data.spicygov.ai/' || ltrim(release_manifest.remote_key, '/')
  FROM read_json('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
);
CREATE OR REPLACE TEMP TABLE trail_files AS
SELECT t.table_name, list_transform(t.members, lambda m: m.url) AS urls
FROM read_json(getvariable('spicygov_manifest_url')), unnest(logical_tables) AS u(t);
SET VARIABLE fac_urls = (
  SELECT coalesce(first(urls), error('Pending publication: epa_tri_facilities'))
  FROM trail_files WHERE table_name = 'epa_tri_facilities'
);
SET VARIABLE rel_urls = (
  SELECT coalesce(first(urls), error('Pending publication: epa_tri_releases'))
  FROM trail_files WHERE table_name = 'epa_tri_releases'
);
SET VARIABLE tx_urls = (
  SELECT coalesce(first(urls), error('Pending publication: usaspending_transactions'))
  FROM trail_files WHERE table_name = 'usaspending_transactions'
);
SET VARIABLE filings_urls = (
  SELECT coalesce(first(urls), error('Pending publication: lobbying_filings'))
  FROM trail_files WHERE table_name = 'lobbying_filings'
);
SET VARIABLE activities_urls = (
  SELECT coalesce(first(urls), error('Pending publication: lobbying_activities'))
  FROM trail_files WHERE table_name = 'lobbying_activities'
);
SET VARIABLE meetings_urls = (
  SELECT coalesce(first(urls), error('Pending publication: oira_meetings'))
  FROM trail_files WHERE table_name = 'oira_meetings'
);

CREATE OR REPLACE TEMP TABLE plants AS
SELECT reporting_year, tri_facility_id, facility_name, state,
       upper(trim(coalesce(nullif(standardized_parent_company_name, ''),
                           nullif(parent_company_name, ''), facility_name))) AS org_name
FROM read_parquet(getvariable('fac_urls'))
WHERE naics_primary LIKE '3116%';

-- 1. Federal procurement by recipient and fiscal year. Missing agencies
-- (including 012 where unpublished) cannot be interpreted as zero awards.
SELECT upper(trim(recipient_name)) AS org_name, fiscal_year, awarding_agency_code,
       count(DISTINCT award_key) AS contracts, sum(federal_action_obligation) AS obligations_usd
FROM read_parquet(getvariable('tx_urls'))
WHERE award_family = 'contracts' AND upper(trim(recipient_name)) IN (SELECT org_name FROM plants)
GROUP BY ALL ORDER BY org_name, fiscal_year, awarding_agency_code;

-- 2. Lobbying Disclosure Act filings mentioning agriculture, food, environment
-- or clean air and water. Count a filing once even if several issues match.
-- Filing expenses or income cannot be attributed to individual issues.
SELECT upper(trim(client_name)) AS org_name, filing_year, count(DISTINCT filing_uuid) AS filings
FROM read_parquet(getvariable('filings_urls'))
WHERE upper(trim(client_name)) IN (SELECT org_name FROM plants)
  AND filing_uuid IN (
    SELECT filing_uuid FROM read_parquet(getvariable('activities_urls'))
    WHERE general_issue_code IN ('AGR', 'FOO', 'ENV', 'CAW')
  )
GROUP BY ALL ORDER BY org_name, filing_year;

-- 3. White House regulatory review meetings requested on any subject.
SELECT upper(trim(requestor_organization)) AS org_name, count(DISTINCT meeting_id) AS meetings
FROM read_parquet(getvariable('meetings_urls'))
WHERE upper(trim(requestor_organization)) IN (SELECT org_name FROM plants)
GROUP BY ALL ORDER BY org_name;

-- 4. Catalog check, one report per row. Preserve native units, including
-- dioxins in grams. Keep persistent, bioaccumulative and toxic chemicals
-- (PBTs) distinct. Mass cannot measure toxic equivalence.
SELECT p.reporting_year, p.tri_facility_id, p.facility_name, p.state, p.org_name,
       r.release_record_id, r.chemical_name, r.unit_of_measure,
       r.onsite_releases_num, r.offsite_releases_num
FROM plants p JOIN read_parquet(getvariable('rel_urls')) r USING (reporting_year, tri_facility_id)
ORDER BY reporting_year, tri_facility_id, chemical_name;

-- 5. The catalog lacks individual media and Section 6.1 publicly owned
-- treatment works (POTW) transfers. Read EPA's 2025 TRI Basic file separately.
-- Its revision date can differ. Never add it to result 4. POTW treatment
-- and release transfers are separate from direct surface water releases.
-- EPA serves GET only. Limit the full download setting to this one CSV.
SET force_download = true;
CREATE OR REPLACE TEMP TABLE tri_media AS
SELECT "1. YEAR" AS reporting_year, "2. TRIFD" AS tri_facility_id,
       "4. FACILITY NAME" AS facility_name, "36. DOC_CTRL_NUM" AS form_id,
       "37. CHEMICAL" AS chemical_name, "39. TRI CHEMICAL/COMPOUND ID" AS chemical_id,
       "47. PBT" AS pbt, "51. UNIT OF MEASURE" AS unit_of_measure,
       "52. 5.1 - FUGITIVE AIR" AS fugitive_air, "53. 5.2 - STACK AIR" AS stack_air,
       "54. 5.3 - WATER" AS surface_water,
       "56. 5.4.1 - UNDERGROUND CL I" AS underground_class_i,
       "57. 5.4.2 - UNDERGROUND C II-V" AS underground_class_ii_v,
       "59. 5.5.1A - RCRA C LANDFILL" AS hazardous_landfill,
       "60. 5.5.1B - OTHER LANDFILLS" AS other_landfills,
       "61. 5.5.2 - LAND TREATMENT" AS land_treatment,
       "63. 5.5.3A - RCRA SURFACE IM" AS hazardous_impoundment,
       "64. 5.5.3B - OTHER SURFACE I" AS other_impoundments,
       "65. 5.5.4 - OTHER DISPOSAL" AS other_disposal,
       "67. 6.1 - POTW - TRNS RLSE" AS potw_transfer_for_release,
       "68. 6.1 - POTW - TRNS TRT" AS potw_transfer_for_treatment
FROM read_csv('https://data.epa.gov/efservice/downloads/tri/mv_tri_basic_download/2025_US/csv',
              header = true, all_varchar = true, delim = ',', quote = '"', escape = '"')
WHERE "30. PRIMARY NAICS" LIKE '3116%';
RESET force_download;

WITH by_medium AS (
  UNPIVOT tri_media
  ON COLUMNS(* EXCLUDE (reporting_year, tri_facility_id, facility_name, form_id,
                        chemical_name, chemical_id, pbt, unit_of_measure))
  INTO NAME medium VALUE reported_amount
)
SELECT *, try_cast(reported_amount AS DOUBLE) AS amount_in_reported_unit
FROM by_medium
ORDER BY tri_facility_id, chemical_id, form_id, medium;
