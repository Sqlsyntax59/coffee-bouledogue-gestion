-- 0018: Storage policies for product-images bucket

-- Supplier can upload images
CREATE POLICY "supplier_upload_product_images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'product-images'
  AND EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'admin')
);

-- Supplier can update (overwrite) images
CREATE POLICY "supplier_update_product_images"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'product-images'
  AND EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'admin')
);

-- Supplier can delete images
CREATE POLICY "supplier_delete_product_images"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'product-images'
  AND EXISTS (SELECT 1 FROM profiles WHERE user_id = auth.uid() AND role = 'admin')
);

-- Public read (bucket is public)
CREATE POLICY "public_read_product_images"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'product-images');
