-- ============================================================================
-- Task: [S4-DBA-06] Full Core Database Backup & Restore Procedure
-- File: database/backup/007_full_database_backup_restore.sql
-- Scope: Core ERP tables (department, job, employee, jobhistory, customer,
--        product, pricehist, sales, salesdetail, payment)
-- Note: Preserves RBAC/auth tables (app_user, role, user_permission) and
--       append-only audit_log.
-- ============================================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS hope_backup_s4_dba_06;

DROP TABLE IF EXISTS hope_backup_s4_dba_06.payment;
DROP TABLE IF EXISTS hope_backup_s4_dba_06.salesdetail;
DROP TABLE IF EXISTS hope_backup_s4_dba_06.sales;
DROP TABLE IF EXISTS hope_backup_s4_dba_06.pricehist;
DROP TABLE IF EXISTS hope_backup_s4_dba_06.product;
DROP TABLE IF EXISTS hope_backup_s4_dba_06.customer;
DROP TABLE IF EXISTS hope_backup_s4_dba_06.jobhistory;
DROP TABLE IF EXISTS hope_backup_s4_dba_06.employee;
DROP TABLE IF EXISTS hope_backup_s4_dba_06.job;
DROP TABLE IF EXISTS hope_backup_s4_dba_06.department;

CREATE TABLE hope_backup_s4_dba_06.department  AS TABLE public.department;
CREATE TABLE hope_backup_s4_dba_06.job         AS TABLE public.job;
CREATE TABLE hope_backup_s4_dba_06.employee    AS TABLE public.employee;
CREATE TABLE hope_backup_s4_dba_06.jobhistory  AS TABLE public.jobhistory;
CREATE TABLE hope_backup_s4_dba_06.customer    AS TABLE public.customer;
CREATE TABLE hope_backup_s4_dba_06.product     AS TABLE public.product;
CREATE TABLE hope_backup_s4_dba_06.pricehist   AS TABLE public.pricehist;
CREATE TABLE hope_backup_s4_dba_06.sales       AS TABLE public.sales;
CREATE TABLE hope_backup_s4_dba_06.salesdetail AS TABLE public.salesdetail;
CREATE TABLE hope_backup_s4_dba_06.payment     AS TABLE public.payment;

COMMIT;

SELECT 'department' AS tbl, (SELECT COUNT(*) FROM public.department) AS live_cnt, (SELECT COUNT(*) FROM hope_backup_s4_dba_06.department) AS backup_cnt
UNION ALL SELECT 'job', (SELECT COUNT(*) FROM public.job), (SELECT COUNT(*) FROM hope_backup_s4_dba_06.job)
UNION ALL SELECT 'employee', (SELECT COUNT(*) FROM public.employee), (SELECT COUNT(*) FROM hope_backup_s4_dba_06.employee)
UNION ALL SELECT 'jobhistory', (SELECT COUNT(*) FROM public.jobhistory), (SELECT COUNT(*) FROM hope_backup_s4_dba_06.jobhistory)
UNION ALL SELECT 'customer', (SELECT COUNT(*) FROM public.customer), (SELECT COUNT(*) FROM hope_backup_s4_dba_06.customer)
UNION ALL SELECT 'product', (SELECT COUNT(*) FROM public.product), (SELECT COUNT(*) FROM hope_backup_s4_dba_06.product)
UNION ALL SELECT 'pricehist', (SELECT COUNT(*) FROM public.pricehist), (SELECT COUNT(*) FROM hope_backup_s4_dba_06.pricehist)
UNION ALL SELECT 'sales', (SELECT COUNT(*) FROM public.sales), (SELECT COUNT(*) FROM hope_backup_s4_dba_06.sales)
UNION ALL SELECT 'salesdetail', (SELECT COUNT(*) FROM public.salesdetail), (SELECT COUNT(*) FROM hope_backup_s4_dba_06.salesdetail)
UNION ALL SELECT 'payment', (SELECT COUNT(*) FROM public.payment), (SELECT COUNT(*) FROM hope_backup_s4_dba_06.payment)
ORDER BY tbl;

BEGIN;

ALTER TABLE public.payment     DISABLE TRIGGER USER;
ALTER TABLE public.salesdetail DISABLE TRIGGER USER;
ALTER TABLE public.sales       DISABLE TRIGGER USER;
ALTER TABLE public.pricehist   DISABLE TRIGGER USER;
ALTER TABLE public.product     DISABLE TRIGGER USER;
ALTER TABLE public.customer    DISABLE TRIGGER USER;
ALTER TABLE public.jobhistory  DISABLE TRIGGER USER;
ALTER TABLE public.employee    DISABLE TRIGGER USER;
ALTER TABLE public.job         DISABLE TRIGGER USER;
ALTER TABLE public.department  DISABLE TRIGGER USER;

DELETE FROM public.payment;
DELETE FROM public.salesdetail;
DELETE FROM public.sales;
DELETE FROM public.pricehist;
DELETE FROM public.product;
DELETE FROM public.customer;
DELETE FROM public.jobhistory;
DELETE FROM public.employee;
DELETE FROM public.job;
DELETE FROM public.department;

INSERT INTO public.department  SELECT * FROM hope_backup_s4_dba_06.department;
INSERT INTO public.job         SELECT * FROM hope_backup_s4_dba_06.job;
INSERT INTO public.employee    SELECT * FROM hope_backup_s4_dba_06.employee;
INSERT INTO public.jobhistory  SELECT * FROM hope_backup_s4_dba_06.jobhistory;
INSERT INTO public.customer    SELECT * FROM hope_backup_s4_dba_06.customer;
INSERT INTO public.product     SELECT * FROM hope_backup_s4_dba_06.product;
INSERT INTO public.pricehist   SELECT * FROM hope_backup_s4_dba_06.pricehist;
INSERT INTO public.sales       SELECT * FROM hope_backup_s4_dba_06.sales;
INSERT INTO public.salesdetail SELECT * FROM hope_backup_s4_dba_06.salesdetail;
INSERT INTO public.payment     SELECT * FROM hope_backup_s4_dba_06.payment;

ALTER TABLE public.department  ENABLE TRIGGER USER;
ALTER TABLE public.job         ENABLE TRIGGER USER;
ALTER TABLE public.employee    ENABLE TRIGGER USER;
ALTER TABLE public.jobhistory  ENABLE TRIGGER USER;
ALTER TABLE public.customer    ENABLE TRIGGER USER;
ALTER TABLE public.product     ENABLE TRIGGER USER;
ALTER TABLE public.pricehist   ENABLE TRIGGER USER;
ALTER TABLE public.sales       ENABLE TRIGGER USER;
ALTER TABLE public.salesdetail ENABLE TRIGGER USER;
ALTER TABLE public.payment     ENABLE TRIGGER USER;

COMMIT;

ANALYZE public.department;
ANALYZE public.job;
ANALYZE public.employee;
ANALYZE public.jobhistory;
ANALYZE public.customer;
ANALYZE public.product;
ANALYZE public.pricehist;
ANALYZE public.sales;
ANALYZE public.salesdetail;
ANALYZE public.payment;