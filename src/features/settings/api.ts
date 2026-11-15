import { baseApi, withLatency } from '@/lib/api/baseApi';
import { mutateSystemSettings, systemSettings } from '@/lib/api/mockDb';
import type { DateTimeFormatSettings, GeneralSettings, SystemSettings } from '@/types/domain';

/**
 * Settings surface. The integration cards (Azure AD, Stripe, Email, ATS &
 * Funnel) are real backend endpoints: values come from the server .env file
 * unless they were saved from Settings, which then override it live. Secrets
 * are write-only — the API only returns them masked (prefix + last 4). General
 * defaults are still the mock `SystemSettings` doc.
 */

export type IntegrationGroup = 'AZURE_AD' | 'STRIPE' | 'SMTP' | 'ATS_FUNNEL';

export interface IntegrationSource {
  /** 'settings' = saved from this page (overrides .env); 'environment' = .env. */
  source: 'settings' | 'environment';
  updatedAt: string | null;
}

export interface AzureAdConfig extends IntegrationSource {
  tenantId: string;
  clientId: string;
  redirectUri: string;
  authority: string;
  clientSecretConfigured: boolean;
  /** `••••x7Qa` — last 4 characters only; null when not set. */
  clientSecretMasked: string | null;
}

export interface StripeSettingsView extends IntegrationSource {
  mode: 'live' | 'test';
  /** Full value — prefills the Update dialog. Display `publishableKeyMasked`. */
  publishableKey: string;
  publishableKeyMasked: string;
  secretKeyMasked: string;
  webhookSecretConfigured: boolean;
  /** `whsec_••••AbCd`; null when not set. */
  webhookSecretMasked: string | null;
}

export interface AtsFunnelSettingsView extends IntegrationSource {
  ats: { enabled: boolean; url: string; apiKeyConfigured: boolean };
  funnel: { enabled: boolean; url: string | null; secretConfigured: boolean };
}

/** Secret fields: leave empty ('') to keep the current value. */
export interface UpdateAzureAdInput {
  tenantId: string;
  clientId: string;
  redirectUri: string;
  clientSecret: string;
}

export interface UpdateStripeInput {
  publishableKey: string;
  secretKey: string;
  webhookSecret: string;
}

export interface UpdateEmailInput {
  host: string;
  port: number;
  secure: boolean;
  fromName: string;
  fromAddress: string;
  username: string;
  password: string;
}

export interface UpdateAtsFunnelInput {
  atsEnabled: boolean;
  atsUrl: string;
  atsApiKey: string;
  funnelEnabled: boolean;
  funnelUrl: string;
  funnelSecret: string;
}

export interface EmailConfig extends IntegrationSource {
  /** False when SMTP_HOST is unset — emails are skipped, not sent. */
  configured: boolean;
  host: string | null;
  port: number;
  /** True = implicit TLS; false = STARTTLS. */
  secure: boolean;
  fromName: string | null;
  fromAddress: string;
  username: string | null;
  passwordConfigured: boolean;
}

const settingsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getSystemSettings: build.query<SystemSettings, void>({
      queryFn: () => withLatency(structuredClone(systemSettings)),
      providesTags: [{ type: 'Settings', id: 'DOC' }],
    }),

    updateGeneralSettings: build.mutation<
      GeneralSettings,
      Partial<GeneralSettings>
    >({
      queryFn: (patch) => {
        const next = mutateSystemSettings((s) => ({
          ...s,
          general: { ...s.general, ...patch },
        }));
        return withLatency(next.general);
      },
      invalidatesTags: [{ type: 'Settings', id: 'DOC' }],
    }),

    // Real backend (ancilebackend/src/modules/settings), unlike every other
    // endpoint above which is still mock-backed — kept as a separate
    // endpoint pair rather than folded into getSystemSettings/
    // updateGeneralSettings so the one real field doesn't get conflated
    // with the rest of the still-mocked settings doc. The backend's GET
    // returns the full row (id/dateFormat/timeFormat/createdAt/updatedAt);
    // transformResponse strips it down to exactly DateTimeFormatSettings so
    // a later "just resend what the query gave me" PATCH (see
    // SettingsPage.tsx's handleSaveDateTimeFormat) can never accidentally
    // smuggle those extra fields into a request body the backend's strict
    // whitelist DTO rejects.
    getDateTimeFormat: build.query<DateTimeFormatSettings, void>({
      query: () => 'settings',
      transformResponse: (raw: DateTimeFormatSettings & { id: string }): DateTimeFormatSettings => ({
        dateFormat: raw.dateFormat,
        timeFormat: raw.timeFormat,
      }),
      providesTags: [{ type: 'Settings', id: 'DATETIME' }],
    }),

    updateDateTimeFormat: build.mutation<DateTimeFormatSettings, Partial<DateTimeFormatSettings>>({
      query: (body) => ({ url: 'settings', method: 'PATCH', body }),
      invalidatesTags: [{ type: 'Settings', id: 'DATETIME' }],
    }),

    // Real backend: the one Azure AD tenant/app registration staff SSO uses,
    // read-only from env (single-org setup). Never includes the secret.
    getAzureAdConfig: build.query<AzureAdConfig, void>({
      query: () => 'settings/azure-ad',
      providesTags: [{ type: 'Settings', id: 'AZURE_AD' }],
    }),

    // Real backend: the SMTP account notification emails go out through,
    // read-only from env. Never includes the password.
    getEmailConfig: build.query<EmailConfig, void>({
      query: () => 'settings/email',
      providesTags: [{ type: 'Settings', id: 'EMAIL' }],
    }),

    getStripeSettings: build.query<StripeSettingsView, void>({
      query: () => 'settings/stripe',
      providesTags: [{ type: 'Settings', id: 'STRIPE' }],
    }),

    getAtsFunnelSettings: build.query<AtsFunnelSettingsView, void>({
      query: () => 'settings/ats-funnel',
      providesTags: [{ type: 'Settings', id: 'ATS_FUNNEL' }],
    }),

    // Each save is tested against the real service server-side first and
    // comes back 400 with a readable message if it doesn't work.
    updateAzureAdSettings: build.mutation<AzureAdConfig, UpdateAzureAdInput>({
      query: (body) => ({ url: 'settings/azure-ad', method: 'PUT', body }),
      invalidatesTags: [{ type: 'Settings', id: 'AZURE_AD' }],
    }),

    updateStripeSettings: build.mutation<StripeSettingsView, UpdateStripeInput>({
      query: (body) => ({ url: 'settings/stripe', method: 'PUT', body }),
      // New keys can mean a different Stripe account — its webhook list too.
      invalidatesTags: [
        { type: 'Settings', id: 'STRIPE' },
        { type: 'Settings', id: 'STRIPE_WEBHOOKS' },
      ],
    }),

    updateEmailSettings: build.mutation<EmailConfig, UpdateEmailInput>({
      query: (body) => ({ url: 'settings/email', method: 'PUT', body }),
      invalidatesTags: [{ type: 'Settings', id: 'EMAIL' }],
    }),

    updateAtsFunnelSettings: build.mutation<AtsFunnelSettingsView, UpdateAtsFunnelInput>({
      query: (body) => ({ url: 'settings/ats-funnel', method: 'PUT', body }),
      invalidatesTags: [{ type: 'Settings', id: 'ATS_FUNNEL' }],
    }),

    resetIntegrationSettings: build.mutation<void, IntegrationGroup>({
      query: (group) => ({ url: `settings/integrations/${group}`, method: 'DELETE' }),
      invalidatesTags: (_r, _e, group) => [
        { type: 'Settings', id: group === 'SMTP' ? 'EMAIL' : group },
        ...(group === 'STRIPE' ? [{ type: 'Settings' as const, id: 'STRIPE_WEBHOOKS' }] : []),
      ],
    }),
  }),
});

export const {
  useGetSystemSettingsQuery,
  useUpdateGeneralSettingsMutation,
  useGetDateTimeFormatQuery,
  useUpdateDateTimeFormatMutation,
  useGetAzureAdConfigQuery,
  useGetEmailConfigQuery,
  useGetStripeSettingsQuery,
  useGetAtsFunnelSettingsQuery,
  useUpdateAzureAdSettingsMutation,
  useUpdateStripeSettingsMutation,
  useUpdateEmailSettingsMutation,
  useUpdateAtsFunnelSettingsMutation,
  useResetIntegrationSettingsMutation,
} = settingsApi;
