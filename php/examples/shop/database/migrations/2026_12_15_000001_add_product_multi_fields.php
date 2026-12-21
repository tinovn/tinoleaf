<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Query\Expression;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $default = DB::getDriverName() === 'mysql'
            ? new Expression('(JSON_ARRAY())')
            : '[]';

        Schema::table('products', function (Blueprint $table) use ($default): void {
            $table->json('options')->default($default);
            $table->json('allergens')->default($default);
            $table->json('channels')->default($default);
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->dropColumn(['options', 'allergens', 'channels']);
        });
    }
};
