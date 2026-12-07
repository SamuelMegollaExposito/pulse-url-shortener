import type { ShortUrl } from '../../domain/entities.js';
import { ConflictError, NotFoundError, ValidationError } from '../../domain/errors.js';
import type { CodeGenerator } from '../../domain/ports/code-generator.js';
import type { Page, ShortUrlRepository } from '../../domain/ports/short-url.repository.js';
import type { UrlCache } from '../../domain/ports/url-cache.js';
import { isReservedCode } from '../../shared/slug.js';
import type { CreateLinkInput, ListLinksQuery, UpdateLinkInput } from '../dto/link.dto.js';

/** Maximum attempts when a generated code collides with an existing custom slug. */
const MAX_GENERATION_ATTEMPTS = 5;

/**
 * Link management use cases (create, list, read, update, delete) for an authenticated owner.
 *
 * @description Every write invalidates the redirect cache entry of the affected code, so the
 * Cache-Aside copy can never serve a stale target, status or expiry.
 */
export class LinkService {
  private readonly publicHost: string;

  /**
   * @param links - Link persistence port.
   * @param codes - Generator for non-custom codes.
   * @param cache - Redirect cache to invalidate on writes.
   * @param publicBaseUrl - Origin that serves redirects (used to forbid self-referencing links).
   */
  constructor(
    private readonly links: ShortUrlRepository,
    private readonly codes: CodeGenerator,
    private readonly cache: UrlCache,
    publicBaseUrl: string,
  ) {
    this.publicHost = new URL(publicBaseUrl).host;
  }

  /**
   * Creates a link with either a custom slug or a generated Base62 code.
   *
   * @param userId - Owner.
   * @param input - Validated payload.
   * @returns The persisted link.
   * @throws {ValidationError} When the slug is reserved or the target points to this shortener.
   * @throws {ConflictError} When the custom slug is already taken.
   */
  async create(userId: string, input: CreateLinkInput): Promise<ShortUrl> {
    this.assertNotSelfReferencing(input.targetUrl);
    const base = {
      targetUrl: input.targetUrl,
      title: input.title && input.title.length > 0 ? input.title : null,
      expiresAt: input.expiresAt ?? null,
      userId,
    };

    let link: ShortUrl;
    if (input.customCode) {
      if (isReservedCode(input.customCode)) {
        throw new ValidationError(`"${input.customCode}" is a reserved path and cannot be used`);
      }
      link = await this.links.create({ ...base, code: input.customCode, isCustom: true });
    } else {
      link = await this.createWithGeneratedCode(base);
    }

    // A visitor may have hit this code while it did not exist yet (negative cache entry).
    await this.cache.invalidate(link.code);
    return link;
  }

  /**
   * @param userId - Owner.
   * @param query - Pagination and search options.
   * @returns One page of links, newest first.
   */
  list(userId: string, query: ListLinksQuery): Promise<Page<ShortUrl>> {
    return this.links.listByUser(userId, {
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      ...(query.search ? { search: query.search } : {}),
    });
  }

  /**
   * @param userId - Caller.
   * @param id - Link id.
   * @returns The link.
   * @throws {NotFoundError} When missing **or owned by someone else** (no existence oracle).
   */
  async get(userId: string, id: string): Promise<ShortUrl> {
    const link = await this.links.findById(id);
    if (!link || link.userId !== userId) {
      throw new NotFoundError('Link not found', 'LINK_NOT_FOUND');
    }
    return link;
  }

  /**
   * @param userId - Caller.
   * @param id - Link id.
   * @param input - Partial update.
   * @returns The updated link.
   * @throws {NotFoundError} When the caller does not own the link.
   */
  async update(userId: string, id: string, input: UpdateLinkInput): Promise<ShortUrl> {
    const existing = await this.get(userId, id);
    if (input.targetUrl) this.assertNotSelfReferencing(input.targetUrl);

    const updated = await this.links.update(existing.id, {
      ...(input.targetUrl !== undefined ? { targetUrl: input.targetUrl } : {}),
      ...(input.title !== undefined ? { title: input.title || null } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
    });
    await this.cache.invalidate(updated.code);
    return updated;
  }

  /**
   * @param userId - Caller.
   * @param id - Link id.
   * @throws {NotFoundError} When the caller does not own the link.
   */
  async delete(userId: string, id: string): Promise<void> {
    const existing = await this.get(userId, id);
    await this.links.delete(existing.id);
    await this.cache.invalidate(existing.code);
  }

  private async createWithGeneratedCode(
    base: Omit<Parameters<ShortUrlRepository['create']>[0], 'code' | 'isCustom'>,
  ): Promise<ShortUrl> {
    for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt += 1) {
      const code = await this.codes.generate();
      try {
        return await this.links.create({ ...base, code, isCustom: false });
      } catch (error) {
        // Only possible when a custom slug happens to equal the generated code: take the next one.
        if (!(error instanceof ConflictError) || attempt === MAX_GENERATION_ATTEMPTS) throw error;
      }
    }
    throw new Error('Unreachable: code generation loop exited without result');
  }

  private assertNotSelfReferencing(targetUrl: string): void {
    if (new URL(targetUrl).host === this.publicHost) {
      throw new ValidationError('Short links cannot point to the shortener itself');
    }
  }
}
