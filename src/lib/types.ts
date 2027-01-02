export type AccountType =
  | "cash"
  | "bank"
  | "credit"
  | "investment"
  | "asset"
  | "liability";

export type TransactionType = "income" | "expense" | "transfer";
export type CategoryType = "income" | "expense";

export interface Profile {
  id: string;
  full_name: string | null;
  base_currency: string;
  budget_start_day: number;
  created_at: string;
}

export interface Account {
  id: string;
  user_id: string;
  name: string;
  account_number: string | null;
  type: AccountType;
  currency: string;
  initial_balance: number;
  credit_limit: number | null;
  billing_day: number | null;
  due_day: number | null;
  annual_fee: number | null;
  icon: string | null;
  color: string | null;
  is_archived: boolean;
  created_at: string;
}

export interface AccountWithBalance extends Account {
  current_balance: number;
  base_balance: number;
}

export interface Category {
  id: string;
  user_id: string;
  parent_id: string | null;
  name: string;
  type: CategoryType;
  icon: string | null;
  color: string | null;
  created_at: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  type: TransactionType;
  amount: number;
  currency: string;
  exchange_rate: number;
  /** Currency exchange_rate converts to; absent before its migration is run. */
  base_currency?: string | null;
  to_amount: number | null;
  date: string;
  payee: string | null;
  note: string | null;
  tags: string[];
  receipt_url: string | null;
  is_cleared: boolean;
  created_at: string;
}

export type BudgetPeriod = "weekly" | "monthly" | "yearly";

export interface Budget {
  id: string;
  user_id: string;
  category_id: string;
  amount: number;
  currency: string;
  period: BudgetPeriod;
  rollover: boolean;
  created_at: string;
}

export type RecurringFrequency = "daily" | "weekly" | "monthly" | "yearly";

export interface RecurringBill {
  id: string;
  user_id: string;
  account_id: string | null;
  category_id: string | null;
  title: string;
  type: "income" | "expense";
  amount: number;
  currency: string;
  frequency: RecurringFrequency;
  interval_value: number;
  day_of_month: number | null;
  remind_days_before: number;
  next_due_date: string;
  is_active: boolean;
  created_at: string;
}

export interface Goal {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  currency: string;
  deadline: string | null;
  created_at: string;
}

export interface TransactionSplit {
  id: string;
  transaction_id: string;
  category_id: string | null;
  amount: number;
  note: string | null;
}

export type InterestType = "none" | "flat" | "effective";

export interface InstallmentPlan {
  id: string;
  user_id: string;
  title: string;
  account_id: string | null;
  category_id: string | null;
  currency: string;
  /** Price before interest. */
  principal: number;
  interest_type: InterestType;
  /** flat: % per month of the full price; effective: % per year. */
  interest_rate: number;
  created_at: string;
}

export interface InstallmentItem {
  id: string;
  plan_id: string;
  due_date: string;
  amount: number;
  /** The payment. Null again if that transaction is deleted. */
  transaction_id: string | null;
  /** Paid before the plan was added to the app; has no transaction. */
  paid_before: boolean;
}
