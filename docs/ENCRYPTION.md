# Protecting saved drafts

## First setup on Windows

Complete [database setup](DATABASE_SETUP.md) through migration 005. Stop writers and run
`npm.cmd run encryption:init` once from the repository. The command checks for any submission
using the restricted login. It creates `%LOCALAPPDATA%\ReviewDesk\scan-keys.json` exclusively,
removes inherited Windows permissions and grants the current user access before writing.
On Unix the file mode is 0600 under the existing ReviewDesk configuration directory.
Keep the parent private and outside synchronized folders. See the [placeholder](../scan-keys.example.json).

A refusal can mean existing records, an existing file, inaccessible configuration or a database problem.
Do not delete a file to bypass the check. An interrupted setup can leave an empty file.
Check permissions and recover the original file from a protected offline backup.
Key loss makes dependent drafts unreadable. Back up keys separately from database copies.
Never paste key contents into tickets, commands or logs. No setup happens during server startup.

## Format 1

[Node crypto](https://nodejs.org/api/crypto.html) provides AES-256-GCM. Each save uses a fresh
12-byte random nonce, a value that must never repeat with the same key. The bytea layout is
one format byte (1), nonce, UTF-8 ciphertext and a 16-byte authentication tag. A tag lets
the recipient detect modifications. The separate positive integer key_version selects a
32-byte key encoded in canonical base64. Additional authenticated data is the UTF-8 JSON
array `["review_desk",1,keyVersion,submissionId,userId]` with lowercase UUIDs and no whitespace.
Moving a ciphertext to another owner or ID breaks verification. Only after final authentication
does the service decode strict UTF-8 and check the original UTF-16 length.

## Operations and limits

The active version encrypts new rows. To plan rotation, stop writers, back up and test recovery,
provision a new independent key under a never-used positive version, keep existing entries,
change active and restart both processes. Verify old and new reads before resuming traffic.
Retire old versions only after dependent records and permitted backups expire. There is no
automated rotation or key usage counter. Set usage limits before scaling random-nonce encryption.

Local file permissions cannot protect against compromise of the running account.
Production needs controlled secret storage, audited rotation, restore drills, HTTPS and
separate service access. Lengths, categories, offsets and timestamps are visible to the database.
Plaintext exists briefly in process memory and JavaScript cannot guarantee immediate erasure.
