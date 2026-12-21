<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\NotificationsListResponse;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Schema\NotificationsUnreadCount;
use Tinoleaf\Schema\PanelNotificationItem;
use Tinoleaf\Support\KeyParser;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Support\Values;
use Tinoleaf\Tinoleaf;

/**
 * Answers `GET {path}/_notifications`, `POST {path}/_notifications/{id}/read`, and
 * `POST {path}/_notifications/read-all`, strictly scoped to `(panel_id, recipient_id)`.
 */
final class NotificationsController
{
    public const int PER_PAGE = 30;

    public function index(Request $request): Response
    {
        [$panel, $recipientId] = self::resolveInbox($request);
        if ($panel instanceof Response) {
            return $panel;
        }

        $rawUnreadOnly = $request->query('unread_only');
        if ($rawUnreadOnly === null || $rawUnreadOnly === '' || $rawUnreadOnly === 'false') {
            $unreadOnly = false;
        } elseif ($rawUnreadOnly === 'true') {
            $unreadOnly = true;
        } else {
            return ValidationText::response(
                $panel->getLocale(),
                ['unread_only' => ['The unread_only field must be true or false.']],
            );
        }

        $panelId = $panel->getId();
        $query = self::inboxQuery($panelId, $recipientId);
        if ($unreadOnly) {
            $query->whereNull('read_at');
        }

        $rows = $query
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(self::PER_PAGE)
            ->get();

        $appTimezone = (string) config('app.timezone', 'UTC');
        /** @var list<PanelNotificationItem> $items */
        $items = [];
        foreach ($rows as $row) {
            $rawStatus = isset($row->status) && is_string($row->status) ? $row->status : '';
            $status = NotificationStatus::tryFrom($rawStatus) ?? NotificationStatus::Info;
            $body = isset($row->body) && is_string($row->body) && $row->body !== '' ? $row->body : null;
            $href = isset($row->href) && is_string($row->href) && $row->href !== '' && UrlRule::isSafeRelative($row->href)
                ? $row->href
                : null;
            $createdAt = Values::datetime($row->created_at ?? null, $appTimezone)
                ?? CarbonImmutable::now('UTC')->toRfc3339String();

            $items[] = new PanelNotificationItem(
                id: Values::key($row->id),
                status: $status,
                title: (string) ($row->title ?? ''),
                read: ($row->read_at ?? null) !== null,
                created_at: $createdAt,
                body: $body,
                href: $href,
            );
        }

        $dto = new NotificationsListResponse(
            unread_count: self::unreadCount($panelId, $recipientId),
            items: $items,
        );

        return self::jsonResponse($dto);
    }

    public function read(Request $request, string $id): Response
    {
        [$panel, $recipientId] = self::resolveInbox($request);
        if ($panel instanceof Response) {
            return $panel;
        }

        $parsedId = KeyParser::parseInt($id);
        if ($parsedId === null) {
            return self::errorResponse(404, 'Not Found');
        }

        $panelId = $panel->getId();
        $exists = self::inboxQuery($panelId, $recipientId)
            ->where('id', '=', $parsedId)
            ->exists();

        if (! $exists) {
            return self::errorResponse(404, 'Not Found');
        }

        $now = CarbonImmutable::now();
        self::inboxQuery($panelId, $recipientId)
            ->where('id', '=', $parsedId)
            ->whereNull('read_at')
            ->update([
                'read_at' => $now,
                'updated_at' => $now,
            ]);

        return self::jsonResponse(new NotificationsUnreadCount(
            unread_count: self::unreadCount($panelId, $recipientId),
        ));
    }

    public function readAll(Request $request): Response
    {
        [$panel, $recipientId] = self::resolveInbox($request);
        if ($panel instanceof Response) {
            return $panel;
        }

        $now = CarbonImmutable::now();
        self::inboxQuery($panel->getId(), $recipientId)
            ->whereNull('read_at')
            ->update([
                'read_at' => $now,
                'updated_at' => $now,
            ]);

        return self::jsonResponse(new NotificationsUnreadCount(unread_count: 0));
    }

    /**
     * @return array{0: Panel, 1: string}|array{0: Response, 1: null}
     */
    private static function resolveInbox(Request $request): array
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return [self::errorResponse(401, 'Unauthenticated.'), null];
        }

        if (! $panel->hasDatabaseNotifications()) {
            return [self::errorResponse(404, 'Not Found'), null];
        }

        return [$panel, (string) $user->getAuthIdentifier()];
    }

    private static function inboxQuery(string $panelId, string $recipientId): Builder
    {
        return DB::table(Tinoleaf::NOTIFICATIONS_TABLE)
            ->where('panel_id', '=', $panelId)
            ->where('recipient_id', '=', $recipientId);
    }

    private static function unreadCount(string $panelId, string $recipientId): int
    {
        return self::inboxQuery($panelId, $recipientId)
            ->whereNull('read_at')
            ->count();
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
