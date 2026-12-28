# 0031 Sourced rates can load, and only with their source

**Status** accepted, 27 December 2026. Replaces the rule in [0005](0005-rule-packs-are-data.md) that a pack may only hold invented rates. The rest of 0005 stands.

## Context

The loader refused any pack that was not marked as an illustration. That was right while every rate was invented. The app now needs the real ones.

## Decision

A pack holds facts with their source, or it does not load. The loader refuses a file when:

1. a bucket has no source, or names one that is not in the file;
2. a source has no https address, publisher or date it was read;
3. it says `official` and a source behind a figure is not marked as the authority's own page, or is for another tax year;
4. it says `basic` and holds a figure, or holds no figure and says anything else;
5. it leaves out the list of what is not counted. The disclaimer is not in the files: the reader adds the same words to every country;
6. bands do not rise, a rate is outside 0 to 100 percent, or all buckets together could take more than the whole profit;
7. it says it was reviewed. That is never a line in a file. It comes from a signature in the database.

Facts are copied: rates, limits, dates. A publisher's wording, tables and layout are not. Every note is in our own words, in English and Arabic.

Each pack with a figure carries worked examples made by hand from the source, and the tests run them.

## Turned down

- **Keep the illustration mark until an accountant signs.** The owner decided for sourced figures now, and an honest label says more than an invented rate.
- **Let a model read the rate at run time.** It could not be repeated, and nobody would have looked.

## What it costs

A source can be right and our reading of it wrong. The screen says that no accountant has checked it.
