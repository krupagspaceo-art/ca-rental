export enum BookingStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum OtpState {
  ISSUED = 'ISSUED',
  DELIVERED = 'DELIVERED',
  CONSUMED = 'CONSUMED',
  EXPIRED = 'EXPIRED',
  REGENERATED = 'REGENERATED',
}

export enum RentalPlan {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  LONG_TERM = 'LONG_TERM',
}

export enum ErrorCode {
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_CREDENTIALS = 'INVALID_CREDENTIALS',
  INVALID_TOKEN = 'INVALID_TOKEN',
  EMAIL_ALREADY_REGISTERED = 'EMAIL_ALREADY_REGISTERED',
  USER_NOT_FOUND = 'USER_NOT_FOUND',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
}

export interface Money {
  amount: number; // integer minor units
  currency: string; // ISO 4217
}

export type UserType = 'staff' | 'customer';
export type StaffRole = 'owner' | 'admin' | 'staff';

export interface ApiError {
  error: { code: ErrorCode; message: string; details?: unknown };
}
export interface ApiData<T> {
  data: T;
}
