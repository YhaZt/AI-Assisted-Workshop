# Local database directory

`cmi.db` is generated automatically on the first server startup and initialized with the authoritative populated snapshot: 49 proposals/milestones, 49 researchers, 100 compliance records, nine objectives, and five committee benchmarks. Existing databases receive a one-time non-destructive source-replacement migration.

Keep this directory writable. Stop the server before copying the database for backup. Runtime SQLite files are intentionally excluded from the source download and version control.
