-- Approval is set per user. NULL: the user's quotations never need approval.
-- A number: quotations worth more than this (before VAT) need an admin's approval before printing or emailing.
-- Admins never need approval. Replaces the old all-or-nothing "requireApproval" setting.
ALTER TABLE users ADD COLUMN approval_limit REAL;
