"""Run all seven standalone queries with Python DuckDB and httpfs.

By default require published sources. --allow-staged adds small Parquet inputs
only for named USDA tables missing from the live manifest. These test the local
reader assumptions and arithmetic, not the unpublished producer's schema.
"""
import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb

ROOT = Path(__file__).resolve().parents[1]
# The shapes below follow the USDA dashboard readers. Include withheld cells
# with numeric payloads, duplicate snapshots and a gap in a ten-year window.
STAGED = {
    "usda_coa_county_core": """
      SELECT '01001' county_geo_key, '01001' county_fips_2020, '01' state_fips, 'A' county_name,
             census_year, metric_code, value_sentinel, 'acres' unit_desc, value_num, false is_suppressed
      FROM (VALUES (2017), (2022)) y(census_year)
      CROSS JOIN (VALUES ('macdonald_midpoint_acres','lower_bound_ge_2000',2000),
                         ('acres_2000_plus_farms','numeric',12000),
                         ('ops_2000_plus_acres','numeric',3)) m(metric_code,value_sentinel,value_num)""",
    "usda_coa_suppression_ledger": """
      SELECT '01' state_fips, 2022 census_year, commodity_group,
             0.25 suppressed_county_share, 0.15 suppressed_farm_share
      FROM (VALUES ('broilers'), ('sales_total')) t(commodity_group)""",
    "usda_rma_county_year_summary": """
      SELECT county_fips, 'A' county_name, 'AL' state_abbr, yr commodity_year,
             county_fips = '01999' is_residual_all_other_county, 30 subsidy_amount_usd,
             750::DECIMAL(18,2) liability_amount_usd, 20 producer_paid_premium_usd, 50 total_premium_usd,
             30 indemnity_amount_usd
      FROM range(2015, 2027) t(yr) CROSS JOIN (VALUES ('01001'), ('01003'), ('01999')) c(county_fips)
      WHERE county_fips <> '01003' OR yr <> 2020""",
    "usda_fns_snap_state_monthly": """
      SELECT '01' state_fips, 'AL' state_abbr, DATE '2026-07-01' report_month_date,
             2026 fiscal_year, 'snap_active' program_status, 7 persons_participating, 900 benefits_cost_usd""",
    "usda_rd_mfh_active_projects": """
      SELECT '01001' county_fips, 'A' county_name, 'AL' state_abbr, 'p' project_mfis_id,
             '514' program_type, 40 total_units, 12 rental_assistance_units, snapshot_date
      FROM (VALUES ('2025-06-01'), ('2026-06-01'), ('2026-06-01')) t(snapshot_date)""",
    "usda_ers_poverty_area_2025": """
      SELECT '01001' county_fips_2022, true is_persistent_poverty, upstream_erratum_flag
      FROM (VALUES (true), (false)) t(upstream_erratum_flag)""",
    "usda_rma_cause_of_loss_monthly": """
      SELECT '01001' county_fips, commodity_year, 7 month_of_loss, 'Heat' cause_of_loss_desc,
             false is_residual_all_other_county FROM (VALUES (2024), (2024), (2025)) t(commodity_year)""",
    "usda_rd_mfh_program_exits": """
      SELECT '01001' county_fips, 'AL' state_abbr, 'p' project_mfis_id, '514' program_type,
             '2026_2030' exit_cohort, 40 total_units, true is_unstacked_profit_motivated_expiring,
             snapshot_date FROM (VALUES ('2025-06-01'), ('2026-06-01'), ('2026-06-01')) t(snapshot_date)""",
    "usda_ers_county_typology_2025": """
      SELECT '01001' county_fips_2022, '01001' county_fips, 'A' county_name, 'X' attribute_code,
             'numeric' value_sentinel, 1 value_num, '2022_modern' geo_vintage""",
    "usda_coa_livestock_concentration": """
      SELECT '01001' county_geo_key, '01001' county_fips_2020, '01' state_fips, 'A' county_name,
             2022 census_year, species, '100000+' large_tier_threshold_desc,
             metric_code, 'D' value_sentinel, true is_suppressed, 999 value_num, true is_derived_bound,
             100 bounds_lb, 200 bounds_ub
      FROM (VALUES ('broilers'), ('turkeys')) s(species)
      CROSS JOIN (VALUES ('sales_head'), ('inventory_head'), ('large_tier_head_share_pct')) t(metric_code)""",
    "usda_ers_ruca_2020_tracts": """
      SELECT '01001000100' tract_fips_2020, '01001' county_fips_2023, 10 primary_ruca""",
}


