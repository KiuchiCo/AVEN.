-- Subscriptions can be billed monthly or yearly. Existing subscriptions are all monthly.
ALTER TABLE "subscriptions" ADD COLUMN "billingInterval" VARCHAR(10) NOT NULL DEFAULT 'month';
