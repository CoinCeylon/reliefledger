// Minimal Supabase (PostgREST) helper with plain fetch.
//  - asUser:    the signed-in person's token  -> Row Level Security applies
//  - asService: the secret service-role key   -> server side only, never sent to the browser
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function parse(response: Response): Promise<any> {
  const text = await response.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!response.ok) {
    const message = (body && body.message) || (typeof body === 'string' ? body : response.statusText);
    throw new HttpError(response.status, `Supabase request failed (${response.status}): ${message}`);
  }
  return body;
}

export type SupabaseConfig = { url: string; anonKey: string; serviceKey: string };

export function createRest(cfg: SupabaseConfig) {
  const root = cfg.url.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
  const base = `${root}/rest/v1`;
  const asUser = (jwt: string) => ({ apikey: cfg.anonKey, Authorization: `Bearer ${jwt}` });
  const asService = { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` };
  const json = { 'Content-Type': 'application/json' };

  return {
    async serviceGetCampaign(id: string) {
      const rows = await parse(await fetch(`${base}/campaigns?id=eq.${id}&select=id,organization_id,is_published`, { headers: asService }));
      return Array.isArray(rows) && rows.length ? rows[0] : null;
    },
    // Is the signed-in user a member of this organisation? (runs the DB's own is_org_member under their token)
    async userIsOrgMember(orgId: string, jwt: string): Promise<boolean> {
      const result = await parse(
        await fetch(`${base}/rpc/is_org_member`, {
          method: 'POST',
          headers: { ...asUser(jwt), ...json },
          body: JSON.stringify({ p_org_id: orgId }),
        }),
      );
      return result === true;
    },
    async serviceInsert(table: string, row: object) {
      const rows = await parse(
        await fetch(`${base}/${table}`, {
          method: 'POST',
          headers: { ...asService, ...json, Prefer: 'return=representation' },
          body: JSON.stringify(row),
        }),
      );
      return rows[0];
    },
    async servicePatch(table: string, id: string, patch: object) {
      await parse(
        await fetch(`${base}/${table}?id=eq.${id}`, {
          method: 'PATCH',
          headers: { ...asService, ...json },
          body: JSON.stringify(patch),
        }),
      );
    },
  };
}
