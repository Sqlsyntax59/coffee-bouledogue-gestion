-- 0017: Add thumbnail support to products
ALTER TABLE products ADD COLUMN IF NOT EXISTS thumbnail_path TEXT;

-- Storage bucket + policies are created via Supabase Dashboard or CLI:
-- Bucket: product-images (public)
-- See docs/admin-guide.md for setup instructions
