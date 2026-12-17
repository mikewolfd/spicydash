-- Precomputed Civic Trail: Registered Lobbyists to Congressional Hearing Witnesses
-- Connects spicyentities.people -> spicyentities.witness-appearance-decisions
-- Loads the current DDK federation manifest to inspect pinned release URLs.
INSTALL httpfs; LOAD httpfs;

SELECT release_id, created_at, federation_url
FROM read_json('https://data.spicygov.ai/ddk-catalogs/federation/current.json');
