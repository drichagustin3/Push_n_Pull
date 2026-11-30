const { AuthError } = require('../auth/service');
const { forbidden } = require('../rbac/service');
const { employeeColumns, employeeMetadata, canSeeMetadata, serializeEmployee } = require('./service');
const { invalid, validateEmployeeDates } = require('./validation');
const { withHrWrite, checkStamp, schemaUnavailable } = require('./transactions');

const employeeNotFound = () => new AuthError(404, 'employee_not_found', 'Employee not found.');

async function writeEmployee(pool, auth, data, number) {
  const creating = number === undefined;
  try {
    return await withHrWrite(pool, auth, { relation: 'employee', right: creating ? 'emp.add' : 'emp.edit' }, async (client, access) => {
      const metadata = canSeeMetadata(access);
      if (!creating && !metadata && data.birthDate !== undefined) throw forbidden();
      let existing;
      if (!creating) {
        existing = (await client.query(`SELECT ${employeeColumns}${employeeMetadata}
          FROM public.employee WHERE empno=$1 AND NOT is_deleted FOR UPDATE`, [number])).rows[0];
        if (!existing) throw employeeNotFound();
      }
      const birthDate = data.birthDate === undefined ? existing.birthdate : data.birthDate;
      if (metadata && birthDate === null) throw invalid('Birth date is required.');
      const sepDate = data.sepDate === undefined ? existing.sepdate : data.sepDate;
      validateEmployeeDates(birthDate, data.hireDate, sepDate);
      const values = [number ?? data.empNo, data.lastName, data.firstName, data.gender, birthDate, data.hireDate, sepDate];
      const unchanged = !creating && [existing.empno,existing.lastname,existing.firstname,existing.gender,
        existing.birthdate,existing.hiredate,existing.sepdate].every((value, index) => value === values[index]);
      if (unchanged) return { employee: serializeEmployee(existing, metadata) };
      const saved = (await client.query(creating
        ? `INSERT INTO public.employee(empno,lastname,firstname,gender,birthdate,hiredate,sepdate)
           VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING ${employeeColumns}${employeeMetadata}`
        : `UPDATE public.employee SET lastname=$2,firstname=$3,gender=$4,birthdate=$5,hiredate=$6,sepdate=$7
           WHERE empno=$1 AND NOT is_deleted RETURNING ${employeeColumns}${employeeMetadata}`, values)).rows[0];
      checkStamp(saved.stamp, creating ? 'CREATED' : 'EDITED', access.user.email);
      return { employee: serializeEmployee(saved, metadata) };
    });
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'employee_pkey') throw invalid('Employee number already exists.');
    if (error.code === '23514' && ['employee_birthdate_before_hiredate_ck','employee_sepdate_after_hiredate_ck'].includes(error.constraint)) {
      throw invalid('Employee dates are incompatible.');
    }
    throw error;
  }
}

async function changeEmployeeState(pool, auth, number, restore) {
  try {
    return await withHrWrite(pool, auth, { relation: 'employee', right: 'emp.delete', privileged: restore }, async (client, access) => {
      const guard = await client.query(`SELECT 1 FROM pg_trigger
        WHERE tgrelid='public.employee'::regclass AND tgname='employee_bu_check'
        AND tgfoid=to_regprocedure('public.trg_check_children()') AND tgtype=19
        AND tgenabled='O' AND tgqual IS NULL AND tgnargs=0`);
      if (!guard.rowCount) throw schemaUnavailable();
      // History writes lock this table before the Employee row. Keep the same
      // order so restore sees a stable assignment and cannot race a new entry.
      await client.query('LOCK TABLE public.jobhistory IN SHARE MODE');
      const { rows: [current] } = await client.query('SELECT is_deleted FROM public.employee WHERE empno=$1 FOR UPDATE', [number]);
      const metadata = canSeeMetadata(access);
      if (!current || (current.is_deleted && !metadata)) throw employeeNotFound();
      if (current.is_deleted !== restore) {
        throw new AuthError(409, 'employee_state_conflict', restore ? 'Employee is already active.' : 'Employee is already inactive.');
      }
      // S3-DBA-04 deliberately retains all Job History and Sales references
      // on Employee soft delete. The DB guard checks current refs on restore.
      const { rows: [saved] } = await client.query(`UPDATE public.employee SET is_deleted=$2 WHERE empno=$1
        RETURNING ${employeeColumns}${employeeMetadata}`, [number, !restore]);
      checkStamp(saved.stamp, restore ? 'RESTORED' : 'DELETED', access.user.email);
      return { employee: metadata ? serializeEmployee(saved, true) : { empNo: saved.empno } };
    });
  } catch (error) {
    if (restore && error.code === 'P0001' && /^Cannot restore employee /.test(error.message)) {
      throw new AuthError(409, 'employee_assignment_inactive', 'Restore requires the referenced job and department to be active.');
    }
    throw error;
  }
}

module.exports = { writeEmployee, changeEmployeeState, employeeNotFound };
