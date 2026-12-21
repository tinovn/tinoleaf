<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

use Illuminate\Console\Command;
use InvalidArgumentException;
use RuntimeException;

/**
 * Creates generated files with fopen(..., 'x') so existing files and dangling symlinks are never overwritten.
 */
final class SafeFileWriter
{
    /**
     * Writes $contents to $relative under $basePath only if nothing is there (including a dangling symlink).
     * When the path already exists, the existing file is untouched and $contents is printed to the command output.
     *
     * @return bool true when the file was created; false when it already existed.
     */
    public static function writeNew(
        Command $command,
        Lang $lang,
        string $basePath,
        string $relative,
        string $contents,
    ): bool {
        $normalized = self::normalizeRelative($relative);
        $path = rtrim($basePath, DIRECTORY_SEPARATOR).DIRECTORY_SEPARATOR.str_replace('/', DIRECTORY_SEPARATOR, $normalized);
        $dir = dirname($path);

        if (! is_dir($dir) && ! @mkdir($dir, 0755, true) && ! is_dir($dir)) {
            throw new RuntimeException("Could not create directory {$dir}.");
        }

        // PHP's stream wrapper resolves symlinks before calling open(..., O_EXCL), which would follow a
        // dangling symlink and create its target. Check lstat via is_link() first, then open with 'xb'.
        clearstatcache(true, $path);
        if (is_link($path)) {
            return self::reportExisting($command, $lang, $normalized, $contents);
        }

        $handle = @fopen($path, 'xb');
        if ($handle === false) {
            clearstatcache(true, $path);
            if (file_exists($path) || is_link($path)) {
                return self::reportExisting($command, $lang, $normalized, $contents);
            }

            throw new RuntimeException("Could not create {$normalized}.");
        }

        try {
            $written = 0;
            $total = strlen($contents);
            while ($written < $total) {
                $chunk = fwrite($handle, substr($contents, $written));
                if ($chunk === false || $chunk === 0) {
                    throw new RuntimeException("Could not write {$normalized}.");
                }
                $written += $chunk;
            }
        } finally {
            fclose($handle);
        }

        $command->info($lang->pick("Đã tạo {$normalized}", "Created {$normalized}"));

        return true;
    }

    private static function reportExisting(Command $command, Lang $lang, string $normalized, string $contents): false
    {
        $command->warn($lang->pick(
            "{$normalized} đã có, không ghi đè. Nội dung lệnh định ghi:",
            "{$normalized} exists and was not overwritten. What the command would write:",
        ));
        $command->line(rtrim($contents, "\n"));

        return false;
    }

    private static function normalizeRelative(string $relative): string
    {
        $normalized = str_replace('\\', '/', $relative);
        if ($normalized === '' || str_starts_with($normalized, '/')) {
            throw new InvalidArgumentException("Relative path cannot be empty or absolute: {$relative}");
        }
        foreach (explode('/', $normalized) as $segment) {
            if ($segment === '' || $segment === '.' || $segment === '..') {
                throw new InvalidArgumentException("Invalid relative path segment in: {$relative}");
            }
        }

        return $normalized;
    }
}
