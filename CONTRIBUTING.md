# How work gets in

1. **Take a story** from the [backlog](docs/sprints/backlog.md). Its conditions say when it is done.
2. **Make a branch** from `main`: `feature/...`, `fix/...`, `docs/...`, `ci/...` or `perf/...`. One piece of work each.
3. **Commit small.** The first line says what changes, in the imperative. The body says why when that is not obvious.
4. **Check:** `npm run db:local`, then `npm run check`. It needs PostgreSQL 16 and Tesseract, and it rewrites the eval report, so commit that file only when a score changed. After a change to the page also run `npm run demo:build && npm run demo:walk && npm run demo:audit`, on Linux. Break your own new test once on purpose to see it fail.
5. **Ask for a review** by someone who did not write it. An AI review is labelled as one and never counts as a person's approval.
6. **Open a pull request.** The template asks what, why, how it was tested, the risk and what is still open. The [checks](.github/workflows/checks.yml) run on it: types, tests, database, evals, page walk and page audit.
7. **Merge with a merge commit** once the checks are green and each finding is settled. The first three merges came before the hosted repository, so their records are files in [docs/pull-requests](docs/pull-requests/README.md).

Comments in code say why, not what. History is never rewritten once merged. No real statements, names, keys or tax numbers go into the repository.

## Free plan

The checks use the free minutes that GitHub gives a private repository. A newer push stops the older run. On a free plan GitHub may not enforce a rule that blocks a red merge in a private repository, so looking at the checks before merging is the author's job.
