const { AuthError, unauthenticated } = require('../auth/service');
const { loadAccess, forbidden } = require('../rbac/service');
const { moduleCode, canSeeMetadata } = require('./service');

function schemaUnavailable() {
  return new AuthError(503, 'hr_audit_unavailable', 'HR changes require the approved database audit and stamp contract.');
}

async function verifyHrAudit(client, relation) {
  const { rows } = await client.query(`
    SELECT t.tgname, t.tgtype, t.tgnargs, encode(t.tgargs,'hex') AS args, p.proname,
      n.nspname, t.tgqual IS NULL AS unconditional, t.tgenabled
    FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE t.tgrelid=$1::regclass AND NOT t.tgisinternal
  `, ['public.' + relation]);
  const compatible = (trigger) => trigger.nspname === 'public' && trigger.unconditional && trigger.tgenabled === 'O';
  const stamp = rows.find((trigger) => trigger.tgname === relation + '_biu_stamp');
  const writers = rows.filter((trigger) => ['trg_audit_log','log_audit_event'].includes(trigger.proname));
  const writer = writers[0];
  const key = relation === 'employee' ? 'empno\0' : 'empno\0jobcode\0effdate\0';
  if (!stamp || !compatible(stamp) || stamp.proname !== 'hr_profile_set_stamp' || stamp.tgtype !== 23 || stamp.tgnargs !== 0
      || writers.length !== 1 || !compatible(writer) || writer.tgname !== relation + '_aiu_audit'
      || ![21,29].includes(writer.tgtype)
      || (writer.proname === 'log_audit_event' ? writer.tgnargs !== 0 : writer.args !== Buffer.from(key).toString('hex'))) {
    throw schemaUnavailable();
  }
}

function checkStamp(stamp, action, actor) {
  const prefix = action + ' ' + actor + ' ';
  if (typeof stamp !== 'string' || !stamp.startsWith(prefix)
      || !/^\d{4}-\d{2}-\d{2} (0[1-9]|1[0-2]):[0-5]\d (AM|PM)$/.test(stamp.slice(prefix.length))) {
    throw schemaUnavailable();
  }
}

async function withHrAccess(pool, auth, { right, privileged = false }, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query('SET LOCAL search_path = pg_catalog, public');
    // Account status and grants share this lock with User Management writes.
    const actor = await client.query('SELECT 1 FROM public.app_user WHERE user_id=$1 FOR SHARE', [auth.user.user_id]);
    if (!actor.rowCount) throw unauthenticated();
    const access = await loadAccess(client, auth);
    if (!access.modules.has(moduleCode) || (privileged && !canSeeMetadata(access))
        || (right && !access.rights.has(right))) throw forbidden();
    const result = await operation(client, access);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

function withHrWrite(pool, auth, { relation, right, privileged }, operation) {
  return withHrAccess(pool, auth, { right, privileged }, async (client, access) => {
    await verifyHrAudit(client, relation);
    await client.query("SELECT set_config('app.username',$1,true)", [access.user.email]);
    return operation(client, access);
  });
}

module.exports = { withHrAccess, withHrWrite, checkStamp, schemaUnavailable };
