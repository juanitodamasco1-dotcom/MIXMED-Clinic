$ErrorActionPreference = 'Stop'
$databaseSecret = Read-Host 'Supabase database password (for project ijzajozmxncqukwglzlw)' -AsSecureString
$adminName = Read-Host 'Admin full name (for display)'
$adminEmail = Read-Host 'Admin email address (used to sign in)'
$adminSecret = Read-Host 'New admin password (12-128 characters)' -AsSecureString
$confirmationSecret = Read-Host 'Confirm admin password' -AsSecureString
function Convert-LocalSecret($secret) {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}
try {
    $adminPassword = Convert-LocalSecret $adminSecret
    if ($adminPassword -cne (Convert-LocalSecret $confirmationSecret)) { throw 'Admin passwords do not match.' }
    $payload = @{ databasePassword = (Convert-LocalSecret $databaseSecret); adminName = $adminName; adminEmail = $adminEmail; adminPassword = $adminPassword } | ConvertTo-Json -Compress
    $payload | & node (Join-Path $PSScriptRoot 'connect-clinic.cjs')
    if ($LASTEXITCODE -ne 0) { throw 'Setup did not complete. See the message above.' }
} finally {
    $payload = $null
    $adminPassword = $null
    $databaseSecret.Dispose()
    $adminSecret.Dispose()
    $confirmationSecret.Dispose()
}
