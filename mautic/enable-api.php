<?php

// Turns on Mautic's REST API with basic auth in app/config/local.php (used by SecureTS to sync contacts).
$file = __DIR__.'/app/config/local.php';
require $file;

/** @var array<string, mixed> $parameters */
$parameters['api_enabled'] = true;
$parameters['api_enable_basic_auth'] = true;

file_put_contents($file, "<?php\n\$parameters = ".var_export($parameters, true).";\n");
