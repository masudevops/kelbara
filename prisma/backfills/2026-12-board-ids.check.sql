-- Integrity checks for 2026-12-board-ids.sql. Every query returns one
-- number that must be 0. "pre" runs before the backfill (stop on any
-- inconsistency), "post" after it.

-- pre: cards in a different workspace than their board
select count(*) from cards c join boards b on b.id = c.board_id where c.organization_id <> b.organization_id;
-- pre: card types in a different workspace than their board
select count(*) from card_types t join boards b on b.id = t.board_id where t.organization_id <> b.organization_id;
-- pre: field definitions in a different workspace than their card type
select count(*) from custom_field_definitions d join card_types t on t.id = d.card_type_id where d.organization_id <> t.organization_id;
-- pre: comments rows in a different workspace than their card
select count(*) from comments x join cards c on c.id = x.card_id where x.organization_id <> c.organization_id;
-- pre: checklist_items rows in a different workspace than their card
select count(*) from checklist_items x join cards c on c.id = x.card_id where x.organization_id <> c.organization_id;
-- pre: attachments rows in a different workspace than their card
select count(*) from attachments x join cards c on c.id = x.card_id where x.organization_id <> c.organization_id;
-- pre: card_assignees rows in a different workspace than their card
select count(*) from card_assignees x join cards c on c.id = x.card_id where x.organization_id <> c.organization_id;
-- pre: custom_field_values rows in a different workspace than their card
select count(*) from custom_field_values x join cards c on c.id = x.card_id where x.organization_id <> c.organization_id;
-- pre: audit_logs rows in a different workspace than their card
select count(*) from audit_logs x join cards c on c.id = x.card_id where x.organization_id <> c.organization_id;
-- pre: notifications rows in a different workspace than their card
select count(*) from notifications x join cards c on c.id = x.card_id where x.organization_id <> c.organization_id;
-- pre: automation_runs rows in a different workspace than their card
select count(*) from automation_runs x join cards c on c.id = x.card_id where x.organization_id <> c.organization_id;
-- post: comments rows without board_id
select count(*) from comments x where x.board_id is null;
-- post: comments rows whose board_id differs from their card's
select count(*) from comments x join cards c on c.id = x.card_id where x.board_id is distinct from c.board_id;
-- post: checklist_items rows without board_id
select count(*) from checklist_items x where x.board_id is null;
-- post: checklist_items rows whose board_id differs from their card's
select count(*) from checklist_items x join cards c on c.id = x.card_id where x.board_id is distinct from c.board_id;
-- post: attachments rows without board_id
select count(*) from attachments x where x.board_id is null;
-- post: attachments rows whose board_id differs from their card's
select count(*) from attachments x join cards c on c.id = x.card_id where x.board_id is distinct from c.board_id;
-- post: card_assignees rows without board_id
select count(*) from card_assignees x where x.board_id is null;
-- post: card_assignees rows whose board_id differs from their card's
select count(*) from card_assignees x join cards c on c.id = x.card_id where x.board_id is distinct from c.board_id;
-- post: custom_field_values rows without board_id
select count(*) from custom_field_values x where x.board_id is null;
-- post: custom_field_values rows whose board_id differs from their card's
select count(*) from custom_field_values x join cards c on c.id = x.card_id where x.board_id is distinct from c.board_id;
-- post: card_labels rows without board_id
select count(*) from card_labels x where x.board_id is null;
-- post: card_labels rows whose board_id differs from their card's
select count(*) from card_labels x join cards c on c.id = x.card_id where x.board_id is distinct from c.board_id;
-- post: audit_logs rows without board_id
select count(*) from audit_logs x where x.card_id is not null and x.board_id is null;
-- post: audit_logs rows whose board_id differs from their card's
select count(*) from audit_logs x join cards c on c.id = x.card_id where x.board_id is distinct from c.board_id;
-- post: notifications rows without board_id
select count(*) from notifications x where x.card_id is not null and x.board_id is null;
-- post: notifications rows whose board_id differs from their card's
select count(*) from notifications x join cards c on c.id = x.card_id where x.board_id is distinct from c.board_id;
-- post: automation_runs rows without board_id
select count(*) from automation_runs x where x.board_id is null;
-- post: automation_runs rows whose board_id differs from their card's
select count(*) from automation_runs x join cards c on c.id = x.card_id where x.board_id is distinct from c.board_id;
-- post: field definitions without board_id
select count(*) from custom_field_definitions where board_id is null;
-- post: field definitions whose board_id differs from their card type's
select count(*) from custom_field_definitions d join card_types t on t.id = d.card_type_id where d.board_id is distinct from t.board_id;
