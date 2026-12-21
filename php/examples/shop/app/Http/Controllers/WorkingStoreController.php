<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use JsonException;

/**
 * Serves the Shop's "Cửa hàng làm việc" context_picker endpoint (schema v1.13).
 */
final class WorkingStoreController extends Controller
{
    private const string SESSION_KEY = 'shop.working_store';

    private const string ALL_LABEL = 'Tất cả cửa hàng';

    /**
     * @var list<array{value: string, label: string, note: string}>
     */
    private const array STORES = [
        ['value' => 'quan-1', 'label' => 'Cửa hàng Quận 1', 'note' => 'Chi nhánh chính'],
        ['value' => 'quan-3', 'label' => 'Cửa hàng Quận 3', 'note' => 'Bán mang đi'],
        ['value' => 'thu-duc', 'label' => 'Cửa hàng Thủ Đức', 'note' => 'Bếp trung tâm'],
    ];

    public function show(Request $request): JsonResponse
    {
        if ($refused = $this->ensureAdmin($request)) {
            return $refused;
        }

        $raw = $request->session()->get(self::SESSION_KEY);
        $selected = is_string($raw) && $this->isValidStore($raw) ? $raw : null;

        return response()->json([
            'value' => $selected,
            'all_label' => self::ALL_LABEL,
            'options' => self::STORES,
        ]);
    }

    public function update(Request $request): Response|JsonResponse
    {
        if ($refused = $this->ensureAdmin($request)) {
            return $refused;
        }

        try {
            $decoded = json_decode($request->getContent(), true, 16, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return $this->invalidResponse();
        }

        if (! is_array($decoded) || count($decoded) !== 1 || ! array_key_exists('value', $decoded)) {
            return $this->invalidResponse();
        }

        $value = $decoded['value'];
        if ($value === null) {
            $request->session()->forget(self::SESSION_KEY);

            return response()->noContent();
        }

        if (is_string($value) && $this->isValidStore($value)) {
            $request->session()->put(self::SESSION_KEY, $value);

            return response()->noContent();
        }

        return $this->invalidResponse();
    }

    private function ensureAdmin(Request $request): ?JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if (! $user->is_admin || $user->email_verified_at === null || $user->locked_at !== null) {
            return response()->json(['message' => 'This action is unauthorized.'], 403);
        }

        return null;
    }

    private function isValidStore(string $value): bool
    {
        foreach (self::STORES as $store) {
            if ($store['value'] === $value) {
                return true;
            }
        }

        return false;
    }

    private function invalidResponse(): JsonResponse
    {
        return response()->json(['message' => 'Cửa hàng làm việc không hợp lệ.'], 422);
    }
}
