import { createClient, type SupabaseClient } from '@supabase/supabase-js'

function getRequiredEnvVar(
  value: string | undefined,
  name: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_PUBLISHABLE_KEY',
): string {
  if (!value || value.trim() === '') {
    throw new Error(
      `Missing required environment variable: ${name}. Please check your .env.local configuration.`,
    )
  }

  return value
}

const supabaseUrl = getRequiredEnvVar(
  import.meta.env.VITE_SUPABASE_URL,
  'VITE_SUPABASE_URL',
)
const supabasePublishableKey = getRequiredEnvVar(
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  'VITE_SUPABASE_PUBLISHABLE_KEY',
)

/** Reusable Supabase client initialized from public Vite environment variables. */
export const supabase: SupabaseClient = createClient(
  supabaseUrl,
  supabasePublishableKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
)
