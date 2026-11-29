import { createClient } from '@supabase/supabase-js';

export const supabase = createClient("https://bcgzqbhnrldoqwtvxown.supabase.co", "sb_publishable_TEB-234kDqpGhaqDheOguw_CBUdy1lo", { auth: { storageKey: 'aureate-box-admin', flowType: 'pkce' } });
