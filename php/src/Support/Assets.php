<?php

declare(strict_types=1);

namespace Tinoleaf\Support;

/**
 * The renderer bundle in php/dist: a byte-for-byte copy of crates/tinoleaf-react/dist, served at
 * /vendor/tinoleaf/<file>?id=<hash> (schema/v1/http-contract.md §2).
 */
final class Assets
{
    /** @var array<string, string> */
    private static array $hashes = [];

    public static function directory(): string
    {
        return dirname(__DIR__, 2).DIRECTORY_SEPARATOR.'dist';
    }

    /** The absolute path of a bundle file, or null when the name leaves the bundle or names no file. */
    public static function path(string $file): ?string
    {
        if ($file === '' || str_contains($file, '\\') || str_contains($file, "\0")) {
            return null;
        }
        foreach (explode('/', $file) as $part) {
            if ($part === '' || $part === '.' || $part === '..') {
                return null;
            }
        }
        $root = realpath(self::directory());
        $path = realpath(self::directory().DIRECTORY_SEPARATOR.$file);
        if ($root === false || $path === false || ! is_file($path)) {
            return null;
        }

        return str_starts_with($path, $root.DIRECTORY_SEPARATOR) ? $path : null;
    }

    /** A short content hash that changes whenever the file does. */
    public static function hash(string $file): ?string
    {
        if (isset(self::$hashes[$file])) {
            return self::$hashes[$file];
        }
        $path = self::path($file);
        if ($path === null) {
            return null;
        }

        return self::$hashes[$file] = substr((string) hash_file('sha256', $path), 0, 20);
    }

    /** The URL of a bundle file, root-relative, behind an optional reverse-proxy prefix. */
    public static function url(string $file, string $prefix = ''): string
    {
        return rtrim($prefix, '/').'/vendor/tinoleaf/'.$file.'?id='.(self::hash($file) ?? '');
    }

    public static function contentType(string $file): string
    {
        return match (strtolower(pathinfo($file, PATHINFO_EXTENSION))) {
            'js', 'mjs' => 'text/javascript; charset=utf-8',
            'css' => 'text/css; charset=utf-8',
            'json', 'map' => 'application/json',
            'woff2' => 'font/woff2',
            'woff' => 'font/woff',
            'ttf' => 'font/ttf',
            'svg' => 'image/svg+xml',
            'png' => 'image/png',
            'webp' => 'image/webp',
            'txt' => 'text/plain; charset=utf-8',
            default => 'application/octet-stream',
        };
    }
}
