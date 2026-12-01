import { createClient } from '@supabase/supabase-js'

// Replace with your actual credentials (or load them from a .env file)
const supabaseUrl = 'https://xjhbfwdikzbxzpthvcjs.supabase.co/rest/v1/'
const supabaseKey = 'sb_publishable_IwmOEvsKv0QUySjTAv8w4A_WBoYKyEh'

export const supabase = createClient(supabaseUrl, supabaseKey)
