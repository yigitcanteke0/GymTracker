import { createClient } from '@/lib/supabase/server'
import { fetchTraining } from '@/lib/training'
import { ProgressClient } from './progress-client'

export const dynamic = 'force-dynamic'

export default async function ProgressPage() {
  const supabase = await createClient()
  return <ProgressClient data={await fetchTraining(supabase)} />
}
