<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Spike;

use Illuminate\Contracts\Http\Kernel;
use Illuminate\Database\Events\ConnectionEstablished;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\ServiceProvider;
use Normalizer;
use Pdo\Sqlite;

final class SpikeProvider extends ServiceProvider
{
    /** @var list<string> */
    public static array $pdoClasses = [];

    public function boot(): void
    {
        $this->app->make(Kernel::class)->prependMiddleware(SpikePanelResponses::class);

        Event::listen(ConnectionEstablished::class, function (ConnectionEstablished $event): void {
            if ($event->connection->getDriverName() !== 'sqlite') {
                return;
            }
            $pdo = $event->connection->getPdo();
            self::$pdoClasses[] = $pdo::class;
            if ($pdo instanceof Sqlite) {
                $pdo->createFunction('tinoleaf_fold', self::fold(...), 1, \PDO::SQLITE_DETERMINISTIC);
            }
        });
    }

    public static function fold(?string $text): ?string
    {
        if ($text === null) {
            return null;
        }
        $text = (string) Normalizer::normalize($text, Normalizer::FORM_D);
        $text = (string) preg_replace('/\p{Mn}+/u', '', $text);

        return mb_strtolower(strtr($text, ['đ' => 'd', 'Đ' => 'd']), 'UTF-8');
    }
}
