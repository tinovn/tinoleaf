<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Cache\RateLimiter;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\Request;
use JsonException;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\TableDensity;
use Tinoleaf\Schema\TablePreferencePayload;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tables\TablePreferencesManager;

/**
 * Answers `GET|PUT|DELETE {path}/_table-preferences/{table_key}` (`schema/v1/http-contract.md` §4).
 *
 * Strictly scoped to `(panel_id, user_id, table_key)` from the signed-in session.
 */
final class TablePreferencesController
{
    public const int PUT_RATE_MAX_ATTEMPTS = 30;

    public const int PUT_RATE_DECAY_SECONDS = 60;

    public function __construct(
        private readonly RateLimiter $limiter,
    ) {}

    public function show(Request $request, string $tableKey): Response
    {
        $resolved = self::resolveContext($request, $tableKey);
        if ($resolved instanceof Response) {
            return $resolved;
        }

        [$panel, $userId, $table] = $resolved;
        $payload = TablePreferencesManager::load($panel->getId(), $userId, $tableKey, $table);

        return self::jsonResponse($payload);
    }

    public function update(Request $request, string $tableKey): Response
    {
        $resolved = self::resolveContext($request, $tableKey);
        if ($resolved instanceof Response) {
            return $resolved;
        }

        [$panel, $userId, $table] = $resolved;
        $locale = $panel->getLocale();

        $rateKey = sprintf('tinoleaf:%s:table-prefs:%s', $panel->getId(), $userId);
        $hits = $this->limiter->increment($rateKey, self::PUT_RATE_DECAY_SECONDS);
        if ($hits > self::PUT_RATE_MAX_ATTEMPTS) {
            $retryAfter = max(1, $this->limiter->availableIn($rateKey));

            return new Response(
                Json::encode(new SchemaError(message: 'Too Many Attempts.')),
                429,
                [
                    'Content-Type' => 'application/json',
                    'Retry-After' => (string) $retryAfter,
                ],
            );
        }

        $rawContent = $request->getContent();
        if (strlen($rawContent) > TablePreferencesManager::MAX_BODY_BYTES) {
            return ValidationText::response($locale, [
                'body' => [I18n::get('table_pref_body_too_large', $locale)],
            ]);
        }

        try {
            $decoded = json_decode($rawContent, true, 16, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            return ValidationText::response($locale, [
                'body' => [I18n::get('table_pref_invalid_payload', $locale)],
            ]);
        }

        if (! is_array($decoded) || array_is_list($decoded)) {
            return ValidationText::response($locale, [
                'body' => [I18n::get('table_pref_invalid_payload', $locale)],
            ]);
        }

        $validated = self::validatePayload($decoded, $table, $locale);
        if ($validated instanceof Response) {
            return $validated;
        }

        TablePreferencesManager::save($panel->getId(), $userId, $tableKey, $validated);

        return self::jsonResponse($validated);
    }

    public function destroy(Request $request, string $tableKey): Response
    {
        $resolved = self::resolveContext($request, $tableKey);
        if ($resolved instanceof Response) {
            return $resolved;
        }

        [$panel, $userId] = $resolved;
        TablePreferencesManager::delete($panel->getId(), $userId, $tableKey);

        return new Response('', 204);
    }

    /**
     * @return array{0: Panel, 1: string, 2: Table}|Response
     */
    private static function resolveContext(Request $request, string $tableKey): array|Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        if (! $panel->hasTablePreferences()) {
            return self::errorResponse(404, 'Not Found');
        }

        $userId = (string) $user->getAuthIdentifier();

        if (str_starts_with($tableKey, 'page--')) {
            $rest = substr($tableKey, 6);
            foreach ($panel->getCustomPages() as $customPage) {
                $prefix = $customPage->getSlug().'--';
                if (! str_starts_with($rest, $prefix)) {
                    continue;
                }
                $blockId = substr($rest, strlen($prefix));
                $pageTable = $customPage->findTable($blockId);
                if ($pageTable === null) {
                    continue;
                }

                $table = $pageTable->buildTable();
                if (! $table->isCustomizable()) {
                    return self::errorResponse(404, 'Not Found');
                }

                $resourceClass = $pageTable->getResourceClass();
                if (! $customPage->allows($user) || ! $resourceClass::canViewAny($user)) {
                    return self::errorResponse(403, 'Forbidden');
                }

                return [$panel, $userId, $table];
            }

            return self::errorResponse(404, 'Not Found');
        }

        $resourceClass = $panel->findResource($tableKey);
        if ($resourceClass === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $table = $resourceClass::table(Table::make());
        if (! $table->isCustomizable()) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'Forbidden');
        }

