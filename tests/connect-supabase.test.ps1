Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repository = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
. (Join-Path $repository 'scripts/connect-supabase.ps1') -FunctionsOnly
function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}
function Assert-Throws([scriptblock]$Action, [string]$Message) {
    $rejected = $false
    try { & $Action | Out-Null } catch { $rejected = $true }
    if (-not $rejected) { throw $Message }
}
$fixtureDirect = 'postgresql://postgres:fixture-only@db.ijzajozmxncqukwglzlw.supabase.co:5432/postgres'
$fixturePooler = 'postgresql://postgres.ijzajozmxncqukwglzlw:fixture-only@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres'
Assert-True ((Normalize-ClinicSupabaseUrl $fixtureDirect) -ceq $fixtureDirect) 'Selected direct project must be accepted.'
Assert-True ((Normalize-ClinicSupabaseUrl ($fixturePooler + '?sslmode=require')) -ceq $fixturePooler) 'Safe sslmode hint must be removed, retaining verified pgOptions TLS.'
Assert-True ((Normalize-ClinicSupabaseUrl ($fixtureDirect + '?sslmode=verify-full&application_name=fixture')) -ceq ($fixtureDirect + '?application_name=fixture')) 'Safe hints must not discard unrelated query parameters.'
foreach ($fixture in @(
    'https://ijzajozmxncqukwglzlw.supabase.co',
    'postgresql://postgres:fixture-only@db.wrongproject.supabase.co:5432/postgres',
    'postgresql://postgres.wrongproject:fixture-only@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres',
    'postgresql://postgres.ijzajozmxncqukwglzlw:fixture-only@attacker.example.test:5432/postgres',
    ($fixturePooler.Replace(':5432/', ':6543/')),
    ($fixtureDirect + '?sslmode=disable'),
    ($fixtureDirect + '?sslmode=no-verify'),
    ($fixtureDirect + '?sslmode=require&sslmode=disable'),
    ($fixtureDirect + '?ssl=false'),
    ($fixtureDirect + '?options=unsafe'),
    ($fixtureDirect + '?sslrootcert=untrusted'),
    ($fixtureDirect + '?%73slmode=disable'),
    ($fixtureDirect + '#fragment'),
    ($fixtureDirect + "`r`nINJECTED=value")
)) {
    Assert-Throws { Normalize-ClinicSupabaseUrl $fixture } 'Invalid/cross-project/insecure fixture must be rejected.'
}
$content = @'
# Preserve comments and unrelated environment values.
OTHER='C:\fixture\'
MULTILINE="first line
DATABASE_MIGRATION_URL=inside-another-value
last line"
DATABASE_MIGRATION_URL=old-fixture
DATABASE_MIGRATION_URL=duplicate-fixture
UNCHANGED=value-with-$-characters
'@
$literal = ConvertTo-ClinicDotEnvLiteral $fixtureDirect
$updated = Set-ClinicDotEnvValue -Content $content -Name DATABASE_MIGRATION_URL -Literal $literal
Assert-True ($updated.Contains("OTHER='C:\fixture\'")) 'Unrelated quoted Windows values must be preserved.'
Assert-True ($updated.Contains("MULTILINE=`"first line`nDATABASE_MIGRATION_URL=inside-another-value`nlast line`"")) 'Assignments inside unrelated multiline values must be preserved.'
Assert-True ($updated.Contains('UNCHANGED=value-with-$-characters')) 'Unrelated literal dollars must be preserved.'
Assert-True (-not $updated.Contains('old-fixture') -and -not $updated.Contains('duplicate-fixture')) 'Old duplicate target assignments must be removed.'
Assert-True ($updated.Contains('DATABASE_MIGRATION_URL=' + $literal)) 'New assignment must be quoted safely.'
Assert-Throws { ConvertTo-ClinicDotEnvLiteral 'unsupported"quote' } 'Native dotenv quote delimiters must be rejected.'
Assert-Throws { Set-ClinicDotEnvValue -Content 'OTHER="unterminated' -Name DATABASE_MIGRATION_URL -Literal $literal } 'Malformed existing environment files must be left untouched.'
Test-ClinicPgOptions -ConnectionUrl $fixtureDirect -Repository $repository
$fixtureFile = Join-Path ([System.IO.Path]::GetTempPath()) ('mixmed-dotenv-test-' + [System.Guid]::NewGuid().ToString('N') + '.env')
try {
    $fixtureText = Set-ClinicDotEnvValue -Content '' -Name CLINIC_SETUP_FIXTURE_URL -Literal $literal
    $fixtureText = Set-ClinicDotEnvValue -Content $fixtureText -Name CLINIC_SETUP_FIXTURE_CA -Literal (ConvertTo-ClinicDotEnvLiteral "first`nsecond")
    [System.IO.File]::WriteAllText($fixtureFile, $fixtureText, [System.Text.UTF8Encoding]::new($false))
    $result = & node "--env-file=$fixtureFile" -e 'if (!process.env.CLINIC_SETUP_FIXTURE_URL?.startsWith("postgresql://") || process.env.CLINIC_SETUP_FIXTURE_CA !== "first\nsecond") process.exit(2); process.stdout.write("fixture parsed");'
    Assert-True ($LASTEXITCODE -eq 0 -and $result -eq 'fixture parsed') 'Saved literals must parse through the real Node dotenv parser.'
} finally {
    if ([System.IO.File]::Exists($fixtureFile)) { [System.IO.File]::Delete($fixtureFile) }
}
Write-Output 'Supabase setup fixture checks passed. No local credentials or remote databases were changed.'
