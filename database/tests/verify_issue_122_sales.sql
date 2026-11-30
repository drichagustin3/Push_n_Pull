-- Run with psql -X -v ON_ERROR_STOP=1 on a disposable DB with the DBA-02 sample data.
BEGIN;
DO $check$
DECLARE
  customer_id varchar(5);
  employee_id varchar(5);
BEGIN
  IF current_database() !~ '^hopedb_issue122(_[a-z0-9]+)?_test$'
     OR (inet_server_addr() IS NOT NULL AND inet_server_addr() NOT IN ('127.0.0.1', '::1')) THEN
    RAISE EXCEPTION 'Use a disposable local Issue #122 test database';
  END IF;

  SELECT custno INTO STRICT customer_id FROM customer ORDER BY custno LIMIT 1;
  SELECT empno INTO STRICT employee_id FROM employee ORDER BY empno LIMIT 1;
  IF EXISTS (SELECT 1 FROM customer WHERE custno = 'ZX122')
     OR EXISTS (SELECT 1 FROM employee WHERE empno = 'ZX122')
     OR EXISTS (SELECT 1 FROM product WHERE prodcode = 'ZZX122')
     OR EXISTS (SELECT 1 FROM sales WHERE transno IN ('ZZ122001', 'ZZ122002', 'ZZ122003')) THEN
    RAISE EXCEPTION 'Fixture keys already in use';
  END IF;

  BEGIN
    INSERT INTO sales (transno, salesdate, custno, empno)
    VALUES ('ZZ122001', CURRENT_DATE, 'ZX122', employee_id);
    RAISE EXCEPTION 'Missing customer accepted';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'PASS missing customer rejected (23503)';
  END;

  BEGIN
    INSERT INTO sales (transno, salesdate, custno, empno)
    VALUES ('ZZ122002', CURRENT_DATE, customer_id, 'ZX122');
    RAISE EXCEPTION 'Missing employee accepted';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'PASS missing employee rejected (23503)';
  END;

  BEGIN
    INSERT INTO sales (transno, salesdate, custno, empno)
    VALUES ('ZZ122003', CURRENT_DATE, customer_id, employee_id);
    -- Only the line should fail here. Catch its FK error outside this block so
    -- PostgreSQL rolls back both statements in the subtransaction.
    BEGIN
      INSERT INTO salesdetail (transno, prodcode, quantity)
      VALUES ('ZZ122003', 'ZZX122', 1);
    EXCEPTION WHEN foreign_key_violation THEN
      RAISE EXCEPTION USING ERRCODE = 'P0122', MESSAGE = 'Missing product rejected (23503)';
    END;
    RAISE EXCEPTION 'Missing product accepted';
  EXCEPTION WHEN SQLSTATE 'P0122' THEN
    RAISE NOTICE 'PASS missing product rejected (23503)';
  END;

  IF EXISTS (SELECT 1 FROM sales WHERE transno IN ('ZZ122001', 'ZZ122002', 'ZZ122003')) THEN
    RAISE EXCEPTION 'Partial sale header remained';
  END IF;
  RAISE NOTICE 'PASS failed line did not leave a partial sale header';
END;
$check$;
ROLLBACK;
