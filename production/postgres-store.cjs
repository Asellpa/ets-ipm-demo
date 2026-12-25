const { AsyncLocalStorage } = require('node:async_hooks');
const { Pool } = require('pg');
const context = new AsyncLocalStorage();
const core = ['profiles', 'users', 'projects', 'tasks'];
// Private history is outside the domain snapshot and ordinary user exports.
const SECURITY_KIND = '__security_event';
const LOCK = 7351309;
function pool() {
  return new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    connectionTimeoutMillis: 5000,
    statement_timeout: 30000,
    application_name: 'ets-ipm',
  });
}
// Stored order of the records in a loaded snapshot, kept outside the domain data.
const storedPositions = new WeakMap();
async function load(client) {
  const meta = await client.query('SELECT data FROM ipm_meta WHERE id=true');
  if (!meta.rows.length)
    throw Error('Database is empty. Run the reviewed JSON import before starting.');
  const db = structuredClone(meta.rows[0].data),
    positions = new Map();
  for (const kind of core)
    db[kind] = (
      await client.query(`SELECT id,position,data FROM ipm_${kind} ORDER BY position`)
    ).rows.map((r) => {
      positions.set(kind + '\0' + r.id, r.position);
      return r.data;
    });
  db.projectWorkflows = Object.fromEntries(
    (await client.query('SELECT project_id,data FROM ipm_workflows')).rows.map((r) => [
      r.project_id,
      r.data,
    ]),
  );
  for (const row of (
    await client.query(
      'SELECT kind,id,position,data FROM ipm_collections WHERE kind<>$1 ORDER BY kind,position',
      [SECURITY_KIND],
    )
  ).rows) {
    positions.set(row.kind + '\0' + row.id, row.position);
    (db[row.kind] ||= []).push(row.data);
  }
  storedPositions.set(db, positions);
  return db;
}
function records(db) {
  if (Object.hasOwn(db, SECURITY_KIND))
    throw Error('Security history cannot be imported as domain data');
  const result = new Map();
  for (const kind of core)
    for (const [position, data] of (db[kind] || []).entries())
      result.set(kind + '\0' + data.id, { table: 'ipm_' + kind, key: data.id, position, data });
  for (const [key, data] of Object.entries(db.projectWorkflows || {}))
    result.set('workflow\0' + key, { table: 'ipm_workflows', key, data });
  for (const [kind, items] of Object.entries(db))
    if (Array.isArray(items) && !core.includes(kind))
      for (const [position, data] of items.entries()) {
        const key = String(data?.id ?? position),
          id = kind + '\0' + key;
        if (result.has(id)) throw Error('Duplicate record in ' + kind);
        result.set(id, { table: 'ipm_collections', kind, key, position, data });
      }
  return result;
}
/**
 * Give an ordered collection increasing positions while moving as few stored rows as possible.
 * Adding one record at either end must not rewrite the whole history.
 */
function arrange(keys, stored) {
  const old = keys.map((key) => stored.get(key)),
    tails = [],
    previous = [];
  // Longest increasing run of stored positions: these rows can stay where they are.
  for (let i = 0; i < old.length; i++) {
    if (old[i] === undefined) continue;
    let low = 0,
      high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (old[tails[middle]] < old[i]) low = middle + 1;
      else high = middle;
    }
    previous[i] = low ? tails[low - 1] : -1;
    tails[low] = i;
  }
  const kept = [];
  for (let i = tails.length ? tails.at(-1) : -1; i >= 0; i = previous[i]) kept.push(i);
  kept.reverse();
  const result = old.map(() => undefined);
  if (!kept.length) return result.map((_, i) => i);
  for (const i of kept) result[i] = old[i];
  for (let i = kept[0] - 1; i >= 0; i--) result[i] = result[i + 1] - 1;
  for (let k = 0; k < kept.length; k++) {
    const start = kept[k],
      end = kept[k + 1] ?? result.length;
    // No free numbers between two kept rows: renumber this collection once.
    if (end < result.length && old[end] - old[start] < end - start) return result.map((_, i) => i);
    for (let i = start + 1; i < end; i++) result[i] = result[i - 1] + 1;
  }
  return result;
}
/**
 * Persist the transaction's domain diff with parameterised values; dynamic table names come from the fixed application inventory.
 */
