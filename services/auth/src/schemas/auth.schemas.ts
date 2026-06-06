import { z } from 'zod';

export const registerSchema = z.object({
  providerId: z.string().uuid(),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['customer', 'staff']),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
});

export const loginSchema = z.object({
  providerId: z.string().uuid(),
  email: z.string().email(),
  password: z.string().min(1),
});

export const refreshSchema = z.object({ refreshToken: z.string().min(1) });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
