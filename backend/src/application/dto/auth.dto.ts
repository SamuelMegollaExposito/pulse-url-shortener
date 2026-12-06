import { z } from 'zod';

/**
 * Registration payload.
 *
 * @description bcrypt only considers the first 72 bytes of a password, hence the upper bound.
 */
export const registerSchema = z.object({
  email: z
    .email()
    .max(255)
    .transform((email) => email.toLowerCase()),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(8, 'Password must contain at least 8 characters').max(72),
});

/** Login payload. */
export const loginSchema = z.object({
  email: z
    .email()
    .max(255)
    .transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(72),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
