-- Verified Trail Route Discovery: Organizations to Flagged Governance & Ownership Conflicts
-- DuckDB with httpfs. Discovers shortest conflict-free routes across all 5 catalogs.
INSTALL httpfs; LOAD httpfs;

WITH RECURSIVE
graph AS MATERIALIZED (
  SELECT * FROM read_json(
    'https://data.spicygov.ai/ddk-catalogs/federation/objects/711196b8d6c89a1574feeee7fee3870b5ab6464bcb45595406383ca54bedbf47/record-graph.json',
    format = 'unstructured',
    columns = {
      nodes: 'STRUCT(catalogId VARCHAR, alias VARCHAR)[]',
      edges: 'STRUCT(id VARCHAR, nulls VARCHAR, source STRUCT(node INTEGER, "when" JSON), target STRUCT(node INTEGER, "when" JSON))[]'
    }
  )
),
datasets AS (
  SELECT unnest(nodes) AS ds, generate_subscripts(nodes, 1) - 1 AS n FROM graph
),
links AS (
  SELECT unnest(edges) AS e FROM graph
),
arcs AS (
  SELECT e.source.node AS src, e.target.node AS dst, e.id AS id, 'forward' AS direction,
         e.source."when" AS departure, e.target."when" AS arrival
  FROM links WHERE e.nulls <> 'reject'
  UNION ALL
  SELECT e.target.node, e.source.node, e.id, 'reverse',
         e.target."when", e.source."when"
  FROM links WHERE e.nulls <> 'reject'
),
conditions AS (
  SELECT src, arcs.id, direction, c.value->>'field' AS field_name, c.value->'equals' AS expected
  FROM arcs, json_each(coalesce(departure->'all', json_array(departure))) c
  WHERE departure IS NOT NULL
),
conflicts AS (
  SELECT l.id AS prior_id, l.direction AS opposite, r.id AS next_id, r.direction AS next_direction
  FROM conditions l JOIN conditions r USING (src, field_name)
  WHERE l.expected <> r.expected
),
walk(n, depth, route) AS (
  SELECT n, 0, []::STRUCT(id VARCHAR, direction VARCHAR)[]
  FROM datasets
  WHERE ds.catalogId = 'spicyentities'
    AND ds.alias = 'organizations'
  UNION ALL
  SELECT a.dst, w.depth + 1, list_append(w.route, struct_pack(id := a.id, direction := a.direction))
  FROM walk w JOIN arcs a ON a.src = w.n
  ANTI JOIN conflicts c
    ON w.route[-1].id = c.prior_id
   AND w.route[-1].direction <> c.opposite
   AND a.id = c.next_id
   AND a.direction = c.next_direction
  WHERE w.depth < 6
  QUALIFY row_number() OVER (PARTITION BY a.dst, a.arrival ORDER BY w.n, a.id, w.route) = 1
)
SELECT depth, route
FROM walk JOIN datasets USING (n)
WHERE ds.catalogId = 'spicyentities'
  AND ds.alias = 'projected-relationships'
ORDER BY depth
LIMIT 1;
