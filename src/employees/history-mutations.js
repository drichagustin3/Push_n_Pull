const { AuthError } = require('../auth/service');
const { invalid, isoDate } = require('./validation');
const { employeeNotFound } = require('./mutations');
const { canSeeMetadata } = require('./service');
const { withHrWrite, checkStamp } = require('./transactions');

const columnCode = (value, label, maxLength) => {
  if (typeof value !== 'string' || value.length > maxLength || !/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(value)) {
    throw invalid(label + ' must be a valid lookup code.');
  }
  return value;
};

function historyKey(params) {
  return { jobCode: columnCode(params.jobCode, 'Job code', 4), effDate: isoDate(params.effDate, 'Effective date') };
}

function validateHistory(body, creating) {
  const allowed = creating ? ['jobCode','effDate','deptCode','salary'] : ['deptCode','salary'];
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !allowed.includes(key))) {
    throw invalid('Provide only the supported Job History fields. The history identity is immutable.');
  }
  const salary = typeof body.salary === 'number' ? String(body.salary) : body.salary;
  if (typeof salary !== 'string' || !/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(salary)) {
    throw invalid('Salary must be between 0 and 99999999.99 with at most two decimal places.');
  }
  const [whole, fraction = ''] = salary.split('.');
  return { ...(creating ? historyKey(body) : {}), deptCode: columnCode(body.deptCode, 'Department code', 3),
    salary: whole + '.' + fraction.padEnd(2, '0') };
}

const missing = () => new AuthError(404, 'history_not_found', 'Job History entry not found.');
const conflict = (message) => new AuthError(409, 'history_conflict', message);

async function writeHistory(pool, auth, empNo, key, data, operation) {
  try {
    return await withHrWrite(pool, auth, {
      relation: 'jobhistory', right: 'jobhistory.' + (operation === 'restore' ? 'delete' : operation),
      privileged: operation === 'restore',
    }, async (client, access) => {
      await client.query('LOCK TABLE public.jobhistory IN ROW EXCLUSIVE MODE');
      const employee = (await client.query('SELECT is_deleted, hiredate::text FROM public.employee WHERE empno=$1 FOR SHARE', [empNo])).rows[0];
      if (!employee || (employee.is_deleted && !canSeeMetadata(access))) throw employeeNotFound();
      if (employee.is_deleted) throw conflict('Restore the employee before changing Job History.');
      const identity = [empNo, key.jobCode, key.effDate];
      let current;
      if (operation !== 'add') {
        current = (await client.query(`SELECT deptcode, salary::text, is_deleted FROM public.jobhistory
          WHERE (empno,jobcode,effdate)=($1,$2,$3::date) FOR UPDATE`, identity)).rows[0];
        if (!current || (current.is_deleted && !canSeeMetadata(access))) throw missing();
        if (current.is_deleted !== (operation === 'restore')) throw conflict('This entry is already in the requested state.');
      }
      const deptCode = data?.deptCode ?? current?.deptcode;
      if (operation !== 'delete') {
        if (employee.hiredate && key.effDate < employee.hiredate) throw invalid('Effective date cannot be before hire date.');
        const { rows: [job] } = await client.query('SELECT is_deleted FROM public.job WHERE jobcode=$1 FOR SHARE', [key.jobCode]);
        const { rows: [department] } = await client.query('SELECT is_deleted FROM public.department WHERE deptcode=$1 FOR SHARE', [deptCode]);
        if (!job || !department) throw new AuthError(404, 'history_reference_not_found', 'The referenced job and department are required.');
        if (job.is_deleted || department.is_deleted) throw conflict('The referenced job and department must be active.');
      }
      const result = { empNo, jobCode: key.jobCode, effDate: key.effDate };
      if (operation === 'edit' && current.deptcode === deptCode && current.salary === data.salary) return result;
      const statement = {
        add: 'INSERT INTO public.jobhistory(empno,jobcode,effdate,deptcode,salary) VALUES($1,$2,$3::date,$4,$5)',
        edit: 'UPDATE public.jobhistory SET deptcode=$4,salary=$5 WHERE (empno,jobcode,effdate)=($1,$2,$3::date)',
        delete: 'UPDATE public.jobhistory SET is_deleted=true WHERE (empno,jobcode,effdate)=($1,$2,$3::date)',
        restore: 'UPDATE public.jobhistory SET is_deleted=false WHERE (empno,jobcode,effdate)=($1,$2,$3::date)',
      };
      const values = data ? [...identity, deptCode, data.salary] : identity;
      const saved = (await client.query(statement[operation] + ' RETURNING stamp', values)).rows[0];
      checkStamp(saved.stamp, { add: 'CREATED', edit: 'EDITED', delete: 'DELETED', restore: 'EDITED' }[operation], access.user.email);
      // A write right is independent of jobhistory.view. Return only the row key.
      return result;
    });
  } catch (error) {
    if (error.code === '23505' && ['jobhistory_pkey','uq_jobhistory_empno_effdate_active'].includes(error.constraint)) {
      throw conflict('An entry already exists for this identity or active effective date.');
    }
    throw error;
  }
}

module.exports = { validateHistory, historyKey, writeHistory };
