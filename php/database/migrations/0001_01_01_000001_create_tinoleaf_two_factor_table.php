<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Database\TinoleafMigrations;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::connection($this->getConnection())->hasTable(TinoleafMigrations::TWO_FACTOR_TABLE)) {
            TinoleafMigrations::createTwoFactorTable($this->getConnection());
        }
    }

    public function down(): void
    {
        TinoleafMigrations::dropTwoFactorTable($this->getConnection());
    }
};
