-- Payments recorded by hand (check, cash, Zelle, bank transfer...) keep a reference (check number,
-- confirmation code), an optional note and who recorded them. Stripe payments leave these empty.
alter table payments add column if not exists reference text;
alter table payments add column if not exists note text;
alter table payments add column if not exists recorded_by uuid references auth.users(id) on delete set null;
