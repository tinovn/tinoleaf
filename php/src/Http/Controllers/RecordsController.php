<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Database\RecordWriter;
use Tinoleaf\Database\ReorderRunner;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;

/**
 * Answers `_records` CRUD (`GET`, `POST`, `PATCH`, `DELETE`) and `POST _records/{resource}/_reorder`.
 */
final class RecordsController
{
    public function show(Request $request, string $resource, string $key): Response
    {
        [$panel, $user, $resourceClass] = self::resolveTarget($request, $resource);
        if ($panel instanceof Response) {
            return $panel;
        }

        $result = RecordWriter::read($panel, $user, $resourceClass, $key);
        if ($result instanceof Response) {
            return $result;
        }

        return new Response(
            Json::encode($result),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    public function store(Request $request, string $resource): Response
    {
        [$panel, $user, $resourceClass] = self::resolveTarget($request, $resource);
        if ($panel instanceof Response) {
            return $panel;
        }

        return RecordWriter::create($request, $panel, $user, $resourceClass);
    }

    public function update(Request $request, string $resource, string $key): Response
    {
        [$panel, $user, $resourceClass] = self::resolveTarget($request, $resource);
        if ($panel instanceof Response) {
            return $panel;
        }

        return RecordWriter::update($request, $panel, $user, $resourceClass, $key);
    }

    public function destroy(Request $request, string $resource, string $key): Response
    {
        [$panel, $user, $resourceClass] = self::resolveTarget($request, $resource);
        if ($panel instanceof Response) {
            return $panel;
        }

        return RecordWriter::destroy($panel, $user, $resourceClass, $key);
    }

    public function reorder(Request $request, string $resource): Response
    {
        [$panel, $user, $resourceClass] = self::resolveTarget($request, $resource);
        if ($panel instanceof Response) {
            return $panel;
        }

        return ReorderRunner::runForResource($request, $panel, $user, $resourceClass);
    }

    /**
     * @return array{0: Panel, 1: Authenticatable, 2: class-string<\Tinoleaf\Resource>}|array{0: Response, 1: null, 2: null}
     */
    private static function resolveTarget(Request $request, string $resource): array
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return [self::errorResponse(401, 'Unauthenticated.'), null, null];
        }

        $resourceClass = $panel->findResource($resource);
        if ($resourceClass === null) {
            return [self::errorResponse(404, 'Not Found'), null, null];
        }

        return [$panel, $user, $resourceClass];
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
