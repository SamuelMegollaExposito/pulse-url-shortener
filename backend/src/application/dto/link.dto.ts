import { z } from 'zod';
import { CUSTOM_CODE_PATTERN } from '../../shared/slug.js';

/** Absolute `http(s)` URL, at most 2048 characters (de-facto browser limit). */
const targetUrl = z
  .url({ protocol: /^https?$/, error: 'targetUrl must be an absolute http(s) URL' })
  .max(2048);

const futureDate = z.coerce
  .date()
  .refine((date) => date.getTime() > Date.now(), 'expiresAt must be in the future');

/** `POST /api/v1/links` payload. */
export const createLinkSchema = z.object({
  targetUrl,
  customCode: z
    .string()
    .regex(CUSTOM_CODE_PATTERN, 'customCode must be 3-32 characters: letters, digits, "-" or "_"')
    .optional(),
  title: z.string().trim().max(200).optional(),
  expiresAt: futureDate.optional(),
});

/** `PATCH /api/v1/links/:id` payload — at least one field is required. */
export const updateLinkSchema = z
  .object({
    targetUrl: targetUrl.optional(),
    title: z.string().trim().max(200).nullable().optional(),
    isActive: z.boolean().optional(),
    expiresAt: futureDate.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'At least one field must be provided');

/** `GET /api/v1/links` query string. */
export const listLinksQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
});

/** Route params containing a link id. */
export const linkIdParamsSchema = z.object({
  id: z.uuid(),
});

export type CreateLinkInput = z.infer<typeof createLinkSchema>;
export type UpdateLinkInput = z.infer<typeof updateLinkSchema>;
export type ListLinksQuery = z.infer<typeof listLinksQuerySchema>;
