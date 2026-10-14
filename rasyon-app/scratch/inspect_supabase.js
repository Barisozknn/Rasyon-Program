import { createClient } from '@supabase/supabase-js';

const url = 'https://oodaahoigqojwuoqsvgr.supabase.co';
const key = 'sb_publishable_E7rJH4iO9WCnJOMwctE4iA_azC_4-tg';

const supabase = createClient(url, key);

async function inspect() {
  // Let's test what tables exist or if user_settings has any constraints or issues
  const { data, error } = await supabase.from('user_settings').select('*');
  console.log('user_settings query:', { count: data?.length, error });
}

inspect();
