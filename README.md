# EndoScreen

**[→ Try it: alyvas.github.io/endometriosis](https://alyvas.github.io/endometriosis/)**

Endometriosis takes an average of seven to ten years to diagnose. EndoScreen is a free tool that
does two things about that: it helps you think through whether your symptoms are worth raising with
a doctor, and it helps you find a surgeon who actually treats endometriosis.

> **This is a screening aid, not a diagnosis.** It cannot tell you whether you have endometriosis.
> Only a licensed medical provider can diagnose it. A low score does not rule endometriosis out.

## What it does

**Check your symptoms.** Three questionnaires from published, peer-reviewed research, each
transcribed exactly rather than approximated:

| Check | For | Questions |
|---|---|---|
| Chapron | adults | 8 |
| SAFE | teens and young adults | 6 |
| Fauconnier (ENDOPAIN-4D) | a detailed second opinion | 21 |

You get a risk band, an explanation of what it does and does not mean, and a printable result you
can take to an appointment.

**Your answers never leave your device.** There is no account, no server, and nothing is stored or
sent anywhere — the scoring runs in your browser. That is also why the site serves its own fonts
instead of Google's: a font request would send your IP address to a third party on every page load.

**Find care.** Search by ZIP code or state for:

- **Specialists** — 545 providers across 43 states. Each is listed only because their own hospital
  or practice page shows they treat endometriosis, or because they hold a fellowship in minimally
  invasive gynecologic surgery, the endometriosis subspecialty. Every listing links to the page the
  claim came from, so you can read it yourself.
- **Centers of Excellence** — 58 facilities accredited by the Surgical Review Corporation. Most hold
  accreditation in *minimally invasive gynecology*, which is **not** an endometriosis credential;
  the few that do hold an endometriosis-specific accreditation say so on their card.

There is a printable call list, so you can work through several practices in one sitting.

## What it does not do

- **It is not a diagnosis, and not medical advice.**
- **Coverage is incomplete, and the app says where.** Eight states currently have no verified
  provider: Alaska, Maine, Montana, North Dakota, South Dakota, Vermont, West Virginia and Wyoming.
  An empty result there is a gap in our verification, not evidence that nobody practises there.
- **There is no insurance filter.** No free or public source records which plans a provider accepts,
  and a filter built on missing data would quietly hide people who do take your plan.
- **Absence from the directory means nothing about a provider.** Many excellent surgeons have no
  findable first-party bio page, which is the only kind of source this directory accepts.

## How providers get listed

Every provider starts from the public-domain NPPES registry, then has to clear a deliberate bar: a
working link to their **own** institutional page, plus evidence on that page of either an
endometriosis practice or a MIGS fellowship. Claims are quote-checked against the saved page text,
and providers are ranked into five tiers so endometriosis-confirmed surgeons come first.

Aggregator sites and paid directories are not used as sources. Where a claim rests on weaker
evidence, the card shows less — rather than the same badge on a thinner basis.

## Feedback

This is an early version, published to gather feedback while the directory is still being verified
against an independent audit. If you find a broken link, a provider who does not belong, or a
specialist we have missed, please [open an issue](https://github.com/alyvas/endometriosis/issues).

## For developers

Setup, architecture, the data pipeline and the research behind each score are in
**[documentation.md](documentation.md)**.

---

*The disclaimer and terms are a starting template and should be reviewed by qualified legal and
regulatory counsel before any real-world launch.*
