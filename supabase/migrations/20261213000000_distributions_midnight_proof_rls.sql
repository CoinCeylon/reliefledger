-- Allow authenticated organization members to attach Midnight proof references
-- when recording distributions for their own organization's campaigns.

DROP POLICY IF EXISTS "Members can update distributions of their organization's campaigns"
    ON public.distributions;

CREATE POLICY "Members can update distributions of their organization's campaigns"
    ON public.distributions
    FOR UPDATE
    USING (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    )
    WITH CHECK (
        campaign_id IN (
            SELECT id FROM public.campaigns
            WHERE organization_id IN (SELECT public.get_user_organizations())
        )
    );
