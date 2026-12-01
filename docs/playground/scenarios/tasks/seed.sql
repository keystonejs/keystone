INSERT INTO "Person" ("name") VALUES ('Alice'), ('Bob'), ('Carol');

INSERT INTO "Task" ("label", "priority", "isComplete", "assignedTo", "finishBy") VALUES
  ('Draft the workshop agenda', 'high', false,
    (SELECT "id" FROM "Person" WHERE "name" = 'Alice'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+1 day')),
  ('Review the slides', 'medium', false,
    (SELECT "id" FROM "Person" WHERE "name" = 'Bob'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+2 days')),
  ('Send calendar invites', 'high', false,
    (SELECT "id" FROM "Person" WHERE "name" = 'Carol'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+3 days')),
  ('Print handouts', 'low', false, NULL, NULL),
  ('Collect participant feedback', 'medium', false, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+7 days')),
  ('Book the meeting room', 'high', true, (SELECT "id" FROM "Person" WHERE "name" = 'Alice'), NULL),
  ('Test the projector', 'low', true, (SELECT "id" FROM "Person" WHERE "name" = 'Carol'), NULL);