async function save(client, db, before = {}) {
  const next = records(db),
    previous = records(before),
    stored = storedPositions.get(db) || new Map(),
    collections = new Map();
  for (const [key, r] of next)
    if (r.position !== undefined) {
      const name = r.kind || r.table;
      if (!collections.has(name)) collections.set(name, []);
      collections.get(name).push(key);
    }
  for (const keys of collections.values())
    arrange(keys, stored).forEach((position, i) => (next.get(keys[i]).position = position));
  for (const [key, r] of previous)
    if (!next.has(key)) {
      if (r.table === 'ipm_workflows')
        await client.query('DELETE FROM ipm_workflows WHERE project_id=$1', [r.key]);
      else if (r.kind)
        await client.query('DELETE FROM ipm_collections WHERE kind=$1 AND id=$2', [r.kind, r.key]);
      else await client.query(`DELETE FROM ${r.table} WHERE id=$1`, [r.key]);
    }
  for (const [key, r] of next) {
    if (
      previous.has(key) &&
      r.position === stored.get(key) &&
      JSON.stringify(r.data) === JSON.stringify(previous.get(key).data)
    )
      continue;
    if (r.table === 'ipm_workflows')
      await client.query(
        'INSERT INTO ipm_workflows(project_id,data) VALUES($1,$2) ON CONFLICT(project_id) DO UPDATE SET data=excluded.data',
        [r.key, r.data],
      );
    else if (r.kind)
      await client.query(
        'INSERT INTO ipm_collections(kind,id,position,data) VALUES($1,$2,$3,$4) ON CONFLICT(kind,id) DO UPDATE SET position=excluded.position,data=excluded.data',
        [r.kind, r.key, r.position, JSON.stringify(r.data)],
      );
    else
      await client.query(
        `INSERT INTO ${r.table}(id,position,data) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET position=excluded.position,data=excluded.data`,
        [r.key, r.position, r.data],
      );
  }
  const meta = Object.fromEntries(
    Object.entries(db).filter(([k, v]) => !Array.isArray(v) && k !== 'projectWorkflows'),
  );
  // Empty collections need metadata so they survive a round trip.
  for (const [k, v] of Object.entries(db)) if (Array.isArray(v) && !core.includes(k)) meta[k] = [];
  await client.query(
    'INSERT INTO ipm_meta(id,data) VALUES(true,$1) ON CONFLICT(id) DO UPDATE SET data=excluded.data',
    [meta],
  );
}
/**
 * Expose the shared storage adapter. Each request loads and commits under a database advisory transaction lock.
 * This preserves whole-domain invariants for the pilot but serialises work and needs realistic load testing.
 */
function create() {
  const connection = pool();
  return {
    async check() {
      const r = await connection.query(
        'SELECT version FROM ipm_schema ORDER BY version DESC LIMIT 1',
      );
      if (r.rows[0]?.version !== 1)
        throw Error('Unsupported database schema; run reviewed migrations');
      if (!(await connection.query('SELECT 1 FROM ipm_meta WHERE id=true')).rowCount)
        throw Error('Database is empty; import reviewed records first');
    },
    async run(res, handler) {
      const client = await connection.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout='10s'");
        await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK]);
        const db = await load(client),
          before = structuredClone(db),
          security = (await client.query('SELECT data FROM ipm_security WHERE id=true')).rows[0]
            .data,
          old = JSON.stringify(security);
        await context.run({ db, security, client, dirty: false }, async () => {
          await handler();
          if (context.getStore().dirty && (res._pendingResponse?.code || 500) < 400)
            await save(client, db, before);
        });
        if (JSON.stringify(security) !== old)
          await client.query('UPDATE ipm_security SET data=$1 WHERE id=true', [security]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    read() {
      const c = context.getStore();
      if (!c) throw Error('Database context missing');
      return c.db;
    },
    write(db) {
      const c = context.getStore();
      if (!c || db !== c.db) throw Error('Database context mismatch');
      c.dirty = true;
    },
    async appendSecurityEvent(event) {
      const query = context.getStore()?.client || connection;
      await query.query('INSERT INTO ipm_collections(kind,id,position,data) VALUES($1,$2,0,$3)', [
        SECURITY_KIND,
        event.id,
        event,
      ]);
    },
    async listSecurityEvents(f) {
      const query = context.getStore()?.client || connection,
        args = [SECURITY_KIND],
        where = ['kind=$1'];
      const add = (sql, value) => {
        args.push(value);
        where.push(sql.replace('?', '$' + args.length));
      };
      if (f.cursor) {
        if (!/^pg:\d{13}-[a-f0-9-]{36}$/.test(f.cursor))
          throw Object.assign(Error('Invalid security-event cursor.'), { statusCode: 422 });
        add('id<?', f.cursor.slice(3));
      }
      if (f.type) add("data->>'type'=?", f.type);
      if (f.outcome) add("data->>'outcome'=?", f.outcome);
      if (f.from) add("data->>'ts'>=?", f.from);
      if (f.to) add("data->>'ts'<?", f.to);
      if (f.account)
        add(
          "position(? in lower(concat_ws(' ',data->'account'->>'id',data->'account'->>'username',data->'account'->>'userId',data->'previousAccount'->>'id',data->'previousAccount'->>'username',data->'previousAccount'->>'userId')))>0",
          f.account,
        );
      args.push(f.limit + 1);
      const rows = (
        await query.query(
          'SELECT id,data FROM ipm_collections WHERE ' +
            where.join(' AND ') +
            ' ORDER BY id DESC LIMIT $' +
            args.length,
          args,
        )
      ).rows;
      return {
        events: rows.slice(0, f.limit).map((r) => r.data),
        nextCursor: rows.length > f.limit ? 'pg:' + rows[f.limit - 1].id : null,
        damagedEntries: 0,
      };
    },
    close: () => connection.end(),
  };
}
function securityMap(name, fallback = new Map()) {
  return {
    get(k) {
      return (
        context.getStore()?.security[name]?.[k] ??
        (!context.getStore() ? fallback.get(k) : undefined)
      );
    },
    set(k, v) {
      const c = context.getStore();
      if (c) c.security[name][k] = v;
      else fallback.set(k, v);
      return this;
    },
    delete(k) {
      const c = context.getStore();
      if (c) delete c.security[name][k];
      else fallback.delete(k);
    },
    *[Symbol.iterator]() {
      const c = context.getStore();
      yield* c ? Object.entries(c.security[name]) : fallback.entries();
    },
  };
}
module.exports = { arrange, create, pool, load, save, LOCK, securityMap };
