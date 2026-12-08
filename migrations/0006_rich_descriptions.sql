-- Quotations module · formatted line descriptions.
-- `description` stays the plain text (search, Excel, copy, orders). `description_html` holds the formatted version
-- (bold, italic, underline, highlight, colour; see shared/richtext.ts) and is empty when the line has no formatting.
ALTER TABLE q_lines ADD COLUMN description_html TEXT;
