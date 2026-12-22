<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Carbon\CarbonTimeZone;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Widgets\WidgetContext;

/**
 * Answers `GET {path}/_list-kpis/{resource}` (`$defs/ListKpisData`, `schema/v1` 1.20).
 *
 * Security check order:
 * `401` (unauthenticated) -> `403` (`!panel.access`) -> `404` (unknown resource or no `listKpis()`)
 * -> `403` (`!$resourceClass::canViewAny($user)`) -> `200 ListKpisData`.
 */
final class ListKpisController
{
    public function __invoke(Request $request, string $resource): Response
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

        $kpis = $resourceClass::listKpis();
        if ($kpis === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $context = new WidgetContext(
            user: $user,
            timezone: new CarbonTimeZone($panel->getTimezone()),
        );

        $data = $kpis->loadData($context, $panel->getId(), $resourceClass::slug());

        return new Response(
            Json::encode($data),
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
