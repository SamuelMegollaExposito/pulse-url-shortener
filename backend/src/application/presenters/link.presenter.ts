import { linkStatus, type LinkStatus, type ShortUrl } from '../../domain/entities.js';

/** Link representation returned by the REST API. */
export interface LinkResponse {
  id: string;
  code: string;
  shortUrl: string;
  targetUrl: string;
  title: string | null;
  isCustom: boolean;
  isActive: boolean;
  status: LinkStatus;
  expiresAt: Date | null;
  clickCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Maps a {@link ShortUrl} entity to its API representation.
 *
 * @param link - Domain entity.
 * @param publicBaseUrl - Origin that serves redirects (e.g. `https://pul.se`).
 * @returns The response DTO, including the absolute short URL and the derived status.
 */
export function presentLink(link: ShortUrl, publicBaseUrl: string): LinkResponse {
  return {
    id: link.id,
    code: link.code,
    shortUrl: `${publicBaseUrl.replace(/\/+$/, '')}/${link.code}`,
    targetUrl: link.targetUrl,
    title: link.title,
    isCustom: link.isCustom,
    isActive: link.isActive,
    status: linkStatus(link),
    expiresAt: link.expiresAt,
    clickCount: link.clickCount,
    createdAt: link.createdAt,
    updatedAt: link.updatedAt,
  };
}
