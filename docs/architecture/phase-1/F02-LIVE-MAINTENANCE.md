# F02 post-acceptance maintenance

The original F02 refactor was accepted at `8f4e6889e9730711d423a1f62e1942d623777490` (see F02-FINAL-REVIEW.md). Its exact AST, helper, repository extraction, UI/domain composition and renderer proofs describe that migration, not a permanent prohibition on feature development.

The quality gate now has two explicitly separate scopes:

- **Historical proof:** reproduce all original F02 comparisons in a detached worktree at the immutable accepted implementation, with the original audit scripts and references. No historical assertion, size allowance or error status is removed.
- **Live proof:** run the unchanged strict module-budget auditor on the actual checkout; require all historical factory identities to survive, require exact factory ownership and AST parity against the reviewed current implementation `e8c15a2399f80ba3fd1cee27d481d61b55778dcb`, check the repository facade, transaction owners, composition roots and renderer modules against that immutable reference, and verify canonical/portable ownership, generated asset inventory and 45 renderer output cases. The strict factory audit rejects missing, moved, changed and extra factories relative to the reviewed reference. F01 naming, dependency boundaries, quality, regression, bootstrap, Native and browser checks still run against the current checkout.

The current reviewed reference contains the previously accepted Gemini Web work and pasted-JSON feature, plus the four module extractions. Its bundle regression (107/107), Native contracts and Chromium/IndexedDB jobs passed in run 48221338192. Older source bodies intentionally differ because of subsequent product changes; the historical proof remains reproducible rather than being silently rebaselined.

For later intentional factory/ownership changes: review the code diff and run the appropriate regressions; commit the implementation first, then explicitly update the reviewed source SHA in `tools/audit-f02-current.mjs` and the workflow fetch list in a separate reviewable commit. Never point the reference at HEAD or generate expectations from the working tree. Preserve historical factory identities or document and test an explicit compatibility migration. Do not add size exceptions just to make CI pass.
