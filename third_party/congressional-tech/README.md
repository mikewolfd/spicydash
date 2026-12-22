# Given name lookup

The file `person-nicknames.json` contains the ordered result rows from Congressional Tech's [person-nicknames.sql](https://github.com/civictechdc/congressional-tech/blob/6744ba2159c81c0dca6d8f1a7118b93ef3779efc/model/sql/person-nicknames.sql) under the included Apache 2.0 license. Source SHA-256 is `96e5d66b64b611fa1a5fdf759934857999fec2a352e18146aa2252468309cdb8`.

To refresh, review a new upstream revision, run the SQL in DuckDB and export the rows as JSON arrays in nickname, formal-name order. Update the revision and checksum here. Keep potential matches separate from member-supplied names and always require the family name.

Do not edit the rows here, even to add a common name. Local additions are in `src/data/extraGivenNames.json`, so this copy can always be compared with upstream.
