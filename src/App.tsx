import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
  Activity, ArrowDownToLine, ArrowLeftRight, ArrowUpRight, BadgeCheck, Bitcoin, BriefcaseBusiness,
  Check, CircleDollarSign, Clock3, Copy, CreditCard, Download, ExternalLink, Eye, EyeOff,
  FileImage, ImagePlus, LayoutDashboard, LoaderCircle, LogOut, Menu, MessageCircle, Plus, Search,
  Send, Settings, ShieldCheck, Trash2, TrendingUp, UserRound, Users, WalletCards, X,
} from "lucide-react";
import { useAuth } from "./auth";
import { isSupabaseConfigured, supabase } from "./supabase";
import type { ChatMessage, Deposit, Earnings, Investment, PlatformSettings, Profile, Transaction, Withdrawal } from "./types";

const money = (amount: number | string | null | undefined) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(amount || 0));
const shortDate = (value: string) => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const displayError = (error: unknown) => {
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "Something went wrong. Please try again.";
};
const navUser = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/invest", label: "Invest", icon: TrendingUp },
  { to: "/deposit", label: "Deposit", icon: ArrowDownToLine },
  { to: "/withdraw", label: "Withdraw", icon: ArrowUpRight },
  { to: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { to: "/messages", label: "Support chat", icon: MessageCircle },
  { to: "/profile", label: "Profile", icon: UserRound },
];
const navAdmin = [
  { to: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/deposits", label: "Deposits", icon: ArrowDownToLine },
  { to: "/admin/withdrawals", label: "Withdrawals", icon: ArrowUpRight },
  { to: "/admin/investments", label: "Investments", icon: TrendingUp },
  { to: "/admin/messages", label: "Client chat", icon: MessageCircle },
  { to: "/admin/transactions", label: "Transactions", icon: ArrowLeftRight },
  { to: "/admin/settings", label: "Platform settings", icon: Settings },
];

type UserDashboardRecords = {
  investments: Investment[];
  earnings: Earnings[];
  deposits: Deposit[];
  withdrawals: Withdrawal[];
  transactions: Transaction[];
};

function PageTitle({ eyebrow, title, detail, action }: { eyebrow?: string; title: string; detail?: string; action?: ReactNode }) {
  return <div className="page-title"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{detail && <p>{detail}</p>}</div>{action}</div>;
}

function Notice({ children, kind = "info" }: { children: ReactNode; kind?: "info" | "warning" | "success" | "error" }) {
  return <div className={`notice notice-${kind}`} role={kind === "error" ? "alert" : "status"}>{children}</div>;
}

function Button({
  children, variant = "primary", loading = false, ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "quiet" | "danger"; loading?: boolean }) {
  return <button className={`button button-${variant}`} disabled={props.disabled || loading} {...props}>
    {loading ? <LoaderCircle size={16} className="spin" /> : children}
  </button>;
}

function useSettings() {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    supabase.from("platform_settings").select("*").eq("id", true).single()
      .then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) setError(queryError.message);
        else setSettings(data as PlatformSettings);
      });
    return () => { active = false; };
  }, []);
  return { settings, error };
}

function App() {
  const { session, profile, loading } = useAuth();
  if (!isSupabaseConfigured) return <SetupScreen />;
  if (loading) return <FullScreenLoading />;
  return <Routes>
    <Route path="/login" element={session ? <Navigate to={profile?.role === "admin" ? "/admin" : "/"} replace /> : <AuthPage />} />
    <Route path="/reset-password" element={<PasswordResetPage />} />
    <Route element={<ProtectedRoute />}>
      <Route element={<Shell />}>
        <Route index element={profile?.role === "admin" ? <Navigate to="/admin" replace /> : <UserDashboard />} />
        <Route path="invest" element={<InvestPage />} />
        <Route path="deposit" element={<DepositPage />} />
        <Route path="withdraw" element={<WithdrawPage />} />
        <Route path="transactions" element={<TransactionsPage />} />
        <Route path="messages" element={<SupportChatPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route element={<AdminRoute />}>
          <Route path="admin" element={<AdminDashboard />} />
          <Route path="admin/users" element={<AdminUsers />} />
          <Route path="admin/deposits" element={<AdminDeposits />} />
          <Route path="admin/withdrawals" element={<AdminWithdrawals />} />
          <Route path="admin/investments" element={<AdminInvestments />} />
          <Route path="admin/messages" element={<AdminMessages />} />
          <Route path="admin/transactions" element={<AdminTransactions />} />
          <Route path="admin/settings" element={<AdminSettings />} />
        </Route>
      </Route>
    </Route>
    <Route path="*" element={<Navigate to={session ? (profile?.role === "admin" ? "/admin" : "/") : "/login"} replace />} />
  </Routes>;
}

function SetupScreen() {
  return <div className="setup-screen"><BrandMark /><div className="setup-card"><h1>Connect your Supabase project</h1>
    <p>Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to a local <code>.env</code> file, then apply the included migration.</p>
    <p>These are public client settings. Never put a Supabase service-role key in the frontend.</p></div></div>;
}

function FullScreenLoading() {
  return <div className="fullscreen-loading"><LoaderCircle className="spin" size={28} /><span>Loading your account…</span></div>;
}

function ProtectedRoute() {
  const { session, profile, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoading />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!profile) return <div className="center-card"><ShieldCheck size={24} /><h2>Account profile unavailable</h2><p>Please contact support so we can restore your account profile.</p></div>;
  if (profile.is_suspended) return <SuspendedScreen />;
  return <Outlet />;
}

function AdminRoute() {
  const { profile } = useAuth();
  return profile?.role === "admin" ? <Outlet /> : <Navigate to="/" replace />;
}

function SuspendedScreen() {
  const { signOut } = useAuth();
  const [error, setError] = useState("");
  return <div className="center-card"><ShieldCheck size={28} /><h1>Account temporarily restricted</h1>
    <p>Your account is suspended. Contact the platform administrator for help.</p>
    {error && <Notice kind="error">{error}</Notice>}
    <Button onClick={() => void signOut().catch((e: unknown) => setError(displayError(e)))}><LogOut size={16} /> Log out</Button></div>;
}

function BrandMark({ compact = false }: { compact?: boolean }) {
  const { settings } = useSettings();
  const platformName = settings?.platform_name === "Delight Investment"
    ? "Orovest"
    : settings?.platform_name || "Orovest";
  return <Link to="/" className={`brand ${compact ? "brand-compact" : ""}`}>
    <img src={settings?.logo_url || "/orovest-logo.png"} alt="" className="brand-image" />
    <span>{platformName}<small>{compact ? "" : "INVESTMENT"}</small></span>
  </Link>;
}

function AuthPage() {
  const [register, setRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(""); setSuccess(""); setLoading(true);
    try {
      if (register) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { data: { full_name: name.trim() } },
        });
        if (signUpError) throw signUpError;
        if (!data.session) {
          setSuccess("Account created. If your Supabase project requires email confirmation, please complete that step before signing in.");
        } else navigate("/");
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (signInError) {
          if (signInError.message.toLowerCase().includes("invalid login credentials")) {
            throw new Error("Email or password doesn't match an account. Check your details, create an account if you haven't registered, or use Forgot password to reset it.");
          }
          throw signInError;
        }
        navigate("/");
      }
    } catch (e) { setError(displayError(e)); }
    finally { setLoading(false); }
  }

  async function requestPasswordReset() {
    setError(""); setSuccess("");
    if (!email.trim()) {
      setError("Enter your account email above first.");
      return;
    }
    setLoading(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetError) throw resetError;
      setSuccess("If an account exists for this email, we sent a password reset link.");
    } catch (e) { setError(displayError(e)); }
    finally { setLoading(false); }
  }

  return <div className="auth-page">
    <div className="auth-visual"><div className="auth-visual-content"><BrandMark /><div className="auth-hero-copy">
      <div className="eyebrow eyebrow-light"><span className="live-dot" /> A clearer way to invest</div>
      <h1>Put your financial<br />future in focus.</h1>
      <p>Manage your investments with confidence, clarity, and complete visibility.</p>
      <div className="hero-metric"><span className="hero-metric-icon"><TrendingUp size={19} /></span><span>Invest with intention<small>Track every step of your journey</small></span></div>
    </div><div className="auth-visual-footer">Your goals. Your pace. Your portfolio.</div></div></div>
    <div className="auth-form-side"><div className="auth-mobile-brand"><BrandMark /></div>
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <div className="eyebrow">{register ? "GET STARTED" : "WELCOME BACK"}</div>
        <h2>{register ? "Create your account" : "Sign in to your account"}</h2>
        <p className="form-intro">{register ? "Start building a more intentional financial future." : "Your investment dashboard is ready when you are."}</p>
        {error && <Notice kind="error">{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}
        {register && <label className="field"><span>Full name</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={120} placeholder="Your name" /></label>}
        <label className="field"><span>Email address</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="you@example.com" /></label>
        <label className="field"><span>Password</span><span className="password-field"><input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={register ? "new-password" : "current-password"} required minLength={8} placeholder="At least 8 characters" /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
        {register && <p className="tiny-note">Use at least 8 characters. Your password is securely managed by Supabase Auth.</p>}
        {!register && <div className="forgot-password-row"><button type="button" onClick={() => void requestPasswordReset()} disabled={loading}>Forgot password?</button></div>}
        <Button type="submit" loading={loading} className="button button-primary button-wide">{register ? "Create account" : "Sign in"} <ArrowUpRight size={17} /></Button>
        <p className="auth-switch">{register ? "Already have an account?" : "New to Orovest?"} <button type="button" onClick={() => { setRegister((value) => !value); setError(""); setSuccess(""); }}>{register ? "Sign in" : "Create account"}</button></p>
      </form><div className="auth-legal"><span>Secure account access · Investment risk applies</span><InstallAppButton /></div>
    </div>
  </div>;
}

function PasswordResetPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const navigate = useNavigate();

  async function updatePassword(event: FormEvent) {
    event.preventDefault();
    setError(""); setSuccess("");
    if (password !== confirmPassword) {
      setError("The passwords don't match.");
      return;
    }
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setSuccess("Password updated. Taking you to your account…");
      window.setTimeout(() => navigate("/", { replace: true }), 700);
    } catch (e) { setError(displayError(e)); }
    finally { setLoading(false); }
  }

  return <div className="auth-page">
    <div className="auth-visual"><div className="auth-visual-content"><BrandMark /><div className="auth-hero-copy">
      <div className="eyebrow eyebrow-light"><span className="live-dot" /> Account security</div>
      <h1>Get back to<br />your portfolio.</h1>
      <p>Choose a new password to securely restore access to your account.</p>
    </div><div className="auth-visual-footer">Your goals. Your pace. Your portfolio.</div></div></div>
    <div className="auth-form-side"><div className="auth-mobile-brand"><BrandMark /></div>
      <form className="auth-form" onSubmit={(event) => void updatePassword(event)}>
        <div className="eyebrow">PASSWORD RECOVERY</div>
        <h2>Choose a new password</h2>
        <p className="form-intro">Use at least 8 characters for your new password.</p>
        {error && <Notice kind="error">{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}
        <label className="field"><span>New password</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" required minLength={8} /></label>
        <label className="field"><span>Confirm new password</span><input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" required minLength={8} /></label>
        <Button type="submit" loading={loading} className="button button-primary button-wide">Update password <ArrowUpRight size={17} /></Button>
        <p className="auth-switch"><Link to="/login">Back to sign in</Link></p>
      </form><div className="auth-legal"><span>Secure account access · Investment risk applies</span><InstallAppButton /></div>
    </div>
  </div>;
}

type DeferredInstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function InstallAppButton() {
  const [installPrompt, setInstallPrompt] = useState<DeferredInstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setInstalled(standalone);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as DeferredInstallPrompt);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!installPrompt) {
      const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent);
      window.alert(isAppleMobile
        ? "To install Orovest, tap Share in Safari, then choose Add to Home Screen."
        : "To install Orovest, open your browser menu and choose Install app or Add to Home screen.");
      return;
    }
    try {
      await installPrompt.prompt();
      const result = await installPrompt.userChoice;
      if (result.outcome === "accepted") setInstalled(true);
      setInstallPrompt(null);
    } catch (error) {
      console.error("Could not start Orovest installation", error);
      window.alert("The browser could not start installation. Use its menu and choose Install app.");
    }
  }

  if (installed) return null;
  return <button className="install-app-button" type="button" onClick={() => void install()}><Download size={20} /><span>Download app</span></button>;
}

