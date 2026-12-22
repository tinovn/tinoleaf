<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Cache\RateLimiter;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Forms\Form;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\GlobalSearchHit;
use Tinoleaf\Schema\GlobalSearchResponse;
use Tinoleaf\Schema\Json;
use Tinoleaf\Search\Search;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;

/**
 * Answers `GET {path}/_search?q=` (`$defs/GlobalSearchResponse`), searching only resources with
 * `globallySearchableColumns()` that the user may list, scoped by `Resource::query($user)` without
 * trashed records, rate-limited to 60 requests per minute per user.
 */
final class GlobalSearchController
{
    public const int PER_RESOURCE = 5;

    public const int MAX_HITS = 20;

    public const int MAX_QUERY_CHARS = 100;

    public const int RATE_MAX_ATTEMPTS = 60;

    public const int RATE_DECAY_SECONDS = 60;

    public function __construct(
        private readonly RateLimiter $limiter,
    ) {}

    public function __invoke(Request $request): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $rateKey = sprintf('tinoleaf:%s:search:%s', $panel->getId(), (string) $user->getAuthIdentifier());
        $hitsCount = $this->limiter->increment($rateKey, self::RATE_DECAY_SECONDS);
        if ($hitsCount > self::RATE_MAX_ATTEMPTS) {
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

        $locale = $panel->getLocale();
        $rawQ = $request->query('q');
        if ($rawQ !== null && ! is_string($rawQ)) {
            return ValidationText::response($locale, ['q' => [I18n::get('search_too_long', $locale)]]);
        }

        $q = mb_trim((string) ($rawQ ?? ''));
        if (mb_strlen($q, 'UTF-8') > self::MAX_QUERY_CHARS) {
            return ValidationText::response($locale, ['q' => [I18n::get('search_too_long', $locale)]]);
        }

        if ($q === '') {
            return self::jsonResponse(new GlobalSearchResponse(hits: []));
        }

        $basePath = rtrim($panel->getPath(), '/');
        $encodedQuery = rawurlencode($q);
        /** @var list<GlobalSearchHit> $hits */
        $hits = [];

        foreach ($panel->getResources() as $resourceClass) {
            $remaining = self::MAX_HITS - count($hits);
            if ($remaining <= 0) {
                break;
            }

            $columns = $resourceClass::globallySearchableColumns();
            if ($columns === [] || ! $resourceClass::canViewAny($user)) {
                continue;
            }

            $query = RecordScope::query($resourceClass, $user, RecordScope::SCOPE_LIVE);
            $model = $query->getModel();
            Search::apply($query, $model->getTable(), $columns, $q);

            $records = $query
                ->orderBy($model->qualifyColumn($columns[0]))
                ->limit(min(self::PER_RESOURCE, $remaining))
                ->get();

            if ($records->isEmpty()) {
                continue;
            }

            $slug = $resourceClass::slug();
            $pluralLabel = $resourceClass::pluralLabel();
            $icon = $resourceClass::icon();
            $resourceTable = $resourceClass::table(Table::make());
            $titleColumn = RecordScope::resolveTitleColumn($resourceClass, $resourceTable);
            $hasInfolist = ResourceInspector::hasDeclaredInfolist($resourceClass)
                && ! $resourceClass::infolist(Infolist::make())->isEmpty();
            $hasForm = ResourceInspector::hasDeclaredForm($resourceClass)
                && ! $resourceClass::form(Form::make())->isEmpty();

            /** @var list<TextColumn> $maskedColumns */
            $maskedColumns = [];
            foreach ($resourceTable->getColumns() as $tblCol) {
                if ($tblCol instanceof TextColumn && $tblCol->getRelationship() === null && $tblCol->isMasked()) {
                    $maskedColumns[] = $tblCol;
                }
            }

            foreach ($records as $record) {
                $key = Values::key($record->getKey());
                $encodedKey = rawurlencode($key);
                $viewable = $resourceClass::canView($user, $record);

                if ($viewable && $hasInfolist) {
                    $href = "{$basePath}/{$slug}/{$encodedKey}";
                } elseif ($viewable && $hasForm && $resourceClass::canUpdate($user, $record)) {
                    $href = "{$basePath}/{$slug}/{$encodedKey}/edit";
                } else {
                    $href = "{$basePath}/{$slug}?q={$encodedQuery}";
                }

                $title = RecordScope::formatRecordTitle($resourceClass, $record, $titleColumn);
                $rawSubtitle = $resourceClass::globalSearchSubtitle($record);
                $subtitle = ($rawSubtitle !== null && $rawSubtitle !== '') ? $rawSubtitle : null;

                foreach ($maskedColumns as $maskedCol) {
                    $rawScalar = Values::scalar($record->getAttribute($maskedCol->column()));
                    if ($rawScalar === null) {
                        continue;
                    }
                    $rawText = (string) $rawScalar;
                    if ($rawText === '') {
                        continue;
                    }
                    $maskedText = $maskedCol->applyMask($rawText);
                    $title = str_replace($rawText, $maskedText, $title);
                    if ($subtitle !== null) {
                        $subtitle = str_replace($rawText, $maskedText, $subtitle);
                    }
                }

                $hits[] = new GlobalSearchHit(
                    resource: $slug,
                    resource_label: $pluralLabel,
                    key: $key,
                    title: $title,
                    href: $href,
                    icon: $icon,
                    subtitle: $subtitle,
                );
            }
        }

        return self::jsonResponse(new GlobalSearchResponse(hits: $hits));
    }

    private static function jsonResponse(object $dto, int $status = 200): Response
    {
        return new Response(
            Json::encode($dto),
            $status,
            ['Content-Type' => 'application/json'],
        );
    }

    private static function errorResponse(int $status, string $message): Response
    {
        return self::jsonResponse(new SchemaError(message: $message), $status);
    }
}
