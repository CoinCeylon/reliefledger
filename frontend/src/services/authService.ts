import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface UserSession {
  id: string;
  email: string;
  fullName?: string;
  initialOrgName?: string;
}

export interface UserOrganization {
  id: string;
  name: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: string;
}

export async function getCurrentSession(): Promise<{ user: UserSession | null; error: Error | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { user: null, error: null };
  }

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) {
      return { user: null, error: error ? new Error(error.message) : null };
    }

    const { user } = data.session;
    return {
      user: {
        id: user.id,
        email: user.email || '',
        fullName: user.user_metadata?.full_name || user.email?.split('@')[0],
        initialOrgName: user.user_metadata?.initial_org_name,
      },
      error: null,
    };
  } catch (err) {
    return { user: null, error: err as Error };
  }
}

export async function signInUser(email: string, password: string): Promise<{ user: UserSession | null; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { user: null, error: 'Supabase is not configured. Check environment variables.' };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      return { user: null, error: error.message };
    }
    if (!data.user) {
      return { user: null, error: 'Sign in succeeded but no user was returned.' };
    }

    return {
      user: {
        id: data.user.id,
        email: data.user.email || '',
        fullName: data.user.user_metadata?.full_name || data.user.email?.split('@')[0],
        initialOrgName: data.user.user_metadata?.initial_org_name,
      },
      error: null,
    };
  } catch (err) {
    return { user: null, error: (err as Error).message };
  }
}

export async function signUpUser(
  email: string,
  password: string,
  fullName: string,
  orgName?: string
): Promise<{ user: UserSession | null; error: string | null; requiresConfirmation?: boolean }> {
  if (!isSupabaseConfigured || !supabase) {
    return { user: null, error: 'Supabase is not configured. Check environment variables.' };
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          initial_org_name: orgName || 'Hope Relief Foundation',
        },
      },
    });

    if (error) {
      return { user: null, error: error.message };
    }

    if (!data.user) {
      return { user: null, error: 'Registration succeeded but no user was returned.' };
    }

    const sessionCreated = Boolean(data.session);

    return {
      user: {
        id: data.user.id,
        email: data.user.email || '',
        fullName,
      },
      error: null,
      requiresConfirmation: !sessionCreated,
    };
  } catch (err) {
    return { user: null, error: (err as Error).message };
  }
}

export async function signOutUser(): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { error: null };
  }

  try {
    const { error } = await supabase.auth.signOut();
    return { error: error ? error.message : null };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

export async function fetchUserOrganizations(): Promise<{ organizations: UserOrganization[]; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { organizations: [], error: null };
  }

  try {
    const { data: memberRows, error } = await supabase
      .from('organization_members')
      .select('organization_id, role, organizations(id, name, created_at)');

    if (error) {
      return { organizations: [], error: error.message };
    }

    if (!memberRows || memberRows.length === 0) {
      return { organizations: [], error: null };
    }

    const orgs: UserOrganization[] = memberRows
      .filter((row: any) => row.organizations)
      .map((row: any) => ({
        id: row.organizations.id,
        name: row.organizations.name,
        role: row.role as 'owner' | 'admin' | 'member',
        createdAt: row.organizations.created_at,
      }));

    return { organizations: orgs, error: null };
  } catch (err) {
    return { organizations: [], error: (err as Error).message };
  }
}

export async function createOrganization(
  name: string
): Promise<{ organization: UserOrganization | null; error: string | null }> {
  if (!isSupabaseConfigured || !supabase) {
    return { organization: null, error: 'Supabase is not configured.' };
  }

  try {
    // Attempt RPC first if procedure is deployed
    const { data: rpcData, error: rpcError } = await supabase.rpc('create_organization_with_owner', {
      p_name: name,
    });

    if (!rpcError && rpcData) {
      return {
        organization: {
          id: rpcData.id,
          name: rpcData.name,
          role: 'owner',
          createdAt: rpcData.created_at,
        },
        error: null,
      };
    }

    // Direct table fallback
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData?.session?.user?.id;
    if (!userId) {
      return { organization: null, error: 'Authentication required to create an organization.' };
    }

    const { data: org, error: orgError } = await supabase
      .from('organizations')
      .insert({ name, created_by: userId })
      .select()
      .single();

    if (orgError) {
      return { organization: null, error: orgError.message };
    }

    const { error: memberError } = await supabase
      .from('organization_members')
      .insert({
        organization_id: org.id,
        user_id: userId,
        role: 'owner',
      });

    if (memberError) {
      console.warn('Membership insert warning:', memberError);
    }

    return {
      organization: {
        id: org.id,
        name: org.name,
        role: 'owner',
        createdAt: org.created_at,
      },
      error: null,
    };
  } catch (err) {
    return { organization: null, error: (err as Error).message };
  }
}
