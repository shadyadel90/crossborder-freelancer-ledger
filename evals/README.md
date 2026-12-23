# Evals

Measures how well documents are read, and checks eleven rules that must hold whatever a model answers.

`fixtures` are the 17 documents the reader was written against. `holdout` are 14 written by a separate AI agent that had not seen the reader. `cases` hold the right answers, `score.ts` compares field by field, `gates.ts` holds the rules.

The saved report is from the **offline mock**, so its scores say nothing about a model. Do not change the reader to fit the holdout set: write a new set first.

**Check it:** `npm run evals`
