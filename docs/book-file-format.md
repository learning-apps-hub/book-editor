# Book Editor file formats — version 1

Two files pass between the author's production app and Book Editor:

| File | Direction | What it holds |
|---|---|---|
| `<Title>.book.zip` | author → Book Editor | the book: words in every language + pictures |
| `<Title>.changes.json` | Book Editor → author | only what the reader changed, and their comments |

The same book contents also sit **unpacked** in the Library (see the end of this file).
Layout designs and fonts are part of the app, never part of a book file, except that a book a reader made herself
(Make a book) carries its own pages as she laid them out (§1, "A book that carries its layout", since v0.18.0).

## Words on screen vs names in the files

Book Editor calls one picture and its words a **scene** (it may run onto 2–3 printed
pages). The files keep the author app's names: a scene is a `number` in `story.json`
and a `spread` in the changes file. "Scene" is screen wording only.

Language codes are short lowercase codes: `en`, `zh`, `pl`, `fr`, …

---

## 1. The book file: `<Title>.book.zip`

```
book.json
story.json
pictures/colour/      full scene pictures, about 2000 px wide, JPEG
pictures/colouring/   full scene pictures for colouring in, greyscale PNG
pictures/small/       small pictures, about 1000 px, PNG
pictures/covers/      front and back cover
```

Only picked and confirmed pictures are included. A picture type the author did not
export is simply absent. The app reads picture paths from `book.json`, never by guessing
file names, so `.jpg` and `.png` are both accepted for any type.

### `book.json`

```json
{
  "format": "book-editor-book",
  "formatVersion": 1,
  "id": "lantern-fox",
  "bookVersion": 1,
  "fingerprint": "sha256:9f0c…",
  "exported": "2026-11-05T12:00:00Z",
  "languages": ["en", "zh", "pl", "fr"],
  "titles": { "en": "The Lantern Fox", "zh": "提灯笼的小狐狸", "pl": "Lisek z latarenką", "fr": "Le Renard à la lanterne" },
  "languageNames": { },
  "scenes": 4,
  "pictures": {
    "colour":    { "1": "pictures/colour/01.jpg", "2": "pictures/colour/02.jpg" },
    "colouring": { "1": "pictures/colouring/01.png" },
    "small":     { "1": "pictures/small/01.png" },
    "covers":    { "front": "pictures/covers/front.jpg", "back": "pictures/covers/back.jpg" }
  }
}
```

| Field | Meaning |
|---|---|
| `format`, `formatVersion` | always `"book-editor-book"` and `1` for this version. A newer version the app does not know is refused with a calm message. |
| `id` | the book's stable id from the author app. Never changes for the same book. |
| `bookVersion` | goes up by one each time the author updates the book in the Library. |
| `round` | optional. The review round this version is for: 1 for the first version a reader sees, n+1 for the version the author rewrote after a Send back for round n+1; back to 1 after the reader approves the story. Missing = 1. Book Editor shows it and puts it in the changes file. (Added 2026-11-12; `formatVersion` stays 1.) |
| `fingerprint` | identifies the exact words exported (see below). Book Editor only copies it into the changes file. |
| `exported` | UTC time of the export, ISO 8601. |
| `languages` | the book's languages, in the author's order. The first is the book's main language. |
| `titles` | book title per language. |
| `languageNames` | optional. A language's own name per code, for languages the author typed in by name (codes like `hakka` or `x-ab12cd`). The app shows this name first, else the browser's name for the code, else the code. May be absent or empty. |
| `scenes` | number of entries in `story.json`. |
| `pictures` | per picture type, a map of scene `number` (as a string) → path inside the zip. `covers` uses `front` / `back`. Picture types present = the keys of this object. |

There is **no starting layout**: the Library reader always opens in the app's own
reader look. (A book with `layout`, below, still opens that way in the Library reader; the layout is for eBook Production.)

### `story.json`

A plain JSON list, one entry per scene, in scene order. The same shape as the author
app's `page-text.json`:

```json
[
  { "number": 1,
    "title": { "en": "The Dark Wood", "zh": "黑黑的树林", "pl": "Ciemny las", "fr": "Le Bois sombre" },
    "text":  { "en": "Once upon a time…", "zh": "从前……", "pl": "Dawno temu…", "fr": "Il était une fois…" } }
]
```

