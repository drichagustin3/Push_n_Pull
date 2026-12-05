const { AuthError } = require('../auth/service');
const { isoDate } = require('../employees/validation');

const actionLabels = Object.freeze({ ADD: 'CREATED', EDIT: 'EDITED', DELETE: 'DELETED', RESTORE: 'RESTORED' });
const actionFilters = new Map(Object.entries(actionLabels).flatMap(([stored, label]) => [[stored, stored], [label, stored]]));
const moduleTables = Object.freeze({
  users: ['app_user', 'user_permission', 'role', 'module', 'rights_catalogue'],
  customer: ['customer'],
  product: ['product', 'pricehist'],
  human_resources: ['employee', 'job', 'department', 'jobhistory'],
  sales: ['sales', 'salesdetail', 'payment'],
});
const invalid = (message) => new AuthError(400, 'validation_error', message);

function optionalText(value, label, limit) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value) || !value.trim() || value.trim().length > limit) {
    throw invalid(label + ' must be nonempty text of at most ' + limit + ' characters without control characters.');
  }
  return value.trim();
}

function positiveInteger(value, label, max) {
  if (typeof value !== 'string' || !/^[1-9][0-9]*$/.test(value) || Number(value) > max) {
    throw invalid(label + ' must be an integer between 1 and ' + max + '.');
  }
  return Number(value);
}

function auditFilters(query) {
  const { actor, email, action, tableName, module, startDate, endDate, search, page = '1', pageSize = '25', ...extra } = query;
  if (Object.hasOwn(extra, 'userId')) throw invalid('Audit history stores actor text. Filter with actor or email.');
  if (Object.keys(extra).length) throw invalid('Unsupported audit filter.');
  if (actor !== undefined && email !== undefined) throw invalid('Use either actor or email.');

  const actorText = optionalText(actor ?? email, 'Actor', 254);
  if (email !== undefined && !/^[^@\s]+@[^@\s]+$/.test(actorText)) throw invalid('Email must be an email address.');
  const actionText = optionalText(action, 'Action', 8)?.toUpperCase();
  if (actionText && !actionFilters.has(actionText)) throw invalid('Unknown audit action.');
  const table = optionalText(tableName, 'Table name', 30)?.toLowerCase();
  if (table && !/^[a-z_][a-z0-9_]*$/.test(table)) throw invalid('Table name must be a database identifier.');
  const moduleCode = optionalText(module, 'Module', 30)?.toLowerCase();
  if (moduleCode && !Object.hasOwn(moduleTables, moduleCode)) throw invalid('Unknown audit module.');

  const start = startDate === undefined ? null : isoDate(startDate, 'Start date');
  const end = endDate === undefined ? null : isoDate(endDate, 'End date');
  if (start && end && start > end) throw invalid('Start date must be on or before end date.');

  const pageNumber = positiveInteger(page, 'Page', 1000001);
  const size = positiveInteger(pageSize, 'Page size', 100);
  const offset = (pageNumber - 1) * size;
  if (offset > 1000000) throw invalid('The requested page exceeds the maximum audit offset of 1000000.');
  return {
    actor: actorText, action: actionFilters.get(actionText), table, tables: moduleTables[moduleCode],
    start, end, search: optionalText(search, 'Search', 100), page: pageNumber, pageSize: size, offset,
  };
}

module.exports = { actionLabels, auditFilters };
