import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'

/**
 * Creates a Supabase client for use on the server.
 *
 * @remarks
 * This function uses Next.js `cookies` to manage authentication tokens.
 *
 * @returns The Supabase client.
 */
export function createClient() {
  const cookieStorePromise = cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        async get(name: string) {
          const cookieStore = await cookieStorePromise
          return cookieStore.get(name)?.value ?? null
        },
        async set(name: string, value: string, options: CookieOptions) {
          const cookieStore = await cookieStorePromise
          cookieStore.set({ name, value, ...options })
        },
        async remove(name: string, options: CookieOptions) {
          const cookieStore = await cookieStorePromise
          cookieStore.set({ name, value: '', ...options })
        },
      },
    }
  )
}
