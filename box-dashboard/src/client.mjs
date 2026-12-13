import { createClient } from '@supabase/supabase-js';

export const supabase = createClient("https://bcgzqbhnrldoqwtvxown.supabase.co", process.env.BOX_SUPABASE_PUBLISHABLE_KEY, { auth: { storageKey: 'aureate-box-admin', flowType: 'pkce' } });
