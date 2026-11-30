import { getSupabaseAdmin } from "$api/services/server-service";
import { type FeeCode, type ReceiptData, type ReceiptItem } from "$lib/types";
import { parseCSVAmount } from "$utils/math";
import { fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const load: PageServerLoad = async ({ params }) => {
  const id = params.id;

  return {
    receiptData: null,
    id
  };
};

export const actions: Actions = {
  verify: async ({ request, params }) => {
    const formData = await request.formData();
    const stno = formData.get("stno")?.toString().trim();
    const id = params.id;

    if (!stno || !id) {
      return fail(400, { error: "Missing verification data" });
    }

    if (!UUID_REGEX.test(id)) {
      return fail(400, { error: "Invalid receipt reference" });
    }

    try {
      const supabase = getSupabaseAdmin();

      const { data: receiptRow, error: receiptErr } = await supabase
        .from("acknowledgment_receipts")
        .select("*")
        .or(`id.eq.${id},group_id.eq.${id}`)
        .limit(1)
        .maybeSingle();

      if (receiptErr) {
        console.error("Receipt lookup failed:", receiptErr);
        return fail(500, { error: "Internal verification error" });
      }

      const targetGroupId = receiptRow?.group_id || id;

      const { data: groupRow, error: groupErr } = await supabase
        .from("journal_groups")
        .select("*")
        .eq("id", targetGroupId)
        .maybeSingle();

      if (groupErr) {
        console.error("Journal group lookup failed:", groupErr);
        return fail(500, { error: "Internal verification error" });
      }

      if (!groupRow || !groupRow.resident_id) {
        return fail(404, { error: "Transaction record not found" });
      }

      const { data: groupRows, error: rowErr } = await supabase
        .from("journal")
        .select("*")
        .eq("group_id", groupRow.id)
        .order("fee_code", { ascending: true });

      if (rowErr) {
        console.error("Journal lookup failed:", rowErr);
        return fail(500, { error: "Internal verification error" });
      }

      let receipt = receiptRow;
      if (!receipt) {
        const { data: groupReceipt } = await supabase
          .from("acknowledgment_receipts")
          .select("*")
          .eq("group_id", groupRow.id)
          .maybeSingle();
        receipt = groupReceipt;
      }

      const userIds = [groupRow.resident_id, groupRow.creator_id].filter(Boolean);
      let accountUser: any = null;
      let creatorUser: any = null;

      if (userIds.length > 0) {
        const { data: users, error: usersErr } = await supabase
          .from("users_view")
          .select("*")
          .in("id", userIds);

        if (usersErr) {
          console.error("User lookup failed:", usersErr);
          return fail(500, { error: "Internal verification error" });
        }

        accountUser = (users || []).find((u) => u.id === groupRow.resident_id) || null;
        creatorUser = (users || []).find((u) => u.id === groupRow.creator_id) || null;
      }

      const receivedBy = creatorUser
        ? creatorUser.display_name || creatorUser.display_name_fl || "N/A"
        : "N/A";

      const receivedFrom = accountUser
        ? accountUser.display_name || accountUser.display_name_fl || "N/A"
        : "N/A";

      const correctStNo = accountUser ? (accountUser.student_no || "").toString().trim() : "";

      if (stno === correctStNo) {
        const prRefNo = receipt?.id || "";
        const totalsByCode = new Map<FeeCode, number>();

        for (const r of groupRows || []) {
          const val = parseCSVAmount(r.value);
          const code = String(r.fee_code) as FeeCode;
          totalsByCode.set(code, (totalsByCode.get(code) || 0) + val);
        }

        const { data: feeCodeRows } = await supabase
          .from("fee_codes")
          .select("id, label")
          .order("sort_order", { ascending: true });

        const items: ReceiptItem[] = (feeCodeRows || [])
          .map((fc: any) => ({
            name: fc.label,
            amount: totalsByCode.get(String(fc.id)) || 0
          }))
          .filter((item) => item.amount !== 0);

        let processorLabel = "";
        if (groupRow.fund_account_id) {
          const { data: faRow } = await supabase
            .from("fund_accounts")
            .select("label")
            .eq("id", groupRow.fund_account_id)
            .maybeSingle();
          processorLabel = faRow?.label || "";
        }

        const receiptData: ReceiptData = {
          dateIssued: receipt?.date_issued || new Date().toISOString().split("T")[0],
          paymentDate: groupRow.date,
          processor: processorLabel,
          paymentReferences: groupRow.payment_references ?? null,
          termId: groupRow.term_id ?? null,
          seriesNumber: prRefNo,
          receivedFrom,
          receivedBy,
          notes: groupRow.notes || "",
          transactionType: groupRow.type || "",
          branding: "default",
          stno: correctStNo || "",
          items
        };

        return { success: true, receiptData };
      }

      return fail(401, { error: "Student number does not match this record" });
    } catch (e: any) {
      console.error("Verification action failed:", e);
      return fail(500, { error: "Internal verification error" });
    }
  }
};
