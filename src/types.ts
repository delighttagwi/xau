export type Profile = {
  id: string;
  email: string;
  full_name: string;
  usdt_bep20_address: string;
  role: "user" | "admin";
  is_suspended: boolean;
  available_balance: number;
  reserved_balance: number;
  created_at: string;
};

export type PlatformSettings = {
  platform_name: string;
  logo_url: string;
  usdt_bep20_deposit_address: string;
  daily_return_rate: number;
  minimum_investment: number;
  maximum_investment: number;
  minimum_withdrawal: number;
};

export type Investment = {
  id: string;
  user_id: string;
  amount: number;
  daily_return_rate: number;
  status: "active" | "closed";
  created_at: string;
  profiles?: Pick<Profile, "email" | "full_name">;
};

export type Deposit = {
  id: string;
  user_id: string;
  amount: number;
  txid: string;
  screenshot_path: string;
  status: "pending" | "approved" | "rejected";
  admin_note: string;
  created_at: string;
  profiles?: Pick<Profile, "email" | "full_name">;
};

export type Withdrawal = {
  id: string;
  user_id: string;
  amount: number;
  usdt_bep20_address: string;
  status: "pending" | "approved" | "rejected" | "paid";
  admin_note: string;
  created_at: string;
  profiles?: Pick<Profile, "email" | "full_name">;
};

export type Transaction = {
  id: string;
  user_id: string;
  type: string;
  amount: number;
  description: string;
  created_at: string;
};

export type Earnings = {
  id: string;
  user_id: string;
  investment_id: string;
  amount: number;
  note: string;
  created_at: string;
};

export type ChatMessage = {
  id: string;
  user_id: string;
  sender_id: string;
  body: string;
  image_path: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
};
