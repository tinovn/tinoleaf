<?php

declare(strict_types=1);

namespace Tinoleaf\Tests;

use Orchestra\Testbench\TestCase as Orchestra;
use Tinoleaf\TinoleafServiceProvider;

abstract class TestCase extends Orchestra
{
    /** @return list<class-string> */
    protected function getPackageProviders($app): array
    {
        return [TinoleafServiceProvider::class];
    }

    protected function defineEnvironment($app): void
    {
        $app['config']->set('app.key', 'base64:'.base64_encode(str_repeat('k', 32)));
        $app['config']->set('app.debug', false);
    }
}