- `number` starts at 1 and has no gaps.
- `title` and `text` have a key for every language in `book.json` `languages`. A missing
  translation is an empty string `""`, not a missing key.
- Paragraphs in `text` are separated by a blank line (`"\n\n"`).
- The author app may keep extra fields per entry. Book Editor ignores them and leaves
  them out of the fingerprint.

### The fingerprint

`"sha256:"` + the lowercase hex SHA-256 of `story.json` reduced to `number`, `title` and
`text` per entry, written as canonical JSON: keys sorted, no spaces (`,` and `:`
separators), non-ASCII characters written as themselves, UTF-8 bytes.

Python:

```python
core = [{"number": s["number"], "title": s["title"], "text": s["text"]} for s in story]
data = json.dumps(core, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
fingerprint = "sha256:" + hashlib.sha256(data).hexdigest()
```

`tools/check_fingerprint.mjs` computes the same value in JavaScript and is run against the
sample book to prove both agree.

### A book that carries its layout (since v0.18.0, Owner's OK 4 Dec 2026)

A book the reader made herself (My workshop → Make a book) is written by **Book file** in its editor as
`<Title>.book.zip`, for eBook Production to keep as a layout of its own. It is a format-1 book file with three
optional additions. `formatVersion` stays 1, and a reader that does not know them still has every word.

```
book.json
story.json
pictures/photos/      her photos, JPEG, longest side at most 3,000 px, no place/time/camera details
```

`book.json` adds `layout` and the `photos` picture type:

```json
{ "format": "book-editor-book", "formatVersion": 1, "id": "own-k2m7qa", "bookVersion": 1, "fingerprint": "sha256:…",
  "exported": "2026-12-04T01:00:00.000Z", "languages": ["en", "zh"], "titles": { "en": "Pip and the Kite", "zh": "皮普和风筝" },
  "scenes": 5,
  "pictures": { "photos": { "p-cover1.jpg": "pictures/photos/p-cover1.jpg" },
                "covers": { "front": "pictures/photos/p-cover1.jpg" } },
  "layout": { "template": "own", "templateVersion": 1, "page": { "width_mm": 210, "height_mm": 210 },
              "theme": { "title": "2B2B2B", "body": "333333" } } }
```

| Field | Meaning |
|---|---|
| `layout.template` | the eBooks template the pages follow: `"own"` (eBooks' "Create new layout", `frames.py --template`). |
| `layout.templateVersion` | the frames rules version the pages were checked against (`frames.py` `VERSION`, now 1). |
| `layout.page` | the page size in mm. Every page in `story.json` has this size. |
| `layout.theme` | text colours as eBooks' `theme` (6-digit hex, no `#`). Sizes are the template's (`body_pt` 16, `title_pt` 28). |
| `pictures.photos` | photo file name → path in the zip. The key is the name a page's photo frame uses (`photo`). |
| `pictures.covers.front` | when the front cover has a photo: that photo, so the book has a cover picture like any other. |
| `id`, `bookVersion` | her book's id (`own-…`), and 1: each Book file is a fresh copy, told apart by `exported`. |
| `scenes` | the number of pages, covers included. |

`story.json` has one entry per page, covers included, in page order. Each entry keeps `number`, `title` and `text`
(for the fingerprint and for any reader without layouts: `title` = the page's title text boxes, `text` = its other
text boxes, each joined by a blank line, `""` where a language has none) and adds `page`, the page exactly as the
editor keeps it, in eBooks' `frames.py` shape:

```json
{ "number": 2, "title": { "en": "", "zh": "" }, "text": { "en": "Pip ran up the hill.", "zh": "皮普跑上山。" },
  "page": { "id": "pg-a1b2c3", "role": "inside", "design": "photo-text", "background": "",
    "frames": [
      { "id": "f1", "kind": "photo", "x": 10.5, "y": 15, "w": 189, "h": 120, "z": 0, "art": "", "photo": "p-kite22.jpg",
        "fit": "cover", "crop": { "cx": 0.4, "cy": 0.6, "zoom": 1.5 } },
      { "id": "f2", "kind": "text", "x": 17, "y": 150, "w": 176, "h": 45, "z": 1, "text": { "en": "Pip ran up the hill.", "zh": "皮普跑上山。" },
        "style": "body", "align": "center", "colour": "" } ] } }
```

- `role` is `cover`, `inside` or `back`. Frame positions are mm from the page's top-left. A photo frame names its
  photo by `photo` (a key of `pictures.photos`; `""` = empty frame). A text frame has its words per language in `text`;
  the cover's title box may instead say `"from": "cover-title"` (= `book.json` `titles`).
- Every page passes eBooks' frames rules (`frames.py`) for `layout.page` (Book Editor checks with the same rules,
  `site/frames-page.js`, kept equal by the parity tests).
