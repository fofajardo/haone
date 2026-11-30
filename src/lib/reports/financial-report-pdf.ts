import { fetchJournalEntries } from "$api/controllers/journal-controller";
import { fetchResidents } from "$api/controllers/resident-controller";
import { fundAccountService } from "$api/services/fund-account-service";
import {
  FeeCode,
  getJournalFeeValue,
  TransactionType,
  type JournalRecord,
  type ResidentRecord
} from "$lib/types";
import { brandingState } from "$state/branding.svelte";
import { feeCodesState } from "$state/fee-codes.svelte";
import { fundAccountsState } from "$state/fund-accounts.svelte";
import { formatAccounting } from "$utils/formatters";
import { parseDateWeight } from "$utils/parsers";
import type {
  Alignment,
  Content,
  CustomTableLayout,
  TableCell,
  TDocumentDefinitions
} from "pdfmake/interfaces";
import { getPdfMake, imgToDataUrl } from "./pdf-utils";

declare const __APP_VERSION__: string;
declare const __COMMIT_SHA__: string;

export interface FinancialReportOptions {
  journal: JournalRecord[];
  accounts: ResidentRecord[];
  semester: string;
  brandingKey: string;
  issuedBy: string;
  assessedBy: string;
  certifiedBy: string;
  periodCovered: string;
  availableFundAccounts: { value: string; label: string }[];
}

export async function fetchFinancialReportData(bypassCache = false, termId?: number | null) {
  const [entries, mappedAccounts, fundAccounts] = await Promise.all([
    fetchJournalEntries(termId != null ? { term: termId } : undefined, undefined, bypassCache),
    fetchResidents(bypassCache, termId),
    fundAccountService
      .getFundAccounts()
      .then((list) => list.map((fa) => ({ value: fa.id, label: fa.label })))
  ]);

  const list = Array.isArray(entries) ? entries : entries.items;

  // Fetch Journal
  const allJournal = list.map((res: JournalRecord) => ({
    ...res,
    dateWeight: parseDateWeight(res.date)
  }));

  const availableFundAccounts = fundAccounts;

  // Fetch Accounts
  const allAccounts = mappedAccounts;

  return {
    allJournal,
    allAccounts,
    availableFundAccounts
  };
}

