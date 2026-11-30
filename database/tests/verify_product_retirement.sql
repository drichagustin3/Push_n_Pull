-- Run on a dedicated PostgreSQL rehearsal copy with ON_ERROR_STOP.
BEGIN;
SET LOCAL search_path = public, pg_catalog;

INSERT INTO product(prodcode, description, unit) VALUES
    ('RT170A', 'Retirement fixture', 'pcs'),
    ('RT170B', 'Replacement fixture', 'pcs');
INSERT INTO pricehist(prodcode, effdate, unitprice) VALUES
    ('RT170A', CURRENT_DATE - 10, 12.34), ('RT170A', CURRENT_DATE + 10, 99.99);
INSERT INTO sales(transno, salesdate) VALUES ('RT170001', CURRENT_DATE), ('RT170002', CURRENT_DATE), ('RT170003', CURRENT_DATE);
INSERT INTO salesdetail(transno, prodcode, quantity) VALUES
    ('RT170001', 'RT170A', 2), ('RT170001', 'RT170B', 1), ('RT170002', 'RT170A', 1);
UPDATE salesdetail SET is_deleted = true WHERE transno = 'RT170002' AND prodcode = 'RT170A';

DO $verify$
DECLARE
    prices_before jsonb;
    lines_before jsonb;
    sales_before jsonb;
    amount_before numeric;
    rejected_sql text;
BEGIN
    SELECT jsonb_agg(to_jsonb(p) ORDER BY effdate) INTO prices_before
    FROM pricehist p WHERE prodcode = 'RT170A';
    SELECT jsonb_agg(to_jsonb(d) ORDER BY transno, prodcode) INTO lines_before
    FROM salesdetail d WHERE transno IN ('RT170001', 'RT170002', 'RT170003');
    SELECT jsonb_agg(to_jsonb(s) ORDER BY transno) INTO sales_before
    FROM sales s WHERE transno IN ('RT170001', 'RT170002', 'RT170003');
    SELECT d.quantity * p.unitprice INTO amount_before
    FROM salesdetail d JOIN sales s USING (transno)
    CROSS JOIN LATERAL (
        SELECT unitprice FROM pricehist h
        WHERE h.prodcode = d.prodcode AND NOT h.is_deleted AND h.effdate <= s.salesdate
        ORDER BY h.effdate DESC LIMIT 1
    ) p WHERE d.transno = 'RT170001' AND d.prodcode = 'RT170A' AND NOT d.is_deleted;
    IF amount_before IS DISTINCT FROM 24.68 THEN
        RAISE EXCEPTION 'Unexpected baseline sales total';
    END IF;

    UPDATE product SET is_deleted = true WHERE prodcode = 'RT170A';
    IF NOT EXISTS (SELECT FROM product WHERE prodcode = 'RT170A' AND is_deleted AND stamp LIKE 'DELETED %')
       OR (SELECT count(*) FROM audit_log WHERE table_name='product' AND record_key='RT170A' AND action='DELETE') <> 1
    THEN
        RAISE EXCEPTION 'Retirement state, stamp, or audit is wrong';
    END IF;

    -- Assert the guard's specific error even where a key conflict would also reject a write.
    FOREACH rejected_sql IN ARRAY ARRAY[
        'INSERT INTO salesdetail(transno,prodcode,quantity) VALUES (''RT170003'',''RT170A'',1)',
        'UPDATE salesdetail SET prodcode=''RT170A'' WHERE transno=''RT170001'' AND prodcode=''RT170B''',
        'UPDATE salesdetail SET transno=''RT170003'' WHERE transno=''RT170001'' AND prodcode=''RT170A''',
        'UPDATE salesdetail SET is_deleted=false WHERE transno=''RT170002'' AND prodcode=''RT170A'''
    ] LOOP
        BEGIN
            EXECUTE rejected_sql;
            RAISE EXCEPTION 'Inactive reference unexpectedly accepted: %', rejected_sql;
        EXCEPTION WHEN check_violation THEN
            IF SQLERRM <> 'An inactive product cannot be assigned to a sale.' THEN RAISE; END IF;
        END;
    END LOOP;

    IF prices_before IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(p) ORDER BY effdate) FROM pricehist p WHERE prodcode='RT170A')
       OR lines_before IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(d) ORDER BY transno,prodcode) FROM salesdetail d WHERE transno IN ('RT170001','RT170002','RT170003'))
       OR sales_before IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(s) ORDER BY transno) FROM sales s WHERE transno IN ('RT170001','RT170002','RT170003'))
    THEN
        RAISE EXCEPTION 'Historical inputs to sales totals changed';
    END IF;

    UPDATE product SET is_deleted=false WHERE prodcode='RT170A';
    IF (SELECT currentprice FROM v_product_current_price WHERE prodcode='RT170A') IS DISTINCT FROM 12.34
       OR NOT EXISTS (SELECT FROM product WHERE prodcode='RT170A' AND NOT is_deleted AND stamp LIKE 'RESTORED %')
       OR (SELECT count(*) FROM audit_log WHERE table_name='product' AND record_key='RT170A' AND action='RESTORE') <> 1
    THEN
        RAISE EXCEPTION 'Restore, effective price, or audit is wrong';
    END IF;
END
$verify$;

ROLLBACK;
\qecho === Product retirement SQL assertions passed ===
