export const PO_STATUS: Record<string, string> = { draft: "Draft", sent: "Sent", partly_received: "Part received", received: "Received", cancelled: "Cancelled" };
export const RETURN_STATUS: Record<string, string> = { awaiting_credit: "Awaiting credit", credited: "Credited", replaced: "Replaced" };
export const CHARGE_STATUS: Record<string, string> = { open: "Open", deducted: "Deducted from pay", paid: "Paid", waived: "Waived" };
export const BILL_STATUS: Record<string, string> = { open: "Unpaid", part_paid: "Part paid", paid: "Paid", void: "Void" };
export const SUPPLIER_PAYMENT_STATUS: Record<string, string> = { posted: "Paid", void: "Void" };
