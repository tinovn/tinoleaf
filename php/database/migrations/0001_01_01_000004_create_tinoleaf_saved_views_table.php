<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Database\TinoleafMigrations;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::connection($this->getConnection())->hasTable(TinoleafMigrations::SAVED_VIEWS_TABLE)) {
            TinoleafMigrations::createSavedViewsTable($this->getConnection());
        }
    }

    public function down(): void
    {
        TinoleafMigrations::dropSavedViewsTable($this->getConnection());
    }
};
