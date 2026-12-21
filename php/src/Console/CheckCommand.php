<?php

declare(strict_types=1);

namespace Tinoleaf\Console;

use Illuminate\Console\Command;
use Throwable;
use Tinoleaf\Console\Support\SchemaChecker;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tinoleaf;

/**
 * tinoleaf:check: runs static `Panel::check()` across all registered panels and verifies every
 * declared table, column, relationship target, and pivot table against the database via `Schema::getColumns`.
 */
final class CheckCommand extends Command
{
    protected $signature = 'tinoleaf:check';

    protected $description = 'Check Tinoleaf panel configuration and database columns';

    public function handle(): int
    {
        $panels = Tinoleaf::panels();
        if ($panels === []) {
            $this->info('Không có panel Tinoleaf nào được đăng ký.');

            return self::SUCCESS;
        }

        $errors = [];
        $staticallyValid = [];

        foreach ($panels as $panel) {
            try {
                $panel->check();
                $staticallyValid[] = $panel;
            } catch (Throwable $e) {
                $id = $panel->getId();
                $errors[] = $panel->getLocale() === Locale::En
                    ? "Panel `{$id}`: configuration error — {$e->getMessage()}"
                    : "Panel `{$id}`: lỗi cấu hình — {$e->getMessage()}";
            }
        }

        // Cross-panel checks (duplicate path/id, nested paths) when every individual panel passed.
        if (count($staticallyValid) === count($panels)) {
            try {
                Tinoleaf::check();
            } catch (Throwable $e) {
                $locale = $panels[0]->getLocale();
                $errors[] = $locale === Locale::En
                    ? "Configuration error — {$e->getMessage()}"
                    : "Lỗi cấu hình — {$e->getMessage()}";
            }
        }

        foreach ($staticallyValid as $panel) {
            foreach (SchemaChecker::checkPanel($panel) as $dbError) {
                $errors[] = $dbError;
            }
        }

        if ($errors !== []) {
            foreach ($errors as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }

        foreach ($panels as $panel) {
            $id = $panel->getId();
            $count = count($panel->getResources());
            $this->info($panel->getLocale() === Locale::En
                ? sprintf('Panel `%s`: OK (%d %s).', $id, $count, $count === 1 ? 'resource' : 'resources')
                : sprintf('Panel `%s`: hợp lệ (%d resource).', $id, $count));
        }

        return self::SUCCESS;
    }
}
