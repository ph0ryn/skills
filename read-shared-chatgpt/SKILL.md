---
name: read-shared-chatgpt
description: Read ChatGPT share links (/share/<uuid>) via the backend JSON API. Defines JSON schema, displayed-message filtering/indexing rules, and staged reading discipline to minimize context token usage.
---

# read-shared-chatgpt

## Endpoint & Error Gate

- Fetch `https://chatgpt.com/backend-api/share/<uuid>` with a browser `User-Agent` (e.g., `Mozilla/5.0`) to a temp file. Never fetch HTML `/share/<uuid>` (JS shell). If a local JSON file is already provided, read it directly without network calls.
- Gate on HTTP status and `.detail.code` first: if non-2xx or `.detail.code` exists (e.g., `shared_conversation_deleted` = deleted/private), report the literal `.detail.code` value immediately and stop. Do not emit empty overview fields or guess conversation contents.

## Schema & Filtering Rules

Raw JSON exceeds 1MB of tree duplicates and UI metadata. Never `cat`, `head`, or read the whole file into context; extract only requested slices in a single query.

### Top-level fields

- Read: `.title`, `.default_model_slug`, `.create_time` / `.update_time` (Unix float), `.linear_conversation` (sole source of messages), and `.is_public` / `.is_indexable` only when asked.
- Ignore: `.mapping` (redundant tree), `.moderation_results`, `og_*`, `x_metadata_policy`, `is_*`, `continue_conversation_url`, `current_node`, and all other UI/navigation metadata.

### Displayed messages (`displayed`)

From `.linear_conversation[]`, ignore node tree fields (`.id`, `.parent`, `.children`) and `.message.metadata` / `.recipient` / `.status`. Keep only nodes matching **all** of:

1. `.message != null`
2. `.message.weight > 0` (`<= 0` are hidden system/context nodes)
3. `.message.author.role` is `"user"` or `"assistant"` (exclude `"system"`, `"tool"`)
4. `.message.content.content_type == "text"` (exclude `"thoughts"`, `"reasoning_recap"`, `"model_editable_context"`)
5. `.message.content.parts`: elements are raw strings (not `{type:...}` objects) mixed with non-strings. Filter elements where `type == "string"`, join, normalize whitespace, and require `length > 0`.

**Indexing rule**: Assign 1-based indices (`1..N`) **after** all 5 filters (including non-empty text check) are applied. Indexing before empty-string removal causes gaps. Use this exact filtered array for count, index, single-message slice, and body.

## Staged Reading & Output Discipline

Output only the requested stage and fields; omit preambles, command explanations, raw JSON, and unrequested overview fields.

- **Overview**: Requested subset of `.title`, `.default_model_slug`, `.create_time`, and `displayed` count.
- **Index**: All `displayed` items (or requested 1-based range `M..N`), showing 1-based index, `role`, and leading text slice (`[0:60]`–`[0:90]`). Do not drop trailing items.
- **Slice**: For message `N` (0-based `N-1` in `displayed`), extract only `.text` or `.text[0:K]`. Omit overview, index, and other messages.
- **Body**: Full text of `displayed` messages only when explicitly requested.

## Data Constraints

- Assistant `text` nodes include UI step preambles and streaming prefix fragments alongside merged final messages; consecutive index rows may share identical prefixes. Preserve all `displayed` items in order unless deduplication is explicitly requested.
- `tool` outputs are redacted (`The output of this plugin was redacted.`); search results are unrecoverable.
- `thoughts` / `reasoning_recap` contain summaries only, never full chain-of-thought.
- Inline tags (`<Link/>`, `<Entity/>`) and their attributes remain in `.parts` strings as part of the text.
