const { AuthError } = require('../auth/service');
const { CustomerValidationError, customerNumber } = require('../customers/validation');
const { employeeNumber, isoDate } = require('../employees/validation');

const invalid = (message) => new AuthError(400, 'validation_error', message);

function validateSale(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !['salesDate', 'custNo', 'empNo'].includes(key))) {
    throw invalid('Provide only salesDate, custNo, and empNo.');
  }
  try {
    return {
      salesDate: isoDate(body.salesDate, 'Sales date'),
      custNo: customerNumber(body.custNo),
      empNo: employeeNumber(body.empNo),
    };
  } catch (error) {
    if (error instanceof CustomerValidationError) throw invalid(error.message);
    throw error;
  }
}

function paginationValue(value, name, min, max) {
  if (typeof value !== 'string' || !/^\d+$/.test(value) ||
      !Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max) {
    throw invalid(name + ' must be an integer between ' + min + ' and ' + max + '.');
  }
  return Number(value);
}

function validateListQuery({ search = '', status = 'active', limit = '50', offset = '0', ...extra }) {
  if (Object.keys(extra).length) throw invalid('Only search, status, limit, and offset are supported.');
  if (typeof search !== 'string' || search.length > 100 || /[\x00-\x1f\x7f]/.test(search)) {
    throw invalid('Search must be text of at most 100 characters without control characters.');
  }
  if (typeof status !== 'string' || !['active', 'inactive', 'all'].includes(status.toLowerCase())) {
    throw invalid('Status must be active, inactive, or all.');
  }
  return {
    search: search.trim(),
    status: status.toLowerCase(),
    limit: paginationValue(limit, 'Limit', 1, 100),
    offset: paginationValue(offset, 'Offset', 0, 2147483647),
  };
}

module.exports = { validateSale, validateListQuery };
