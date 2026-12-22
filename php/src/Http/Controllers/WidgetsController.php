<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Carbon\CarbonImmutable;
use Carbon\CarbonTimeZone;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Database\RowProjector;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Panel;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\TableWidgetData;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\TableWidget;
use Tinoleaf\Widgets\Widget;
use Tinoleaf\Widgets\WidgetContext;

/**
 * Answers `GET {path}/_widgets/{id}?range=` (`$defs/StatsData`, `$defs/TableWidgetData`, or
 * `$defs/ChartWidgetData`), checking widget visibility before `?range=` (`403` before `422`) and
 * isolating unexpected failures behind a generic `500` while calling `report()` once.
 */
final class WidgetsController
{
    public const string FAILURE_MESSAGE = 'The widget could not be loaded.';

    public function __invoke(Request $request, string $id): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        [$widget, $ownerPage, $ownerResource] = self::findWidget($panel, $id);
        if ($widget === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if ($ownerPage !== null && ! $ownerPage->allows($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        if ($ownerResource !== null && ! $ownerResource::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        if (! self::canViewWidget($widget, $user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $locale = $panel->getLocale();
        $rawRange = $request->query('range');
        if ($rawRange !== null && ! is_string($rawRange)) {
            return ValidationText::response($locale, ['range' => [I18n::get('unknown_range', $locale)]]);
        }

        $rangeKey = $rawRange ?? '';
        if ($rangeKey !== '' && (! ($widget instanceof ChartWidget) || ! $widget->isValidRange($rangeKey))) {
            return ValidationText::response($locale, ['range' => [I18n::get('unknown_range', $locale)]]);
        }

        try {
            $timezone = new CarbonTimeZone($panel->getTimezone());
            $resolvedPeriod = null;
            $dashboardPeriod = $panel->getDashboardPeriod();
            if ($dashboardPeriod !== null) {
                $rawPeriod = $request->query('period');
                $rawFrom = $request->query('from');
                $rawTo = $request->query('to');
                $rawCompare = $request->query('compare');
                if ($rawPeriod !== null && ! is_string($rawPeriod)) {
                    return ValidationText::response($locale, ['period' => [I18n::get('unknown_period', $locale)]]);
                }
                if ($rawFrom !== null && ! is_string($rawFrom)) {
                    return ValidationText::response($locale, ['from' => [I18n::get('period_date_required', $locale)]]);
                }
                if ($rawTo !== null && ! is_string($rawTo)) {
                    return ValidationText::response($locale, ['to' => [I18n::get('period_date_required', $locale)]]);
                }
                if ($rawCompare !== null && ! is_string($rawCompare)) {
                    return ValidationText::response($locale, ['compare' => [I18n::get('compare_not_allowed', $locale)]]);
                }
                $resolvedPeriod = $dashboardPeriod->resolve(
                    now: CarbonImmutable::now($timezone),
                    timezone: $timezone,
                    locale: $locale,
                    period: $rawPeriod,
                    from: $rawFrom,
                    to: $rawTo,
                    compare: $rawCompare,
                );
            }

            $context = new WidgetContext(
                user: $user,
                timezone: $timezone,
                range: $rangeKey,
                period: $resolvedPeriod,
            );

            $dto = self::loadWidget($widget, $panel, $context, $rangeKey);
            $encoded = Json::encode($dto);

            return new Response(
                $encoded,
                200,
                ['Content-Type' => 'application/json'],
            );
        } catch (AuthenticationException) {
            return self::errorResponse(401, 'Unauthenticated.');
        } catch (AuthorizationException $e) {
            $message = $e->getMessage() !== '' ? $e->getMessage() : 'This action is unauthorized.';

            return self::errorResponse(403, $message);
        } catch (ValidationException $e) {
            /** @var array<string, array<int, string>|string> $errors */
            $errors = $e->errors();

            return ValidationText::response($locale, $errors);
        } catch (HttpExceptionInterface $e) {
            $status = $e->getStatusCode();
            if ($status >= 400 && $status < 500) {
                $message = $e->getMessage() !== ''
                    ? $e->getMessage()
                    : (Response::$statusTexts[$status] ?? 'Error');
                $headers = array_merge($e->getHeaders(), ['Content-Type' => 'application/json']);

                return new Response(
                    Json::encode(new SchemaError(message: $message)),
                    $status,
                    $headers,
                );
            }

            return self::reportAndFail($panel->getId(), $id, $e);
        } catch (Throwable $e) {
            return self::reportAndFail($panel->getId(), $id, $e);
        }
    }

    /**
     * @return array{0: ?Widget, 1: ?CustomPage, 2: ?class-string<\Tinoleaf\Resource>}
     */
    private static function findWidget(Panel $panel, string $id): array
    {
        foreach ($panel->getWidgets() as $candidate) {
            if ($candidate->getId() === $id) {
                return [$candidate, null, null];
            }
        }

        foreach ($panel->getCustomPages() as $customPage) {
            $found = $customPage->findWidget($id);
            if ($found !== null) {
                return [$found, $customPage, null];
            }
        }

        foreach ($panel->getResources() as $resourceClass) {
            $kpis = $resourceClass::listKpis();
            if ($kpis === null) {
                continue;
            }
            foreach ($kpis->getCharts() as $chart) {
                if ($chart->getId() === $id) {
                    return [$chart, null, $resourceClass];
                }
            }
        }

        return [null, null, null];
    }

    private static function canViewWidget(Widget $widget, Authenticatable $user): bool
    {
        $canView = $widget->getCanView();
        if ($canView !== null && ! RecordScope::evalAbility($canView, $user)) {
            return false;
        }

        if ($widget instanceof TableWidget) {
            $resourceClass = $widget->getResourceClass();

            return is_subclass_of($resourceClass, Resource::class) && $resourceClass::canViewAny($user);
        }

        return true;
    }

    private static function loadWidget(
        Widget $widget,
        Panel $panel,
        WidgetContext $context,
        string $rangeKey,
    ): object {
        if ($widget instanceof StatsWidget) {
            return $widget->load($context, $panel->getLocale());
        }

        if ($widget instanceof ChartWidget) {
            return $widget->data($context, $rangeKey);
        }

        if ($widget instanceof TableWidget) {
            return self::loadTableWidget($widget, $panel, $context);
        }

        throw new RuntimeException(sprintf('Unsupported widget type `%s`.', $widget::class));
    }

    private static function loadTableWidget(
        TableWidget $widget,
        Panel $panel,
        WidgetContext $context,
    ): TableWidgetData {
        $user = $context->user;
        $resourceClass = $widget->getResourceClass();
        if (! is_subclass_of($resourceClass, Resource::class)) {
            throw new RuntimeException("Widget `{$widget->getId()}` references invalid resource `{$resourceClass}`.");
        }

        $query = RecordScope::query($resourceClass, $user, RecordScope::SCOPE_LIVE);
        $narrow = $widget->getQueryNarrow();
        if ($narrow !== null) {
            RecordScope::narrow($query, $narrow, $user);
        }
        $narrowCtx = $widget->getQueryNarrowWithContext();
        if ($narrowCtx !== null) {
            $query->where(static function (Builder $sub) use ($narrowCtx, $context): void {
                $narrowCtx($sub, $context);
            });
        }

        $model = $query->getModel();
        $records = $query
            ->orderByDesc($model->qualifyColumn($model->getKeyName()))
            ->limit($widget->getLimit())
            ->get();

        $rows = RowProjector::project(
            panel: $panel,
            user: $user,
            resourceClass: $resourceClass,
            records: $records,
            table: null,
            columns: $widget->getColumns(),
        );

        return new TableWidgetData(data: $rows);
    }

    private static function reportAndFail(string $panelId, string $widgetId, Throwable $e): Response
    {
        $message = sprintf('Tinoleaf widget `%s` on panel `%s`: %s', $widgetId, $panelId, $e->getMessage());
        $wrapped = new class($message, $panelId, $widgetId, $e) extends RuntimeException
        {
            public function __construct(
                string $message,
                private readonly string $panelId,
                private readonly string $widgetId,
                Throwable $previous,
            ) {
                parent::__construct($message, 0, $previous);
            }

            /** @return array{panel_id: string, widget_id: string} */
            public function context(): array
            {
                return [
                    'panel_id' => $this->panelId,
                    'widget_id' => $this->widgetId,
                ];
            }
        };

        report($wrapped);

        return self::errorResponse(500, self::FAILURE_MESSAGE);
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
