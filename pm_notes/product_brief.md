# Cost Modeling Product Spec

## Background

Cost Modeling is how a preconstruction team prices a job before there are drawings to estimate
against: the Owner asks the GC roughly what a project will cost, and the estimator answers by
comparing like-kind finished projects.

The Cost Modeling tool turns that comparison into a structured workflow. An estimator pulls a handful of finished
**benchmarked estimates** into a **cost model**, lines their costs up side by side, normalizes them
to **Cost/GSF** (cost per gross square foot), and starts from the average of those comparables —
then adjusts by overriding values, adding missing scope, and filtering to what matters.

## Concepts

- **Estimate** — an estimated pricing of a single project, broken down into Line Items grouped
  by Use Groups Instances. It's the base artifact estimators produce; once finished and archived, an
  Estimate can be reused as a Benchmarked Estimate for comparison in a Cost Model.
- **Cost Model** — the artifact the estimator builds for a new project: a name, the benchmarked
  estimates used for comparison, its own per-use-group square footage, and a grouping config.
- **Benchmarked Estimate** — a finished, archived estimate that has been chosen to be reused as a
  comparison. Each carries its own use group instances, square footage per instance, and line items.
- **Use Group** — a tenant-level category describing the _purpose_ behind a given section of a
  building (e.g. `Apartments`, `Retail`, `Parking`). Defined once for the tenant and shared by every
  estimate and cost model. This should always be the top-level grouping of a cost model, and it's
  where the square footage of a cost model is defined.
- **Use Group Instance** — one named occurrence of a use group inside a single estimate, with its own
  square footage. A project can have more than one instance of the same use group: an estimate might
  carry both `Apartments: Luxury Apts` (50,000 GSF) and `Apartments: Affordable Units` (34,000 GSF).
  Line items in an estimate belong to an instance, not to the tenant use group. Cost models have no
  instances — they're expressed in tenant use groups only.
- **Line Item** — a single priced row in a benchmarked estimate (e.g. "Precast Concrete Pile,"
  `$12,000`), belonging to one use group instance and carrying one sort code per sort field.
- **Sort Fields** — the three axes the table can group by: **UF1**, **MF1**, **Bid Package**. Each
  owns a defined set of **sort codes**.
  - UF1 - What functional element a line item belongs to (e.g. "Shell", "Interiors", "Building
    Sitework").
  - MF1 - What specific materials or trades the line item is related to (e.g. "Concrete",
    "Plumbing").
  - Bid Package - A grouping used when bidding out work to subcontractors.
- **Sort Code** — one value within a sort field: a short code plus a description (e.g. UF1
  `A - Substructure`, Bid Package `0330 - Concrete`). A field's set includes codes no current line
  item uses.
- **GSF** - Gross Square Footage, meaning the total area of something.

---

## Acceptance Criteria

- Create/edit a cost model. The only information you need to create a cost model is its name. We may layer in additional properties here in the future (like address).
- Add/remove benchmarked estimates to/from a cost model.
- Choose which use groups are considered part of the cost model.
- Set the GSF of each use group for the cost model.
- Display the cost model itself and the benchmarked estimates in a table/grid.
- Define how you want the data in the cost model to be grouped. Use Group should always be the top-level grouping, but you can define additional levels of sort field grouping, e.g. "UF1 > MF1".
- Derive the Cost/GSF column for the cost model by averaging the Cost/GSF for each benchmarked estimate for that row.
- Derive the Total column for the cost model by multiplying the Cost/GSF by the GSF for the use group.
- Manually override the value of a cost model cell.
- Manually override the value of an estimate benchmark cell.
- See the summary of each column in a footer row (e.g. the summary for the "Total" column should be the sum of each individual row's column) for all columns where such a summary makes sense.
- Add/delete custom rows within a grouping, for values of the associated sort field that weren't present in any of the imported benchmark estimates.
