param([switch]$FunctionsOnly)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$script:ClinicSupabaseProject = 'ijzajozmxncqukwglzlw'

function Normalize-ClinicSupabaseUrl {
    param([Parameter(Mandatory)][string]$Value)
    if ([string]::IsNullOrWhiteSpace($Value) -or $Value -match '[\r\n\s"\\]') {
        throw 'Use one PostgreSQL URL with reserved password characters percent-encoded.'
    }
    try { $uri = [System.Uri]::new($Value, [System.UriKind]::Absolute) }
    catch { throw 'The PostgreSQL URL is invalid.' }
    if ($uri.Scheme -notin @('postgres', 'postgresql') -or $uri.Fragment) {
        throw 'Use a direct/session PostgreSQL URL without a fragment.'
    }
    if ($uri.Port -notin @(-1, 5432)) {
        throw 'Use the direct/session connection on port 5432, not the transaction pooler.'
    }
    $identity = $uri.UserInfo.Split(':', 2)
    if ($identity.Count -ne 2 -or -not $identity[0] -or -not $identity[1] -or -not $uri.AbsolutePath.Trim('/')) {
        throw 'The URL must include the database username, password and database name.'
    }
    $username = [System.Uri]::UnescapeDataString($identity[0])
    $hostName = $uri.Host.ToLowerInvariant()
    $direct = $hostName -eq "db.$script:ClinicSupabaseProject.supabase.co"
    $pooler = $hostName.EndsWith('.pooler.supabase.com', [System.StringComparison]::Ordinal) -and
        $username.EndsWith(".$script:ClinicSupabaseProject", [System.StringComparison]::Ordinal)
    if (-not ($direct -or $pooler)) {
        throw 'The connection does not identify the selected Supabase project.'
    }
    $kept = [System.Collections.Generic.List[string]]::new()
    $query = $uri.Query.TrimStart('?')
    if ($query) {
        foreach ($part in $query.Split('&')) {
            if (-not $part) { continue }
            $pair = $part.Split('=', 2)
            $name = [System.Uri]::UnescapeDataString($pair[0]).ToLowerInvariant()
            $optionValue = if ($pair.Count -eq 2) { [System.Uri]::UnescapeDataString($pair[1]).ToLowerInvariant() } else { '' }
            if ($name -eq 'sslmode') {
                if ($optionValue -notin @('require', 'verify-full')) { throw 'Insecure or unsupported TLS URL parameters are rejected.' }
                # pgOptions enforces verified TLS itself. Removing these safe hints
                # prevents pg's connection-string parser from replacing that object.
                continue
            }
            if ($name -in @('ssl', 'sslcert', 'sslkey', 'sslrootcert', 'options')) {
                throw 'Use the optional CA file input instead of TLS/options URL overrides.'
            }
            $kept.Add($part)
        }
    }
    $base = $Value.Split('?', 2)[0]
    if ($kept.Count) { return $base + '?' + [string]::Join('&', $kept) }
    return $base
}

function ConvertTo-ClinicDotEnvLiteral {
    param([Parameter(Mandatory)][AllowEmptyString()][string]$Value)
    # Node's native dotenv parser does not support escaped quote delimiters.
    # PostgreSQL URLs must percent-encode those characters before reaching here.
    if ($Value.Contains('"') -or $Value.Contains([char]0)) { throw 'The environment value cannot be serialized safely.' }
    $normalized = $Value.Replace("`r`n", "`n").Replace("`r", "`n").Replace("`n", '\n')
    return '"' + $normalized + '"'
}

