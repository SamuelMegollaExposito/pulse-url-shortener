import type { PrismaClient } from '@prisma/client';
import type { User } from '../../domain/entities.js';
import { ConflictError } from '../../domain/errors.js';
import type { CreateUserData, UserRepository } from '../../domain/ports/user.repository.js';
import { isUniqueViolation } from '../db/prisma-client.js';

/**
 * Prisma/PostgreSQL implementation of {@link UserRepository}.
 */
export class PrismaUserRepository implements UserRepository {
  /**
   * @param prisma - Shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /** @inheritdoc */
  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  /** @inheritdoc */
  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  /** @inheritdoc */
  async create(data: CreateUserData): Promise<User> {
    try {
      return await this.prisma.user.create({ data });
    } catch (error) {
      // Race condition between the existence check and the insert.
      if (isUniqueViolation(error)) {
        throw new ConflictError('An account with this e-mail already exists', 'EMAIL_TAKEN');
      }
      throw error;
    }
  }
}
