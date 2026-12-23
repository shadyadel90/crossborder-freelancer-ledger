# How work gets in

1. **Take a story** from the [backlog](docs/sprints/backlog.md). Its conditions say when it is done.
2. **Make a branch** from `main`: `feature/...`, `fix/...` or `docs/...`. One piece of work each.
3. **Commit small.** The first line says what changes, in the imperative. The body says why when that is not obvious.
4. **Check:** `npm run check`, and `npm run demo:build && npm run demo:walk` after a change to the page. Break your own new test once on purpose to see it fail.
5. **Ask for a review** by someone who did not write it. An AI review is labelled as one and never counts as a person's approval.
6. **Merge with a merge commit** and a record: what, why, how it was tested, risk, findings and how each was settled. Until there is a hosted repository, records are files in [docs/pull-requests](docs/pull-requests/README.md).

Comments in code say why, not what. History is never rewritten once merged. No real statements, names, keys or tax numbers go into the repository.

## Text for a pull request

```
What:
Why:
How it was tested:
Risk:
Still open:
```
