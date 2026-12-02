# Serve the local Mautic install at http://127.0.0.1:8002
param([string]$Php = 'C:\tools\php84\php.exe')

# Windows PHP can't find OpenSSL's config by itself; without it Mautic can't
# create its login certificate and every signed-out page shows "I think I broke it".
$opensslConf = Join-Path (Split-Path $Php) 'extras\ssl\openssl.cnf'
if (Test-Path $opensslConf) { $env:OPENSSL_CONF = $opensslConf }

& $Php -d memory_limit=1G -S 127.0.0.1:8002 (Join-Path $PSScriptRoot 'router.php')
