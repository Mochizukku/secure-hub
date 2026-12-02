<?php

// Router for PHP's built-in server: serve real files, send everything else to Mautic.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/';
$file = __DIR__.'/app'.$path;

if ($path !== '/' && is_file($file)) {
    return false;
}

$_SERVER['SCRIPT_NAME'] = '/index.php';
$_SERVER['SCRIPT_FILENAME'] = __DIR__.'/app/index.php';

chdir(__DIR__.'/app');
require __DIR__.'/app/index.php';