function Set-ClinicDotEnvValue {
    param([AllowEmptyString()][string]$Content, [Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][string]$Literal)
    if ($Name -notmatch '^[A-Z_][A-Z0-9_]*$') { throw 'Invalid environment variable name.' }
    $newline = if ($Content.Contains("`r`n")) { "`r`n" } else { "`n" }
    $lines = [System.Text.RegularExpressions.Regex]::Split($Content, '(?<=\n)')
    $result = [System.Text.StringBuilder]::new()
    $written = $false
    for ($index = 0; $index -lt $lines.Count; $index++) {
        $line = $lines[$index]
        if (-not $line) { continue }
        $block = [System.Text.StringBuilder]::new($line)
        $match = [System.Text.RegularExpressions.Regex]::Match($line, '^[ \t]*(?:export[ \t]+)?(?<name>[A-Za-z_][A-Za-z0-9_]*)[ \t]*=[ \t]*(?<value>[^\r\n]*)')
        if ($match.Success) {
            $value = $match.Groups['value'].Value
            if ($value.Length -and $value[0] -in @([char]34, [char]39, [char]96)) {
                $quote = $value[0]
                $closed = $value.IndexOf($quote, 1) -ge 0
                while (-not $closed -and $index + 1 -lt $lines.Count) {
                    $index++
                    [void]$block.Append($lines[$index])
                    $closed = $lines[$index].IndexOf($quote) -ge 0
                }
                if (-not $closed) { throw 'Existing environment file has an unterminated quoted value; no changes were saved.' }
            }
        }
        if ($match.Success -and $match.Groups['name'].Value -eq $Name) {
            if (-not $written) {
                [void]$result.Append($Name + '=' + $Literal + $newline)
                $written = $true
            }
        } else { [void]$result.Append($block.ToString()) }
    }
    if (-not $written) {
        if ($result.Length -and -not $result.ToString().EndsWith("`n")) { [void]$result.Append($newline) }
        [void]$result.Append($Name + '=' + $Literal + $newline)
    }
    return $result.ToString()
}

