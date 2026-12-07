-- Sequence feeding the short-code generator: Base62(Feistel(nextval(...))).
-- Lives outside the Prisma data model on purpose: it is consumed through raw SQL only.
CREATE SEQUENCE IF NOT EXISTS "short_url_code_seq" AS BIGINT START WITH 1 INCREMENT BY 1 NO CYCLE;
