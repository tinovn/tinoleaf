<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('categories', function (Blueprint $table): void {
            $table->integer('position')->default(0);
        });

        Schema::table('products', function (Blueprint $table): void {
            $table->json('option_groups')->nullable();
            $table->text('hidden_reason')->nullable();
            $table->integer('position')->default(0);
        });
    }

    public function down(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->dropColumn(['option_groups', 'hidden_reason', 'position']);
        });

        Schema::table('categories', function (Blueprint $table): void {
            $table->dropColumn('position');
        });
    }
};
