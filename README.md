# Orovest

A responsive TypeScript investment account interface with Supabase Auth, PostgreSQL, private file storage, row-level security, and database-enforced financial workflows.

## Run locally

1. Create a Supabase project.
2. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project's public API settings.
3. Apply the files in `supabase/migrations/` in filename order using the Supabase SQL Editor or Supabase CLI.
4. In Supabase Auth settings, disable email confirmations if regular users should be able to register and sign in without email verification.
5. Install dependencies and start the app:

   ```sh
   npm install
   npm run dev
   ```

For password recovery, add `https://orovest27.vercel.app/reset-password` to the Supabase Auth URL Configuration redirect allow list. Add the corresponding local development URL when testing locally.

The browser only uses the Supabase anon/publishable key. Never add a service-role key to `.env` or frontend code.

The second migration completes the security policies and backfills profile rows for Auth users created before the profile trigger was installed. If the first migration was attempted and then failed partway through, do not rerun it over existing tables; apply `202612280002_complete_partial_setup.sql` instead. The later migrations add client/admin chat, update the platform name and logo to Orovest, add administrator role management with USDT BEP20 payout addresses, and configure the USDT BEP20 deposit address. Administrators can update the deposit address in **Platform settings**.

## Initial administrator

Create `delighttagwi@gmail.com` as an Auth user and confirm its email. The latest migration promotes that account to the initial administrator when it is already confirmed at migration time. If you have already applied all migrations before creating or confirming this account, run this statement in the Supabase SQL Editor as the project owner:

```sql
update public.profiles
set role = 'admin'
where email = 'delighttagwi@gmail.com'
  and id in (
    select id from auth.users
    where email = 'delighttagwi@gmail.com'
      and email_confirmed_at is not null
  );
```

Once signed in as an administrator, use **Users** to grant or revoke administrator access for other confirmed accounts. The database checks every role change, prevents self-revocation and removal of the last confirmed administrator, and records changes in the administrator audit log. A normal user's email confirmation is not required when the project is configured as described above; administrator accounts must be confirmed.

## Financial workflow and security notes

- Deposits remain pending and never credit a balance on submission. A protected database function credits funds only when an administrator approves a pending deposit.
- User funding flow is deposit with TXID and proof first, wait for administrator verification, then invest from the approved available balance. The investment form blocks amounts above that balance.
- A withdrawal request is accepted by the database only on Sunday UTC. Its amount is reserved immediately; approval records the debit once, rejection releases the reserve, and marking an approved request paid does not debit it again.
- Investment purchases, balance changes, settings changes, realized earnings, and administrator reviews are atomic database operations. Mutating tables have no client write policies.
- The displayed daily investment amount is an estimate based on a configurable rate. It is not a promised or guaranteed return. Only an administrator-recorded realized earning is credited to a user's available balance.
- Payment screenshots are stored in the private `payment-proofs` bucket. Uploads are restricted to the owner's folder, image MIME types, and 5 MB; administrators access proofs through short-lived signed URLs.
- Client/admin support messages are private to the client and administrators. Chat attachments use a separate private image bucket; message deletion is soft-deletion for the conversation and attachment files are removed from storage.
- The Orovest site includes a web app manifest and service worker. Install is available in supported browsers; iOS users can use Safari's Share menu and choose Add to Home Screen.
- Deposits use USDT on BNB Smart Chain (BEP20). Users must verify the network before sending; deposits on another network or with another asset may be lost.
- Administrator financial decisions, user suspension changes, realized earnings, and platform-setting changes are recorded in `admin_audit_logs`.
- Keep Supabase Auth password policies and project access controls appropriately configured. The application does not store or handle card data.

## Build

```sh
npm run build
```
