const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!

export function thumbUrl(path: string | null): string | null {
  if (!path) return null
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`
}
