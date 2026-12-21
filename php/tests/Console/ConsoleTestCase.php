<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use Illuminate\Console\Command;
use Illuminate\Contracts\Console\Kernel;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;
use Tinoleaf\Tests\TestCase;

abstract class ConsoleTestCase extends TestCase
{
    /** @var list<string> */
    private array $tempDirs = [];

    protected function defineEnvironment($app): void
    {
        parent::defineEnvironment($app);

        $app['config']->set('database.default', 'testing');
        $app['config']->set('database.connections.testing', [
            'driver' => 'sqlite',
            'database' => ':memory:',
            'prefix' => '',
            'foreign_key_constraints' => true,
        ]);
    }

    protected function tearDown(): void
    {
        foreach ($this->tempDirs as $dir) {
            self::removeDirectory($dir);
        }
        $this->tempDirs = [];

        parent::tearDown();
    }

    protected function makeTempDir(): string
    {
        $dir = sys_get_temp_dir().DIRECTORY_SEPARATOR.'tinoleaf-console-'.bin2hex(random_bytes(8));
        mkdir($dir, 0755, true);
        $this->tempDirs[] = $dir;

        return $dir;
    }

    protected function registerConsoleCommand(Command $command): void
    {
        /** @var \Illuminate\Foundation\Console\Kernel $kernel */
        $kernel = $this->app->make(Kernel::class);
        $kernel->registerCommand($command);
    }

    protected function assertPhpLintPasses(string $path): void
    {
        $this->assertFileExists($path);

        $descriptors = [
            0 => ['pipe', 'r'],
            1 => ['pipe', 'w'],
            2 => ['pipe', 'w'],
        ];
        $process = proc_open([PHP_BINARY, '-l', $path], $descriptors, $pipes);
        $this->assertIsResource($process, "Failed to invoke php -l on {$path}");

        fclose($pipes[0]);
        $stdout = stream_get_contents($pipes[1]);
        $stderr = stream_get_contents($pipes[2]);
        fclose($pipes[1]);
        fclose($pipes[2]);
        $exitCode = proc_close($process);

        $this->assertSame(0, $exitCode, "php -l failed for {$path}:\n{$stdout}\n{$stderr}");
    }

    protected function assertPintPasses(string $path): void
    {
        $repoRoot = dirname(__DIR__, 3);
        $pintBin = $repoRoot.'/vendor/bin/pint';
        $pintConfig = $repoRoot.'/pint.json';
        if (! is_file($pintBin)) {
            return;
        }

        $descriptors = [
            0 => ['pipe', 'r'],
            1 => ['pipe', 'w'],
            2 => ['pipe', 'w'],
        ];
        $process = proc_open([PHP_BINARY, $pintBin, '--config', $pintConfig, '--test', $path], $descriptors, $pipes);
        $this->assertIsResource($process, "Failed to invoke pint on {$path}");

        fclose($pipes[0]);
        $stdout = stream_get_contents($pipes[1]);
        $stderr = stream_get_contents($pipes[2]);
        fclose($pipes[1]);
        fclose($pipes[2]);
        $exitCode = proc_close($process);

        $this->assertSame(0, $exitCode, "pint --test failed for {$path}:\n{$stdout}\n{$stderr}");
    }

    /**
     * Strips all PHP comments and docblocks so assertions inspect only executable PHP code.
     */
    protected static function codeOnly(string $source): string
    {
        $out = '';
        foreach (token_get_all($source) as $token) {
            if (is_string($token)) {
                $out .= $token;

                continue;
            }
            if ($token[0] === T_COMMENT || $token[0] === T_DOC_COMMENT) {
                continue;
            }
            $out .= $token[1];
        }

        return $out;
    }

    private static function removeDirectory(string $dir): void
    {
        if (! is_dir($dir)) {
            return;
        }
        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($dir, RecursiveDirectoryIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST,
        );
        /** @var SplFileInfo $item */
        foreach ($iterator as $item) {
            $path = $item->getPathname();
            if ($item->isLink() || $item->isFile()) {
                @unlink($path);
            } elseif ($item->isDir()) {
                @rmdir($path);
            }
        }
        @rmdir($dir);
    }
}
