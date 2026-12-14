export type AccountType = "card" | "wallet" | "e_wallet";

export type CardNetwork = "visa" | "mastercard" | "none";

export type TransactionType = "income" | "expense" | "transfer";

/** Integer minor units (e.g. 10050 = PHP 100.50). */
export type Centavos = number;

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  total_balance: Centavos;
  maintaining_balance: Centavos;
  visual_color: string;
  visual_icon: string;
  card_network: CardNetwork;
  issuer: string;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  created_at: string;
}

export interface AccountAllocation {
  id: string;
  account_id: string;
  category_id: string;
  target_percent: number;
  allocated_amount: Centavos;
  updated_at: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  to_category_id: string | null;
  amount: Centavos;
  note: string;
  split_json: string;
  occurred_at: string;
  created_at: string;
}

export interface AppSettings {
  currency: string;
  theme: "light" | "dark" | "system";
}

export type RecurringCadence = "weekly" | "biweekly" | "monthly";

export interface RecurringTransaction {
  id: string;
  name: string;
  type: "income" | "expense";
  account_id: string;
  category_id: string | null;
  amount: Centavos;
  cadence: RecurringCadence;
  next_due_date: string; // YYYY-MM-DD
  is_active: number;
  created_at: string;
}

export interface BackupPayload {
  version: number;
  exported_at: string;
  settings: AppSettings;
  accounts: Account[];
  categories: Category[];
  allocations: AccountAllocation[];
  transactions: Transaction[];
  recurring: RecurringTransaction[];
}
