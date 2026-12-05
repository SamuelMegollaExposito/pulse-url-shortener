import { Prisma, PrismaClient } from '@prisma/client';

/**
 * Creates a Prisma client bound to the given connection string.
 *
 * @param databaseUrl - PostgreSQL connection string.
 * @returns A lazily-connecting Prisma client.
 */
export function createPrismaClient(databaseUrl: string): PrismaClient {
  return new PrismaClient({
    datasourceUrl: databaseUrl,
    log: [{ level: 'warn', emit: 'stdout' }],
  });
}

/**
 * Narrows an unknown error to a Prisma unique-constraint violation (`P2002`).
 *
 * @param error - Any thrown value.
 * @returns `true` when the error was caused by a unique index.
 */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
