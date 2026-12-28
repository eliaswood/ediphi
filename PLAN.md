# Plan

The single source of truth for what's done, what's next and what's been decided.
Requirements come from `pm_notes/product_brief.md`; update this file as each task lands.

## Tasks

| #   | Task                                                 | Status                                                        | Depends on |
| --- | ---------------------------------------------------- | ------------------------------------------------------------- | ---------- |
| 1   | Check and fix the grid's existing numbers            | Done                                                          |            |
| 2   | Choose use groups, set GSF, derive Total             | Done: [PR 2](https://github.com/eliaswood/ediphi/pull/2)      |            |
| 3   | Group more than one level deep (e.g. UF1 > MF1)      | Done: [PR 4](https://github.com/eliaswood/ediphi/pull/4)      |            |
| 4   | Override model and benchmark cells                   | Done: [PR 4](https://github.com/eliaswood/ediphi/pull/4)      | 3          |
| 5   | Add and delete custom rows                           | Done: [PR 4](https://github.com/eliaswood/ediphi/pull/4)      | 3, 4       |
| 6   | Footer summaries                                     | Done: [PR 4](https://github.com/eliaswood/ediphi/pull/4)      | 2, 4, 5    |
| 7   | Keep Total on screen; benchmark picker as a dropdown | Done: [PR 4](https://github.com/eliaswood/ediphi/pull/4)      |            |
| 8   | Show costs that have no use group ("Blank" row)      | In review: [PR 5](https://github.com/eliaswood/ediphi/pull/5) |            |
| 9   | `SUBMISSION.md`, video, `npm run zip`                | To do                                                         | all        |

## Decisions

- **Averages:** a benchmark that has the use group but not the code counts as $0, so rows
  add up to their section. A benchmark without the use group is left out.
- **Rounding:** only for display, never in the derivation.
- **Use groups:** a new model starts with all of them. Leaving one out keeps its GSF.
- **Missing values:** a Total with no GSF or no rate is a dash, never $0.
- **Overrides and custom rows belong to the grouping they were made in.** Changing the
  grouping hides them behind a clear notice, and switching back restores them. Spreading a
  value over different rows would invent numbers.
- **Overrides are made on the lowest-level rows only,** so parents always equal the sum of
  their children.
- **Overriding a benchmark cell** moves the model's average, in this model only.
  Overriding a model cell holds it fixed. Both keep the original visible, can be reset, and
  take an optional reason.
- **Footer:** Total is summed. Cost/GSF is total cost ÷ total GSF, never a sum of rates
  across use groups. It says so when an included use group has no Total.
- **Costs with no use group** go in a "Blank" row over the whole building's GSF, averaged
  only over the benchmarks that list them. The row can't be unticked; type $0 over its value
  to leave it out.

## Open questions

1. **For the PM:** two benchmarks list no costs outside a use group. Did those projects have
   none, or are they priced into other lines? If "none", they should count as $0 in the
   Blank row's average.
2. **For the PM:** does a code missing from a benchmark mean "not in the project" or
   "priced under another code"? No number depends on it yet: in the seed data, every
   benchmark prices every code in the use groups it has.

## Later, not in v1

Max instead of average per category, cost per key or parking spot, cost ranges, PDF
export, escalation, change history and undo, and freezing a benchmark's numbers when it's
added to a model.
