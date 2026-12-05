const { forbidden } = require('../rbac/service');
const { employeeNotFound } = require('./mutations');
const { canSeeMetadata } = require('./service');

async function readHistoryRows(pool, access, empNo, { report = false } = {}) {
  if (!access.rights.has('jobhistory.view')) throw forbidden();
  const metadata = canSeeMetadata(access);
  const { rows: [employee] } = await pool.query(`
    SELECT e.is_deleted${report ? ', e.empno AS "empNo", e.firstname AS "firstName", e.lastname AS "lastName"' : ''},
      coalesce((SELECT jsonb_agg(jsonb_build_object(
        'jobCode',h.jobcode,'deptCode',h.deptcode,'effDate',h.effdate::text,'salary',h.salary::text,
        'jobDescription',j.jobdesc,'departmentName',d.deptname
        ${metadata ? ", 'status',CASE WHEN h.is_deleted THEN 'inactive' ELSE 'active' END" : ''}
        ${metadata && !report ? ", 'stamp',h.stamp" : ''}
      ) ORDER BY h.effdate ${report ? 'ASC' : 'DESC'},h.jobcode)
      FROM public.jobhistory h JOIN public.job j USING(jobcode)
      LEFT JOIN public.department d USING(deptcode)
      WHERE h.empno=e.empno ${metadata ? '' : 'AND NOT h.is_deleted'}), '[]') AS history
    FROM public.employee e WHERE e.empno=$1 ${metadata ? '' : 'AND NOT e.is_deleted'}
  `, [empNo]);
  if (!employee) throw employeeNotFound();
  return employee;
}

async function readHistory(pool, access, empNo) {
  const employee = await readHistoryRows(pool, access, empNo);
  const metadata = canSeeMetadata(access);
  const can = (action) => !employee.is_deleted && access.rights.has('jobhistory.' + action);
  const capabilities = { metadata, add: can('add'), edit: can('edit'), delete: can('delete'),
    restore: metadata && can('delete') };
  const options = capabilities.add || capabilities.edit ? (await pool.query(`
    SELECT
      (SELECT jsonb_agg(jsonb_build_object('code',jobcode,'label',jobdesc) ORDER BY jobcode)
        FROM public.job WHERE NOT is_deleted) AS jobs,
      (SELECT jsonb_agg(jsonb_build_object('code',deptcode,'label',deptname) ORDER BY deptcode)
        FROM public.department WHERE NOT is_deleted) AS departments
  `)).rows[0] : undefined;
  return { history: employee.history, capabilities, ...(options ? { options } : {}) };
}

module.exports = { readHistory, readHistoryRows };
