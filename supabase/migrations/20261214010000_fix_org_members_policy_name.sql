-- Drop legacy recursive/self-join INSERT policy on organization_members by its exact name
DROP POLICY IF EXISTS "Owners and admins can add organization members" ON public.organization_members;
DROP POLICY IF EXISTS "Admins and owners can insert organization members" ON public.organization_members;

CREATE POLICY "Admins and owners can insert organization members"
    ON public.organization_members
    FOR INSERT
    TO authenticated
    WITH CHECK (public.is_org_admin(organization_id));
