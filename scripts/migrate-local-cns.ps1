param(
  [Parameter(Mandatory=$true)][string]$ProjectUrl,
  [Parameter(Mandatory=$true)][string]$PublishableKey
)
$ErrorActionPreference = "Stop"
if ($PublishableKey -like "sb_secret_*") { throw "Use the publishable key only." }
# Run from the local project root after stopping the development server.
$env:NEXT_PUBLIC_SUPABASE_URL = $ProjectUrl
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY = $PublishableKey
$env:TLI_MIGRATION_USERNAME = Read-Host "Online Admin username"
$secure = Read-Host "Online Admin password" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:TLI_MIGRATION_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  node scripts/migrate-local-cns.mjs --apply --admin
  if ($LASTEXITCODE -ne 0) { throw "Migration stopped. Check the private local console; no active hosted records were overwritten." }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:TLI_MIGRATION_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:TLI_MIGRATION_USERNAME -ErrorAction SilentlyContinue
}