export function computeFinancialReportData(
  journal: JournalRecord[],
  accounts: ResidentRecord[],
  availableFundAccounts: { value: string; label: string }[]
) {
  // 1. Sort Journal chronologically
  const sortedJournal = [...journal].sort(
    (a, b) =>
      (a.dateWeight ?? 0) - (b.dateWeight ?? 0) || (a.ledgerIndex ?? 0) - (b.ledgerIndex ?? 0)
  );

  // 2. Data Processing
  let runningBalance = 0;
  const processedJournal = sortedJournal.map((j) => {
    const isWaived = j.type.toUpperCase().includes("WAIVED");
    const amount = feeCodesState.codes.reduce((sum, code) => sum + getJournalFeeValue(j, code), 0);
    const incoming = !isWaived && amount > 0 ? amount : 0;
    const outgoing = !isWaived && amount < 0 ? Math.abs(amount) : 0;
    if (!isWaived) {
      runningBalance += amount;
    }
    return {
      ...j,
      incoming,
      outgoing,
      runningBalance
    };
  }) as (JournalRecord & { incoming: number; outgoing: number; runningBalance: number })[];

  // Summary by Fund Account
  const fundAccountSummary: Record<string, { incoming: number; outgoing: number }> = {};
  availableFundAccounts.forEach((m) => {
    fundAccountSummary[m.value] = { incoming: 0, outgoing: 0 };
  });

  // Resolve journal fund account to fund account ID (case-insensitive), falling back to legacy code
  const resolveFundAccountKey = (fundAccountId: string | null | undefined): string | null => {
    const raw = (fundAccountId || "").trim();
    if (raw.toUpperCase() === "N/A") {
      return null;
    }
    const key = raw || "CASH";
    const byId = availableFundAccounts.find((m) => m.value.toLowerCase() === key.toLowerCase());
    if (byId) {
      return byId.value;
    }
    const byCode = fundAccountsState.byCode[key.toUpperCase()];
    if (byCode) {
      return byCode.id;
    }
    return key.toUpperCase();
  };

  processedJournal.forEach((j) => {
    const key = resolveFundAccountKey(j.fundAccountId);
    if (!key) {
      return;
    }

    if (!fundAccountSummary[key]) {
      fundAccountSummary[key] = { incoming: 0, outgoing: 0 };
    }
    fundAccountSummary[key].incoming += j.incoming;
    fundAccountSummary[key].outgoing += j.outgoing;
  });

  const sortByFundAccountOrder = <T>(record: Record<string, T>): Record<string, T> => {
    const sortedEntries = Object.entries(record).sort(([a], [b]) => {
      const faA = fundAccountsState.byId[a] || fundAccountsState.byCode[a.toUpperCase()];
      const faB = fundAccountsState.byId[b] || fundAccountsState.byCode[b.toUpperCase()];
      const orderA = faA?.sortOrder ?? Number.MAX_SAFE_INTEGER;
      const orderB = faB?.sortOrder ?? Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) {
        return orderA - orderB;
      }
      return (faA?.label || a).localeCompare(faB?.label || b);
    });
    return Object.fromEntries(sortedEntries);
  };

  const orderedFundAccountSummary = sortByFundAccountOrder(fundAccountSummary);

  // Summary by Fee Type
  const feeSummary = Object.fromEntries(
    feeCodesState.codes.map((code) => [code, { incoming: 0, outgoing: 0 }])
  ) as Record<FeeCode, { incoming: number; outgoing: number }>;

  // Summary by Fee Type and Fund Account
  const feeTypeFundAccountSummary = Object.fromEntries(
    feeCodesState.codes.map((code) => [
      code,
      {} as Record<string, { incoming: number; outgoing: number }>
    ])
  ) as Record<FeeCode, Record<string, { incoming: number; outgoing: number }>>;

  processedJournal.forEach((j) => {
    const isWaived = j.type.toUpperCase().includes("WAIVED");
    if (isWaived) {
      return;
    }
    const fundAccountKey = resolveFundAccountKey(j.fundAccountId);
    if (!fundAccountKey) {
      return;
    }

    for (const code of feeCodesState.codes) {
      const val = getJournalFeeValue(j, code);
      if (val !== 0) {
        if (!feeTypeFundAccountSummary[code][fundAccountKey]) {
          feeTypeFundAccountSummary[code][fundAccountKey] = { incoming: 0, outgoing: 0 };
        }
        if (val > 0) {
          feeSummary[code].incoming += val;
          feeTypeFundAccountSummary[code][fundAccountKey].incoming += val;
        } else {
          const absVal = Math.abs(val);
          feeSummary[code].outgoing += absVal;
          feeTypeFundAccountSummary[code][fundAccountKey].outgoing += absVal;
        }
      }
    }
  });

  for (const code of feeCodesState.codes) {
    feeTypeFundAccountSummary[code] = sortByFundAccountOrder(feeTypeFundAccountSummary[code]);
  }

  // Collection Summary (one block per mandatory fee code)
  const getJournalTotal = (j: JournalRecord) =>
    (j.items || []).reduce((sum, item) => sum + (item.value || 0), 0);

  const collectionSummary: FeeCollectionSummary[] = feeCodesState.list
    .filter((cfg) => cfg.isMandatory)
    .map((cfg) => {
      const code = cfg.id as FeeCode;
      const summary: FeeCollectionSummary = {
        code,
        label: cfg.label,
        target: accounts.reduce((s, r) => s + (r.feeBalances?.[code]?.base ?? 0), 0),
        waived: accounts.reduce((s, r) => s + (r.feeBalances?.[code]?.waived ?? 0), 0),
        resident: processedJournal.reduce((s, j) => {
          const v = getJournalFeeValue(j, code);
          return s + (j.type === TransactionType.COLLECTION && v > 0 ? v : 0);
        }, 0),
        refunds: processedJournal.reduce((s, j) => {
          const v = getJournalFeeValue(j, code);
          return s + (j.type === TransactionType.COLLECTION && v < 0 ? Math.abs(v) : 0);
        }, 0),
        uho: processedJournal.reduce(
          (s, j) =>
            s + (j.type === TransactionType.COLLECTION_OTHERS ? getJournalFeeValue(j, code) : 0),
          0
        ),
        overdue: accounts.reduce((s, r) => {
          const bal = r.feeBalances?.[code]?.balance ?? 0;
          return s + (bal > 0 ? bal : 0);
        }, 0),
        supplier: null
      };

      if (cfg.label.toLowerCase().includes("water")) {
        summary.supplier = {
          aquaAltria: processedJournal.reduce(
            (s, j) => s + (j.type === TransactionType.WATER_AA ? Math.abs(getJournalTotal(j)) : 0),
            0
          ),
          regular: processedJournal.reduce(
            (s, j) => s + (j.type === TransactionType.WATER ? Math.abs(getJournalTotal(j)) : 0),
            0
          )
        };
      }

      return summary;
    });

  return {
    processedJournal,
    runningBalance,
    fundAccountSummary: orderedFundAccountSummary,
    feeSummary,
    feeTypeFundAccountSummary,
    collectionSummary
  };
}

