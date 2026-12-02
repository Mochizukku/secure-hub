<?php

// Same PHP 8.5 Carbon fix the admin app uses.
require_once __DIR__.'/../bootstrap/php85-carbon-compat.php';

$loader = require __DIR__.'/../vendor/autoload.php';
$loader->addPsr4('Tests\\', __DIR__, true);

return $loader;
