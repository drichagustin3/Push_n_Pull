const { AuthError } = require('../auth/service');

const invalid = (message) => new AuthError(400, 'validation_error', message);
const hasControls = (value) => /[\u0000-\u001f\u007f]/.test(value);

function employeeNumber(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]{0,4}$/.test(value)) {
    throw invalid('Employee number must contain 1–5 letters, digits or hyphens, starting with a letter or digit.');
  }
  return value;
}

function isoDate(value, label) {
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid(label + ' must be a valid date.');
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) throw invalid(label + ' must be a valid date.');
  return value;
}

function validateEmployeeDates(birthDate, hireDate, sepDate) {
  if (birthDate && birthDate >= hireDate) throw invalid('Birth date must be before hire date.');
  if (sepDate && sepDate < hireDate) throw invalid('Separation date must be on or after hire date.');
}

function validateEmployee(body, creating) {
  const keys = ['firstName','lastName','gender','birthDate','hireDate','sepDate', ...(creating ? ['empNo'] : [])];
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => !keys.includes(key))) {
    throw invalid('Provide only the supported Employee profile fields.');
  }
  function name(value, label) {
    if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > 15 || hasControls(value)) {
      throw invalid(label + ' is required and must be at most 15 characters.');
    }
    return value.trim();
  }
  if (!['M','F'].includes(body.gender)) throw invalid('Gender must be M or F.');
  const birthDate = creating || Object.hasOwn(body, 'birthDate') ? isoDate(body.birthDate, 'Birth date') : undefined;
  const hireDate = isoDate(body.hireDate, 'Hire date');
  let sepDate;
  if (Object.hasOwn(body, 'sepDate')) {
    sepDate = body.sepDate === null || body.sepDate === '' ? null : isoDate(body.sepDate, 'Separation date');
  } else if (creating) {
    sepDate = null;
  }
  validateEmployeeDates(birthDate, hireDate, sepDate);
  return {
    ...(creating ? { empNo: employeeNumber(body.empNo) } : {}),
    firstName: name(body.firstName, 'First name'), lastName: name(body.lastName, 'Last name'), gender: body.gender,
    birthDate, hireDate, sepDate,
  };
}

function requireHrWriteRequest(req, config, profile = true) {
  if (req.get('origin') !== config.origin) throw new AuthError(403, 'invalid_origin', 'Request origin is not allowed.');
  if (config.secure && !req.secure) throw invalid('A secure HTTPS connection is required.');
  if ((profile || req.get('content-type') || req.get('transfer-encoding') || Number(req.get('content-length')) > 0)
      && !req.is('application/json')) {
    throw new AuthError(415, 'unsupported_media_type', 'Content-Type must be application/json.');
  }
}

module.exports = { invalid, hasControls, employeeNumber, isoDate, validateEmployeeDates, validateEmployee, requireHrWriteRequest };
