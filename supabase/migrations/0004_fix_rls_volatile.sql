-- Fix RLS helpers: STABLE → VOLATILE
-- auth.uid() nécessite VOLATILE

CREATE OR REPLACE FUNCTION is_supplier()
RETURNS BOOLEAN
LANGUAGE SQL
SECURITY DEFINER
VOLATILE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM profiles
    WHERE user_id = auth.uid()
      AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION my_retailer_id()
RETURNS UUID
LANGUAGE SQL
SECURITY DEFINER
VOLATILE
AS $$
  SELECT retailer_id
  FROM profiles
  WHERE user_id = auth.uid()
    AND role = 'retailer'
  LIMIT 1;
$$;
