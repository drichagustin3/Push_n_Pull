const { AuthError } = require('../auth/service');

const moduleCode = 'human_resources';
const adminRoles = ['admin', 'superadmin'];
const canSeeMetadata = (access) => adminRoles.includes(access.user.role);
const employeeColumns = 'empno, lastname, firstname, gender, hiredate::text, sepdate::text';
const employeeMetadata = ', birthdate::text, is_deleted, stamp';
const employeeNotFound = () => new AuthError(404, 'employee_not_found', 'Employee not found.');

function serializeEmployee(row, metadata) {
  const employee = {
    empNo: row.empno, lastName: row.lastname, firstName: row.firstname, gender: row.gender,
    hireDate: row.hiredate, sepDate: row.sepdate,
  };
  return metadata ? { ...employee, birthDate: row.birthdate, status: row.is_deleted ? 'inactive' : 'active', stamp: row.stamp } : employee;
}

async function readEmployeeProfile(pool, access, empNo) {
  const metadata = canSeeMetadata(access);
  const { rows: [row] } = await pool.query(`SELECT ${employeeColumns}${metadata ? employeeMetadata : ''}
    FROM public.employee WHERE empno=$1 ${metadata ? '' : 'AND NOT is_deleted'}`, [empNo]);
  if (!row) throw employeeNotFound();
  return { employee: serializeEmployee(row, metadata), canViewHistory: access.rights.has('jobhistory.view') };
}

async function getNextEmployeeNumber(pool) {
  const { rows } = await pool.query(`
    SELECT empno
    FROM public.employee
    WHERE empno ~ '^[0-9]+$'
    ORDER BY empno::bigint DESC, length(empno) DESC
    LIMIT 1
  `);
  if (!rows.length) return '00001';
  const latest = rows[0].empno;
  const nextNum = BigInt(latest) + 1n;
  const width = Math.max(latest.length, 5);
  return nextNum.toString().padStart(width, '0');
}

async function listEmployees(pool, access, { search, status }) {
  const metadata = canSeeMetadata(access);
  const canAdd = access.rights.has('emp.add');
  const patterns = search.split(/\s+/).filter(Boolean).map((term) => '%' + term.replace(/[\\%_]/g, '\\$&') + '%');
  const { rows } = await pool.query(`
    WITH matched AS (
      SELECT ${employeeColumns}${metadata ? employeeMetadata : ''}
      FROM public.employee
      WHERE ${metadata ? '' : 'NOT is_deleted AND '}NOT EXISTS (
        SELECT 1 FROM unnest($1::text[]) AS terms(pattern)
        WHERE NOT (empno ILIKE pattern OR coalesce(lastname, '') ILIKE pattern OR coalesce(firstname, '') ILIKE pattern)
      )
    )
    SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY lastname, firstname, empno)
      ${metadata ? "FILTER (WHERE $2 = 'all' OR is_deleted = ($2 = 'inactive'))" : ''}, '[]') AS employees
      ${metadata ? ", jsonb_build_object('active', count(*) FILTER (WHERE NOT is_deleted), 'inactive', count(*) FILTER (WHERE is_deleted), 'all', count(*)) AS counts" : ''}
    FROM matched m
  `, metadata ? [patterns, status] : [patterns]);
  const nextEmpNo = canAdd ? await getNextEmployeeNumber(pool) : null;
  return {
    employees: rows[0].employees.map((row) => serializeEmployee(row, metadata)),
    filter: { search, status: metadata ? status : 'active' },
    capabilities: { metadata, add: canAdd, edit: access.rights.has('emp.edit'),
      delete: access.rights.has('emp.delete'), restore: metadata && access.rights.has('emp.delete'),
      history: access.rights.has('jobhistory.view') },
    ...(canAdd ? { nextEmpNo } : {}),
    ...(metadata ? { counts: rows[0].counts } : {}),
  };
}

module.exports = { moduleCode, adminRoles, canSeeMetadata, employeeColumns, employeeMetadata, employeeNotFound,
  serializeEmployee, getNextEmployeeNumber, listEmployees, readEmployeeProfile };
