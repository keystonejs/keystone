INSERT INTO "Author" ("name") VALUES ('Alice'), ('Bob');
INSERT INTO "Post" ("title", "published", "author", "reviewer") VALUES
  ('Workshop notes', false, 1, 2),
  ('Welcome', true, 1, 2),
  ('Editor checklist', true, 2, 1);