def check_rows(number, result, rows):
    if number == 1:
        assert len(rows) == 1 and rows[0]["census_year"] == 2022
        assert rows[0]["midpoint_acres"] is None and rows[0]["top_bracket_mean_acres"] == 4000
    elif number == 2 and result == 1:
        assert [r["loss_ratio_10yr_rolling"] for r in rows if r["loss_ratio_10yr_rolling"] is not None] == [0.6]
        assert all(r["county_fips"] != "01999" for r in rows)
        for row in rows:
            settled = row["commodity_year"] <= 2024
            assert row["liability_amount_usd"] == 750
            assert row["indemnity_minus_producer_premium"] == (10 if settled else None)
            assert row["loss_ratio"] == (0.6 if settled else None)
    elif number == 2:
        assert len(rows) == 1 and rows[0]["benefits_cost_usd"] == 900 and "county_fips" not in rows[0]
    elif number == 4 and result == 1:
        assert len(rows) == 1 and rows[0]["units"] == 40 and rows[0]["tracts_assessed"] == 1
    elif number == 4:
        assert len(rows) == 1 and rows[0]["commodity_year"] == 2024
    elif number == 5:
        assert len(rows) == 1 and rows[0]["units"] == 40
    elif number == 6:
        assert [(r["species"], r["count_basis"]) for r in rows] == [
            ("broilers", "sales_head"), ("turkeys", "inventory_head")
        ]
        for row in rows:
            assert row["published_count"] is None and row["large_tier_share_pct"] is None
            assert (row["recovered_lower_bound"], row["recovered_upper_bound"]) == (100, 200)
    elif number == 7:
        assert len(rows) == 1 and rows[0]["commuting_context"] == "Rural"
        assert rows[0]["tract_fips_2020"] == "01001000100"


def check_rma_flags(conn, query, folder):
    # Reuse the same unflagged input, then deliberately reverse the date
    # fallback for one open and one settled year. Other rows keep null flags.
    flagged = str(Path(folder, "flagged.parquet"))
    conn.execute("""
      COPY (
        SELECT *, CASE WHEN county_fips = '01001' AND commodity_year = 2025 THEN true
                       WHEN county_fips = '01003' AND commodity_year = 2024 THEN false
                  END AS is_settled_crop_year
        FROM read_parquet(getvariable('rma_urls'))
      ) TO ? (FORMAT PARQUET)
    """, [flagged])
    conn.execute("SET VARIABLE rma_urls = [?]", [flagged])
    cursor = conn.execute(query)
    columns = [item[0] for item in cursor.description]
    records = (dict(zip(columns, row)) for row in cursor.fetchall())
    rows = {(r["county_fips"], r["commodity_year"]): r for r in records}
    settled = rows["01001", 2025]
    assert settled["settlement_status"] == "settled" and settled["loss_ratio_10yr_rolling"] == 0.6
    assert settled["indemnity_minus_producer_premium"] == 10
    opened = rows["01003", 2024]
    assert opened["settlement_status"] == "preliminary" and opened["loss_ratio"] is None
    assert opened["indemnity_minus_producer_premium"] is None
    assert rows["01001", 2026]["settlement_status"] == "preliminary"


def run_trail(conn, path, folder, allow_staged):
    sql = path.read_text()
    number = int(path.parent.name.split("-")[1])
    requested = {name for name in STAGED if f"'{name}'" in sql}
    fixtures = set()
    results = []
    for stmt in conn.extract_statements(sql):
        cursor = conn.execute(stmt.query)
        if "CREATE OR REPLACE TEMP TABLE trail_files" in stmt.query and allow_staged:
            available = {r[0] for r in conn.execute("SELECT table_name FROM trail_files").fetchall()}
            fixtures = requested - available
            for name in sorted(fixtures):
                file = str(Path(folder, name + ".parquet"))
                conn.execute(f"COPY ({STAGED[name]}) TO ? (FORMAT PARQUET)", [file])
                conn.execute("INSERT INTO trail_files VALUES (?, [?])", [name, file])
        if stmt.type == duckdb.StatementType.SELECT:
            columns = [item[0] for item in cursor.description]
            rows = cursor.fetchall()
            results.append(len(rows))
            if fixtures and fixtures == requested and not (number == 5 and len(results) == 2):
                check_rows(number, len(results), [dict(zip(columns, row)) for row in rows])
                if number == 2 and len(results) == 1:
                    check_rma_flags(conn, stmt.query, folder)
    assert len(results) == {2: 2, 3: 5, 4: 2, 5: 2}.get(number, 1)
    print(f"{path.parent.name}: {results} rows. Fixtures: {', '.join(sorted(fixtures)) or 'none'}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--allow-staged", action="store_true")
    args = parser.parse_args()
    paths = sorted((ROOT / "data/trails").glob("usda-*/traverse.sql"))
    assert len(paths) == 7
    with TemporaryDirectory(dir=ROOT) as folder, duckdb.connect(config={"threads": 4}) as conn:
        conn.execute("LOAD httpfs; SET http_timeout=90")
        for path in paths:
            run_trail(conn, path, folder, args.allow_staged)
