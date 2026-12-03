const { AuthError } = require('../auth/service');
const { CustomerValidationError, customerNumber } = require('../customers/validation');
const { employeeNumber, isoDate } = require('../employees/validation');

const invalid = (message) => new AuthError(400, 'validation_error', message);

function validateSale(body, editing = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      (editing && !Object.keys(body).length) ||
      Object.keys(body).some((key) => !['salesDate', 'custNo', 'empNo'].includes(key))) {
    throw invalid('Provide only salesDate, custNo, and empNo.');
  }
  try {
    return {
      ...(!editing || Object.hasOwn(body, 'salesDate') ? { salesDate: isoDate(body.salesDate, 'Sales date') } : {}),
      ...(!editing || Object.hasOwn(body, 'custNo') ? { custNo: customerNumber(body.custNo) } : {}),
      ...(!editing || Object.hasOwn(body, 'empNo') ? { empNo: employeeNumber(body.empNo) } : {}),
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

function transactionNumber(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]{0,7}$/.test(value)) {
    throw invalid('Transaction number must contain 1 to 8 letters, digits or hyphens.');
  }
  return value;
}

function requireSalesWrite(config, { allowEmpty = false } = {}) {
  return (req, res, next) => {
    if (req.get('origin') !== config.origin) {
      throw new AuthError(403, 'invalid_origin', 'Request origin is not allowed.');
    }
    if (config.secure && !req.secure) throw new AuthError(400, 'https_required', 'A secure HTTPS connection is required.');
    const hasBody = req.get('transfer-encoding') || Number(req.get('content-length') || 0) > 0;
    if ((!allowEmpty && req.method !== 'DELETE' || hasBody) && !req.is('application/json')) {
      throw new AuthError(415, 'unsupported_media_type', 'Content-Type must be application/json.');
    }
    next();
  };
}

module.exports = { validateSale, validateListQuery, transactionNumber, requireSalesWrite };
