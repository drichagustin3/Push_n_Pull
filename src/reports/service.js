const { forbidden } = require('../rbac/service');
const { canSeeMetadata } = require('../employees/service');
const { withHrAccess } = require('../employees/transactions');
const { readHistoryRows } = require('../employees/history-service');

async function productMaster(pool) {
  const { rows } = await pool.query(`
    SELECT prodcode AS "prodCode", description, unit, currentprice::text AS "unitPrice"
    FROM public.v_product_current_price
    WHERE NOT is_deleted
    ORDER BY prodcode
  `);
  return { rows };
}

async function activeEmployees(pool) {
  const { rows } = await pool.query(`
    SELECT empno AS "empNo", firstname AS "firstName", lastname AS "lastName",
      to_char(hiredate, 'YYYY-MM-DD') AS "hireDate", jobdesc AS "jobDescription",
      deptname AS "departmentName"
    FROM public.v_employee_current_assignment
    WHERE sepdate IS NULL
    ORDER BY lastname, firstname, empno
  `);
  return { rows };
}

async function allEmployees(pool, access) {
  const admin = canSeeMetadata(access);
  const { rows } = await pool.query(`
    SELECT empno AS "empNo", firstname AS "firstName", lastname AS "lastName",
      to_char(hiredate, 'YYYY-MM-DD') AS "hireDate", to_char(sepdate, 'YYYY-MM-DD') AS "sepDate",
      CASE WHEN sepdate IS NULL THEN 'active' ELSE 'separated' END AS "employmentStatus"
      ${admin ? ", CASE WHEN is_deleted THEN 'inactive' ELSE 'active' END AS \"recordStatus\"" : ''}
    FROM public.employee
    WHERE ($1 OR NOT is_deleted)
    ORDER BY lastname, firstname, empno
  `, [admin]);
  return { rows };
}

function employeeJobHistory(pool, auth, empNo, reportRight) {
  return withHrAccess(pool, auth, { right: 'jobhistory.view' }, async (client, access) => {
    // A Reports grant alone cannot disclose salary or broaden the employee scope.
    if (!access.rights.has(reportRight) || (!canSeeMetadata(access) && access.user.empno !== empNo)) throw forbidden();

    const { firstName, lastName, history } = await readHistoryRows(client, access, empNo, { report: true });
    return { employee: { empNo, firstName, lastName }, rows: history };
  });
}

module.exports = { productMaster, activeEmployees, allEmployees, employeeJobHistory };