        return [$panel, $userId, $table];
    }

    /**
     * @param  array<mixed, mixed>  $raw
     */
    private static function validatePayload(array $raw, Table $table, Locale $locale): TablePreferencePayload|Response
    {
        foreach (array_keys($raw) as $key) {
            if (! in_array($key, ['column_order', 'hidden_columns', 'density'], true)) {
                return ValidationText::response($locale, [
                    'body' => [I18n::get('table_pref_invalid_payload', $locale)],
                ]);
            }
        }

        $declared = $table->declaredColumnNames();
        $declaredSet = array_fill_keys($declared, true);
        $lockedSet = array_fill_keys($table->resolvedLockedColumns(), true);

        $columnOrder = self::parseColumnList(
            $raw['column_order'] ?? null,
            'column_order',
            $declaredSet,
            null,
            $locale,
        );
        if ($columnOrder instanceof Response) {
            return $columnOrder;
        }

        $hiddenColumns = self::parseColumnList(
            $raw['hidden_columns'] ?? null,
            'hidden_columns',
            $declaredSet,
            $lockedSet,
            $locale,
        );
        if ($hiddenColumns instanceof Response) {
            return $hiddenColumns;
        }

        if ($declared !== [] && count($hiddenColumns) >= count($declared)) {
            return ValidationText::response($locale, [
                'hidden_columns' => [I18n::get('table_pref_locked_column', $locale)],
            ]);
        }

        $rawDensity = $raw['density'] ?? null;
        $density = is_string($rawDensity) ? TableDensity::tryFrom($rawDensity) : null;
        if ($density === null) {
            return ValidationText::response($locale, [
                'density' => [I18n::get('table_pref_invalid_density', $locale)],
            ]);
        }

        return new TablePreferencePayload(
            column_order: $columnOrder,
            hidden_columns: $hiddenColumns,
            density: $density,
        );
    }

    /**
     * @param  array<string, true>  $declared
     * @param  ?array<string, true>  $locked
     * @return list<string>|Response
     */
    private static function parseColumnList(
        mixed $value,
        string $field,
        array $declared,
        ?array $locked,
        Locale $locale,
    ): array|Response {
        if (! is_array($value) || ! array_is_list($value)) {
            return ValidationText::response($locale, [
                $field => [I18n::get('table_pref_invalid_payload', $locale)],
            ]);
        }

        if (count($value) > TablePreferencesManager::MAX_COLUMNS) {
            return ValidationText::response($locale, [
                $field => [I18n::get('table_pref_too_many_columns', $locale)],
            ]);
        }

        $seen = [];
        /** @var list<string> $out */
        $out = [];
        foreach ($value as $item) {
            if (! is_string($item)) {
                return ValidationText::response($locale, [
                    $field => [I18n::get('table_pref_invalid_payload', $locale)],
                ]);
            }
            if (isset($seen[$item])) {
                return ValidationText::response($locale, [
                    $field => [I18n::get('table_pref_duplicate_column', $locale)],
                ]);
            }
            $seen[$item] = true;

            if (! isset($declared[$item])) {
                return ValidationText::response($locale, [
                    $field => [I18n::get('table_pref_unknown_column', $locale)],
                ]);
            }
            if ($locked !== null && isset($locked[$item])) {
                return ValidationText::response($locale, [
                    $field => [I18n::get('table_pref_locked_column', $locale)],
                ]);
            }

            $out[] = $item;
        }

        return $out;
    }

    private static function jsonResponse(object $dto): Response
    {
        return new Response(
            Json::encode($dto),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    private static function errorResponse(int $status, string $message): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: $message)),
            $status,
            ['Content-Type' => 'application/json'],
        );
    }
}
