import { baseApi, withLatency } from '@/lib/api/baseApi';
import { mutateSystemSettings, systemSettings } from '@/lib/api/mockDb';
import type {
  DateTimeFormatSettings,
  GeneralSettings,
  StripeConfig,
  SystemSettings,
} from '@/types/domain';

/**
 * Settings surface: Azure AD tenants, Stripe config, email config, integration
 * health, general defaults. Stored as one composite `SystemSettings` doc — the
 * V2 prototype expects individual card updates but this is prototype-fidelity
 * only. Individual mutations are stubbed to updateSystemSettings for now.
 */

export interface AzureAdConfig {
  tenantId: string;
  clientId: string;
  redirectUri: string;
  authority: string;
  clientSecretConfigured: boolean;
}

export interface EmailConfig {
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

    updateStripeConfig: build.mutation<StripeConfig, Partial<StripeConfig>>({
      queryFn: (patch) => {
        const next = mutateSystemSettings((s) => ({
          ...s,
          stripe: { ...s.stripe, ...patch },
        }));
        return withLatency(next.stripe);
      },
      invalidatesTags: [{ type: 'Settings', id: 'DOC' }],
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

    triggerIntegrationSync: build.mutation<{ ok: true }, void>({
      queryFn: () => withLatency({ ok: true as const }),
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
  }),
});

export const {
  useGetSystemSettingsQuery,
  useUpdateStripeConfigMutation,
  useUpdateGeneralSettingsMutation,
  useTriggerIntegrationSyncMutation,
  useGetDateTimeFormatQuery,
  useUpdateDateTimeFormatMutation,
  useGetAzureAdConfigQuery,
  useGetEmailConfigQuery,
} = settingsApi;
