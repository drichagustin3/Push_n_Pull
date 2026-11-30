param(
    [Parameter(Mandatory = $true)][string]$IntegrationRoot,
    [Parameter(Mandatory = $true)][string]$PostgresBin,
    [Parameter(Mandatory = $true)][switch]$Disposable,
    [switch]$IncludeHr,
    [switch]$IncludeUpgrade,
    [ValidatePattern('^hopedb_hr_[a-z0-9]+_test$')][string]$HrDatabase,
    [ValidatePattern('^hopedb_hr_[a-z0-9]+_test$')][string]$HrPrivacyDatabase,
    [string]$EdgePlaywright,
    [string]$EdgeEvidenceDirectory
)

$ErrorActionPreference = 'Stop'
if (!$Disposable -or $env:PGHOST -ne '127.0.0.1' -or
    !$env:PGUSER -or $env:PGPORT -notmatch '^\d{1,5}$' -or
    [int]$env:PGPORT -lt 1 -or [int]$env:PGPORT -gt 65535) {
    throw 'Set PGHOST=127.0.0.1, PGUSER and PGPORT for an isolated instance and pass -Disposable.'
}
if ($HrPrivacyDatabase -and $HrPrivacyDatabase -eq $HrDatabase) {
    throw 'The Employee and HR privacy suites need separate fresh fixture databases.'
}
if (($EdgePlaywright -or $EdgeEvidenceDirectory) -and !$HrPrivacyDatabase) {
    throw 'Supply -HrPrivacyDatabase to enable the HR privacy and Edge checks.'
}
$migrations = @(
    '20261116070000_dba03_rbac_schema.sql',
    '20261117070000_dba04_password_reset_token.sql',
    '20261119070000_dba06_audit_trail.sql',
    '013_hr_referential_and_restore_guards_s3dba04.sql',
    '20261129120000_customer_state_contract.sql',
    '20261129130000_product_state_price_contract.sql'
)
if ($IncludeUpgrade) {
    $migrations += '20261129170000_customer_product_data_api_grants.sql'
}


function Invoke-Pg([string]$Tool, [string[]]$Arguments) {
    & (Join-Path $PostgresBin "$Tool.exe") @Arguments
    if ($LASTEXITCODE) { throw "$Tool failed with exit $LASTEXITCODE" }
}

function Invoke-NodeTest([string]$File) {
    & node --test --test-reporter=tap $File
    if ($LASTEXITCODE) { throw "$File failed with exit $LASTEXITCODE" }
}

$originalEnvironment = @{}
foreach ($key in @('PGDATABASE','PGSSLMODE','NODE_ENV','CUSTOMER_STATES_INTEGRATION',
    'CUSTOMER_STATES_MIGRATED','ACTION_RIGHTS_INTEGRATION','ACTION_RIGHTS_MIGRATED',
    'HOPE_TEST_SEED_INTEGRATION','HOPE_TEST_SEED_DATABASE_URL','HOPE_TEST_PG_BIN',
    'EMPLOYEE_INTEGRATION','HR_PRIVACY_INTEGRATION','HR_PRIVACY_PLAYWRIGHT',
    'HR_PRIVACY_EVIDENCE')) {
    $originalEnvironment[$key] = [Environment]::GetEnvironmentVariable($key, 'Process')
}

