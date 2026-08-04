# providers/pipeline/data — committed reference inputs

Small, hand-maintained files the pipeline reads. Unlike `providers/temp/`, these are
**committed** and not regenerable — they encode human curation.

| File | What |
|---|---|
| `providers.curated.json` | Tier-A overlay: hand-entered *verified* specialists (`verified:true`), with website / phone / appointment link. Overlay fields always win over NPPES. Entered by a human from public facts — **never scraped**. |
| `providers.curated.example.json` | Format reference only. Fictional records (`example.com`, `555-01xx`) — **do not ship**. |
| `cbgf-programs.json` | The 53 CBGF/FMIGS fellowship programs used to build the MIGS backbone (`build-migs-seed.mjs`). |

## Where the output goes

`fetch-providers.mjs` (in the parent directory) merges NPPES + this curated overlay into
**`providers/runtime/providers.urls.json`** — the file the app imports. Providers with no
discovered bio URL live in `providers/runtime/providers.no-url.json`. Those two files are the
only provider data; see the root `CLAUDE.md`.

```bash
node providers/pipeline/fetch-providers.mjs --states=OH,NY             # live NPPES fetch
node providers/pipeline/fetch-providers.mjs --states=ALL --cache-only  # stage national cache
node providers/pipeline/fetch-providers.mjs --mock=path/to.json        # offline test, no network
```

## Gotchas

- **Proxies:** Node's built-in `fetch` ignores `HTTP(S)_PROXY`. On a proxied network use an
  undici `ProxyAgent` global dispatcher, or run where egress is direct.
- **NPPES limits:** `skip` caps at 1000 (~1200 records per query), so dense states are sharded
  by ZIP3 postal prefix automatically.
- **NPPES has no websites and no "endometriosis specialist" taxonomy.** It supplies the general
  OB/GYN base only (`verified:false`); the endo signal comes from bio confirmation, and verified
  specialists + websites come from the curated overlay here.
- **Bundle size:** `providers.urls.json` carries every provider with a URL (~3.8k records) but the
  app only displays endo-confirmed ones. If the bundle becomes a problem, emit a slim
  visible-only export at build time rather than adding another source-of-truth file.
