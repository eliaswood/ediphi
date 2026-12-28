# Submission

<add link to overview video here>

1–3 bullet points under each heading below is plenty.

## Key decisions you made during this challenge (e.g. what scope you chose to include, data model shape, how you verified your work, etc)

- **Checked the POC's numbers before building on them.** Use group rows averaged the rates beneath them, so Parkline's Apartments showed $19.53/GSF instead of $253.90. I fixed that first, and the tests now check the grid against totals worked out separately from the seed data.
- **Store only what the estimator decides, and derive the rest.** Use groups, GSF, overrides and custom rows are saved; averages and totals are calculated by one function. Only lowest-level rows can be overridden, so parents always equal the sum of their children.
- **Made gaps and changes visible.** An overridden cell is marked and keeps its original value and an optional reason. A missing GSF shows a dash, not $0, and costs with no use group get their own row, because leaving them out made models come in low.

## Open questions you would want to ask a PM/designer about if you could

- **Should an override require a reason?** Lindsey says overrides always need to be justified, but Gary doesn't want hand-holding. I made it optional; one option is to require it only before sharing.
- **What does a missing cost mean?** Two of the five benchmarks list no general conditions or insurance. If those costs were truly zero, they should lower the average. If they were priced into other lines, they shouldn't.
- **What should happen to overrides when the grouping changes?** I hide them behind a notice, since splitting a value across different rows would invent numbers. Do estimators switch grouping mid-model often enough to need more?

## What you would do next if you had more time

- **Owner-ready PDF with ranges.** Lindsey's last steps are turning figures into ranges ("$700–900k for Concrete") and emailing a PDF, so v1 stops just short of the finish line. I'd add an optional low/high to each row, then export a summary at a chosen level of detail, leaving out benchmark names and internal notes by default.
- **Fairer comparisons, then average or max per category.** Alex adjusts for inflation and region, and Sarah wants the highest benchmark for risky scopes. Order matters: Harborview (San Francisco) is the highest in every bid package, so max alone would just pick San Francisco prices. Each cell would show its original rate, adjustment and rule.
- **A review trail seniors can trust.** I'd add change history with undo (Peter), one list of every override and its reason (Lindsey, Alex), and a saved copy of benchmark numbers in each model. Models read the shared benchmark data today, so a future edit to it would move old totals, which is exactly what Lindsey said would make them quit a tool.

---

When you're ready to submit, run `npm run zip` in your terminal from the project
root. This zips up your work and git history but drops your node_modules, build
output, and your local SQLite database (since we don't need those). Thus, don't
worry if the zip looks small. Then please upload that zip to the link you
received in the email. Let us know if you have any questions!
