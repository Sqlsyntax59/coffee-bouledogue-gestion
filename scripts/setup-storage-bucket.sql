-- Execute this in Supabase SQL Editor (Dashboard > SQL Editor)
-- Creates the product-images public bucket and storage policies

-- 1. Create public bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('product-images', 'product-images', true)
ON CONFLICT (id) DO NOTHING;

-- 2. Supplier can upload (INSERT) images
CREATE POLICY "supplier_upload_product_images"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'product-images'
  AND EXISTS (
    SELECT 1 FROM profiles
    WHERE user_id = auth.uid() AND role = 'admin'
  )
);

-- 3. Supplier can update (overwrite) images
CREATE POLICY "supplier_update_product_images"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'product-images'
  AND EXISTS (
    SELECT 1 FROM profiles
    WHERE user_id = auth.uid() AND role = 'admin'
  )
);

-- 4. Supplier can delete images
CREATE POLICY "supplier_delete_product_images"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'product-images'
  AND EXISTS (
    SELECT 1 FROM profiles
    WHERE user_id = auth.uid() AND role = 'admin'
  )
);

-- 5. Anyone can read (public bucket)
CREATE POLICY "public_read_product_images"
ON storage.objects
FOR SELECT
TO public
USING (bucket_id = 'product-images');
