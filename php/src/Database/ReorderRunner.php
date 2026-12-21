<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Table;

/**
 * Executes atomic row reordering (`POST _records/{resource}/_reorder` and
 * `POST _relations/{resource}/{parent}/{relation}/_reorder`), enforcing the 200-row cap,
 * per-record `canUpdate` checks, exact scope-set match, and optional `beforeReorder` hook.
 */
final class ReorderRunner
{
    public const int MAX_ROWS = 200;

    /**
     * Answers `POST {path}/_records/{resource}/_reorder` (`204`), checking `isReorderable` (`404`)
     * and `canViewAny` (`403`) before inspecting the request body (`403` beats `422`).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function runForResource(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
    ): Response {
        $table = $resourceClass::table(Table::make());
        if (! $table->isReorderable()) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $scope = RecordScope::query($resourceClass, $user, RecordScope::SCOPE_LIVE);

        return self::runForScope($request, $panel, $user, $resourceClass, $table, $scope);
    }

    /**
     * Reorders `$scope` according to `ReorderRequest.keys` on `$table->getReorderColumn()`.
     * Shared by top-level resource tables and `has_many` relation managers.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  Builder<Model>  $scope
     */
    public static function runForScope(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Table $table,
        Builder $scope,
    ): Response {
        $reorderColumn = $table->getReorderColumn();
        if ($reorderColumn === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $locale = $panel->getLocale();
        $keys = self::parseKeysFromRequest($request);
        if ($keys === null) {
            return ValidationText::response($locale, ['keys' => [self::keysMessage($locale)]]);
        }

        $count = count($keys);
        if ($count < 1 || $count > self::MAX_ROWS || count(array_unique($keys)) !== $count) {
            return ValidationText::response($locale, ['keys' => [self::keysMessage($locale)]]);
        }

        $conn = $scope->getModel()->getConnectionName();
        $beforeHook = $table->getBeforeReorder();

        try {
            DB::connection($conn)->transaction(
                static function () use ($scope, $resourceClass, $user, $keys, $reorderColumn, $beforeHook, $locale): void {
                    $records = (clone $scope)->limit(self::MAX_ROWS + 1)->get();
                    if ($records->count() > self::MAX_ROWS) {
                        throw ValidationException::withMessages(['keys' => [self::tooManyMessage($locale)]]);
                    }

                    foreach ($records as $record) {
                        if (! $resourceClass::canUpdate($user, $record)) {
                            throw new RuntimeException('__TINOLEAF_REORDER_FORBIDDEN__');
                        }
                    }

                    /** @var array<string, Model> $byKey */
                    $byKey = [];
                    foreach ($records as $record) {
                        $byKey[Values::key($record->getKey())] = $record;
                    }

                    if (count($byKey) !== count($keys)) {
                        throw ValidationException::withMessages(['keys' => [self::changedMessage($locale)]]);
                    }

                    $ordered = [];
                    foreach ($keys as $key) {
                        if (! isset($byKey[$key])) {
                            throw ValidationException::withMessages(['keys' => [self::changedMessage($locale)]]);
                        }
                        $ordered[] = $byKey[$key];
                    }

                    if ($beforeHook !== null) {
                        $beforeHook($user, new EloquentCollection($ordered));
                    }

                    foreach ($ordered as $idx => $record) {
                        $record->forceFill([$reorderColumn => $idx + 1]);
                        $record->save();
                    }
                },
            );
        } catch (ValidationException $e) {
            return ValidationText::response($locale, $e->errors());
        } catch (Throwable $e) {
            if ($e->getMessage() === '__TINOLEAF_REORDER_FORBIDDEN__') {
                return self::errorResponse(403, 'This action is unauthorized.');
            }

            throw $e;
        }

        return new Response('', 204);
    }

    /**
     * @return list<string>|null
     */
    private static function parseKeysFromRequest(Request $request): ?array
    {
        $body = RecordWriter::decodeJsonObjectBody($request);
        if ($body === null || ! array_key_exists('keys', $body)) {
            return null;
        }

        $rawKeys = $body['keys'];
        if (! is_array($rawKeys) || ($rawKeys !== [] && ! array_is_list($rawKeys))) {
            return null;
        }

        $keys = [];
        foreach ($rawKeys as $item) {
            if (! is_string($item) || $item === '') {
                return null;
            }
            $keys[] = $item;
        }

        return $keys;
    }

    private static function keysMessage(Locale $locale): string
    {
        return $locale === Locale::En
            ? 'The order must list 1 to 200 rows, none twice.'
            : 'Danh sách thứ tự phải có từ 1 đến 200 dòng, không dòng nào lặp lại.';
    }

    private static function tooManyMessage(Locale $locale): string
    {
        return $locale === Locale::En
            ? 'The list has more than 200 rows, so it cannot be reordered.'
            : 'Danh sách quá 200 dòng nên không đổi thứ tự được.';
    }

    private static function changedMessage(Locale $locale): string
    {
        return $locale === Locale::En
            ? 'The list has changed; reload the page.'
            : 'Danh sách đã thay đổi, hãy tải lại trang.';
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
