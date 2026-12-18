import { baseApi } from '@/lib/api/baseApi';
import type { DateTimeFormatSettings, DisplaySettings, GeneralSettings } from '@/types/domain';

/**
 * Settings surface. The integration cards (Azure AD, Stripe, Email, ATS &
 * Funnel) are real backend endpoints: values are stored in the database
 * (copied from the server .env file the first time) and saving updates them live. Secrets
 * are write-only — the API only returns them masked (prefix + last 4). General
 * settings and the date/time format live in the system settings row.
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

/** One saved Stripe key set (live, or test / sandbox) — secrets masked. */
export interface StripeProfileView {
  publishableKey: string;
  publishableKeyMasked: string;
  secretKeyMasked: string;
  webhookSecretMasked: string | null;
  updatedAt: string;
  updatedBy: string | null;
  /** These are the keys BM is using now. */
  active: boolean;
}

export interface StripeSettingsView extends IntegrationSource {
  mode: 'live' | 'test';
  /** Both saved key sets; absent from an older API. */
  profiles?: { live: StripeProfileView | null; test: StripeProfileView | null };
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

/** SERVER_ERRORS: 5xx and failed background work only. ALL_ERRORS: refused requests (4xx) too. */
export type ErrorAlertLevel = 'SERVER_ERRORS' | 'ALL_ERRORS';

export interface UpdateErrorAlertInput {
  enabled: boolean;
  level: ErrorAlertLevel;
  to: string;
  cc: string[];
}

/** Settings → Error Alert Emails: who gets an email for each Error Log entry. */
export interface ErrorAlertSettings extends UpdateErrorAlertInput {
  updatedBy: string | null;
  updatedAt: string | null;
}

const settingsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    // Real backend: the general fields of the singleton system settings row
    // (same GET/PATCH `settings` as the date/time format below). Only these
    // four fields are picked out and sent — the DTO is whitelist-strict.
    getGeneralSettings: build.query<GeneralSettings, void>({
      query: () => 'settings',
      transformResponse: (raw: GeneralSettings & { id: string }): GeneralSettings => ({
        defaultCurrency: raw.defaultCurrency,
        abandonedOnboardingAlertHours: raw.abandonedOnboardingAlertHours,
        auditLogRetentionYears: raw.auditLogRetentionYears,
        usageAlertThresholdPct: raw.usageAlertThresholdPct,
      }),
      providesTags: [{ type: 'Settings', id: 'GENERAL' }],
    }),

    updateGeneralSettings: build.mutation<unknown, GeneralSettings>({
      query: (general) => ({
        url: 'settings',
        method: 'PATCH',
        body: {
          defaultCurrency: general.defaultCurrency,
          abandonedOnboardingAlertHours: general.abandonedOnboardingAlertHours,
          auditLogRetentionYears: general.auditLogRetentionYears,
          usageAlertThresholdPct: general.usageAlertThresholdPct,
        },
      }),
      invalidatesTags: [{ type: 'Settings', id: 'GENERAL' }],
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
      invalidatesTags: [
        { type: 'Settings', id: 'DATETIME' },
        { type: 'Settings', id: 'DISPLAY' },
      ],
    }),

    // What every staff screen renders with (AppShell, Sidebar): the date/time
    // format and whether the Queue Log is shown. Its own endpoint because
    // GET settings needs settings:view, and every signed-in user needs this.
    getDisplaySettings: build.query<DisplaySettings, void>({
      query: () => 'settings/display',
      providesTags: [{ type: 'Settings', id: 'DISPLAY' }],
    }),

    // Settings → "Show Queue Log": hides/shows the page for every staff member.
    updateQueueLogVisibility: build.mutation<unknown, boolean>({
      query: (showQueueLog) => ({ url: 'settings', method: 'PATCH', body: { showQueueLog } }),
      invalidatesTags: [{ type: 'Settings', id: 'DISPLAY' }],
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

    // Which saved key set BM uses. Everything Stripe-backed follows the key's
    // mode (lists, packages, webhooks), so those are refetched too.
    switchStripeMode: build.mutation<StripeSettingsView, { mode: 'live' | 'test' }>({
      query: (body) => ({ url: 'settings/stripe/mode', method: 'POST', body }),
      invalidatesTags: [
        { type: 'Settings', id: 'STRIPE' },
        { type: 'Settings', id: 'STRIPE_WEBHOOKS' },
        { type: 'Subscription', id: 'LIST' },
        { type: 'Package', id: 'LIST' },
        { type: 'Package', id: 'STRIPE_STATUS' },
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

    getErrorAlertSettings: build.query<ErrorAlertSettings, void>({
      query: () => 'settings/error-alerts',
      providesTags: [{ type: 'Settings', id: 'ERROR_ALERTS' }],
    }),

    updateErrorAlertSettings: build.mutation<ErrorAlertSettings, UpdateErrorAlertInput>({
      query: (body) => ({ url: 'settings/error-alerts', method: 'PUT', body }),
      invalidatesTags: [{ type: 'Settings', id: 'ERROR_ALERTS' }],
    }),

    // Sent to the saved To/CC, even while alerts are off; 400 when SMTP fails.
    sendTestErrorAlert: build.mutation<{ to: string; cc: string[] }, void>({
      query: () => ({ url: 'settings/error-alerts/test', method: 'POST' }),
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
  useGetGeneralSettingsQuery,
  useUpdateGeneralSettingsMutation,
  useGetDateTimeFormatQuery,
  useUpdateDateTimeFormatMutation,
  useGetDisplaySettingsQuery,
  useUpdateQueueLogVisibilityMutation,
  useGetAzureAdConfigQuery,
  useGetEmailConfigQuery,
  useGetStripeSettingsQuery,
  useGetAtsFunnelSettingsQuery,
  useUpdateAzureAdSettingsMutation,
  useUpdateStripeSettingsMutation,
  useSwitchStripeModeMutation,
  useUpdateEmailSettingsMutation,
  useUpdateAtsFunnelSettingsMutation,
  useResetIntegrationSettingsMutation,
  useGetErrorAlertSettingsQuery,
  useUpdateErrorAlertSettingsMutation,
  useSendTestErrorAlertMutation,
} = settingsApi;
