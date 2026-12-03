export const WORKBOOK_TITLE = 'Copy of MinSU CMI_GoogleSheetsMaster'
export const WORKBOOK_ID = '1UHvLucJ9uplIM2PdN2Bn1r8UKnowVOrbyaQx6gSA0OE'

// Read-only audit of all seven populated sheets, their XLSX formulas, and the two
// dashboard charts on 02 Dec 2026 (Asia/Manila). The portal is a local snapshot,
// not a continuous Google Sheets synchronization.
export const workbookSheets = [
  { index: 1, name: 'MHRDC_Alignment_Dashboard', area: 'Overview + Proposals', records: '49 explored projects · 2 charts', coverage: 'Committee/objective filters, 14 proposal and finance columns, KPI ledger, live committee budget bars, and objective alignment bars.' },
  { index: 2, name: 'tbl_Proposals_Masterlist', area: 'Proposals', records: '49 proposal records · 11 fields', coverage: 'All proposal IDs, titles, abstracts, CMIs, investigators, themes, ethics, statuses, objectives, committees, and initiatives.' },
  { index: 3, name: 'tbl_Milestones_Budget', area: 'Budget & milestones', records: '49 populated project rows · 9 fields', coverage: 'Approved, obligated, disbursed, calculated BUR, start/target dates, dynamic elapsed days, and actual project risk. Explicit zeroes remain reported zeroes.' },
  { index: 4, name: 'tbl_Researchers_Directory', area: 'Researchers', records: '49 researcher records · 8 fields', coverage: 'IDs, names, affiliations, degrees, specializations, citations, h-index values, and available email addresses.' },
  { index: 5, name: 'tbl_Compliance_SUC_ISO', area: 'Compliance', records: '100 source records · 5 fields', coverage: 'Exact source ID, proposal link where established, SUC KRA, ISO clause, PCHRD funding, and LGU adoption. Source IDs 050–100 remain unlinked.' },
  { index: 6, name: 'ref_MHRDC_Operational_Plan', area: 'Strategic plan', records: '14 reference rows · 6 fields', coverage: 'Nine strategic objectives plus five committee rows, including program counts, budget benchmarks, focus text, and benchmark risk counts.' },
  { index: 7, name: 'Calc_MHRDC_Analytics', area: 'Overview + Strategic plan', records: '7 KPIs · 5 committees · 9 objectives', coverage: 'Headline KPI behavior plus transparent raw-row committee/objective calculations and source-discrepancy reconciliation.' },
]

