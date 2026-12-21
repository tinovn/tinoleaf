<?php

declare(strict_types=1);

use App\Http\Controllers\WorkingStoreController;
use Illuminate\Contracts\View\View;
use Illuminate\Support\Facades\Route;

Route::get('/', fn (): View => view('welcome'));

Route::get('/shop/working-store', [WorkingStoreController::class, 'show']);
Route::put('/shop/working-store', [WorkingStoreController::class, 'update']);