- The file carries only the photos its pages use; it is never made with a photo missing.

eBook Production reads `layout` + each `page` and keeps them as a layout of its own (its `source/layouts/own.json`
`pages`), with the photos as that book's pictures. The Library and its reader accept such a file and ignore the layout.

---

## 2. The changes file: `<Title>.changes.json`

What a reader sends back at the end of a round, from the bar at the bottom of Story:
**Send back for round n+1** (`"send": "rewrite"`: the author rewrites the story and the new version comes back as
round n+1) or **Approve story** (`"send": "final"`: the story is finished and is not rewritten; the author keeps the
changes and comments as lessons for future books). One file per book. No pictures, a few KB. Each change, comment and reply carries who made it, like
track changes and comments in a word processor: the reader's **identity** chosen in Book
Editor (a picture, a colour and an optional nickname, stored only on their device).

```json
{
  "format": "book-editor-changes",
  "formatVersion": 1,
  "book": { "id": "lantern-fox", "bookVersion": 1, "fingerprint": "sha256:9f0c…" },
  "saved": "2026-11-06T09:30:00Z",
  "round": 1,
  "send": "rewrite",
  "note": "Make the ending a little calmer.",
  "changes": [
    { "spread": 2, "lang": "en", "field": "text",  "was": "…old words…", "now": "…new words…",
      "by": { "id": "7c1e…", "symbol": "🦊", "colour": "#F08C2E", "nick": "Ana" }, "at": "2026-11-06T09:12:40Z" },
    { "spread": 3, "lang": "pl", "field": "title", "was": "Most", "now": "Mostek", "by": { "id": "d40a…", "symbol": "🐢", "colour": "#3E7BDB" }, "at": "2026-11-06T09:20:02Z" }
  ],
  "edits": [
    { "spread": 2, "lang": "en", "field": "text", "quote": "small fox", "text": "little red fox", "position": 4,
      "by": { "id": "7c1e…", "symbol": "🦊", "colour": "#F08C2E", "nick": "Ana" }, "at": "2026-11-06T09:12:40Z" },
    { "spread": 3, "lang": "pl", "field": "title", "quote": "Most", "text": "Mostek", "position": 0, "by": { "id": "d40a…", "symbol": "🐢", "colour": "#3E7BDB" }, "at": "2026-11-06T09:20:02Z" }
  ],
  "comments": [
    { "spread": 1, "lang": "en", "quote": "dark wood", "position": 31, "text": "Too scary for little ones?",
      "by": { "id": "7c1e…", "symbol": "🦊", "colour": "#F08C2E", "nick": "Ana" }, "made": "2026-11-06T09:14:00Z", "edited": "2026-11-06T09:16:10Z" }
  ],
  "layout": { "target": "template", "template": "a5", "settings": { "languages": ["en", "zh", "pl"] } }
}
```