// Source formulas document behavior; the portal does not embed an Excel engine.
// Full underlying formulas are retained in src/data/source-snapshot.json.
export const workbookFormulas = [
  { sheet: 'tbl_Milestones_Budget', name: 'Project ID linkage', valueKey: 'links', source: '=tbl_Proposals_Masterlist!A2', rule: 'Join each milestone to the proposal with the exact source project ID; preserve unmatched compliance source IDs separately.' },
  { sheet: 'tbl_Milestones_Budget', name: 'Per-project disbursement rate', valueKey: 'project_bur', source: '=IF(OR(B2="",B2=0), , IFERROR(D2/B2, ))', rule: 'Total disbursed ÷ approved. Blank when approved is blank/zero or disbursed is unreported.' },
  { sheet: 'tbl_Milestones_Budget', name: 'Elapsed calendar days', valueKey: 'elapsed', source: '=IF(F2="", , IFERROR(MAX(0, TODAY()-F2), ))', rule: 'Current Asia/Manila calendar date − start date, floored at zero; blank without a start date.' },
  { sheet: 'MHRDC_Alignment_Dashboard', name: 'Interactive proposal explorer', valueKey: 'explorer', source: '=FILTER({masterlist, milestone lookups, LGU lookup}, committee filter, objective filter)', rule: 'Live search and committee/objective filters with proposal, finance, risk, and LGU columns. The source LGU lookup stops at compliance row 50; the portal labels its full-table result.' },
  { sheet: 'Calc_MHRDC_Analytics', name: 'Total linked proposals', valueKey: 'linked', source: '=COUNTIFS(masterlist!A2:A50,"<>",masterlist!I2:I50,"<>")', rule: 'Count nonblank proposal IDs linked to a nonblank strategic objective.' },
  { sheet: 'Calc_MHRDC_Analytics', name: 'Total approved project budget', valueKey: 'approved', source: '=SUM(tbl_Milestones_Budget!B2:B50)', rule: 'Sum all 49 reported project approved amounts; explicit zeroes remain reported zeroes.' },
  { sheet: 'Calc_MHRDC_Analytics', name: 'Total disbursed project budget', valueKey: 'disbursed', source: '=SUM(tbl_Milestones_Budget!D2:D50)', rule: 'Sum all 49 reported project disbursements without treating blank cells as reported zeroes.' },
  { sheet: 'Calc_MHRDC_Analytics', name: 'Overall BUR', valueKey: 'bur', source: '=IFERROR(B4/B3,0)', rule: 'Summed project disbursements ÷ summed project approved budget.' },
  { sheet: 'Calc_MHRDC_Analytics', name: 'High/delayed project risk', valueKey: 'risks', source: '=COUNTIF(I2:I50,"*High*")+COUNTIF(I2:I50,"*Delayed*")', rule: 'Case-insensitive actual project-risk count; “At Risk” alone is not included and plan benchmark risks remain separate.' },
  { sheet: 'Calc_MHRDC_Analytics', name: 'Ethics cleared percentage', valueKey: 'ethics', source: '=COUNTIF(G2:G50,"*Cleared*")/COUNTA(A2:A50)', rule: 'Cleared proposals ÷ all proposal records, expressed as a percentage.' },
  { sheet: 'Calc_MHRDC_Analytics', name: 'LGU policy adopted count', valueKey: 'lgu', source: '=COUNTIF(compliance!E2:E50,"Yes")+COUNTIF(compliance!E2:E50,"Adopted")', rule: 'Workbook KPI counts only the first 49 compliance data rows. A separately labeled full-table count includes all 100 records.' },
  { sheet: 'Calc_MHRDC_Analytics', name: 'Committee / objective finance groups', valueKey: 'groups', source: '=SUM(IF(aligned_ids, SUMIFS(milestone_amount, project_id, aligned_ids), 0))', rule: 'Portal groups use direct proposal-to-milestone joins because the workbook’s displayed grouped outputs do not reconcile to its headline sums.' },
  { sheet: 'ref_MHRDC_Operational_Plan + Calc_MHRDC_Analytics', name: 'Allotted plan benchmark', valueKey: 'benchmark', source: '=SUMIFS(plan_budget, plan_committee, selected_committee)', rule: 'Read plan rows directly. The five committee allotments total ₱4,551,000; they are not project actuals.' },
  { sheet: 'MHRDC_Alignment_Dashboard', name: 'Workbook chart sources', valueKey: 'charts', source: 'Calc!D2:G6 · Calc!D11:E19', rule: 'Live committee approved-versus-disbursed bars and strategic-objective proposal alignment bars, recomputed from raw records.' },
]

export const workbookReconciliation = {
  snapshotDate: '02 Dec 2026', mode: 'Authoritative local snapshot; no continuous sync',
  sourceHeadline: { linked: 49, approved: 35120000, obligated: 23904500, disbursed: 18015000, bur: 18015000 / 35120000, highDelayed: 14, ethicsCleared: 40, ethicsPct: 40 / 49, lguFirst49: 10 },
  sourceCommitteeTotal: { linked: 49, approved: 44650000, disbursed: 34195000, bur: 34195000 / 44650000, highDelayed: 14 },
  sourceObjectiveTotal: { linked: 49, approved: 35710000, disbursed: 14864000 },
  fullCompliance: { records: 100, linked: 49, unlinked: 51, lguAdopted: 24, pchrdFunded: 48 },
}

export const workbookSourceNotes = [
  'The user-designated replacement workbook is authoritative. Its 49 milestone rows are populated and sum to ₱35,120,000 approved, ₱23,904,500 obligated, and ₱18,015,000 disbursed (51.3% overall BUR), with 14 High/Delayed projects.',
  'The workbook’s committee Total row displays ₱44,650,000 approved and ₱34,195,000 disbursed; its nine objective rows sum to ₱35,710,000 and ₱14,864,000. Neither agrees with the direct milestone headline sums. Portal groups therefore use raw project joins and disclose—not copy—the inconsistent grouped outputs.',
  'The source LGU KPI and dashboard lookup stop at compliance row 50. The workbook KPI therefore reports 10 adopted records; all 100 source rows contain 24. The portal labels the workbook-range KPI separately from the full-table total.',
  'Compliance source IDs MSU_2026_050 through MSU_2026_100 have no matching row in the 49-proposal masterlist. They remain unlinked with their exact IDs rather than being discarded or assigned speculatively.',
  'The five operational-plan committee allotments total ₱4,551,000 and their 17 high risks are planning benchmarks. They remain separate from project financial actuals and the 14 actual High/Delayed projects.',
]
