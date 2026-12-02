# Book Editor

A web app for reading a picture book, editing its words in several languages,
adding comments, and sending only the changes back to the author.

Status: in use (see the releases page for the current version).

- File formats (book file, changes file, Library): [docs/book-file-format.md](docs/book-file-format.md)
- Made-up sample book: `python3 tools/make_sample.py` writes `site/samples/` and `_build/*.book.zip`
- Format check: `node tools/check_fingerprint.mjs`

Where it runs: Cloudflare Pages only (`dev` → the dev site, `main` → the live site), behind sign-in.
There is no public demo; to try it, serve `site/` locally and it opens on the made-up sample.
