# Book Editor

A web app for reading a picture book, editing its words in several languages,
adding comments, and sending only the changes back to the author.

Status: in use (see the releases page for the current version).

- File formats (book file, changes file, Library): [docs/book-file-format.md](docs/book-file-format.md)
- Made-up sample book: `python3 tools/make_sample.py` writes `site/samples/` and `_build/*.book.zip`
- Format check: `node tools/check_fingerprint.mjs`
- Layout kit: `site/kit/` is the eBook Production app's frames kit (editor, look, text fit, template), copied unedited by
  `tools/sync_kit.sh` with each of its layout releases; `node tools/check_kit.mjs` fails if a kit file was changed by hand.
  Its page rules are Python there, so `site/frames-page.js` is a port, held to the same answers by
  `site/tests/frames.test.mjs` (`site/tests/fixtures/frames-parity.json`, made by `tools/make_frames_fixture.py`).

Where it runs: Cloudflare Pages only (`dev` → the dev site, `main` → the live site), behind sign-in.
Sign-in: the admin sends each person a private one-time link (7 days) that signs them in by name; they then save a passkey
on each device (`server/webauthn.js`, no outside library). Admins may also keep a passcode. Security headers: `server/headers.js`.
A new device needs only a new link (using one does not sign out other devices). A lost device: the admin removes the person
(Settings → People), which signs out every device and drops their passkeys, then adds them back and sends a new link.
There is no public demo; to try it, serve `site/` locally and it opens on the made-up sample.
