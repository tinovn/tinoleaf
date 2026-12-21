<?php

declare(strict_types=1);

namespace Tinoleaf;

use Illuminate\Http\Request;

/**
 * Authenticated panel request metadata exposed to resource hooks and custom actions.
 *
 * Attached by `PanelAccess` after `access` and `loginGuard` pass, and removed from `$request->attributes`
 * in a `finally` block when the panel request completes.
 */
final readonly class RequestContext
{
    public const string ATTRIBUTE = 'tinoleaf.request_context';

    public function __construct(
        public string $panelId,
        public string $userId,
        public string $userRoles,
        public string $ip,
        public ?int $port,
        public string $requestId,
    ) {}

    /**
     * Returns the context of the currently active authenticated panel request, or null outside one.
     */
    public static function current(): ?self
    {
        if (! function_exists('app') || ! app()->bound('request')) {
            return null;
        }

        return self::fromRequest(app('request'));
    }

    public static function fromRequest(Request $request): ?self
    {
        $context = $request->attributes->get(self::ATTRIBUTE);

        return $context instanceof self ? $context : null;
    }

    public static function attach(Request $request, self $context): void
    {
        $request->attributes->set(self::ATTRIBUTE, $context);
    }

    public static function detach(Request $request): void
    {
        $request->attributes->remove(self::ATTRIBUTE);
    }

    public static function fromHttpRequest(
        Request $request,
        string $panelId,
        string $userId,
        string $userRoles = '',
    ): self {
        return new self(
            panelId: $panelId,
            userId: $userId,
            userRoles: trim($userRoles),
            ip: (string) ($request->ip() ?? ''),
            port: self::sourcePort($request),
            requestId: self::resolveRequestId($request),
        );
    }

    /**
     * Resolves the request correlation id from `X-Request-Id` (1..128 safe chars) or generates one.
     */
    public static function resolveRequestId(Request $request): string
    {
        $existing = $request->attributes->get('tinoleaf.request_id');
        if (is_string($existing) && $existing !== '') {
            return $existing;
        }

        $header = $request->headers->get('X-Request-Id');
        if (is_string($header) && preg_match('/^[A-Za-z0-9._:-]{1,128}$/', $header) === 1) {
            $request->attributes->set('tinoleaf.request_id', $header);

            return $header;
        }

        $generated = bin2hex(random_bytes(16));
        $request->attributes->set('tinoleaf.request_id', $generated);

        return $generated;
    }

    /**
     * Extracts the client's source port: the connection's own port when the client is the direct peer,
     * or behind a trusted proxy the port attached to the client's entry in `X-Forwarded-For` (never `X-Forwarded-Port`).
     */
    public static function sourcePort(Request $request): ?int
    {
        $remoteAddr = $request->server->get('REMOTE_ADDR');
        $peer = is_string($remoteAddr) ? $remoteAddr : '';

        $rawPort = $request->server->get('REMOTE_PORT');
        $peerPort = is_int($rawPort) ? $rawPort : (is_string($rawPort) && ctype_digit($rawPort) ? (int) $rawPort : null);

        /** @var list<string> $forwardedFor */
        $forwardedFor = array_values(array_filter(
            $request->headers->all('X-Forwarded-For'),
            is_string(...),
        ));

        return self::portOf($peer, (string) ($request->ip() ?? ''), $forwardedFor, $peerPort);
    }

    /**
     * Computes the client source port from peer address (`ip` or `ip:port`), resolved client IP,
     * and raw `X-Forwarded-For` header values. Port 0 is treated as absent (`null`).
     *
     * @param  list<string>  $forwardedFor
     */
    public static function portOf(
        string $remoteAddr,
        string $clientIp,
        array $forwardedFor = [],
        ?int $remotePort = null,
    ): ?int {
        [$peerIp, $parsedPeerPort] = self::parseEndpoint($remoteAddr);
        if ($peerIp === null) {
            return null;
        }

        $wantIp = self::canonicalIp($clientIp);
        if ($wantIp === null) {
            return null;
        }

        $effectivePeerPort = $parsedPeerPort ?? $remotePort;
        if ($peerIp === $wantIp) {
            return ($effectivePeerPort !== null && $effectivePeerPort > 0 && $effectivePeerPort <= 65535)
                ? $effectivePeerPort
                : null;
        }

        $entries = [];
        foreach ($forwardedFor as $line) {
            foreach (explode(',', $line) as $part) {
                $entries[] = $part;
            }
        }

        for ($i = count($entries) - 1; $i >= 0; $i--) {
            [$entryIp, $entryPort] = self::parseEndpoint($entries[$i]);
            if ($entryIp !== null && $entryIp === $wantIp) {
                return ($entryPort !== null && $entryPort > 0 && $entryPort <= 65535) ? $entryPort : null;
            }
        }

        return null;
    }

    /**
     * Parses `203.0.113.7`, `203.0.113.7:54321`, `2001:db8::1`, `[2001:db8::1]`, `[2001:db8::1]:443`,
     * or `[203.0.113.7]:80` into `[canonicalIp, ?port]`.
     *
     * @return array{0: ?string, 1: ?int}
     */
    private static function parseEndpoint(string $entry): array
    {
        $entry = trim($entry);
        if ($entry === '') {
            return [null, null];
        }

        $plainIp = self::canonicalIp($entry);
        if ($plainIp !== null) {
            return [$plainIp, null];
        }

        if ($entry[0] === '[') {
            $close = strpos($entry, ']');
            if ($close === false) {
                return [null, null];
            }
            $host = substr($entry, 1, $close - 1);
            $rest = substr($entry, $close + 1);
            $ip = self::canonicalIp($host);
            if ($ip === null) {
                return [null, null];
            }
            if ($rest === '') {
                return [$ip, null];
            }
            if ($rest[0] !== ':') {
                return [null, null];
            }
            $portStr = substr($rest, 1);

            return [$ip, self::parseUint16($portStr)];
        }

        // Unbracketed `host:port` is only valid when there is a single `:` (IPv4:port).
        if (substr_count($entry, ':') === 1) {
            [$host, $portStr] = explode(':', $entry, 2);
            $ip = self::canonicalIp($host);
            if ($ip !== null) {
                return [$ip, self::parseUint16($portStr)];
            }
        }

        return [null, null];
    }

    private static function parseUint16(string $text): ?int
    {
        if ($text === '' || ! ctype_digit($text) || strlen($text) > 5) {
            return null;
        }
        $port = (int) $text;

        return ($port > 0 && $port <= 65535) ? $port : null;
    }

    private static function canonicalIp(string $ip): ?string
    {
        if ($ip === '' || str_contains($ip, '%')) {
            return null;
        }

        $packed = @inet_pton($ip);
        if ($packed === false) {
            return null;
        }

        // Unmap IPv4-mapped IPv6 (`::ffff:a.b.c.d`) to canonical IPv4 (`a.b.c.d`), matching Go `netip.Addr.Unmap()`.
        if (strlen($packed) === 16 && str_starts_with($packed, "\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\xff\xff")) {
            $packed = substr($packed, 12, 4);
        }

        $formatted = inet_ntop($packed);

        return $formatted !== false ? $formatted : null;
    }
}
