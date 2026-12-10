/**
 * KRA eTIMS OSCU client (skeleton).
 * Endpoint names follow KRA's OSCU specification. Verify every field against the
 * current spec in the KRA sandbox before certification.
 */
import { computeSaleTotals, type SaleLine, type TaxType } from "@tecler/core";

export const ETIMS_ENDPOINTS = {
  init: "/selectInitOsdcInfo",
  codes: "/selectCodeList",
  itemClasses: "/selectItemClsList",
  branches: "/selectBhfList",
  saveItem: "/saveItem",
  saveSale: "/saveTrnsSalesOsdc",
  savePurchase: "/insertTrnsPurchase",
  stockIO: "/insertStockIO",
  stockMaster: "/saveStockMaster",
  notices: "/selectNoticeList",
} as const;

export interface EtimsCredentials {
  tin: string;      // seller KRA PIN
  bhfId: string;    // branch id, "00" for head office
  cmcKey: string;   // returned once by selectInitOsdcInfo; store as a secret
}

export interface EtimsResult<T = unknown> {
  resultCd: string; // "000" = success; keep as string, leading zeros matter
  resultMsg: string;
  data?: T;
}

export interface SignedReceipt {
  curRcptNo: number;
  totRcptNo: number;
  intrlData: string;
  rcptSign: string;
  sdcDateTime: string;
}

export class EtimsClient {
  constructor(private baseUrl: string, private creds: EtimsCredentials) {}

  async call<T>(endpoint: string, body: unknown): Promise<EtimsResult<T>> {
    const res = await fetch(this.baseUrl + endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        tin: this.creds.tin,
        bhfId: this.creds.bhfId,
        cmcKey: this.creds.cmcKey,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`eTIMS HTTP ${res.status}`);
    return (await res.json()) as EtimsResult<T>;
  }

  saveSale(payload: SalePayload) {
    return this.call<SignedReceipt>(ETIMS_ENDPOINTS.saveSale, payload);
  }
}

export interface SaleInput {
  invcNo: number;          // gapless per-branch sequence, assigned when signing
  orgInvcNo?: number;      // original invoice for credit notes
  buyerPin?: string;
  buyerName?: string;
  isCreditNote?: boolean;
  paymentType: string;     // eTIMS payment type code
  soldAt: Date;
  lines: SaleLine[];
}

export type SalePayload = ReturnType<typeof buildSalePayload>;

const fmtDate = (d: Date) => d.toISOString().slice(0, 10).replaceAll("-", "");
const fmtDateTime = (d: Date) => d.toISOString().slice(0, 19).replace(/[-:T]/g, "");

/** Map a TECLER sale to the saveTrnsSalesOsdc body. */
export function buildSalePayload(tin: string, bhfId: string, sale: SaleInput) {
  const t = computeSaleTotals(sale.lines);
  const b = (k: TaxType) => t.buckets[k];
  return {
    tin,
    bhfId,
    invcNo: sale.invcNo,
    orgInvcNo: sale.orgInvcNo ?? 0,
    custTin: sale.buyerPin ?? null,
    custNm: sale.buyerName ?? null,
    salesTyCd: "N",
    rcptTyCd: sale.isCreditNote ? "R" : "S",
    pmtTyCd: sale.paymentType,
    salesSttsCd: "02",
    cfmDt: fmtDateTime(sale.soldAt),
    salesDt: fmtDate(sale.soldAt),
    totItemCnt: sale.lines.length,
    taxblAmtA: b("A").taxable, taxblAmtB: b("B").taxable, taxblAmtC: b("C").taxable, taxblAmtD: b("D").taxable, taxblAmtE: b("E").taxable,
    taxRtA: b("A").rate, taxRtB: b("B").rate, taxRtC: b("C").rate, taxRtD: b("D").rate, taxRtE: b("E").rate,
    taxAmtA: b("A").tax, taxAmtB: b("B").tax, taxAmtC: b("C").tax, taxAmtD: b("D").tax, taxAmtE: b("E").tax,
    totTaxblAmt: t.totalTaxable,
    totTaxAmt: t.totalTax,
    totAmt: t.total,
    receipt: { custTin: sale.buyerPin ?? null, rcptPbctDt: fmtDateTime(sale.soldAt), prchrAcptcYn: "N" },
    itemList: sale.lines.map((l, i) => ({
      itemSeq: i + 1,
      itemCd: l.itemCode,
      itemClsCd: l.classCode,
      itemNm: l.name,
      bcd: l.barcode ?? null,
      qty: l.quantity,
      prc: l.unitPrice,
      splyAmt: l.unitPrice * l.quantity,
      dcAmt: l.discount ?? 0,
      taxTyCd: l.taxType,
      taxblAmt: t.lines[i]!.taxable,
      taxAmt: t.lines[i]!.tax,
      totAmt: t.lines[i]!.total,
    })),
  };
}
