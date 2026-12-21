<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Spike;

use Illuminate\Foundation\Application;
use PHPUnit\Framework\Attributes\DataProvider;
use Tinoleaf\Tests\TestCase;

final class EnvironmentTest extends TestCase
{
    public function test_runs_on_php_84_or_later_and_laravel_13(): void
    {
        $this->assertTrue(version_compare(PHP_VERSION, '8.4.0', '>='), PHP_VERSION);
        $this->assertStringStartsWith('13.', Application::VERSION);
    }

    /** @return iterable<string, array{string}> */
    public static function extensions(): iterable
    {
        foreach (['pdo_sqlite', 'mbstring', 'intl', 'fileinfo', 'openssl', 'json'] as $name) {
            yield $name => [$name];
        }
    }

    #[DataProvider('extensions')]
    public function test_extension_is_loaded(string $name): void
    {
        $this->assertTrue(extension_loaded($name), $name);
    }
}
