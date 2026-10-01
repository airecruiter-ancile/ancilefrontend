import { baseApi, withLatency } from '@/lib/api/baseApi';
import {
  addAzureAdTenant,
  mutateSystemSettings,
  systemSettings,
} from '@/lib/api/mockDb';
import type {
  AzureAdTenant,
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

interface AddTenantArgs {
  name: string;
  tenantId: string;
  domain: string;
}

const settingsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getSystemSettings: build.query<SystemSettings, void>({
      queryFn: () => withLatency(structuredClone(systemSettings)),
      providesTags: [{ type: 'Settings', id: 'DOC' }],
    }),

    addAzureAdTenant: build.mutation<AzureAdTenant, AddTenantArgs>({
      queryFn: ({ name, tenantId, domain }) => {
        const tenant: AzureAdTenant = {
          id: `AAD-${systemSettings.azureAdTenants.length + 1}`,
          name,
          tenantId,
          domain,
          status: 'active',
        };
        addAzureAdTenant(tenant);
        return withLatency(tenant);
      },
      invalidatesTags: [{ type: 'Settings', id: 'DOC' }],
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
  }),
});

export const {
  useGetSystemSettingsQuery,
  useAddAzureAdTenantMutation,
  useUpdateStripeConfigMutation,
  useUpdateGeneralSettingsMutation,
  useTriggerIntegrationSyncMutation,
  useGetDateTimeFormatQuery,
  useUpdateDateTimeFormatMutation,
} = settingsApi;
