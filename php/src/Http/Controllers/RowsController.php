<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Database\ListQueryBuilder;
use Tinoleaf\Database\RowProjector;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Tables\Table;

/**
 * Answers `GET {path}/_rows/{resource}` (`$defs/Rows`), enforcing `canViewAny` before query/filter
 * validation (`403` before `422`).
 */
final class RowsController
{
    public function __invoke(Request $request, string $resource): Response
    {
        return $this->index($request, $resource);
    }

    public function index(Request $request, string $resource): Response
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

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $table = $resourceClass::table(Table::make());
        $query = ListQueryBuilder::build($request, $panel, $user, $resourceClass, $table);
        if ($query instanceof Response) {
            return $query;
        }

        $summaryQuery = clone $query;
        $perPage = ListQueryBuilder::pageSize($request->query('per_page'), $table->getExplicitPerPage());
        $paginator = $query->paginate($perPage);
        $summaries = $paginator->total() > 0 ? RowProjector::summarize($summaryQuery, $table) : [];
        $projected = RowProjector::project($panel, $user, $resourceClass, $paginator->items(), $table, includeEditable: true);
        $rows = RowProjector::toRows($paginator, $projected, $summaries);

        return new Response(
            Json::encode($rows),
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