function Test-ClinicPgOptions {
    param([Parameter(Mandatory)][string]$ConnectionUrl, [Parameter(Mandatory)][string]$Repository, [AllowEmptyString()][string]$Certificate = '')
    $node = (Get-Command node -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
    $info = [System.Diagnostics.ProcessStartInfo]::new()
    $info.FileName = $node
    $info.WorkingDirectory = $Repository
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.ArgumentList.Add('-e')
    # Actual connection validation only. There is no pg client/pool or network call.
    $info.ArgumentList.Add('try { const { pgOptions } = require(process.env.MIXMED_SETUP_CONFIG_PATH); const value = pgOptions({ ...process.env, NODE_ENV: "production", DATABASE_URL: process.env.MIXMED_SETUP_DATABASE_URL, DATABASE_SSL_CA: process.env.MIXMED_SETUP_DATABASE_CA, DATABASE_CONNECTION_LIMIT: "3" }); if (value.ssl?.rejectUnauthorized !== true) process.exit(2); } catch { process.exit(2); }')
    $info.Environment['MIXMED_SETUP_CONFIG_PATH'] = [System.IO.Path]::Combine($Repository, 'admin-console', 'lib', 'postgres-config.ts')
    $info.Environment['MIXMED_SETUP_DATABASE_URL'] = $ConnectionUrl
    $info.Environment['MIXMED_SETUP_DATABASE_CA'] = $Certificate
    $child = [System.Diagnostics.Process]::new()
    $child.StartInfo = $info
    try {
        if (-not $child.Start()) { throw 'Unable to start local PostgreSQL configuration validation.' }
        if (-not $child.WaitForExit(15000)) {
            $child.Kill($true)
            throw 'Local PostgreSQL configuration validation timed out.'
        }
        # Discard captured diagnostics; dependency errors must not echo secrets.
        [void]$child.StandardOutput.ReadToEnd()
        [void]$child.StandardError.ReadToEnd()
        if ($child.ExitCode -ne 0) { throw 'Local pgOptions validation failed. Check Node.js 24+, the URL and TLS settings.' }
    } finally {
        $info.Environment.Remove('MIXMED_SETUP_DATABASE_URL') | Out-Null
        $info.Environment.Remove('MIXMED_SETUP_DATABASE_CA') | Out-Null
        $child.Dispose()
    }
}

if ($FunctionsOnly) { return }

$secureUrl = $null
$plainUrl = $null
$normalizedUrl = $null
$tempPath = $null
try {
    $repository = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
    $targetDirectory = [System.IO.Path]::Combine($repository, 'admin-console')
    $target = [System.IO.Path]::Combine($targetDirectory, '.env.local')
    if ((Get-Item -LiteralPath $targetDirectory -Force).Attributes -band [System.IO.FileAttributes]::ReparsePoint) { throw 'Refusing a linked configuration directory.' }
    if ((Test-Path -LiteralPath $target) -and ((Get-Item -LiteralPath $target -Force).Attributes -band [System.IO.FileAttributes]::ReparsePoint)) { throw 'Refusing a linked environment file.' }
    & git -C $repository check-ignore --quiet -- admin-console/.env.local
    if ($LASTEXITCODE -ne 0) { throw 'The local environment file must be ignored and untracked before saving credentials.' }
    $original = if ([System.IO.File]::Exists($target)) { [System.IO.File]::ReadAllText($target) } else { '' }
    Write-Host 'Configure only the selected Supabase project. No database operations will run.'
    $secureUrl = Read-Host 'Paste direct/session PostgreSQL URL from Supabase Connect (hidden)' -AsSecureString
    $pointer = [System.IntPtr]::Zero
    try {
        $pointer = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureUrl)
        $plainUrl = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        $normalizedUrl = Normalize-ClinicSupabaseUrl -Value $plainUrl
    } finally {
        if ($pointer -ne [System.IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
        $plainUrl = $null
        if ($secureUrl) { $secureUrl.Dispose(); $secureUrl = $null }
    }
    $certificate = ''
    $certificatePath = Read-Host 'Optional provider CA PEM file path (Enter to retain existing CA setting)'
    if ($certificatePath) {
        $certificateFile = Get-Item -LiteralPath $certificatePath -ErrorAction Stop
        if ($certificateFile.PSIsContainer -or $certificateFile.Length -gt 262144) { throw 'Choose a provider CA certificate file smaller than 256 KiB.' }
        $certificate = [System.IO.File]::ReadAllText($certificateFile.FullName)
        if ($certificate -match 'PRIVATE KEY' -or $certificate -notmatch '-----BEGIN CERTIFICATE-----' -or $certificate -notmatch '-----END CERTIFICATE-----') { throw 'Choose a public PEM CA certificate, not a private key.' }
    }
    Test-ClinicPgOptions -ConnectionUrl $normalizedUrl -Repository $repository -Certificate $certificate
    $updated = Set-ClinicDotEnvValue -Content $original -Name 'DATABASE_MIGRATION_URL' -Literal (ConvertTo-ClinicDotEnvLiteral -Value $normalizedUrl)
    if ($certificatePath) { $updated = Set-ClinicDotEnvValue -Content $updated -Name 'DATABASE_SSL_CA' -Literal (ConvertTo-ClinicDotEnvLiteral -Value $certificate) }
    $current = if ([System.IO.File]::Exists($target)) { [System.IO.File]::ReadAllText($target) } else { '' }
    if ($current -cne $original) { throw 'The environment file changed during setup; retry to preserve concurrent edits.' }
    $tempPath = [System.IO.Path]::Combine($targetDirectory, '.env.local.' + [System.Guid]::NewGuid().ToString('N') + '.tmp')
    [System.IO.File]::WriteAllText($tempPath, $updated, [System.Text.UTF8Encoding]::new($false))
    if ([System.IO.File]::Exists($target)) { [System.IO.File]::Replace($tempPath, $target, $null) }
    else { [System.IO.File]::Move($tempPath, $target) }
    $tempPath = $null
    $updated = $null
    $original = $null
    $current = $null
    Write-Host 'Saved validated operations connection locally. Other environment values were preserved. No remote changes were made.'
} catch {
    Write-Error 'Supabase connection setup did not finish. Check the selected project, direct/session URL, verified TLS, Node.js 24+ and ignored local environment file. Credentials were not displayed.'
    exit 1
} finally {
    if ($secureUrl) { $secureUrl.Dispose() }
    $plainUrl = $null
    $normalizedUrl = $null
    if ($tempPath -and [System.IO.File]::Exists($tempPath)) { [System.IO.File]::Delete($tempPath) }
}