export interface FeeCollectionSummary {
  code: FeeCode;
  label: string;
  target: number;
  waived: number;
  resident: number;
  refunds: number;
  uho: number;
  overdue: number;
  supplier: { aquaAltria: number; regular: number } | null;
}

/**
 * Number of detail rows rendered for a fee code block in the collection summary.
 */
export function getCollectionRowCount(c: FeeCollectionSummary): number {
  // TARGET, WAIVED, RESIDENTS, REFUNDS, UHO, TOTAL, OVERDUE
  let count = 7;
  if (c.supplier) {
    // REGULAR + TOTAL (+ AQUA ALTRIA when present)
    count += c.supplier.aquaAltria > 0 ? 3 : 2;
  }
  return count;
}

export async function exportFinancialReportPDF(options: FinancialReportOptions) {
  const {
    journal,
    accounts,
    semester,
    brandingKey,
    issuedBy,
    assessedBy,
    certifiedBy,
    periodCovered,
    availableFundAccounts
  } = options;

  const pdfMake = await getPdfMake();

  const profile = brandingState.profile;
  const letterheadData = await imgToDataUrl(
    (profile as any).letterheadHalfInchUrl || profile.letterheadUrl
  );

  const {
    processedJournal,
    runningBalance,
    fundAccountSummary,
    feeSummary,
    feeTypeFundAccountSummary,
    collectionSummary
  } = computeFinancialReportData(journal, accounts, availableFundAccounts);

  const summaryLayout: CustomTableLayout = {
    hLineWidth: () => 0.5,
    vLineWidth: () => 0.5,
    hLineColor: () => "#000000",
    vLineColor: () => "#000000",
    paddingTop: () => 2,
    paddingBottom: () => 2,
    paddingLeft: () => 4,
    paddingRight: () => 4
  };

  const docDefinition: TDocumentDefinitions = {
    pageSize: "A4",
    pageMargins: [36, 40, 36, 60],
    background: function (currentPage: number): Content | null {
      if (currentPage === 1 && letterheadData) {
        return {
          image: letterheadData,
          width: 595.28
        };
      }
      return null;
    },
    content: [
      // PAGE 1: Summaries
      {
        text: "FINANCIAL REPORT",
        style: "mainHeader",
        margin: [0, 60, 0, 0]
      },
      {
        text: semester.toUpperCase(),
        fontSize: 12
      },

      { text: "ACCOUNT SUMMARY", style: "sectionHeader" },

      // Table 1: Fund Account Summary
      {
        table: {
          widths: ["*", 100, 100, 100],
          body: [
            [
              { text: "BY FUND ACCOUNT¹", style: "tableHeader" },
              { text: "INCOMING", style: "tableHeader", alignment: "right" },
              { text: "OUTGOING", style: "tableHeader", alignment: "right" },
              { text: "BALANCE", style: "tableHeader", alignment: "right" }
            ] as TableCell[],
            ...Object.entries(fundAccountSummary).map(([fundAccountId, data]) => {
              const fundAccountOption = availableFundAccounts.find(
                (m) => m.value === fundAccountId
              );
              let label = fundAccountOption
                ? fundAccountOption.label
                : fundAccountsState.getLabel(fundAccountId);

              return [
                { text: label.toUpperCase(), fontSize: 9 },
                { text: formatAccounting(data.incoming), alignment: "right", fontSize: 9 },
                { text: formatAccounting(data.outgoing), alignment: "right", fontSize: 9 },
                {
                  text: formatAccounting(data.incoming - data.outgoing),
                  alignment: "right",
                  fontSize: 9
                }
              ] as TableCell[];
            }),
            [
              { text: "ENDING BALANCE", bold: true, fontSize: 9 },
              { text: "" },
              { text: "" },
              {
                text: formatAccounting(runningBalance),
                alignment: "right",
                bold: true,
                fontSize: 9
              }
            ] as TableCell[]
          ]
        },
        layout: summaryLayout,
        margin: [0, 0, 0, 15]
      },

      // Table 2: Fee Type Summary
      {
        table: {
          widths: ["*", 100, 100, 100],
          body: [
            [
              { text: "BY FEE TYPE¹", style: "tableHeader" },
              { text: "INCOMING", style: "tableHeader", alignment: "right" },
              { text: "OUTGOING", style: "tableHeader", alignment: "right" },
              { text: "BALANCE", style: "tableHeader", alignment: "right" }
            ] as TableCell[],
            ...feeCodesState.codes.flatMap((code) => [
              [
                { text: feeCodesState.labels[code].toUpperCase(), bold: true, fontSize: 9 },
                {
                  text: formatAccounting(feeSummary[code].incoming),
                  alignment: "right",
                  bold: true,
                  fontSize: 9
                },
                {
                  text: formatAccounting(feeSummary[code].outgoing),
                  alignment: "right",
                  bold: true,
                  fontSize: 9
                },
                {
                  text: formatAccounting(feeSummary[code].incoming - feeSummary[code].outgoing),
                  alignment: "right",
                  bold: true,
                  fontSize: 9
                }
              ] as TableCell[],
              ...Object.entries(feeTypeFundAccountSummary[code]).map(([fundAccountId, data]) => {
                const fundAccountOption = availableFundAccounts.find((m) => {
                  return m.value === fundAccountId;
                });
                const label = fundAccountOption
                  ? fundAccountOption.label
                  : fundAccountsState.getLabel(fundAccountId);
                return [
                  { text: label.toUpperCase(), fontSize: 9, margin: [15, 0, 0, 0] },
                  { text: formatAccounting(data.incoming), alignment: "right", fontSize: 9 },
                  { text: formatAccounting(data.outgoing), alignment: "right", fontSize: 9 },
                  {
                    text: formatAccounting(data.incoming - data.outgoing),
                    alignment: "right",
                    fontSize: 9
                  }
                ] as TableCell[];
              })
            ]),
            [
              { text: "ENDING BALANCE", bold: true, fontSize: 9 },
              { text: "" },
              { text: "" },
              {
                text: formatAccounting(runningBalance),
                alignment: "right",
                bold: true,
                fontSize: 9
              }
            ] as TableCell[]
          ]
        },
        layout: summaryLayout,
        margin: [0, 0, 0, 25]
      },

      { text: "COLLECTION SUMMARY", style: "sectionHeader" },

      // Table 3: Collection Summary
      {
        table: {
          widths: [80, "*", 100],
          body: [
            [
              { text: "CATEGORY", style: "tableHeader" },
              { text: "DETAILS", style: "tableHeader" },
              { text: "AMOUNT", style: "tableHeader", alignment: "right" }
            ] as TableCell[],
            ...collectionSummary.flatMap((c) => {
              const row = (label: string, value: number, bold = false) =>
                [
                  "",
                  { text: label, bold, fontSize: 9 },
                  { text: formatAccounting(value), alignment: "right", bold, fontSize: 9 }
                ] as TableCell[];

              const rows: TableCell[][] = [
                [
                  {
                    text: c.label.toUpperCase(),
                    rowSpan: getCollectionRowCount(c),
                    bold: true,
                    alignment: "center",
                    verticalAlignment: "middle",
                    fontSize: 9
                  } as any,
                  { text: "TARGET", fontSize: 9 },
                  { text: formatAccounting(c.target), alignment: "right", fontSize: 9 }
                ] as TableCell[],
                row("LESS: WAIVED", c.waived),
                row("TOTAL COLLECTION FROM RESIDENTS", c.resident),
                row("LESS: COLLECTION REFUNDS", c.refunds),
                row("TOTAL COLLECTION FROM UHO", c.uho),
                row("TOTAL COLLECTION", c.resident - c.refunds + c.uho, true),
                row("OVERDUE ACCOUNTS²", c.overdue, true)
              ];

              if (c.supplier) {
                if (c.supplier.aquaAltria > 0) {
                  rows.push(row("PAID TO WATER SUPPLIER (AQUA ALTRIA)³", c.supplier.aquaAltria));
                }
                rows.push(row("PAID TO WATER SUPPLIER³", c.supplier.regular));
                rows.push(
                  row(
                    "PAID TO WATER SUPPLIER (TOTAL)³",
                    c.supplier.aquaAltria + c.supplier.regular,
                    true
                  )
                );
              }

              return rows;
            })
          ]
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => "#000000",
          vLineColor: () => "#000000"
        },
        margin: [0, 0, 0, 20]
      },

      {
        text: "¹ Amounts may appear inflated due to internal transfers between accounts (e.g., Cash to GCash).",
        fontSize: 11,
        margin: [0, 0, 0, 2]
      },
      {
        text: "² Residents who have not settled their accounts by the due date and are considered to be in arrears.",
        fontSize: 11,
        margin: [0, 0, 0, 2]
      },
      {
        text: `³ Period covered: ${periodCovered} (excluding transaction fees).`,
        fontSize: 11,
        margin: [0, 0, 0, 15]
      },

      {
        columns: [
          {
            width: "auto",
            stack: [
              { text: "Financial Report issued by:", fontSize: 11 },
              { text: "Assessed by:", fontSize: 11 },
              { text: "Certified by:", fontSize: 11 },
              { text: "Period Covered:", fontSize: 11 },
              { text: "Date Generated:", fontSize: 11 }
            ]
          },
          {
            width: "*",
            margin: [10, 0, 0, 0],
            stack: [
              { text: issuedBy, fontSize: 11 },
              { text: assessedBy, fontSize: 11 },
              { text: certifiedBy, fontSize: 11 },
              { text: periodCovered, fontSize: 11 },
              {
                text: `${new Date().toLocaleString("en-US", {
                  month: "long",
                  day: "numeric",
                  year: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                  hour12: true
                })} (HAOne v${__APP_VERSION__}-${__COMMIT_SHA__})`,
                fontSize: 11
              }
            ]
          }
        ],
        pageBreak: "after"
      },

      // PAGE 2+: Transaction Details
      { text: "ACCOUNT STATEMENT AND TRANSACTION DETAILS", style: "sectionHeader" },
      // Table 4: Transaction Details
      {
        table: {
          headerRows: 1,
          widths: [55, 85, "*", 55, 55, 55],
          body: [
            [
              { text: "DATE", style: "tableHeader" },
              { text: "TYPE", style: "tableHeader" },
              { text: "PARTICULARS", style: "tableHeader" },
              { text: "INCOMING", style: "tableHeader", alignment: "right" },
              { text: "OUTGOING", style: "tableHeader", alignment: "right" },
              { text: "BALANCE", style: "tableHeader", alignment: "right" }
            ] as TableCell[],
            ...processedJournal.map(
              (j) =>
                [
                  { text: j.date, fontSize: 8 },
                  { text: j.type, fontSize: 8 },
                  { text: (j.notes || "").toUpperCase(), fontSize: 8 },
                  { text: formatAccounting(j.incoming), alignment: "right", fontSize: 8 },
                  { text: formatAccounting(j.outgoing), alignment: "right", fontSize: 8 },
                  { text: formatAccounting(j.runningBalance), alignment: "right", fontSize: 8 }
                ] as TableCell[]
            ),
            // Totals
            [
              { text: "", border: [true, false, true, false] },
              { text: "", border: [true, false, true, false] },
              { text: "", border: [true, false, true, false] },
              { text: "", border: [true, false, true, false] },
              { text: "", border: [true, false, true, false] },
              { text: "", border: [true, false, true, false] }
            ],
            [
              { text: "", border: [true, true, true, true] },
              { text: "", border: [true, true, true, true] },
              { text: "BALANCE THIS STATEMENT", fontSize: 8, border: [true, true, true, true] },
              { text: "", border: [true, true, true, true] },
              { text: "", border: [true, true, true, true] },
              {
                text: formatAccounting(runningBalance),
                alignment: "right",
                fontSize: 8,
                border: [true, true, true, true]
              }
            ] as TableCell[],
            [
              { text: "", border: [true, false, true, false] },
              { text: "", border: [true, false, true, false] },
              { text: "", border: [true, false, true, false] },
              { text: "", border: [true, false, true, false] },
              { text: "", border: [true, false, true, false] },
              { text: "", border: [true, false, true, false] }
            ],
            [
              { text: "", border: [true, false, true, true] },
              { text: "", border: [true, false, true, true] },
              { text: "TOTAL DEBIT", fontSize: 8, border: [true, true, true, true] },
              { text: "", border: [true, true, true, true] },
              {
                text: formatAccounting(processedJournal.reduce((s, j) => s + j.outgoing, 0)),
                alignment: "right",
                fontSize: 8,
                border: [true, true, true, true]
              },
              { text: "", border: [true, false, true, true] }
            ] as TableCell[],
            [
              { text: "", border: [true, false, true, true] },
              { text: "", border: [true, false, true, true] },
              { text: "TOTAL CREDIT", fontSize: 8, border: [true, true, true, true] },
              {
                text: formatAccounting(processedJournal.reduce((s, j) => s + j.incoming, 0)),
                alignment: "right",
                fontSize: 8,
                border: [true, true, true, true]
              },
              { text: "", border: [true, true, true, true] },
              { text: "", border: [true, false, true, true] }
            ] as TableCell[]
          ]
        },
        layout: {
          hLineWidth: (i, node) => {
            // Top, below header, and bottom lines only
            if (i === 0 || i === 1 || i === node.table.body.length) return 0.5;
            return 0;
          },
          vLineWidth: () => 0.5,
          hLineColor: () => "#000000",
          vLineColor: () => "#000000",
          paddingTop: () => 2,
          paddingBottom: () => 2,
          paddingLeft: () => 4,
          paddingRight: () => 4
        }
      },

      {
        text: "Remarks:",
        bold: true,
        fontSize: 10,
        margin: [0, 15, 0, 5]
      },
      {
        text: "AF – Association Fee, WF – Water Fee, MF – Miscellaneous Fund",
        fontSize: 9
      }
    ],
    footer: function (currentPage: number, pageCount: number): Content {
      const pageInfo = {
        text: `Page ${currentPage} of ${pageCount}`,
        alignment: "right" as Alignment,
        fontSize: 9
      };

      if (currentPage === 1) {
        return {
          stack: [
            {
              text: "This document is electronically generated and does not require a signature.",
              alignment: "center" as Alignment,
              fontSize: 8,
              color: "#000",
              margin: [0, 0, 0, 5]
            },
            pageInfo
          ],
          margin: [36, 10, 36, 0]
        };
      }

      return {
        ...pageInfo,
        margin: [0, 10, 36, 0]
      };
    },
    styles: {
      mainHeader: {
        fontSize: 16,
        bold: true
      },
      sectionHeader: {
        fontSize: 11,
        bold: true,
        margin: [0, 10, 0, 5]
      },
      tableHeader: {
        bold: true,
        fontSize: 8.5
      }
    },
    defaultStyle: {
      font: "Archivo",
      fontSize: 10
    }
  };

  pdfMake.createPdf(docDefinition).download(`Financial_Report_${semester.replace(/ /g, "_")}.pdf`);
}