| Field | Meaning |
|---|---|
| `format`, `formatVersion` | always `"book-editor-changes"` and `1`. |
| `book` | copied from the book's `book.json`: `id`, `bookVersion`, `fingerprint`. The author app uses the fingerprint to see whether its words moved on since the export. |
| `saved` | UTC time the file was made. |
| `round` | the round the reader reviewed (`book.json` `round`, else 1). |
| `send` | `"rewrite"` (Send back: please rewrite, the new version comes back as round `round`+1) or `"final"` (Approve story: finished, not rewritten; the changes and comments are lessons for future books). An approval is sent even when it carries no changes. |
| `note` | optional. The reader's "Note for this round": one note for the whole story (eBook Production's "Note for this round"). |
| `edits` | every Replace the reader made, **as made**, in order (the same model as eBook Production's Story edits): `quote` = the words replaced, `text` = the new words (`""` = taken out), `position` = where `quote` started in that field just before this Replace. Applying them in order to the book's words gives `changes[].now`. `changes` stays the whole-field summary; an author app may use either. |
| `changes` | at most one entry per scene + language + field. `field` is `"title"` or `"text"`. `was` = the words in the book file, `now` = the reader's words. Whole field, not a diff. A field the reader changed and then changed back is left out. |
| `by` (on changes, edits, comments) | who: `{ id, symbol, colour, nick? }`. `symbol` = one of Book Editor's 20 pictures (an emoji), `colour` = one of its 10 colours (`#RRGGBB`), `nick` = optional nickname (≤ 30 characters), `id` = a random id made on the reader's device (not personal), the same on everything one reader made, so the author app can group them. Files made before 2026-11-12 carry a plain typed name (a string) instead; a reader of the file must accept both, and `""` or a missing `by`. |
| `changes[].at`, `edits[].at` | when that field was last changed / when that Replace was made (UTC). |
| `comments[].by`, `made`, `edited` | the comment's author, when it was made, and when its words were last edited (absent if never). |
| `comments[].replies`, `comments[].resolved` | no longer written since 2026-11-12 (rounds replace them: the author's next version answers). Files made before may carry them: `replies` = `[{ text, by, made, edited? }]`, `resolved` = `{ by, at }`. |
| `comments` | **on selected words**: `spread`, `lang`, `quote` (the exact selected words), `position` (character index where `quote` starts in that scene's `text` in that language, counted on the reader's version, i.e. after the reader's own change if there is one), `text`. Comments on selected words are on the scene text, not the title. Files made before 2026-11-12 may also hold whole-scene comments (`spread`, `text` only); the whole story's note is now `note`. |
| `layout` | optional: the printed look the reader last picked (written since v0.6.0). Since v0.17.0 the pick is one of eBook Production's templates: `target` = `"template"` and `template` = the template's id (`"a5"`, `"tv"`, `"book"`, `"sr-…"`, as in eBooks' built-in templates); `settings` = `{ languages }`, the story languages picked for it, plus the changes the reader made in Layout settings over that template, in eBooks' own setting keys (`arrangement`, `picture_width`, `picture_size`, `picture_sizes`, `language_pages`, `page` {w, h} in mm, `pictures`, `covers`, `opening`, `closing`, `body_pt`, `theme` {font, title, body, accent}, and since v0.17.0 `formats`: `["epub"]` when she picked the EPUB format, `["pdf"]` when she picked PDF back); a key she did not change is absent and means the template's own value. Files written before v0.17.0 carry `target` = `"tv"` (16:9), `"a5"` (A5 booklet) or `"custom"` and that target's Book Editor settings (`languages`, `language_pages`, `body_pt`, `pictures`, `covers`, `arrangement`, `page` {w, h} in mm, `picture_width`, `picture_size`, `picture_sizes`); Book Editor now opens those as the templates `tv`, `a5` and `book`. Absent when the reader never printed. Additive: `formatVersion` stays 1. The author app may ignore it. |

Character positions are counted in UTF-16 code units (JavaScript string index). `quote`
is the source of truth; `position` only tells repeated quotes apart. If they disagree
the author app looks for `quote` nearest to `position`.

`by`, `at`, `made`, `edited`, `replies` and `resolved` were added on 2026-11-11 as optional
fields; `formatVersion` stays 1 and a reader of the file must accept them missing. On
2026-11-12 `by` became the identity object above (a string is still valid), and `round`,
`send`, `note` and `edits` were added (optional for a reader of the file: older files lack
them; treat a missing `send` as `"rewrite"` and a missing `round` as 1).

Lists may be empty. A Send back with nothing in `changes`, `comments` or `note` is not sent;
an approval is.

---

## 3. The Library (unpacked)

The Library holds the same contents unpacked, one folder per book, served by the app's
own address at `/library/`:

```
library.json
<id>/book.json
<id>/story.json
<id>/pictures/…
```

`library.json`:

```json
{
  "format": "book-editor-library",
  "formatVersion": 1,
  "books": [
    { "id": "lantern-fox", "bookVersion": 1, "titles": { "en": "The Lantern Fox" },
      "languages": ["en", "zh", "pl", "fr"], "cover": "lantern-fox/pictures/covers/front.jpg",
      "shared": "2026-11-05T12:00:00Z", "bytes": 14200000 }
  ]
}
```

`bytes` is the total size of the book's folder, so the app can say how much room adding
it to My workshop takes.

On the Cloudflare site the Library is private (R2, `functions/library/`): each person gets only the books an
admin opened to them, and each entry carries `can`: `"read"` (read in the Library only) or `"edit"` (also add to
My workshop and send back). An entry without `can` (the sample, older Libraries) means `"edit"`.
Where the admin set up this person (Settings → People → Set up, since 2026-12-02), an entry may also carry
`story` (the story languages to show first, a list of codes the book has) and `layout` (`"a5"` or `"tv"`: Download PDF prints in eBooks' template of that name since v0.17.0). Both are
optional and only this person's own; a reader app that does not know them ignores them (`formatVersion` stays 1).

Send back / Approve story for a Library book the person may edit goes straight to the author's private inbox
(`POST /api/inbox { id, changes }`, the changes file of §2); admins download it under Settings → Sent back to you.
Anywhere else (the made-up sample on a local copy, or when sending fails) the changes file is saved on the device instead.

A book entry may also carry `languageNames`, copied from its `book.json`, so Library cards
name typed-in languages too.

Since v0.12.0 an entry may carry `toy` (`"<id>/toy.png?<stamp>"` or `.webp`): a picture with a clear background that
an admin set for the book (⋯ → Put a toy in the room). While a holiday scene is on, the reader's home stands it in the
room and tapping it opens the book. It is kept at `books/<id>/toy.<ext>` in R2, outside the book's versions, so a new
upload of the book keeps it; only people who may see the book get it. Optional; `formatVersion` stays 1. The book
file (§1) and the changes file (§2) do not change.

Since v0.13.0 a book may have **recorded voices** (Tell the story: a reader reads the book aloud, page by page). They are
kept at `books/<id>/voices/<vid>/` in R2, outside the book's versions, so a new upload of the book keeps them; removing
the book removes them. `<vid>` is a 16-hex id per person, never the email. Readers' apps read:

- `GET /library/<id>/voices.json` → `{ "voices": [{ "vid", "name", "mine", "state"?, "at", "langs": { "<lang>": { "pages": { "<n>":
  { "f": "m4a" | "webm", "dur", "marks", "n", "hash", "at", "noTitle"? } } } } }] }`: the voices an admin added to the book (`state`
  `on`), plus the reader's own in any state (`draft`, `sent`, `on`); admins get all. A reader's new take on a voice that is `on` takes it
  back to `draft`: nobody else gets it until an admin adds it again. `marks[i]` = the second at which
  sentence i+1 starts; `n` = sentences on the page; `hash` = the page's words when it was recorded.
  `noTitle: true` (since v0.15.0, optional) = the page was recorded without its title: the title is not one of the `n`
  sentences, `marks` start at the story, and `hash` covers the page text only. Any other value is dropped; without it the
  title (when the page has one) is sentence 0 as before.
- `GET /library/<id>/voices/<vid>/<lang>/<n>.<f>` → one take (`audio/mp4` or `audio/webm`), same rule.

Recording and sending: `PUT /api/voice/<id>/<lang>/<n>` (one take) and `POST /api/voice/<id>` (`send` / `remove`);
the author's list: `/api/admin/voices` (`add` / `remove`). Optional; `formatVersion` stays 1. The book file (§1) and the
changes file (§2) do not change, and eBook Production needs to do nothing.

## Versions

A reader that meets a `formatVersion` it does not know stops and says so. Adding new
optional fields does not change the version; renaming or removing a field does.
