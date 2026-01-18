-- Fix is_supplier() function to check for 'admin' role instead of 'supplier'

CREATE OR REPLACE FUNCTION is_supplier()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM profiles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  );
$$;
