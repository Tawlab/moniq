import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  InstallmentItem,
  InstallmentPlan,
  Transaction,
} from "@/lib/types";

const PAGE_SIZE = 1000;

interface Page {
  data: unknown[] | null;
  error: unknown;
  count: number | null;
}

/**
 * Reads every row of a query, since the API returns at most 1000 at a time.
 * The query must request an exact count and have a fully determined order.
 */
export async function fetchAllRows<T>(
  query: (from: number, to: number) => PromiseLike<Page>
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error, count } = await query(
      rows.length,
      rows.length + PAGE_SIZE - 1
    );
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if (!data?.length || rows.length >= (count ?? 0)) return rows;
  }
}

export type TransactionInput = Pick<
  Transaction,
  | "account_id"
  | "to_account_id"
  | "category_id"
  | "type"
  | "amount"
  | "currency"
  | "exchange_rate"
  | "to_amount"
  | "date"
  | "payee"
  | "note"
  | "tags"
> & { base_currency: string };

export interface SplitInput {
  category_id: string | null;
  amount: number;
  note: string | null;
}

// PostgREST: function not found, i.e. the atomic_writes migration has not been
// run yet. The fallbacks below can go once it has been.
const isMissingFunction = (error: { code?: string }) =>
  error.code === "PGRST202";

/** Creates (`id` null) or updates a transaction, replacing its splits. */
export async function saveTransaction(
  supabase: SupabaseClient,
  userId: string,
  id: string | null,
  tx: TransactionInput,
  splits: SplitInput[]
): Promise<void> {
  const { error } = await supabase.rpc("save_transaction", {
    p_id: id,
    p_tx: tx,
    p_splits: splits,
  });
  if (!error) return;
  if (!isMissingFunction(error)) throw error;

  const row: Partial<TransactionInput> = { ...tx };
  delete row.base_currency;
  let txId = id;
  if (txId) {
    const upd = await supabase.from("transactions").update(row).eq("id", txId);
    if (upd.error) throw upd.error;
    const del = await supabase
      .from("transaction_splits")
      .delete()
      .eq("transaction_id", txId);
    if (del.error) throw del.error;
  } else {
    const ins = await supabase
      .from("transactions")
      .insert({ ...row, user_id: userId })
      .select("id")
      .single();
    if (ins.error) throw ins.error;
    txId = ins.data.id as string;
  }
  if (splits.length > 0) {
    const ins = await supabase
      .from("transaction_splits")
      .insert(splits.map((s) => ({ ...s, transaction_id: txId })));
    if (ins.error) {
      if (!id) await supabase.from("transactions").delete().eq("id", txId);
      throw ins.error;
    }
  }
}

/** Records a payment and moves the bill on, unless it was already paid. */
export async function payBill(
  supabase: SupabaseClient,
  userId: string,
  bill: { id: string; next_due_date: string },
  nextDue: string,
  tx: TransactionInput
): Promise<void> {
  const { error } = await supabase.rpc("pay_recurring_bill", {
    p_bill_id: bill.id,
    p_expected_due: bill.next_due_date,
    p_next_due: nextDue,
    p_tx: tx,
  });
  if (!error) return;
  if (!isMissingFunction(error)) throw error;

  // Claim the due date first so that a second tap cannot pay twice.
  const claim = await supabase
    .from("recurring_bills")
    .update({ next_due_date: nextDue })
    .eq("id", bill.id)
    .eq("next_due_date", bill.next_due_date)
    .select("id");
  if (claim.error) throw claim.error;
  if (!claim.data?.length) {
    throw new Error("This bill was already paid or changed");
  }
  try {
    await saveTransaction(supabase, userId, null, tx, []);
  } catch (err) {
    await supabase
      .from("recurring_bills")
      .update({ next_due_date: bill.next_due_date })
      .eq("id", bill.id);
    throw err;
  }
}

/** True when a table does not exist yet because its migration was not run. */
export const isMissingTable = (error: unknown) =>
  ["PGRST205", "42P01"].includes((error as { code?: string })?.code ?? "");

export type PlanInput = Omit<InstallmentPlan, "id" | "user_id" | "created_at">;
export type PlanItemInput = Pick<
  InstallmentItem,
  "due_date" | "amount" | "paid_before"
>;

/**
 * Creates (`id` null) or updates an instalment plan. `items` replaces every
 * instalment that has no transaction; those with one are kept.
 */
export async function saveInstallmentPlan(
  supabase: SupabaseClient,
  id: string | null,
  plan: PlanInput,
  items: PlanItemInput[]
): Promise<void> {
  const { error } = await supabase.rpc("save_installment_plan", {
    p_id: id,
    p_plan: plan,
    p_items: items,
  });
  if (error) throw error;
}

/** Records one instalment; the database refuses to pay it twice. */
export async function payInstallmentItem(
  supabase: SupabaseClient,
  itemId: string,
  tx: TransactionInput
): Promise<void> {
  const { error } = await supabase.rpc("pay_installment", {
    p_item_id: itemId,
    p_tx: tx,
  });
  if (error) throw error;
}
