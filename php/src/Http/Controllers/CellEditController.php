<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Database\RecordWriter;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;

/**
 * Answers `PATCH {path}/_records/{resource}/{key}/_cell` (`200 Saved`), delegating to
 * `RecordWriter::updateCell` so authorization (`403` before `400`/`422`), live-record scoping (`404`),
 * form conditions, and single-field validation match `_records` CRUD.
 */
final class CellEditController
{
    public function __invoke(Request $request, string $resource, string $key): Response
    {
        return $this->update($request, $resource, $key);
    }

    public function update(Request $request, string $resource, string $key): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $resourceClass = $panel->findResource($resource);
        if ($resourceClass === null) {
            return self::errorResponse(404, 'Not Found');
        }

        return RecordWriter::updateCell($request, $panel, $user, $resourceClass, $key);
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
