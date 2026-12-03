# Authoritative seven-sheet workbook coverage

Source audited read-only on **02 Dec 2026 (Asia/Manila)**:

- **Title:** Copy of MinSU CMI_GoogleSheetsMaster
- **Workbook ID:** `1UHvLucJ9uplIM2PdN2Bn1r8UKnowVOrbyaQx6gSA0OE`
- **Source:** https://docs.google.com/spreadsheets/d/1UHvLucJ9uplIM2PdN2Bn1r8UKnowVOrbyaQx6gSA0OE/edit?gid=2002#gid=2002
- **Local evidence:** `source-workbook/*.csv`, `source-workbook/authoritative-source.xlsx`, and `src/data/source-snapshot.json`

No writes were made to Google Sheets. This is an authoritative local snapshot, **not continuous synchronization**. The portal integrates the records and calculations into the Regional Research Atlas; it does not embed a spreadsheet frame.

## Coverage matrix

| # | Workbook sheet | Portal implementation | Reconciled source content |
|---|---|---|---|
| 1 | `MHRDC_Alignment_Dashboard` | Overview and Proposals | 49 project explorer joins, committee/objective filters, 14 proposal/finance/risk/LGU fields, seven-KPI ledger, committee approved-versus-disbursed bars, and objective alignment bars |
| 2 | `tbl_Proposals_Masterlist` | Proposals | **49 rows × 11 fields:** ID, title, abstract, lead CMI, investigator, NUHRA theme, ethics, status, strategic objective, lead committee, strategic initiative |
| 3 | `tbl_Milestones_Budget` | Budget & milestones and proposal editor/details | **49 populated rows × 9 fields:** project ID, approved, obligated, disbursed, BUR, start date, target completion, elapsed days, risk status |
| 4 | `tbl_Researchers_Directory` | Researchers | **49 rows × 8 fields:** ID, name, affiliation, degree, specialization, citations, h-index, email |
| 5 | `tbl_Compliance_SUC_ISO` | Compliance and proposal details | **100 rows × 5 fields:** exact source project ID, SUC KRA, ISO clause, PCHRD funded, LGU policy adopted; 49 linked and 51 deliberately unlinked |
| 6 | `ref_MHRDC_Operational_Plan` | Strategic plan and Budget & milestones | **14 rows × 6 fields:** nine SO rows plus five committee benchmark rows; committee/objective views and operational-plan CSV |
| 7 | `Calc_MHRDC_Analytics` | Overview, Strategic plan, and Budget formula center | Seven headline KPIs, raw-row five-committee and nine-objective analytics, grouped BUR, allotted budgets, benchmark risks, 14 documented formula rules, and discrepancy reconciliation |

The administrator can inspect this matrix in **Strategic plan → Workbook coverage ledger**. The exact source formula map is retained in the JSON snapshot, including 147 milestone formulas, 98 analytics formulas, the dashboard explorer formula, and references for the two dashboard charts.

## Verified headline actuals

| Metric | Authoritative result |
|---|---:|
| Linked proposals | 49 |
| Approved | ₱35,120,000 |
| Obligated | ₱23,904,500 |
| Disbursed | ₱18,015,000 |
| Overall BUR | 51.3% |
| High/Delayed projects | 14 |
| Ethics cleared | 40 / 49 = 81.6% |
| LGU adopted, source KPI range | 10 |
| LGU adopted, all 100 compliance rows | 24 |

All 49 milestone rows contain approved, obligated, disbursed, timeline, BUR, and risk values. Eight projects have explicit **₱0** obligated/disbursed values; these are reported zeroes, not missing cells. The other three actual-risk records marked `At Risk` are not included in the source’s High/Delayed KPI, which yields 14.

## Formula behavior

| Workbook calculation | Portal implementation |
|---|---|
| Project ID linkage | Exact source project-ID join between proposals and milestones; unlinked compliance IDs are stored independently |
| Per-project BUR | `disbursed_budget / approved_budget`; blank when approved is blank/zero or disbursed is unreported |
| Overall/group BUR | Summed disbursed divided by summed approved |
| Days elapsed | `MAX(0, current Asia/Manila date − start_date)`; blank without a valid start date |
| High/Delayed actual risks | Case-insensitive High or Delayed match on project risk, separate from committee benchmark risks |
| Linked proposals | Nonblank proposal ID linked to a nonblank strategic objective |
| Ethics cleared percentage | Cleared proposals divided by all proposal records |
| LGU KPI | First 49 compliance data rows only, reproducing `E2:E50`; a separate full-table count includes all 100 rows |
| Committee/objective finance | Direct raw proposal-to-milestone joins, not the workbook’s inconsistent displayed grouped outputs |
| Plan benchmarks | Direct operational-plan reference rows, never mixed with project actuals |
| Dashboard charts | Committee `Calc!D2:G6` and objective `Calc!D11:E19` behavior, rendered from live raw joins |

