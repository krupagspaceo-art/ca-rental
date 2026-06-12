export const config = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api/v1',
  providerId: import.meta.env.VITE_PROVIDER_ID ?? '',
} as const;
