# Publisher API: eBooks → Book Editor Library

A server-to-server way for the authoring app (eBooks) to put a book in Book Editor's private Library and choose
who may read or edit it. It takes the same format-1 book as `docs/book-file-format.md` §1 (`book.json`,
`story.json`, `pictures/…`). The browser never calls it and never holds a key.

Endpoint: `https://<book editor site>/api/publisher/books`. While no key is set (`PUBLISHER_KEYS` empty) every request
gets `404`.

## Steps

1. `POST {"action":"begin","id":"<book id>","bookVersion":<n>}` → `{"v":"v<n>-<14 digits>-<6 chars>"}`, a new upload slot.
2. `PUT ?id=<book id>&v=<v>&path=<path>` once per file, body = the file's bytes. Paths: `book.json`, `story.json`,
   `pictures/<group>/<name>.jpg|jpeg|png|webp`. At most 30 MB a file. → `{"ok":true}`
3. `POST {"action":"commit","id":"<book id>","v":"<v>","access":{"<email>":"read"|"edit", …}}` →
   `{"ok":true,"id":"<book id>","bookVersion":<n>}`. Book Editor checks the whole book (format, `formatVersion` 1, id,
   every picture `book.json` names) and then, in one Library write, makes it the live copy and sets its access map
   to exactly the map sent. The old copy is removed; the book's toy and recorded voices stay.

POST bodies are JSON (`content-type: application/json`), at most 64 KB.

### Access map

- Every email must already be on Book Editor's People list, every value `read` or `edit`, each person once, at
  most 200. One bad entry refuses the whole commit (`400 bad-access`) and nothing changes.
- `{}` is allowed: then only Book Editor's admins see the book.
- The map replaces the book's map. To keep someone, send them again. This holds for a book of the same id that an
  admin uploaded and shared by hand too: always send the full reader list.

### Retrying

Every request needs a new nonce, so a retry is a newly signed request. Committing the live slot again is harmless
(same book, same map). A failed commit leaves the live copy and its map as they were. An unfinished upload is cleaned
up by the next commit of that book.

### What it cannot do

Read the Library, delete a book, change People, a toy, voices or settings, or write into the live copy
(`409 live-copy`). Removing a book stays a Book Editor admin action.

## Signing

Headers on every request:

| Header | Value |
|---|---|
| `X-BE-Publisher-Key-Id` | the key's id, `[A-Za-z0-9_-]{1,32}` |
| `X-BE-Publisher-Timestamp` | Unix seconds; refused when more than 300 s from Book Editor's clock |
| `X-BE-Publisher-Nonce` | `[A-Za-z0-9_-]{16,64}`, new for every request; a used one gets `401 replay` |
| `X-BE-Publisher-Signature` | lowercase hex HMAC-SHA-256 of the text below, keyed with the secret's UTF-8 bytes |

The signed text is seven lines joined by `\n`:

```text
BE-PUBLISHER-1
<METHOD in capitals>
<URL path, e.g. /api/publisher/books>
<query: pairs sorted by name then value, each part percent-encoded (encodeURIComponent), joined by &; empty if none>
<lowercase hex SHA-256 of the body bytes (of the empty string when there is no body)>
<the timestamp header>
<the nonce header>
```

Python (eBooks' server):

```python
import hashlib, hmac, secrets, time
from urllib.parse import quote

def signed_headers(key_id, secret, method, path, query, body):
    q = "&".join(f"{quote(k, safe='-_.!~*()' + chr(39))}={quote(v, safe='-_.!~*()' + chr(39))}"
                 for k, v in sorted(query.items()))
    ts, nonce = str(int(time.time())), secrets.token_urlsafe(24)
    text = "\n".join(["BE-PUBLISHER-1", method.upper(), path, q, hashlib.sha256(body).hexdigest(), ts, nonce])
    sig = hmac.new(secret.encode(), text.encode(), hashlib.sha256).hexdigest()
    return {"X-BE-Publisher-Key-Id": key_id, "X-BE-Publisher-Timestamp": ts,
            "X-BE-Publisher-Nonce": nonce, "X-BE-Publisher-Signature": sig}
```

Send exactly the bytes you hashed, and the query exactly as signed (any order on the wire is fine; Book Editor sorts).

## Keys

Book Editor reads the Pages secret `PUBLISHER_KEYS`, a JSON object `{"<key id>": "<secret>"}`; secrets shorter than 32
characters are ignored. The signing side keeps its own copy in its server environment. Never in a repository or a
browser. To rotate: add the new id beside the old one, switch the signing side to it, then remove the old id.

## Errors

`{"error": "<code>"}` with: `401 bad-key | stale | bad-signature | replay` · `400 bad-book | bad-upload | bad-path |
empty-file | bad-json | bad-action | bad-access | missing-book | bad-book | missing-story | bad-story | not-a-book |
missing-pictures | too-many` · `400 too-new` (formatVersion is not 1) · `409 live-copy | changed` (two writes at once:
retry) · `413 too-big` · `415 json-only`.
