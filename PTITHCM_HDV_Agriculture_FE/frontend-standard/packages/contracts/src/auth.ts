import { z } from 'zod';
export const roleSchema = z.enum(['FARMER', 'TRADER', 'ADMIN']);
export type Role = z.infer<typeof roleSchema>;
export const tokenPairSchema = z.object({
  accountId: z.uuid(),
  role: roleSchema,
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().positive(),
});
export type TokenPair = z.infer<typeof tokenPairSchema>;
export interface LoginRequest {
  username: string;
  password: string;
}
export type VerificationChannel = 'EMAIL' | 'SMS';
export interface RegisterRequest {
  username?: string;
  email?: string;
  phone?: string;
  verificationChannel?: VerificationChannel;
  password: string;
  role: 'FARMER' | 'TRADER';
  profile: { fullName?: string; businessName?: string; phone?: string };
}
export interface RegisterResponse {
  accountId: string;
  verificationEmailStatus: 'SENT' | 'FAILED';
  verificationStatus?: 'SENT' | 'FAILED';
  verificationChannel?: VerificationChannel;
  verificationDestination?: string;
}
export type Session = { accountId: string; role: Role; tokens: TokenPair | null; isDemo: boolean };