## Operational-plan benchmarks preserved

| Source row | Committee | Planned programs | Allotted budget benchmark | Benchmark high risks |
|---|---|---:|---:|---:|
| CMT-RUC | RUC | 6 | ₱1,520,000 | 3 |
| CMT-CBC | CBC | 4 | ₱931,000 | 2 |
| CMT-REC | REC | 6 | ₱0 | 6 |
| CMT-RDMC | RDMC-TRB | 3 | ₱700,000 | 1 |
| CMT-MGMT | Management Committee | 5 | ₱1,400,000 | 5 |
| **Total** |  | **24** | **₱4,551,000** | **17** |

These are independent planning references, editable through the admin strategy screen. They are not project spending and are not added to the ₱35,120,000 project actual.

## Source reconciliation: conflicting grouped outputs

The direct milestone sums agree with the workbook headline. Its committee/objective formula outputs do not:

| Committee | Source displayed approved | Raw-join approved | Source displayed disbursed | Raw-join disbursed |
|---|---:|---:|---:|---:|
| RUC | ₱4,950,000 | ₱7,150,000 | ₱4,840,000 | ₱3,700,000 |
| CBC | ₱11,050,000 | ₱8,580,000 | ₱10,725,000 | ₱4,031,000 |
| REC | ₱7,200,000 | ₱2,930,000 | ₱4,320,000 | ₱1,825,000 |
| RDMC-TRB | ₱3,900,000 | ₱7,580,000 | ₱3,780,000 | ₱4,358,000 |
| Management Committee | ₱17,550,000 | ₱8,880,000 | ₱10,530,000 | ₱4,101,000 |
| **Total** | **₱44,650,000** | **₱35,120,000** | **₱34,195,000** | **₱18,015,000** |

The nine source objective rows instead sum to **₱35,710,000 approved / ₱14,864,000 disbursed**. Portal committee and objective groups therefore use raw project joins and each grouping independently reconciles to **₱35,120,000 / ₱18,015,000**. The inconsistent source values remain visible in **Budget & milestones → Source reconciliation** rather than being hidden or copied as live actuals.

## Compliance range and link integrity

- The source LGU KPI and dashboard lookup stop at compliance row 50 (`E2:E50`). This yields **10** adopted records.
- The complete 100-row compliance table contains **24** adopted records and **48** PCHRD-funded records.
- Source IDs `MSU_2026_050` through `MSU_2026_100` have no matching proposal-masterlist row. They remain unlinked with their exact IDs.
- New local proposal IDs begin at **101**, preventing dash/underscore variants from reusing source compliance suffixes `050`–`100`.
- Compliance CSV retains the original five fields and adds a separate linked-proposal column, so unlinked IDs survive export.

## Import, upgrade, and exports

- `scripts/build-portfolio-data.mjs` adapts the audited JSON snapshot into the application’s proposal, milestone, researcher, compliance, objective, and committee records.
- Fresh installs seed all populated source records automatically.
- Existing installs run a one-time `authoritative-source-2026-12-02` migration. Untouched legacy seed rows are replaced; custom metadata, custom finances, user-created records, and committee edits are preserved.
- Only financial rows that exactly match the superseded blank baseline are populated during upgrade. The migration is restart-idempotent.
- Administrators can edit all financial, milestone, and risk fields through **Proposals** or **Budget & milestones**. Researchers cannot alter admin-only fields through direct API requests.
- Milestone CSV uses the workbook’s exact nine field names. Proposal CSV includes masterlist, milestone, and compliance fields. Plan and compliance exports are also available.
- Local edits persist in `data/cmi.db`; no changes are written back to Google Sheets.

## Verification

Run:

```bash
npm run test:source
npm test
```

`test:source` performs row-by-row checks across all seven sheets and verifies every raw committee/objective group. The full suite additionally covers API authorization, migration preservation, restart persistence, browser workflows and exports, production build, and framed sessions. `npm run test:production` checks the running production preview’s rendered actuals and compliance source IDs.