function Shell() {
  const { profile, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const nav = profile?.role === "admin" ? navAdmin : navUser;
  const location = useLocation();
  useEffect(() => setMobileOpen(false), [location.pathname]);
  return <div className="app-shell">
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="sidebar-brand"><BrandMark /></div>
      <div className="workspace-label">{profile?.role === "admin" ? "ADMIN WORKSPACE" : "YOUR WORKSPACE"}</div>
      <nav className="side-nav" aria-label="Main navigation">
        {nav.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === "/" || to === "/admin"} className={({ isActive }) => `nav-link ${isActive ? "nav-link-active" : ""}`}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{label === "Deposits" && <span className="nav-indicator" />}</NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        {profile?.role === "user" && <div className="sidebar-tip"><div className="tip-icon"><ShieldCheck size={17} /></div><strong>Invest with clarity</strong><p>Review terms and risks before every investment.</p><Link to="/invest">Explore investing <ArrowUpRight size={13} /></Link></div>}
        <div className="sidebar-user"><div className="avatar">{(profile?.full_name || profile?.email || "O").charAt(0).toUpperCase()}</div><div className="sidebar-user-meta"><strong>{profile?.full_name || "Account"}</strong><span>{profile?.email}</span></div><button className="icon-button" aria-label="Log out" title="Log out" onClick={() => { if (!window.confirm("Log out of Orovest?")) return; void signOut().catch((e: unknown) => setSignOutError(displayError(e))); }}><LogOut size={17} /></button></div>
        {signOutError && <p className="tiny-error">{signOutError}</p>}
      </div>
    </aside>
    {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <div className="main-column">
      <header className="topbar"><button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={21} /></button><div className="breadcrumb"><span>{profile?.role === "admin" ? "Administration" : "My account"}</span><span className="crumb-slash">/</span><strong>{pageLabel(location.pathname)}</strong></div><div className="topbar-right"><span className="secure-label"><ShieldCheck size={15} /> Secure account</span><InstallAppButton /><div className="topbar-avatar">{(profile?.full_name || profile?.email || "O").charAt(0).toUpperCase()}</div></div></header>
      <main className="page-content"><Outlet /></main>
      <footer className="page-footer"><span>© {new Date().getFullYear()} Orovest</span><span>Investments involve risk. Returns are not guaranteed.</span></footer>
    </div>
  </div>;
}

function pageLabel(path: string) {
  const found = [...navUser, ...navAdmin].find((item) => item.to === path);
  return found?.label || "Dashboard";
}

function StatCard({ label, value, icon: Icon, detail, tone = "green" }: { label: string; value: string; icon: typeof WalletCards; detail?: string; tone?: string }) {
  return <div className="stat-card"><div className="stat-card-top"><span>{label}</span><span className={`stat-icon stat-icon-${tone}`}><Icon size={18} /></span></div><div className="stat-value">{value}</div>{detail && <div className="stat-detail">{detail}</div>}</div>;
}

function StatusPill({ status }: { status: string }) {
  return <span className={`status-pill status-${status.toLowerCase()}`}><span />{status}</span>;
}

function EmptyState({ icon: Icon = Activity, title, detail }: { icon?: typeof Activity; title: string; detail: string }) {
  return <div className="empty-state"><span><Icon size={21} /></span><strong>{title}</strong><p>{detail}</p></div>;
}

function LoadingBox() {
  return <div className="loading-box"><LoaderCircle className="spin" size={19} /> Loading account data…</div>;
}

function UserDashboard() {
  const { profile } = useAuth();
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [earnings, setEarnings] = useState<Earnings[]>([]);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    const results = await Promise.all([
      supabase.from("investments").select("*").order("created_at", { ascending: false }),
      supabase.from("earnings").select("*").order("created_at", { ascending: false }),
      supabase.from("deposits").select("*").order("created_at", { ascending: false }),
      supabase.from("withdrawals").select("*").order("created_at", { ascending: false }),
      supabase.from("transactions").select("*").order("created_at", { ascending: false }).limit(5),
    ]);
    const failed = results.find((result) => result.error);
    if (failed?.error) setError(failed.error.message);
    else {
      setInvestments((results[0].data || []) as Investment[]);
      setEarnings((results[1].data || []) as Earnings[]);
      setDeposits((results[2].data || []) as Deposit[]);
      setWithdrawals((results[3].data || []) as Withdrawal[]);
      setTransactions((results[4].data || []) as Transaction[]);
    }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const invested = investments.reduce((sum, item) => sum + Number(item.amount), 0);
  const profits = earnings.reduce((sum, item) => sum + Number(item.amount), 0);
  const pendingDeposits = deposits.filter((item) => item.status === "pending").length;
  const pendingWithdrawals = withdrawals.filter((item) => item.status === "pending").length;
  const completedWithdrawals = withdrawals.filter((item) => item.status === "approved" || item.status === "paid").reduce((sum, item) => sum + Number(item.amount), 0);
  return <div className="page-stack">
    <PageTitle eyebrow="OVERVIEW" title={`Good ${greeting()}, ${profile?.full_name?.split(" ")[0] || "there"}`} detail="Here’s a clear view of your investment account." action={<Link className="button button-secondary" to="/invest"><Plus size={16} /> New investment</Link>} />
    {error && <Notice kind="error">{error}</Notice>}
    <div className="stats-grid">
      <StatCard label="Total investment" value={money(invested)} icon={BriefcaseBusiness} detail={`${investments.length} investment${investments.length === 1 ? "" : "s"}`} />
      <StatCard label="Available balance" value={money(profile?.available_balance)} icon={WalletCards} detail={Number(profile?.reserved_balance || 0) ? `${money(profile?.reserved_balance)} reserved` : "Ready for your next move"} tone="navy" />
      <StatCard label="Profit earned" value={money(profits)} icon={TrendingUp} detail="Realized earnings only" tone="blue" />
      <StatCard label="Withdrawals approved" value={money(completedWithdrawals)} icon={ArrowUpRight} detail="Approved or paid" tone="purple" />
    </div>
    <div className="overview-grid">
      <section className="panel recent-panel"><div className="panel-heading"><div><h2>Recent activity</h2><p>Your latest account transactions</p></div><Link to="/transactions" className="text-link">View all <ArrowUpRight size={14} /></Link></div>
        {loading ? <LoadingBox /> : error ? <EmptyState title="Activity unavailable" detail="Refresh the page or try again later." /> : transactions.length ? <div className="activity-list">{transactions.map((transaction) => <div className="activity-row" key={transaction.id}><div className={`activity-icon activity-${transaction.type}`}><Activity size={17} /></div><div className="activity-info"><strong>{transaction.description}</strong><span>{shortDate(transaction.created_at)}</span></div><strong className={Number(transaction.amount) >= 0 ? "amount-positive" : "amount-neutral"}>{Number(transaction.amount) > 0 ? "+" : ""}{money(transaction.amount)}</strong></div>)}</div> : <EmptyState title="No activity yet" detail="Your deposits, investments, and earnings will appear here." />}
      </section>
      <div className="overview-side">
        <section className="panel account-panel"><div className="panel-heading"><div><h2>Account snapshot</h2><p>Request overview</p></div><span className="panel-heading-icon"><CircleDollarSign size={17} /></span></div>
          <div className="snapshot-row"><span>Pending deposits</span><strong>{pendingDeposits}</strong></div>
          <div className="snapshot-row"><span>Pending withdrawals</span><strong>{pendingWithdrawals}</strong></div>
          <div className="snapshot-row"><span>Withdrawal reserve</span><strong>{money(profile?.reserved_balance)}</strong></div>
          <div className="snapshot-row"><span>Account status</span><StatusPill status="Active" /></div>
        </section>
        <section className="risk-card"><span className="risk-icon"><ShieldCheck size={17} /></span><div><strong>Know before you invest</strong><p>Returns are estimates—not guarantees. Actual results depend on performance.</p><Link to="/invest">Review investment terms <ArrowUpRight size={13} /></Link></div></section>
      </div>
    </div>
  </div>;
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

function InvestPage() {
  const { profile } = useAuth();
  const { settings, error: settingsError } = useSettings();
  const [amount, setAmount] = useState("");
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [earnings, setEarnings] = useState<Earnings[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const load = useCallback(async () => {
    const [investmentResult, earningsResult] = await Promise.all([
      supabase.from("investments").select("*").order("created_at", { ascending: false }),
      supabase.from("earnings").select("*").order("created_at", { ascending: false }),
    ]);
    if (investmentResult.error || earningsResult.error) setError(investmentResult.error?.message || earningsResult.error?.message || "Could not load investment history.");
    else {
      setInvestments((investmentResult.data || []) as Investment[]);
      setEarnings((earningsResult.data || []) as Earnings[]);
    }
    setFetching(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const value = Number(amount);
  const availableBalance = Number(profile?.available_balance || 0);
  const dailyEstimate = value * Number(settings?.daily_return_rate || 0);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setSuccess("");
    if (!window.confirm(`Invest ${money(value)} from your available balance? This action cannot be undone.`)) return;
    setLoading(true);
    try {
      const { error: rpcError } = await supabase.rpc("create_investment", { p_amount: value });
      if (rpcError) throw rpcError;
      setSuccess("Investment created. Your available balance has been updated.");
      setAmount("");
      await load();
    } catch (e) { setError(displayError(e)); }
    finally { setLoading(false); }
  }
  return <div className="page-stack">
    <PageTitle eyebrow="GROW WITH PURPOSE" title="Invest" detail="Choose an amount and review the current return terms before you proceed." />
    {error && <Notice kind="error">{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}{settingsError && <Notice kind="error">Platform terms could not be loaded: {settingsError}</Notice>}
    <section className="investment-flow">
      <div className="investment-flow-heading"><div><strong>Deposit first, invest after approval</strong><span>Follow these steps to fund and invest your account.</span></div></div>
      <div className="investment-flow-steps">
        <div className="investment-flow-step"><span className="investment-step-number">1</span><div><strong>Deposit &amp; add proof</strong><p>Submit your BTC transaction hash and payment screenshot.</p><Link to="/deposit">Go to Deposit <ArrowUpRight size={13} /></Link></div></div>
        <div className="investment-flow-step"><span className="investment-step-number">2</span><div><strong>Wait for verification</strong><p>An administrator checks the Bitcoin transaction. Your balance is not credited before approval.</p></div></div>
        <div className="investment-flow-step"><span className="investment-step-number">3</span><div><strong>Invest from your balance</strong><p>Once approved, the funds appear as available balance and can be invested here.</p></div></div>
      </div>
    </section>
    <div className="invest-grid">
      <section className="panel form-panel"><div className="panel-heading"><div><h2>Start an investment</h2><p>Funds are deducted from your available balance.</p></div><span className="panel-heading-icon"><TrendingUp size={18} /></span></div>
        <form className="form-stack" onSubmit={(event) => void submit(event)}>
          <label className="field"><span>Investment amount</span><span className="money-input"><span>$</span><input type="number" min={settings?.minimum_investment || 1} max={settings?.maximum_investment || undefined} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" required /></span><small>Available to invest: {money(profile?.available_balance)} · Min {money(settings?.minimum_investment)} / max {money(settings?.maximum_investment)}</small></label>
          {availableBalance <= 0
            ? <Notice kind="info"><strong>First, fund your account.</strong> Submit a deposit with payment proof and wait for administrator approval before investing. <Link to="/deposit" className="inline-notice-link">Start a deposit <ArrowUpRight size={12} /></Link></Notice>
            : value > availableBalance && value > 0
              ? <Notice kind="warning">This amount is more than your available balance. Reduce the amount or deposit funds and wait for approval.</Notice>
              : null}
          <div className="return-preview"><div><span>Current daily rate</span><strong>{(Number(settings?.daily_return_rate || 0) * 100).toFixed(2)}%</strong></div><div><span>Indicative daily earnings</span><strong>{money(dailyEstimate)}</strong></div></div>
          <Notice kind="warning"><strong>Investment risk disclosure.</strong> The displayed daily earnings are an estimate based on the current configured rate, not a promise or guarantee. Returns depend on actual investment performance and may be lower or zero. Realized earnings are recorded only after performance is assessed.</Notice>
          <Button type="submit" loading={loading} disabled={!settings || !value || value > availableBalance || value < Number(settings?.minimum_investment) || value > Number(settings?.maximum_investment)}><TrendingUp size={16} /> Confirm investment</Button>
        </form>
      </section>
      <section className="panel balance-card"><div className="eyebrow">AVAILABLE BALANCE</div><div className="balance-large">{money(profile?.available_balance)}</div><p>Funds available for new investments or withdrawal requests.</p><Link className="button button-secondary balance-fund-link" to="/deposit"><ArrowDownToLine size={15} /> Fund account & upload payment proof</Link><div className="balance-divider" /><div className="balance-note"><ShieldCheck size={16} /><span>Investment earnings below reflect realized amounts only.</span></div></section>
    </div>
    <section className="panel"><div className="panel-heading"><div><h2>Your investments</h2><p>Position and applicable terms at the time of investment</p></div></div>
      {fetching ? <LoadingBox /> : investments.length ? <div className="table-scroll"><table><thead><tr><th>Investment</th><th>Amount</th><th>Daily rate at start</th><th>Indicative daily amount</th><th>Realized earnings</th><th>Status</th></tr></thead><tbody>{investments.map((item) => <tr key={item.id}><td>{shortDate(item.created_at)}</td><td>{money(item.amount)}</td><td>{(Number(item.daily_return_rate) * 100).toFixed(2)}%</td><td>{money(Number(item.amount) * Number(item.daily_return_rate))}</td><td>{money(earnings.filter((earning) => earning.investment_id === item.id).reduce((sum, earning) => sum + Number(earning.amount), 0))}</td><td><StatusPill status={item.status} /></td></tr>)}</tbody></table></div> : <EmptyState icon={BriefcaseBusiness} title="No investments yet" detail="Your investment history will appear here after your first investment." />}
    </section>
  </div>;
}

function DepositPage() {
  const { profile } = useAuth();
  const { settings, error: settingsError } = useSettings();
  const [amount, setAmount] = useState("");
  const [txid, setTxid] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase.from("deposits").select("*").order("created_at", { ascending: false });
    if (queryError) setError(queryError.message); else setDeposits((data || []) as Deposit[]);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function copyAddress() {
    if (!settings?.bitcoin_address) return;
    try {
      await navigator.clipboard.writeText(settings.bitcoin_address);
      setCopied(true); window.setTimeout(() => setCopied(false), 1800);
    } catch { setError("Could not copy the address. Select and copy it manually."); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setSuccess("");
    if (!file) { setError("Select a screenshot of your payment."); return; }
    if (!window.confirm(`Submit a ${money(amount)} Bitcoin deposit request? Your balance will not change until an administrator verifies the transaction.`)) return;
    setBusy(true);
    try {
      const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `${profile!.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from("payment-proofs").upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      const { error: submitError } = await supabase.rpc("submit_deposit", { p_amount: Number(amount), p_txid: txid.trim(), p_screenshot_path: path });
      if (submitError) throw submitError;
      setSuccess("Deposit request submitted for review. Your balance has not been credited.");
      setAmount(""); setTxid(""); setFile(null);
      const input = document.getElementById("proof-upload") as HTMLInputElement | null;
      if (input) input.value = "";
      await load();
    } catch (e) { setError(displayError(e)); }
    finally { setBusy(false); }
  }
  return <div className="page-stack">
    <PageTitle eyebrow="FUND YOUR ACCOUNT" title="Bitcoin deposit" detail="Send Bitcoin to the platform wallet, then submit proof for administrator review." />
    {error && <Notice kind="error">{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}{settingsError && <Notice kind="error">Deposit settings unavailable: {settingsError}</Notice>}
    <section className="panel crypto-guide">
      <div className="crypto-guide-heading">
        <span className="crypto-guide-icon"><Bitcoin size={22} /></span>
        <div><div className="eyebrow">BUY CRYPTO</div><h2>Need to buy Bitcoin first?</h2><p>Check SGX Africa for current Bitcoin purchase options and payment methods.</p></div>
        <a className="button button-secondary crypto-provider-link" href="https://sgxafrica.com/" target="_blank" rel="noopener noreferrer">Visit SGX Africa <ExternalLink size={14} /></a>
      </div>
      <div className="crypto-guide-body">
        <div className="crypto-methods"><strong>Check if these methods are currently supported:</strong><div><span>EcoCash</span><span>InnBucks</span><span>Visa</span><span>OneMoney</span></div></div>
        <ol className="crypto-guide-steps">
          <li><span>1</span><p>On <strong>sgxafrica.com</strong>, select Bitcoin (BTC) and a payment option only if it is listed for your account and region.</p></li>
          <li><span>2</span><p>Before paying, review the exchange rate, fees, limits, eligibility, and the Bitcoin network/address. These may change; confirm them directly with the provider.</p></li>
          <li><span>3</span><p>Complete the purchase on the provider’s official website. Send the BTC to the platform address below using the matching Bitcoin network.</p></li>
          <li><span>4</span><p>After the transaction appears on-chain, submit the TXID and payment screenshot here. Your balance is credited only after administrator verification.</p></li>
        </ol>
      </div>
      <Notice kind="warning">Orovest does not operate or guarantee SGX Africa or its payment methods. Never share your wallet recovery phrase, payment PIN, card PIN, or one-time code. Verify all amounts and addresses before confirming a transfer.</Notice>
    </section>
    <div className="deposit-grid">
      <section className="panel wallet-panel"><div className="panel-heading"><div><h2>Platform Bitcoin address</h2><p>Verify the network and address before sending.</p></div><span className="btc-icon"><Bitcoin size={22} /></span></div>
        {settings?.bitcoin_address ? <><div className="address-box"><code>{settings.bitcoin_address}</code><button className="icon-button copy-button" title="Copy Bitcoin address" aria-label="Copy Bitcoin address" onClick={() => void copyAddress()}>{copied ? <Check size={17} /> : <Copy size={17} />}</button></div><div className="network-label"><span className="live-dot" /> Bitcoin network</div></> : <Notice kind="warning">The administrator has not configured a Bitcoin deposit address yet. Please check back later.</Notice>}
        <div className="deposit-steps"><div className="deposit-step"><span>1</span><p>Send BTC to the platform address above.</p></div><div className="deposit-step"><span>2</span><p>Wait for the transaction to appear on-chain.</p></div><div className="deposit-step"><span>3</span><p>Submit your TXID and payment screenshot for review.</p></div></div>
      </section>
      <section className="panel form-panel"><div className="panel-heading"><div><h2>Submit a deposit</h2><p>All requests remain pending until verified.</p></div><span className="panel-heading-icon"><FileImage size={18} /></span></div>
        <form className="form-stack" onSubmit={(event) => void submit(event)}>
          <label className="field"><span>Deposit amount (USD)</span><span className="money-input"><span>$</span><input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" required /></span></label>
          <label className="field"><span>Bitcoin transaction hash (TXID)</span><input value={txid} onChange={(e) => setTxid(e.target.value)} minLength={8} maxLength={160} placeholder="Paste the transaction hash" required /></label>
          <label className="field"><span>Payment screenshot</span><span className="upload-field"><input id="proof-upload" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} required /><span className="upload-button"><FileImage size={17} /> {file ? file.name : "Choose image"}</span></span><small>PNG, JPG, or WebP · Maximum 5 MB</small></label>
          <Notice kind="warning">A submitted deposit does <strong>not</strong> increase your balance automatically. An administrator must verify the transaction on the Bitcoin network first.</Notice>
          <Button type="submit" loading={busy} disabled={!settings?.bitcoin_address}><ArrowDownToLine size={16} /> Submit deposit for review</Button>
        </form>
      </section>
    </div>
    <section className="panel"><div className="panel-heading"><div><h2>Deposit history</h2><p>Track submitted funding requests</p></div></div>
      {loading ? <LoadingBox /> : deposits.length ? <div className="table-scroll"><table><thead><tr><th>Submitted</th><th>Amount</th><th>Transaction hash</th><th>Status</th><th>Administrator note</th></tr></thead><tbody>{deposits.map((item) => <tr key={item.id}><td>{shortDate(item.created_at)}</td><td>{money(item.amount)}</td><td><code className="hash-cell">{item.txid}</code></td><td><StatusPill status={item.status} /></td><td>{item.admin_note || "—"}</td></tr>)}</tbody></table></div> : <EmptyState icon={ArrowDownToLine} title="No deposit requests" detail="Your submitted deposits will appear here." />}
    </section>
  </div>;
}

function WithdrawPage() {
  const { profile, refreshProfile } = useAuth();
  const { settings } = useSettings();
  const [amount, setAmount] = useState("");
  const [bep20Address, setBep20Address] = useState(profile?.usdt_bep20_address || "");
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const sunday = new Date().getUTCDay() === 0;
  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase.from("withdrawals").select("*").order("created_at", { ascending: false });
    if (queryError) setError(queryError.message); else setWithdrawals((data || []) as Withdrawal[]);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setSuccess("");
    if (!window.confirm(`Request a withdrawal of ${money(amount)} to USDT BEP20 address ${bep20Address.trim()}? The amount will be reserved until an administrator approves or rejects the request.`)) return;
    setBusy(true);
    try {
      const { error: rpcError } = await supabase.rpc("request_withdrawal", { p_amount: Number(amount), p_usdt_bep20_address: bep20Address.trim() });
      if (rpcError) throw rpcError;
      setSuccess("Withdrawal request submitted. It remains pending until administrator review.");
      setAmount(""); await Promise.all([load(), refreshProfile()]);
    } catch (e) { setError(displayError(e)); }
    finally { setBusy(false); }
  }
  return <div className="page-stack">
    <PageTitle eyebrow="PAYOUT REQUEST" title="Withdraw" detail="Withdrawals can be requested on Sundays (UTC) and require administrator approval." />
    {error && <Notice kind="error">{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}
    <div className="withdraw-summary">
      <div className="withdraw-balance"><div className="eyebrow eyebrow-light">AVAILABLE TO REQUEST</div><strong>{money(profile?.available_balance)}</strong><span>{money(profile?.reserved_balance)} currently reserved for pending requests</span></div>
      <div className={`withdraw-window ${sunday ? "withdraw-open" : ""}`}><span className="withdraw-window-icon">{sunday ? <BadgeCheck size={20} /> : <Clock3 size={20} />}</span><div><strong>{sunday ? "Request window is open" : "Next request window: Sunday"}</strong><p>{sunday ? "Submit a request now. It will remain pending until reviewed." : "Withdrawal requests are accepted Sundays only (UTC)."}</p></div><StatusPill status={sunday ? "Open" : "Closed"} /></div>
    </div>
    <section className="panel form-panel narrow-panel"><div className="panel-heading"><div><h2>New withdrawal request</h2><p>Minimum withdrawal: {money(settings?.minimum_withdrawal)}</p></div><span className="panel-heading-icon"><ArrowUpRight size={18} /></span></div>
      {!sunday && <Notice kind="info">You can review your history anytime. The server will accept a request only on Sundays in UTC.</Notice>}
      <form className="form-stack" onSubmit={(event) => void submit(event)}>
        <label className="field"><span>Amount (USD)</span><span className="money-input"><span>$</span><input type="number" min={settings?.minimum_withdrawal || 1} max={profile?.available_balance || 0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" required /></span></label>
        <label className="field"><span>USDT BEP20 address</span><input value={bep20Address} onChange={(e) => setBep20Address(e.target.value)} maxLength={120} placeholder="Enter your USDT BEP20 wallet address" required /></label>
        <Notice kind="warning">Your requested amount is reserved immediately, then deducted from your available balance only after approval. Rejected requests release the reserve.</Notice>
        <Button type="submit" loading={busy} disabled={!sunday || !amount || Number(amount) < Number(settings?.minimum_withdrawal || 0) || Number(amount) > Number(profile?.available_balance || 0)}><ArrowUpRight size={16} /> Submit withdrawal request</Button>
      </form>
    </section>
    <section className="panel"><div className="panel-heading"><div><h2>Withdrawal history</h2><p>Your payout requests and their latest status</p></div></div>
      {loading ? <LoadingBox /> : withdrawals.length ? <div className="table-scroll"><table><thead><tr><th>Requested</th><th>Amount</th><th>USDT BEP20 address</th><th>Status</th><th>Administrator note</th></tr></thead><tbody>{withdrawals.map((item) => <tr key={item.id}><td>{shortDate(item.created_at)}</td><td>{money(item.amount)}</td><td>{item.usdt_bep20_address}</td><td><StatusPill status={item.status} /></td><td>{item.admin_note || "—"}</td></tr>)}</tbody></table></div> : <EmptyState icon={ArrowUpRight} title="No withdrawal requests" detail="Submitted requests will appear here." />}
    </section>
  </div>;
}

function TransactionsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    supabase.from("transactions").select("*").order("created_at", { ascending: false })
      .then(({ data, error: queryError }) => {
        if (queryError) setError(queryError.message);
        else setTransactions((data || []) as Transaction[]);
        setLoading(false);
      });
  }, []);
  return <div className="page-stack"><PageTitle eyebrow="ACCOUNT ACTIVITY" title="Transactions" detail="A complete record of completed balance activity." />
    {error && <Notice kind="error">{error}</Notice>}
    <section className="panel"><div className="panel-heading"><div><h2>All transactions</h2><p>Pending requests are shown on their respective pages.</p></div></div>
      {loading ? <LoadingBox /> : transactions.length ? <div className="table-scroll"><table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Amount</th></tr></thead><tbody>{transactions.map((item) => <tr key={item.id}><td>{shortDate(item.created_at)}</td><td><span className="type-tag">{item.type}</span></td><td>{item.description}</td><td className={Number(item.amount) > 0 ? "amount-positive" : ""}>{Number(item.amount) > 0 ? "+" : ""}{money(item.amount)}</td></tr>)}</tbody></table></div> : <EmptyState icon={ArrowLeftRight} title="No completed transactions" detail="Approved deposits, investments, withdrawals, and realized earnings will show here." />}
    </section>
  </div>;
}

function SupportChatPage() {
  const { profile } = useAuth();
  if (!profile) return null;
  return <div className="page-stack">
    <PageTitle eyebrow="DIRECT SUPPORT" title="Support chat" detail="Send a message or share an image with the Orovest support team." />
    <ChatThread conversationUser={profile} adminMode={false} />
  </div>;
}

function AdminMessages() {
  const [users, setUsers] = useState<Profile[]>([]);
  const [lastMessages, setLastMessages] = useState<Record<string, ChatMessage>>({});
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("profiles").select("*").eq("role", "user").order("created_at", { ascending: false }),
      supabase.from("messages").select("*").order("created_at", { ascending: false }).limit(500),
    ]).then(([usersResult, messagesResult]) => {
      if (!active) return;
      if (usersResult.error || messagesResult.error) {
        setError(usersResult.error?.message || messagesResult.error?.message || "Could not load client conversations.");
      } else {
        const clientProfiles = (usersResult.data || []) as Profile[];
        const previews: Record<string, ChatMessage> = {};
        for (const message of (messagesResult.data || []) as ChatMessage[]) {
          if (!previews[message.user_id]) previews[message.user_id] = message;
        }
        setUsers(clientProfiles);
        setLastMessages(previews);
        setSelectedId((current) => current || clientProfiles[0]?.id || "");
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const selectedUser = users.find((user) => user.id === selectedId) || null;
  const filteredUsers = users.filter((user) =>
    `${user.full_name} ${user.email}`.toLowerCase().includes(search.toLowerCase()),
  );

  return <div className="page-stack">
    <PageTitle eyebrow="CLIENT SUPPORT" title="Client messages" detail="Private conversations between clients and the administrator." />
    {error && <Notice kind="error">{error}</Notice>}
    {loading ? <LoadingBox /> : <section className="panel chat-admin-panel">
      <aside className="chat-contacts">
        <div className="chat-contacts-header"><div><h2>Clients</h2><p>{users.length} accounts</p></div><label className="search-field"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find client" /></label></div>
        <div className="chat-contact-list">
          {filteredUsers.length ? filteredUsers.map((user) => {
            const lastMessage = lastMessages[user.id];
            const preview = lastMessage?.deleted_at ? "Message deleted" : lastMessage?.body || (lastMessage?.image_path ? "Image attachment" : "No messages yet");
            return <button type="button" className={`chat-contact ${selectedId === user.id ? "chat-contact-active" : ""}`} key={user.id} onClick={() => setSelectedId(user.id)}>
              <span className="chat-contact-avatar">{(user.full_name || user.email).charAt(0).toUpperCase()}</span>
              <span className="chat-contact-copy"><strong>{user.full_name || user.email}</strong><small>{preview}</small></span>
              {lastMessage && <time>{new Date(lastMessage.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</time>}
            </button>;
          }) : <EmptyState icon={Users} title="No clients found" detail="Try another search." />}
        </div>
      </aside>
      <div className="chat-admin-thread">
        {selectedUser
          ? <ChatThread key={selectedUser.id} conversationUser={selectedUser} adminMode />
          : <EmptyState icon={MessageCircle} title="Select a client" detail="Choose a client to open their support conversation." />}
      </div>
    </section>}
  </div>;
}

function ChatThread({ conversationUser, adminMode }: { conversationUser: Profile; adminMode: boolean }) {
  const { profile } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [busyMessageId, setBusyMessageId] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const messageListRef = useRef<HTMLDivElement>(null);
  const previewUrl = useMemo(() => file ? URL.createObjectURL(file) : "", [file]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const loadMessages = useCallback(async (initial = false) => {
    if (initial) setLoading(true);
    const list = messageListRef.current;
    const shouldScroll = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    const { data, error: queryError } = await supabase.from("messages").select("*")
      .eq("user_id", conversationUser.id)
      .order("created_at", { ascending: false })
      .limit(300);
    if (queryError) {
      setError(queryError.message);
    } else {
      setMessages(((data || []) as ChatMessage[]).reverse());
      setError("");
      if (shouldScroll) window.setTimeout(() => {
        const currentList = messageListRef.current;
        if (currentList) currentList.scrollTop = currentList.scrollHeight;
      }, 0);
    }
    setLoading(false);
  }, [conversationUser.id]);

  useEffect(() => {
    void loadMessages(true);
    const intervalId = window.setInterval(() => void loadMessages(), 5000);
    return () => window.clearInterval(intervalId);
  }, [loadMessages]);

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!profile || (!body && !file)) return;
    if (body.length > 4000) {
      setError("Messages can be up to 4,000 characters.");
      return;
    }
    if (file && (file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      setError("Choose a PNG, JPG, or WebP image smaller than 5 MB.");
      return;
    }
    setError("");
    setSending(true);
    let uploadedPath = "";
    try {
      if (file) {
        const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
        const path = `${conversationUser.id}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("chat-attachments").upload(path, file, {
          contentType: file.type,
          upsert: false,
        });
        if (uploadError) throw uploadError;
        uploadedPath = path;
      }
      const { error: insertError } = await supabase.from("messages").insert({
        user_id: conversationUser.id,
        sender_id: profile.id,
        body,
        image_path: uploadedPath || null,
      });
      if (insertError) throw insertError;
      setText("");
      setFile(null);
      await loadMessages();
    } catch (sendError) {
      const originalMessage = displayError(sendError);
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage.from("chat-attachments").remove([uploadedPath]);
        setError(cleanupError
          ? `${originalMessage} The uploaded image could not be cleaned up: ${cleanupError.message}`
          : originalMessage);
      } else {
        setError(originalMessage);
      }
    } finally {
      setSending(false);
    }
  }

  async function deleteMessage(message: ChatMessage) {
    if (!window.confirm("Delete this message for everyone in the conversation? It will be replaced by a deleted-message notice.")) return;
    setError("");
    setBusyMessageId(message.id);
    try {
      const { error: deleteError } = await supabase.rpc("delete_message", { p_message_id: message.id });
      if (deleteError) throw deleteError;
      if (message.image_path) {
        const { error: storageError } = await supabase.storage.from("chat-attachments").remove([message.image_path]);
        if (storageError) setError(`Message deleted, but its image could not be removed from storage: ${storageError.message}`);
      }
      await loadMessages();
    } catch (deleteError) {
      setError(displayError(deleteError));
    } finally {
      setBusyMessageId("");
    }
  }

  return <div className={`chat-thread ${adminMode ? "chat-thread-admin" : ""}`}>
    <header className="chat-thread-header">
      <span className="chat-contact-avatar">{(adminMode ? conversationUser.full_name || conversationUser.email : "D").charAt(0).toUpperCase()}</span>
      <div><h2>{adminMode ? conversationUser.full_name || conversationUser.email : "Orovest Support"}</h2><p>{adminMode ? conversationUser.email : "Private conversation with the admin team"}</p></div>
      <span className="chat-secure-label"><ShieldCheck size={14} /> Private</span>
    </header>
    {error && <div className="chat-error"><Notice kind="error">{error}</Notice></div>}
    <div className="chat-messages" ref={messageListRef} aria-live="polite">
      {loading ? <LoadingBox /> : messages.length ? messages.map((message) => {
        const isOwn = message.sender_id === profile?.id;
        const senderName = isOwn ? "You" : adminMode ? conversationUser.full_name || "Client" : "Orovest Support";
        return <article className={`chat-bubble ${isOwn ? "chat-bubble-own" : "chat-bubble-other"}`} key={message.id}>
          <div className="chat-bubble-meta"><strong>{senderName}</strong><time>{new Date(message.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time></div>
          {message.deleted_at ? <p className="chat-deleted">This message was deleted.</p> : <>
            {message.body && <p className="chat-message-body">{message.body}</p>}
            {message.image_path && <ChatImage path={message.image_path} />}
            {(isOwn || adminMode) && <button className="chat-delete-button" type="button" disabled={busyMessageId === message.id} onClick={() => void deleteMessage(message)}><Trash2 size={13} /> Delete</button>}
          </>}
        </article>;
      }) : <EmptyState icon={MessageCircle} title="Start the conversation" detail="Send the support team a message or attach an image." />}
    </div>
    <form className="chat-composer" onSubmit={(event) => void sendMessage(event)}>
      {file && <div className="chat-image-preview"><img src={previewUrl} alt="Selected attachment preview" /><span>{file.name}</span><button type="button" aria-label="Remove selected image" onClick={() => setFile(null)}><X size={15} /></button></div>}
      <div className="chat-composer-row">
        <label className="chat-attach-button" title="Attach an image">
          <ImagePlus size={18} /><span>Image</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
            setError("");
            setFile(event.target.files?.[0] || null);
            event.currentTarget.value = "";
          }} />
        </label>
        <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={4000} rows={2} placeholder="Write a message…" aria-label="Write a message" />
        <Button type="submit" loading={sending} disabled={!text.trim() && !file}><Send size={16} /> Send</Button>
      </div>
      <small>Images only · PNG, JPG, or WebP · Max 5 MB</small>
    </form>
  </div>;
}

function ChatImage({ path }: { path: string }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    supabase.storage.from("chat-attachments").createSignedUrl(path, 3600)
      .then(({ data, error: signedError }) => {
        if (!active) return;
        if (signedError) setError(signedError.message);
        else setUrl(data.signedUrl);
      });
    return () => { active = false; };
  }, [path]);
  if (error) return <p className="chat-image-error">Image unavailable: {error}</p>;
  if (!url) return <div className="chat-image-loading"><LoaderCircle size={16} className="spin" /> Loading image…</div>;
  return <a className="chat-image-link" href={url} target="_blank" rel="noreferrer"><img src={url} alt="Chat attachment" loading="lazy" /></a>;
}

function ProfilePage() {
  const { profile, refreshProfile } = useAuth();
  const [name, setName] = useState(profile?.full_name || "");
  const [bep20Address, setBep20Address] = useState(profile?.usdt_bep20_address || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(""); setSuccess(""); setBusy(true);
    try {
      const { error: rpcError } = await supabase.rpc("update_my_profile", { p_full_name: name.trim(), p_usdt_bep20_address: bep20Address.trim() });
      if (rpcError) throw rpcError;
      await refreshProfile(); setSuccess("Account information updated.");
    } catch (e) { setError(displayError(e)); }
    finally { setBusy(false); }
  }
  return <div className="page-stack"><PageTitle eyebrow="PERSONAL DETAILS" title="Your profile" detail="Keep your account and USDT BEP20 payout information up to date." />
    {error && <Notice kind="error">{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}
    <section className="panel form-panel narrow-panel"><div className="profile-header"><div className="profile-avatar">{(profile?.full_name || profile?.email || "D").charAt(0).toUpperCase()}</div><div><h2>{profile?.full_name || "Your account"}</h2><p>{profile?.email}</p></div><StatusPill status="Active" /></div>
      <form className="form-stack" onSubmit={(event) => void submit(event)}>
        <label className="field"><span>Email address</span><input value={profile?.email || ""} readOnly /><small>Email is managed by secure account authentication.</small></label>
        <label className="field"><span>Full name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required /></label>
        <label className="field"><span>USDT BEP20 address</span><input value={bep20Address} onChange={(e) => setBep20Address(e.target.value)} maxLength={120} placeholder="Add your USDT BEP20 wallet address" /></label>
        <Button type="submit" loading={busy}><Check size={16} /> Save changes</Button>
      </form>
    </section>
  </div>;
}

function AdminDashboard() {
  const [users, setUsers] = useState<Profile[]>([]);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([
      supabase.from("profiles").select("*"),
      supabase.from("deposits").select("*").order("created_at", { ascending: false }),
      supabase.from("withdrawals").select("*").order("created_at", { ascending: false }),
      supabase.from("investments").select("*"),
    ]).then((results) => {
      const failed = results.find((item) => item.error);
      if (failed?.error) setError(failed.error.message);
      else {
        setUsers((results[0].data || []) as Profile[]);
        setDeposits((results[1].data || []) as Deposit[]);
        setWithdrawals((results[2].data || []) as Withdrawal[]);
        setInvestments((results[3].data || []) as Investment[]);
      }
      setLoading(false);
    });
  }, []);
  const pendingDeposits = deposits.filter((item) => item.status === "pending");
  const pendingWithdrawals = withdrawals.filter((item) => item.status === "pending");
  return <div className="page-stack"><PageTitle eyebrow="PLATFORM OVERVIEW" title="Admin dashboard" detail="Review platform activity and handle requests that need attention." />
    {error && <Notice kind="error">{error}</Notice>}
    {loading ? <LoadingBox /> : <>
      <div className="stats-grid stats-grid-admin">
        <StatCard label="Registered users" value={String(users.length)} icon={Users} detail={`${users.filter((user) => !user.is_suspended).length} active accounts`} />
        <StatCard label="Pending deposits" value={String(pendingDeposits.length)} icon={ArrowDownToLine} detail="Require verification" tone="navy" />
        <StatCard label="Pending withdrawals" value={String(pendingWithdrawals.length)} icon={ArrowUpRight} detail="Require review" tone="purple" />
        <StatCard label="Investments" value={String(investments.length)} icon={BriefcaseBusiness} detail={money(investments.reduce((sum, item) => sum + Number(item.amount), 0)) + " total"} tone="blue" />
      </div>
      <div className="overview-grid">
        <section className="panel"><div className="panel-heading"><div><h2>Deposit requests to review</h2><p>Verify each transfer on the Bitcoin network.</p></div><Link to="/admin/deposits" className="text-link">All deposits <ArrowUpRight size={14} /></Link></div>
          {pendingDeposits.length ? <div className="activity-list">{pendingDeposits.slice(0, 5).map((item) => <div className="activity-row" key={item.id}><div className="activity-icon activity-deposit"><ArrowDownToLine size={17} /></div><div className="activity-info"><strong>{money(item.amount)} deposit</strong><span>{shortDate(item.created_at)} · TXID {item.txid.slice(0, 12)}…</span></div><StatusPill status={item.status} /></div>)}</div> : <EmptyState title="All caught up" detail="No deposit applications are waiting for review." />}
        </section>
        <section className="panel"><div className="panel-heading"><div><h2>Withdrawal requests</h2><p>Requests are funded and awaiting your decision.</p></div><Link to="/admin/withdrawals" className="text-link">All withdrawals <ArrowUpRight size={14} /></Link></div>
          {pendingWithdrawals.length ? <div className="activity-list">{pendingWithdrawals.slice(0, 5).map((item) => <div className="activity-row" key={item.id}><div className="activity-icon activity-withdrawal"><ArrowUpRight size={17} /></div><div className="activity-info"><strong>{money(item.amount)} withdrawal</strong><span>{shortDate(item.created_at)} · {item.usdt_bep20_address}</span></div><StatusPill status={item.status} /></div>)}</div> : <EmptyState title="No requests waiting" detail="There are no pending withdrawal applications." />}
        </section>
      </div>
      <Notice kind="info"><ShieldCheck size={17} /> Administrative actions are permission-checked in the database and recorded in the audit log.</Notice>
    </>}
  </div>;
}

function AdminUsers() {
  const [users, setUsers] = useState<Profile[]>([]);
  const [selectedUser, setSelectedUser] = useState<Profile | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase.from("profiles").select("*").order("created_at", { ascending: false });
    if (queryError) setError(queryError.message); else setUsers((data || []) as Profile[]);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const filtered = useMemo(() => users.filter((item) => `${item.full_name} ${item.email}`.toLowerCase().includes(search.toLowerCase())), [users, search]);
  async function toggle(user: Profile) {
    const action = user.is_suspended ? "reactivate" : "suspend";
    if (!window.confirm(`${action === "suspend" ? "Suspend" : "Reactivate"} ${user.email}?`)) return;
    setError(""); setSuccess(""); setBusyId(user.id);
    try {
      const { error: rpcError } = await supabase.rpc("set_user_suspension", { p_user_id: user.id, p_suspended: !user.is_suspended });
      if (rpcError) throw rpcError;
      setSuccess(`${user.email} ${action === "suspend" ? "suspended" : "reactivated"}.`);
      await load();
    } catch (e) { setError(displayError(e)); }
    finally { setBusyId(""); }
  }
  async function changeAdminRole(user: Profile) {
    const makeAdmin = user.role !== "admin";
    const action = makeAdmin ? "grant administrator access to" : "revoke administrator access from";
    if (!window.confirm(`Are you sure you want to ${action} ${user.email}?`)) return;
    setError(""); setSuccess(""); setBusyId(user.id);
    try {
      const { error: rpcError } = await supabase.rpc("set_user_admin", { p_user_id: user.id, p_is_admin: makeAdmin });
      if (rpcError) throw rpcError;
      setSuccess(`Administrator access ${makeAdmin ? "granted to" : "revoked from"} ${user.email}.`);
      await load();
    } catch (e) { setError(displayError(e)); }
    finally { setBusyId(""); }
  }
  return <div className="page-stack"><PageTitle eyebrow="ACCOUNT OVERSIGHT" title="Users" detail="Review account details and balances, and grant or revoke administrator access." />
    {error && <Notice kind="error">{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}
    <section className="panel"><div className="panel-heading"><div><h2>Registered accounts</h2><p>{users.length} accounts on the platform · Open a user dashboard to review their account activity.</p></div><label className="search-field"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search users" /></label></div>
      {loading ? <LoadingBox /> : filtered.length ? <div className="table-scroll"><table><thead><tr><th>User</th><th>Joined</th><th>Available balance</th><th>Reserved</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filtered.map((user) => <tr key={user.id}><td><div className="user-cell"><div className="mini-avatar">{(user.full_name || user.email).charAt(0).toUpperCase()}</div><div><strong>{user.full_name || "No name provided"}</strong><small>{user.email}</small><small>USDT BEP20: {user.usdt_bep20_address || "Not set"}</small></div></div></td><td>{shortDate(user.created_at)}</td><td>{money(user.available_balance)}</td><td>{money(user.reserved_balance)}</td><td><StatusPill status={user.is_suspended ? "Suspended" : user.role === "admin" ? "Admin" : "Active"} /></td><td><div className="row-actions user-actions"><Button variant="secondary" onClick={() => setSelectedUser(user)}><Eye size={14} /> Dashboard</Button><Button variant={user.role === "admin" ? "danger" : "secondary"} loading={busyId === user.id} onClick={() => void changeAdminRole(user)}>{user.role === "admin" ? "Revoke admin" : "Make admin"}</Button>{user.role !== "admin" && <Button variant={user.is_suspended ? "secondary" : "danger"} loading={busyId === user.id} onClick={() => void toggle(user)}>{user.is_suspended ? "Activate" : "Suspend"}</Button>}</div></td></tr>)}</tbody></table></div> : <EmptyState icon={Users} title="No matching accounts" detail="Try changing your search." />}
    </section>
    {selectedUser && <AdminUserDashboard user={selectedUser} onClose={() => setSelectedUser(null)} />}
  </div>;
}

function AdminUserDashboard({ user, onClose }: { user: Profile; onClose: () => void }) {
  const [records, setRecords] = useState<UserDashboardRecords | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Promise.all([
      supabase.from("investments").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
      supabase.from("earnings").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
      supabase.from("deposits").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
      supabase.from("withdrawals").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
      supabase.from("transactions").select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(10),
    ]).then((results) => {
      if (!active) return;
      const failed = results.find((result) => result.error);
      if (failed?.error) setError(failed.error.message);
      else {
        setRecords({
          investments: (results[0].data || []) as Investment[],
          earnings: (results[1].data || []) as Earnings[],
          deposits: (results[2].data || []) as Deposit[],
          withdrawals: (results[3].data || []) as Withdrawal[],
          transactions: (results[4].data || []) as Transaction[],
        });
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [user.id]);

  const invested = records?.investments.reduce((sum, item) => sum + Number(item.amount), 0) || 0;
  const profit = records?.earnings.reduce((sum, item) => sum + Number(item.amount), 0) || 0;
  const pendingDeposits = records?.deposits.filter((item) => item.status === "pending") || [];
  const pendingWithdrawals = records?.withdrawals.filter((item) => item.status === "pending") || [];

  return <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="user-dashboard-modal" role="dialog" aria-modal="true" aria-labelledby="user-dashboard-title">
      <header className="user-dashboard-header">
        <div className="user-dashboard-identity">
          <div className="profile-avatar">{(user.full_name || user.email).charAt(0).toUpperCase()}</div>
          <div><div className="eyebrow">ACCOUNT MONITOR</div><h2 id="user-dashboard-title">{user.full_name || "User dashboard"}</h2><p>{user.email} · Joined {shortDate(user.created_at)}</p></div>
        </div>
        <div className="user-dashboard-header-actions"><StatusPill status={user.is_suspended ? "Suspended" : "Active"} /><button className="icon-button" aria-label="Close user dashboard" onClick={onClose}><X size={19} /></button></div>
      </header>
      <div className="user-dashboard-content">
        {error && <Notice kind="error">{error}</Notice>}
        {loading ? <LoadingBox /> : records && <>
          <div className="stats-grid user-dashboard-stats">
            <StatCard label="Total investment" value={money(invested)} icon={BriefcaseBusiness} detail={`${records.investments.length} position${records.investments.length === 1 ? "" : "s"}`} />
            <StatCard label="Available balance" value={money(user.available_balance)} icon={WalletCards} detail={`${money(user.reserved_balance)} reserved`} tone="navy" />
            <StatCard label="Realized profit" value={money(profit)} icon={TrendingUp} detail="Posted earnings only" tone="blue" />
            <StatCard label="Pending requests" value={String(pendingDeposits.length + pendingWithdrawals.length)} icon={Clock3} detail={`${pendingDeposits.length} deposits · ${pendingWithdrawals.length} withdrawals`} tone="purple" />
          </div>
          <div className="user-detail-grid">
            <section className="panel"><div className="panel-heading"><div><h3>Account information</h3><p>Profile details and current balances</p></div></div>
              <div className="snapshot-row"><span>Full name</span><strong>{user.full_name || "Not provided"}</strong></div>
              <div className="snapshot-row"><span>Email</span><strong>{user.email}</strong></div>
              <div className="snapshot-row"><span>USDT BEP20 address</span><strong>{user.usdt_bep20_address || "Not set"}</strong></div>
              <div className="snapshot-row"><span>Available balance</span><strong>{money(user.available_balance)}</strong></div>
              <div className="snapshot-row"><span>Reserved balance</span><strong>{money(user.reserved_balance)}</strong></div>
            </section>
            <section className="panel"><div className="panel-heading"><div><h3>Request overview</h3><p>Deposit and withdrawal status counts</p></div></div>
              <div className="snapshot-row"><span>Pending deposits</span><strong>{pendingDeposits.length}</strong></div>
              <div className="snapshot-row"><span>Approved deposits</span><strong>{records.deposits.filter((item) => item.status === "approved").length}</strong></div>
              <div className="snapshot-row"><span>Pending withdrawals</span><strong>{pendingWithdrawals.length}</strong></div>
              <div className="snapshot-row"><span>Approved / paid withdrawals</span><strong>{records.withdrawals.filter((item) => item.status === "approved" || item.status === "paid").length}</strong></div>
            </section>
          </div>
          <section className="panel"><div className="panel-heading"><div><h3>Investment positions</h3><p>Indicative daily amounts are estimates, not guaranteed returns.</p></div></div>
            {records.investments.length ? <div className="table-scroll"><table><thead><tr><th>Opened</th><th>Principal</th><th>Daily rate</th><th>Indicative daily amount</th><th>Status</th></tr></thead><tbody>{records.investments.map((item) => <tr key={item.id}><td>{shortDate(item.created_at)}</td><td>{money(item.amount)}</td><td>{(Number(item.daily_return_rate) * 100).toFixed(2)}%</td><td>{money(Number(item.amount) * Number(item.daily_return_rate))}</td><td><StatusPill status={item.status} /></td></tr>)}</tbody></table></div> : <EmptyState icon={BriefcaseBusiness} title="No investment positions" detail="This account has not made an investment." />}
          </section>
          <section className="panel"><div className="panel-heading"><div><h3>Recent transactions</h3><p>Latest 10 completed balance movements</p></div></div>
            {records.transactions.length ? <div className="table-scroll"><table><thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Amount</th></tr></thead><tbody>{records.transactions.map((item) => <tr key={item.id}><td>{shortDate(item.created_at)}</td><td><span className="type-tag">{item.type}</span></td><td>{item.description}</td><td className={Number(item.amount) > 0 ? "amount-positive" : ""}>{Number(item.amount) > 0 ? "+" : ""}{money(item.amount)}</td></tr>)}</tbody></table></div> : <EmptyState icon={ArrowLeftRight} title="No transactions yet" detail="Completed balance movements will appear here." />}
          </section>
        </>}
      </div>
    </section>
  </div>;
}

function AdminDeposits() {
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase.from("deposits").select("*, profiles!deposits_user_id_fkey(email, full_name)").order("created_at", { ascending: false });
    if (queryError) setError(queryError.message); else setDeposits((data || []) as Deposit[]);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function review(item: Deposit, decision: "approved" | "rejected") {
    const note = window.prompt(`Optional administrator note for this ${decision} deposit:`, "");
    if (note === null) return;
    if (!window.confirm(`${decision === "approved" ? "Approve" : "Reject"} ${money(item.amount)} deposit from ${item.profiles?.email || "user"}?`)) return;
    setBusyId(item.id); setError(""); setSuccess("");
    try {
      const { error: rpcError } = await supabase.rpc("review_deposit", { p_deposit_id: item.id, p_decision: decision, p_note: note });
      if (rpcError) throw rpcError;
      setSuccess(`Deposit ${decision}. ${decision === "approved" ? "The user balance was credited." : ""}`);
      await load();
    } catch (e) { setError(displayError(e)); }
    finally { setBusyId(""); }
  }
  async function openProof(path: string) {
    const { data, error: signedError } = await supabase.storage.from("payment-proofs").createSignedUrl(path, 60);
    if (signedError) { setError(signedError.message); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }
  return <div className="page-stack"><PageTitle eyebrow="FUNDING REVIEW" title="Deposit applications" detail="Verify transfer details on-chain before approving any deposit." />
    {error && <Notice kind="error">{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}
    <section className="panel"><div className="panel-heading"><div><h2>All deposits</h2><p>Deposits are credited only after administrator approval.</p></div><span className="table-count">{deposits.filter((item) => item.status === "pending").length} pending</span></div>
      {loading ? <LoadingBox /> : deposits.length ? <div className="table-scroll"><table><thead><tr><th>User and amount</th><th>Submitted</th><th>Bitcoin TXID</th><th>Proof</th><th>Status / note</th><th>Review</th></tr></thead><tbody>{deposits.map((item) => <tr key={item.id}><td><strong>{money(item.amount)}</strong><small className="cell-sub">{item.profiles?.full_name || item.profiles?.email || item.user_id}</small></td><td>{shortDate(item.created_at)}</td><td><code className="hash-cell">{item.txid}</code></td><td><Button variant="secondary" onClick={() => void openProof(item.screenshot_path)}><ExternalLink size={14} /> View proof</Button></td><td><StatusPill status={item.status} />{item.admin_note && <small className="cell-sub">{item.admin_note}</small>}</td><td>{item.status === "pending" ? <div className="row-actions"><Button loading={busyId === item.id} onClick={() => void review(item, "approved")}><Check size={14} /> Approve</Button><Button variant="danger" disabled={!!busyId} onClick={() => void review(item, "rejected")}><X size={14} /> Reject</Button></div> : <span className="muted">Reviewed</span>}</td></tr>)}</tbody></table></div> : <EmptyState icon={ArrowDownToLine} title="No deposit applications" detail="User deposit submissions will appear here." />}
    </section>
  </div>;
}

function AdminWithdrawals() {
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase.from("withdrawals").select("*, profiles!withdrawals_user_id_fkey(email, full_name)").order("created_at", { ascending: false });
    if (queryError) setError(queryError.message); else setWithdrawals((data || []) as Withdrawal[]);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function review(item: Withdrawal, decision: "approved" | "rejected") {
    const note = window.prompt(`Optional administrator note for this ${decision} withdrawal:`, "");
    if (note === null) return;
    if (!window.confirm(`${decision === "approved" ? "Approve" : "Reject"} ${money(item.amount)} withdrawal to USDT BEP20 address ${item.usdt_bep20_address}?`)) return;
    setBusyId(item.id); setError(""); setSuccess("");
    try {
      const { error: rpcError } = await supabase.rpc("review_withdrawal", { p_withdrawal_id: item.id, p_decision: decision, p_note: note });
      if (rpcError) throw rpcError;
      setSuccess(`Withdrawal ${decision}. ${decision === "rejected" ? "The reserved balance was released." : "The funds are deducted and ready to pay."}`);
      await load();
    } catch (e) { setError(displayError(e)); }
    finally { setBusyId(""); }
  }
  async function markPaid(item: Withdrawal) {
    const note = window.prompt("Optional payout reference or administrator note:", "");
    if (note === null) return;
    if (!window.confirm(`Mark ${money(item.amount)} withdrawal to ${item.usdt_bep20_address} as paid? Confirm that you have completed the payout.`)) return;
    setBusyId(item.id); setError(""); setSuccess("");
    try {
      const { error: rpcError } = await supabase.rpc("mark_withdrawal_paid", { p_withdrawal_id: item.id, p_note: note });
      if (rpcError) throw rpcError;
      setSuccess("Withdrawal marked as paid.");
      await load();
    } catch (e) { setError(displayError(e)); }
    finally { setBusyId(""); }
  }
  return <div className="page-stack"><PageTitle eyebrow="PAYOUT REVIEW" title="Withdrawal applications" detail="Approvals debit reserved funds once. Mark an approved payout as paid only after sending it." />
    {error && <Notice kind="error">{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}
    <section className="panel"><div className="panel-heading"><div><h2>All withdrawal requests</h2><p>Pending requests have reserved funds; rejection releases them.</p></div><span className="table-count">{withdrawals.filter((item) => item.status === "pending").length} pending</span></div>
      {loading ? <LoadingBox /> : withdrawals.length ? <div className="table-scroll"><table><thead><tr><th>User and amount</th><th>Requested</th><th>USDT BEP20 address</th><th>Status / note</th><th>Action</th></tr></thead><tbody>{withdrawals.map((item) => <tr key={item.id}><td><strong>{money(item.amount)}</strong><small className="cell-sub">{item.profiles?.full_name || item.profiles?.email || item.user_id}</small></td><td>{shortDate(item.created_at)}</td><td>{item.usdt_bep20_address}</td><td><StatusPill status={item.status} />{item.admin_note && <small className="cell-sub">{item.admin_note}</small>}</td><td>{item.status === "pending" ? <div className="row-actions"><Button loading={busyId === item.id} onClick={() => void review(item, "approved")}><Check size={14} /> Approve</Button><Button variant="danger" disabled={!!busyId} onClick={() => void review(item, "rejected")}><X size={14} /> Reject</Button></div> : item.status === "approved" ? <Button loading={busyId === item.id} onClick={() => void markPaid(item)}>Mark paid</Button> : <span className="muted">Complete</span>}</td></tr>)}</tbody></table></div> : <EmptyState icon={ArrowUpRight} title="No withdrawal applications" detail="User payout requests will appear here." />}
    </section>
  </div>;
}

function AdminInvestments() {
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [earnings, setEarnings] = useState<Earnings[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const load = useCallback(async () => {
    const [investmentResult, earningsResult] = await Promise.all([
      supabase.from("investments").select("*, profiles(email, full_name)").order("created_at", { ascending: false }),
      supabase.from("earnings").select("*").order("created_at", { ascending: false }),
    ]);
    if (investmentResult.error || earningsResult.error) setError(investmentResult.error?.message || earningsResult.error?.message || "Could not load investment records.");
    else {
      setInvestments((investmentResult.data || []) as Investment[]);
      setEarnings((earningsResult.data || []) as Earnings[]);
    }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function record(item: Investment) {
    const amountInput = window.prompt(`Enter realized earnings amount for ${item.profiles?.email || "this user"} (USD):`);
    if (amountInput === null) return;
    const amount = Number(amountInput);
    if (!Number.isFinite(amount) || amount <= 0) { setError("Enter a valid realized earnings amount."); return; }
    const note = window.prompt("Add an optional performance note:", "") ?? "";
    if (!window.confirm(`Record ${money(amount)} as realized earnings? This will credit the user’s balance.`)) return;
    setBusyId(item.id); setError(""); setSuccess("");
    try {
      const { error: rpcError } = await supabase.rpc("record_earning", { p_investment_id: item.id, p_amount: amount, p_note: note });
      if (rpcError) throw rpcError;
      setSuccess(`${money(amount)} realized earnings recorded and credited.`);
      await load();
    } catch (e) { setError(displayError(e)); }
    finally { setBusyId(""); }
  }
  return <div className="page-stack"><PageTitle eyebrow="PERFORMANCE RECORDS" title="Investments" detail="Review positions and post realized earnings only after performance is assessed." />
    {error && <Notice kind="error">{error}</Notice>}{success && <Notice kind="success">{success}</Notice>}
    <section className="panel"><div className="panel-heading"><div><h2>All investments</h2><p>Displayed daily earnings are indicative only, not a guaranteed credit.</p></div></div>
      {loading ? <LoadingBox /> : investments.length ? <div className="table-scroll"><table><thead><tr><th>Investor</th><th>Opened</th><th>Principal</th><th>Daily rate</th><th>Realized earnings</th><th>Action</th></tr></thead><tbody>{investments.map((item) => <tr key={item.id}><td><strong>{item.profiles?.full_name || "Account"}</strong><small className="cell-sub">{item.profiles?.email}</small></td><td>{shortDate(item.created_at)}</td><td>{money(item.amount)}</td><td>{(Number(item.daily_return_rate) * 100).toFixed(2)}%</td><td>{money(earnings.filter((earning) => earning.investment_id === item.id).reduce((sum, earning) => sum + Number(earning.amount), 0))}</td><td>{item.status === "active" ? <Button loading={busyId === item.id} onClick={() => void record(item)}><Plus size={14} /> Record earnings</Button> : <span className="muted">Closed</span>}</td></tr>)}</tbody></table></div> : <EmptyState icon={BriefcaseBusiness} title="No investments" detail="Investment accounts will appear here after users invest." />}
    </section>
  </div>;
}

function AdminTransactions() {
  const [items, setItems] = useState<(Transaction & { profiles?: Pick<Profile, "email" | "full_name"> })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    supabase.from("transactions").select("*, profiles(email, full_name)").order("created_at", { ascending: false }).limit(500)
      .then(({ data, error: queryError }) => {
        if (queryError) setError(queryError.message);
        else setItems((data || []) as (Transaction & { profiles?: Pick<Profile, "email" | "full_name"> })[]);
        setLoading(false);
      });
  }, []);
  return <div className="page-stack"><PageTitle eyebrow="PLATFORM LEDGER" title="Transactions" detail="Read-only view of completed balance movements across accounts." />
    {error && <Notice kind="error">{error}</Notice>}
    <section className="panel"><div className="panel-heading"><div><h2>Platform transaction ledger</h2><p>Latest 500 records</p></div></div>
      {loading ? <LoadingBox /> : items.length ? <div className="table-scroll"><table><thead><tr><th>Date</th><th>Account</th><th>Type</th><th>Description</th><th>Amount</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td>{shortDate(item.created_at)}</td><td>{item.profiles?.email || item.user_id}</td><td><span className="type-tag">{item.type}</span></td><td>{item.description}</td><td className={Number(item.amount) > 0 ? "amount-positive" : ""}>{Number(item.amount) > 0 ? "+" : ""}{money(item.amount)}</td></tr>)}</tbody></table></div> : <EmptyState icon={ArrowLeftRight} title="No transactions recorded" detail="Completed account activity will appear here." />}
    </section>
  </div>;
}

function AdminSettings() {
  const { settings, error: loadError } = useSettings();
  const [form, setForm] = useState<PlatformSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  useEffect(() => { if (settings) setForm({ ...settings }); }, [settings]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    if (!window.confirm("Save these platform settings? New investments will use the updated rate and limits.")) return;
    setError(""); setSuccess(""); setBusy(true);
    try {
      const { error: rpcError } = await supabase.rpc("update_platform_settings", {
        p_platform_name: form.platform_name,
        p_logo_url: form.logo_url,
        p_bitcoin_address: form.bitcoin_address,
        p_daily_return_rate: Number(form.daily_return_rate),
        p_minimum_investment: Number(form.minimum_investment),
        p_maximum_investment: Number(form.maximum_investment),
        p_minimum_withdrawal: Number(form.minimum_withdrawal),
      });
      if (rpcError) throw rpcError;
      setSuccess("Platform settings saved. The change is recorded in the administrator audit log.");
    } catch (e) { setError(displayError(e)); }
    finally { setBusy(false); }
  }
  function update<K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) {
    setForm((current) => current ? { ...current, [key]: value } : current);
  }
  return <div className="page-stack"><PageTitle eyebrow="PLATFORM CONFIGURATION" title="Platform settings" detail="Changes affect new investments and future funding or withdrawal instructions." />
    {(error || loadError) && <Notice kind="error">{error || loadError}</Notice>}{success && <Notice kind="success">{success}</Notice>}
    {!form ? <LoadingBox /> : <form className="panel settings-form" onSubmit={(event) => void submit(event)}>
      <div className="settings-section"><div className="settings-section-head"><div className="settings-icon"><Settings size={18} /></div><div><h2>Brand identity</h2><p>Platform name and logo shown in the account interface.</p></div></div>
        <div className="settings-fields"><label className="field"><span>Platform name</span><input value={form.platform_name} onChange={(e) => update("platform_name", e.target.value)} maxLength={80} required /></label><label className="field"><span>Logo image URL or path</span><input type="text" value={form.logo_url} onChange={(e) => update("logo_url", e.target.value)} placeholder="/orovest-logo.png or https://example.com/logo.png" /></label></div>
      </div>
      <div className="settings-section"><div className="settings-section-head"><div className="settings-icon settings-icon-btc"><Bitcoin size={18} /></div><div><h2>Bitcoin deposits</h2><p>Address shown to members on the deposit page.</p></div></div>
        <label className="field"><span>Bitcoin deposit address</span><input value={form.bitcoin_address} onChange={(e) => update("bitcoin_address", e.target.value)} maxLength={120} placeholder="Configure the receiving address" /></label>
      </div>
      <div className="settings-section"><div className="settings-section-head"><div className="settings-icon settings-icon-green"><TrendingUp size={18} /></div><div><h2>Investment terms</h2><p>Rate is indicative only; actual returns are not guaranteed.</p></div></div>
        <div className="settings-fields settings-fields-three"><label className="field"><span>Daily rate (%)</span><span className="money-input"><input type="number" min="0" max="10" step="0.01" value={(Number(form.daily_return_rate) * 100).toFixed(2)} onChange={(e) => update("daily_return_rate", Number(e.target.value) / 100)} required /><span>%</span></span></label><label className="field"><span>Minimum investment (USD)</span><span className="money-input"><span>$</span><input type="number" min="0.01" step="0.01" value={form.minimum_investment} onChange={(e) => update("minimum_investment", Number(e.target.value))} required /></span></label><label className="field"><span>Maximum investment (USD)</span><span className="money-input"><span>$</span><input type="number" min="0.01" step="0.01" value={form.maximum_investment} onChange={(e) => update("maximum_investment", Number(e.target.value))} required /></span></label></div>
      </div>
      <div className="settings-section"><div className="settings-section-head"><div className="settings-icon settings-icon-blue"><CreditCard size={18} /></div><div><h2>Withdrawals</h2><p>Requests are only open on Sunday (UTC).</p></div></div>
        <label className="field settings-single"><span>Minimum withdrawal (USD)</span><span className="money-input"><span>$</span><input type="number" min="0.01" step="0.01" value={form.minimum_withdrawal} onChange={(e) => update("minimum_withdrawal", Number(e.target.value))} required /></span></label>
      </div>
      <div className="settings-footer"><Notice kind="warning">Saving new investment rates does not change the rate already attached to existing investments. Actual earnings must be reviewed and recorded separately.</Notice><Button type="submit" loading={busy}><Check size={16} /> Save platform settings</Button></div>
    </form>}
  </div>;
}

export default App;
