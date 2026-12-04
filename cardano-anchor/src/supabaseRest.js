// Tiny Supabase (PostgREST) helper using plain fetch, so the backend needs no
// extra libraries.
//
// Two ways of talking to the database:
//   * as the SIGNED-IN USER (their JWT)  -> Row Level Security applies. Used to
//     check that the person is really allowed to see the record they want anchored.
//   * as the SERVICE ROLE (secret key)   -> bypasses RLS. Used only to write the
//     anchor and to run public verification. This key never leaves this server.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value) => typeof value === 'string' && UUID_RE.test(value);

async function parse(response) {
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!response.ok) {
    const message = (body && body.message) || (typeof body === 'string' ? body : response.statusText);
    const error = new Error(`Supabase request failed (${response.status}): ${message}`);
    error.status = response.status;
    throw error;
  }
  return body;
}

export function createRest(cfg) {
  // Accept the URL with or without a trailing slash or an extra /rest/v1.
  const root = cfg.supabaseUrl.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
  const base = `${root}/rest/v1`;

  const asUser = (jwt) => ({
    apikey: cfg.supabaseAnonKey,
    Authorization: `Bearer ${jwt}`,
  });
  const asService = {
    apikey: cfg.supabaseServiceKey,
    Authorization: `Bearer ${cfg.supabaseServiceKey}`,
  };

  async function getRowById(table, id, headers) {
    if (!isUuid(id)) throw new Error('Invalid id.');
    const rows = await parse(
      await fetch(`${base}/${table}?id=eq.${id}&select=*`, { headers }),
    );
    return Array.isArray(rows) && rows.length ? rows[0] : null;
  }

  return {
    // RLS-protected read as the signed-in user.
    userGetRow: (table, id, jwt) => getRowById(table, id, asUser(jwt)),

    // Service-role reads / writes (server side only).
    serviceGetRow: (table, id) => getRowById(table, id, asService),

    async serviceFindAnchor(recordType, recordId) {
      if (!isUuid(recordId)) throw new Error('Invalid id.');
      const rows = await parse(
        await fetch(
          `${base}/chain_anchors?record_type=eq.${encodeURIComponent(recordType)}&record_id=eq.${recordId}&select=*`,
          { headers: asService },
        ),
      );
      return Array.isArray(rows) && rows.length ? rows[0] : null;
    },

    serviceGetAnchor: (anchorId) => getRowById('chain_anchors', anchorId, asService),

    async serviceRpc(name, args) {
      return parse(
        await fetch(`${base}/rpc/${name}`, {
          method: 'POST',
          headers: { ...asService, 'Content-Type': 'application/json' },
          body: JSON.stringify(args),
        }),
      );
    },
  };
}