$upgradeVerification = Join-Path $PSScriptRoot '../database/tests/verify_issue_122_upgrade.sql'
$schema = [IO.Path]::GetTempFileName()
Push-Location $IntegrationRoot
try {
    foreach ($file in $migrations) {
        if (!(Test-Path -LiteralPath "supabase/migrations/$file")) {
            throw "Integration checkout is missing $file."
        }
    }
    $env:NODE_ENV = 'test'
    $env:PGSSLMODE = 'disable'
    $env:PGDATABASE = 'postgres'
    $source = 'hope122_schema_source'
    # createdb refuses existing names. No database created by this runner is dropped.
    Invoke-Pg createdb @($source)
    Invoke-Pg psql @('-X','-q','-v','ON_ERROR_STOP=1','-d',$source,'-f',
        'supabase/migrations/20261114121000_dba02_base_tables.sql')
    Invoke-Pg pg_dump @('--schema-only','--no-owner','--no-privileges','-d',$source,'-f',$schema)

    if ($IncludeUpgrade) {
        $upgradeDatabase = 'hopedb_issue122_upgrade_test'
        Invoke-Pg createdb @($upgradeDatabase)
        Invoke-Pg psql @('-X','-q','-v','ON_ERROR_STOP=1','-d',$upgradeDatabase,'-f',$schema)
        Invoke-Pg psql @('-X','-v','ON_ERROR_STOP=1','-d',$upgradeDatabase,'-f',$upgradeVerification)
    }

    foreach ($database in 'hopedb_customer_test','hopedb_product_test','hopedb_issue122_combined_test') {
        Invoke-Pg createdb @($database)
        $env:PGDATABASE = $database
        Invoke-Pg psql @('-X','-q','-v','ON_ERROR_STOP=1','-f',$schema)
        foreach ($file in $migrations) {
            Invoke-Pg psql @('-X','-q','-v','ON_ERROR_STOP=1','-f',"supabase/migrations/$file")
        }
    }

    $env:PGDATABASE = 'hopedb_customer_test'
    $env:CUSTOMER_STATES_INTEGRATION = '1'
    $env:CUSTOMER_STATES_MIGRATED = '1'
    Invoke-NodeTest 'test/customer-state-postgres.test.js'

    $env:PGDATABASE = 'hopedb_product_test'
    $env:ACTION_RIGHTS_INTEGRATION = '1'
    $env:ACTION_RIGHTS_MIGRATED = '1'
    Invoke-NodeTest 'test/action-rights-postgres.test.js'

    $env:PGDATABASE = 'hopedb_issue122_combined_test'
    $user = [uri]::EscapeDataString($env:PGUSER)
    $credential = [uri]::EscapeDataString([string]$env:PGPASSWORD)
    $env:HOPE_TEST_SEED_DATABASE_URL = "postgresql://${user}:${credential}@127.0.0.1:$($env:PGPORT)/$($env:PGDATABASE)"
    $env:HOPE_TEST_SEED_INTEGRATION = '1'
    Invoke-NodeTest 'test/seed-test-accounts.test.js'
    Invoke-Pg psql @('-X','-q','-v','ON_ERROR_STOP=1','-c',
        "INSERT INTO public.customer (custno,custname,payterm) VALUES ('Q122C','Sales probe Customer','COD'); INSERT INTO public.employee (empno) VALUES ('Q122E');")
    Invoke-Pg psql @('-X','-v','ON_ERROR_STOP=1','-f','database/tests/verify_issue_122_sales.sql')

    if ($IncludeHr) {
        $env:HOPE_TEST_PG_BIN = $PostgresBin
        foreach ($module in 'departments','jobs') {
            & python "database/tests/run_$module.py"
            if ($LASTEXITCODE) { throw "$module runner failed with exit $LASTEXITCODE" }
        }
    }

    if ($HrDatabase) {
        $env:PGDATABASE = $HrDatabase
        $env:EMPLOYEE_INTEGRATION = '1'
        Invoke-NodeTest 'test/employees-postgres.test.js'
    }

    if ($HrPrivacyDatabase) {
        $env:PGDATABASE = $HrPrivacyDatabase
        $env:HR_PRIVACY_INTEGRATION = '1'
        $env:HR_PRIVACY_PLAYWRIGHT = $EdgePlaywright
        $env:HR_PRIVACY_EVIDENCE = $EdgeEvidenceDirectory
        Invoke-NodeTest 'test/hr-rbac-privacy-postgres.test.js'
    }
} finally {
    Pop-Location
    foreach ($key in $originalEnvironment.Keys) {
        [Environment]::SetEnvironmentVariable($key, $originalEnvironment[$key], 'Process')
    }
    Remove-Item -LiteralPath $schema
}
