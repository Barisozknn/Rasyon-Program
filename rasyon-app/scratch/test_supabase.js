import { createClient } from '@supabase/supabase-js';

const url = 'https://oodaahoigqojwuoqsvgr.supabase.co';
const key = 'sb_publishable_E7rJH4iO9WCnJOMwctE4iA_azC_4-tg';

const supabase = createClient(url, key);

async function test() {
  const { data, error } = await supabase.from('user_settings').select('*').limit(1);
  console.log('SELECT user_settings result:', { data, error });

  const { data: farmsData, error: farmsError } = await supabase.from('farms').select('*').limit(1);
  console.log('SELECT farms result:', { farmsData, farmsError });
}

test();
