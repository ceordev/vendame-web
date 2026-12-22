import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("unified billing migration handles USD checkout, settlement, idempotent renewals, and unrestricted sales contact", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users (
        id uuid primary key,
        email text,
        email_confirmed_at timestamptz,
        deleted_at timestamptz,
        banned_until timestamptz
      );
      create function auth.uid() returns uuid language sql as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create table public.account_deletion_requests (user_id uuid);
      create table public.commerce_settings (key text primary key, value jsonb);
      create table public.stores (
        id uuid primary key,
        owner_id uuid not null,
        name text not null,
        status text not null default 'active'
      );
      create table public.products (
        id uuid primary key default gen_random_uuid(),
        store_id uuid not null,
        is_visible boolean not null default true
      );
      create table public.subscription_plans (
        id uuid primary key,
        name text not null,
        price numeric not null,
        base_price numeric,
        discount_type text default 'none',
        discount_value numeric default 0,
        interval_months integer not null default 1,
        active boolean not null default true,
        product_limit integer not null default 35,
        variant_limit integer not null default 4,
        international_price numeric,
        international_base_price numeric,
        annual_enabled boolean not null default true,
        created_at timestamptz default now()
      );
      create table public.seller_subscriptions (
        id uuid primary key default gen_random_uuid(),
        store_id uuid unique not null,
        plan_id uuid not null,
        status text not null,
        starts_at timestamptz not null,
        ends_at timestamptz not null,
        price_snapshot numeric,
        base_price_snapshot numeric,
        discount_type text,
        discount_value numeric,
        reference text,
        notes text,
        updated_at timestamptz default now()
      );
      create table public.platform_income_items (
        id uuid primary key default gen_random_uuid(),
        channel text,
        title text,
        store_id uuid,
        subscription_id uuid,
        amount numeric,
        status text,
        period_start timestamptz,
        period_end timestamptz,
        paid_at timestamptz,
        payment_reference text,
        notes text,
        created_by uuid
      );
      create table public.subscription_payments (
        id uuid primary key default gen_random_uuid(),
        store_id uuid not null,
        buyer_id uuid not null,
        plan_id uuid not null,
        plan_name text,
        amount numeric not null,
        currency text not null default 'BOB',
        interval_months integer not null default 1,
        base_price numeric,
        discount_type text,
        discount_value numeric,
        provider text not null default 'stripe',
        environment text not null default 'test',
        qr_id text,
        qr_image text,
        status text not null default 'initializing',
        voucher_id text,
        paid_at timestamptz,
        source_bank text,
        bank_paid_at text,
        subscription_id uuid,
        income_id uuid,
        period_start timestamptz,
        period_end timestamptz,
        last_error text,
        generation_date date,
        expires_at timestamptz,
        created_at timestamptz not null default now()
      );
      create table public.pro_sales_requests (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null,
        store_id uuid,
        plan_id uuid,
        request_key uuid not null,
        plan_name text not null,
        amount numeric(12,2) not null,
        currency text not null default 'USD',
        country text not null,
        message text not null,
        status text not null default 'new',
        internal_note text not null default '',
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (user_id, request_key)
      );
      create table public.admin_audit_log (
        id uuid primary key default gen_random_uuid(),
        actor_id uuid,
        action text,
        entity_id uuid,
        details jsonb
      );
      create function public.admin_require() returns void language plpgsql as $$begin end$$;
      create function public.enforce_expired_pro_product_limits(uuid) returns integer language sql as $$select 4$$;
      create function public.effective_store_product_limit(uuid) returns integer language sql as $$select 35$$;
      create function public.effective_store_variant_limit(uuid) returns integer language sql as $$select 4$$;

      insert into auth.users values ('11111111-1111-4111-8111-111111111111', 'seller@example.test', now(), null, null);
      insert into public.stores values ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'Mi Tienda', 'active');
      insert into public.subscription_plans (id, name, price, base_price, interval_months, active, product_limit, international_price, annual_enabled)
      values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Véndame Pro', 79, 79, 1, true, 35, 7.99, true);
    `);

    const sql = await readFile(
      new URL(
        "../supabase/migrations/202612210004_unified_billing_provider.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await db.exec(sql);
    const auditSql = await readFile(
      new URL(
        "../supabase/migrations/202612210006_billing_country_audit_and_mor_tracking.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await db.exec(auditSql);
    const refundSql = await readFile(
      new URL(
        "../supabase/migrations/202612210007_invoices_and_hybrid_refunds.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await db.exec(refundSql);
    const emailSql = await readFile(
      new URL(
        "../supabase/migrations/202612210008_pro_lifecycle_emails.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await db.exec(emailSql);

    // 1. Seeded Stripe sandbox prices
    const catalog = (
      await db.query(
        "select interval_months, external_price_id from public.billing_provider_products where provider='stripe' and environment='test' order by interval_months",
      )
    ).rows;
    assert.equal(catalog.length, 2);
    assert.equal(catalog[0].external_price_id, "price_1UoQjq3I9aVLC5KvWGmdDvuc");
    assert.equal(catalog[1].external_price_id, "price_1UpCyC3I9aVLC5Kv9woDEMLa");

    // 2. Begin monthly USD payment
    const monthlyPay = (
      await db.query(
        "select public.begin_subscription_payment($1, 'test', $2, 'stripe', 1, 'USD') as pay",
        [
          "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          "11111111-1111-4111-8111-111111111111",
        ],
      )
    ).rows[0].pay;
    assert.equal(Number(monthlyPay.amount), 7.99);
    assert.equal(monthlyPay.currency, "USD");
    assert.equal(monthlyPay.provider, "stripe");

    // 3. Settle initial payment (with tax-inclusive amount 9.50 >= 7.99 + invoice links)
    const settled = (
      await db.query(
        `select public.settle_subscription_payment(
          $1, 'stripe', 'in_first_1', 9.50, 'USD', 'Stripe',
          now()::text, 'sub_test_1', 'cus_test_1',
          now(), now() + interval '1 month', true,
          'BO', 'BO', false,
          'https://invoice.stripe.com/i/acct_test/receipt_1',
          'https://pay.stripe.com/invoice/acct_test/pdf_1'
        ) as pay`,
        [monthlyPay.id],
      )
    ).rows[0].pay;
    assert.equal(settled.status, "paid");
    assert.equal(settled.voucher_id, "in_first_1");
    assert.equal(
      settled.receipt_url,
      "https://invoice.stripe.com/i/acct_test/receipt_1",
    );
    assert.equal(
      settled.invoice_pdf_url,
      "https://pay.stripe.com/invoice/acct_test/pdf_1",
    );

    const sub = (
      await db.query("select * from public.seller_subscriptions")
    ).rows[0];
    assert.equal(sub.billing_provider, "stripe");
    assert.equal(sub.external_subscription_id, "sub_test_1");
    assert.equal(sub.external_customer_id, "cus_test_1");
    assert.equal(sub.auto_renew, true);

    // 4. Renewal is idempotent on same reference and extends on new reference
    const dupRenewal = (
      await db.query(
        `select public.record_subscription_renewal(
          'stripe', 'test', 'sub_test_1', 'cus_test_1', 'in_first_1',
          9.50, 'USD', now(), now() + interval '2 months', now()
        ) as res`,
      )
    ).rows[0].res;
    assert.equal(dupRenewal.duplicate, true);

    const newRenewal = (
      await db.query(
        `select public.record_subscription_renewal(
          'stripe', 'test', 'sub_test_1', 'cus_test_1', 'in_renew_2',
          7.99, 'USD', now() + interval '1 month', now() + interval '2 months', now()
        ) as res`,
      )
    ).rows[0].res;
    assert.equal(newRenewal.status, "paid");
    assert.equal(newRenewal.voucher_id, "in_renew_2");

    // 5. Sync cancel_at_period_end keeps subscription active until ends_at
    const synced = (
      await db.query(
        `select public.sync_provider_subscription_state(
          'stripe', 'sub_test_1', 'active', true, null, null
        ) as sub`,
      )
    ).rows[0].sub;
    assert.equal(synced.cancel_at_period_end, true);
    assert.equal(synced.auto_renew, false);
    assert.equal(synced.status, "active");

    // 6. Bolivia is now allowed in request_pro_sales_contact
    await db.query(
      "select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false)",
    );
    const salesId = (
      await db.query(
        "select public.request_pro_sales_contact($1, $2, 'Bolivia', 'Quiero pagar con QR local en Bolivia.') as id",
        [
          "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          "44444444-4444-4444-8444-444444444444",
        ],
      )
    ).rows[0].id;
    assert.ok(salesId);

    // 7. Overview exposes receipt_url, invoice_pdf_url, and can_refund
    const overview = (
      await db.query("select public.get_my_subscription_overview() as ov")
    ).rows[0].ov;
    const firstPayInOverview = overview.payments.find(
      (p) => p.id === monthlyPay.id,
    );
    assert.equal(
      firstPayInOverview.invoice_pdf_url,
      "https://pay.stripe.com/invoice/acct_test/pdf_1",
    );
    assert.equal(firstPayInOverview.can_refund, true);

    // 8. Refund evaluation within 7 days: 10% fee only, automatic mode
    const evalWithin7 = (
      await db.query(
        "select public.evaluate_subscription_refund($1, $2) as ev",
        [monthlyPay.id, "11111111-1111-4111-8111-111111111111"],
      )
    ).rows[0].ev;
    assert.equal(evalWithin7.eligible, true);
    assert.equal(Number(evalWithin7.fee_amount), 0.8);
    assert.equal(Number(evalWithin7.usage_deduction), 0);
    assert.equal(Number(evalWithin7.refund_amount), 7.19);
    assert.equal(evalWithin7.requires_admin_review, false);

    // 9. Complete automatic refund -> revokes Pro immediately & records refund
    const completedRefund = (
      await db.query(
        `select public.complete_subscription_refund(
          $1, $2, 're_test_1', 7.19, 0.80, 0, 0, 30, 'automatic', 'No era lo que esperaba'
        ) as res`,
        [monthlyPay.id, "11111111-1111-4111-8111-111111111111"],
      )
    ).rows[0].res;
    assert.equal(completedRefund.status, "completed");
    assert.equal(completedRefund.products_hidden, 4);

    const revokedSub = (
      await db.query("select status, billing_status, auto_renew from public.seller_subscriptions")
    ).rows[0];
    assert.equal(revokedSub.status, "cancelled");
    assert.equal(revokedSub.billing_status, "refunded");
    assert.equal(revokedSub.auto_renew, false);

    // 10. Second refund within 60 days after 10 days elapsed -> prorated usage + 10% fee + requires_admin_review
    await db.query(
      `update public.subscription_payments
       set paid_at = now() - interval '10 days',
           period_start = now() - interval '10 days',
           period_end = now() + interval '20 days'
       where id = $1`,
      [newRenewal.id],
    );
    const evalAfter7 = (
      await db.query(
        "select public.evaluate_subscription_refund($1, $2) as ev",
        [newRenewal.id, "11111111-1111-4111-8111-111111111111"],
      )
    ).rows[0].ev;
    assert.equal(evalAfter7.eligible, true);
    assert.equal(evalAfter7.days_elapsed, 10);
    assert.ok(Number(evalAfter7.usage_deduction) > 2.5);
    assert.equal(evalAfter7.requires_admin_review, true);

    const pendingRefund = (
      await db.query(
        "select public.create_pending_subscription_refund($1, $2, 'Segundo reembolso') as res",
        [newRenewal.id, "11111111-1111-4111-8111-111111111111"],
      )
    ).rows[0].res;
    assert.equal(pendingRefund.status, "pending_review");
    assert.equal(pendingRefund.frequent_refund_flag, true);

    // 11. Lifecycle email scanner: day +2 after failure, day 8 (2 days before grace ends), day 10 (expired)
    await db.query(
      `update public.seller_subscriptions
       set status = 'active',
           billing_status = 'past_due',
           ends_at = now() - interval '3 days',
           renewal_failed_at = now() - interval '3 days'`,
    );
    const day2Count = (
      await db.query("select public.enqueue_pro_renewal_reminder_emails() as n")
    ).rows[0].n;
    assert.equal(day2Count, 1);

    await db.query(
      `update public.seller_subscriptions
       set ends_at = now() - interval '9 days',
           renewal_failed_at = now() - interval '9 days'`,
    );
    const day8Count = (
      await db.query("select public.enqueue_pro_renewal_reminder_emails() as n")
    ).rows[0].n;
    assert.equal(day8Count, 1);

    await db.query(
      `update public.seller_subscriptions
       set ends_at = now() - interval '11 days',
           renewal_failed_at = now() - interval '11 days'`,
    );
    const day10Count = (
      await db.query("select public.enqueue_pro_renewal_reminder_emails() as n")
    ).rows[0].n;
    assert.equal(day10Count, 1);

    const queuedKinds = (
      await db.query(
        "select email_kind from public.pro_lifecycle_emails order by created_at asc",
      )
    ).rows.map((r) => r.email_kind);
    assert.deepEqual(queuedKinds, [
      "renewal_failed_day2",
      "grace_expiring_day8",
      "grace_expired_day10",
    ]);
  } finally {
    await db.close();
  }
});
