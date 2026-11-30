const { AuthError } = require('../auth/service');
const { forbidden } = require('../rbac/service');
const { employeeColumns, employeeMetadata, canSeeMetadata, serializeEmployee } = require('./service');
const { invalid, validateEmployeeDates } = require('./validation');
const { withHrWrite, checkStamp } = require('./transactions');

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

module.exports = { writeEmployee, employeeNotFound };
